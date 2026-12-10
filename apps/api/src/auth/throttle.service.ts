import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hmac256 } from '../common/crypto';
import { AppError } from '../common/errors';
import { loadConfig } from '../config';
import { PrismaService } from '../prisma.service';

type ThrottleRow = { count: number };

/** One limit: `limit` attempts per `windowMs` for `bucket` + `identifier`. */
export type ThrottleRule = {
  bucket: string;
  identifier: string;
  limit: number;
  windowMs: number;
};

@Injectable()
export class ThrottleService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private keyHash(bucket: string, identifier: string) {
    return hmac256(loadConfig().AUTH_THROTTLE_SECRET, `${bucket}:${identifier}`);
  }

  async consume(bucket: string, identifier: string, limit: number, windowMs: number) {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + windowMs);
    const keyHash = this.keyHash(bucket, identifier);
    const rows = await this.prisma.$queryRaw<ThrottleRow[]>(Prisma.sql`
      INSERT INTO "RequestThrottle" ("keyHash", "bucket", "count", "windowStart", "expiresAt")
      VALUES (${keyHash}, ${bucket}, 1, ${now}, ${expiresAt})
      ON CONFLICT ("keyHash") DO UPDATE SET
        "count" = CASE WHEN "RequestThrottle"."expiresAt" <= ${now}
          THEN 1 ELSE "RequestThrottle"."count" + 1 END,
        "windowStart" = CASE WHEN "RequestThrottle"."expiresAt" <= ${now}
          THEN ${now} ELSE "RequestThrottle"."windowStart" END,
        "expiresAt" = CASE WHEN "RequestThrottle"."expiresAt" <= ${now}
          THEN ${expiresAt} ELSE "RequestThrottle"."expiresAt" END
      RETURNING "count"
    `);
    if ((rows[0]?.count ?? limit + 1) > limit)
      throw new AppError('RATE_LIMITED', 'Too many requests; try again later', 429);
  }

  /**
   * Counts an attempt against every rule before the credential check, so
   * parallel guesses cannot slip past the limit. Call `refund` with the same
   * rules once the attempt succeeds: only failed attempts stay counted.
   */
  async consumeAll(rules: ThrottleRule[]) {
    const results = await Promise.allSettled(
      rules.map((rule) => this.consume(rule.bucket, rule.identifier, rule.limit, rule.windowMs)),
    );
    const rejected = results.find((result) => result.status === 'rejected');
    if (rejected) {
      // A refused attempt never reaches the credential check, so it must not
      // use up the other budgets (for example the daily birth-date cap).
      await this.refund(rules);
      throw (rejected as PromiseRejectedResult).reason;
    }
  }

  /** Gives back one attempt per rule after a successful attempt. */
  async refund(rules: ThrottleRule[]) {
    const now = new Date();
    for (const rule of rules) {
      const keyHash = this.keyHash(rule.bucket, rule.identifier);
      await this.prisma.$executeRaw(Prisma.sql`
        UPDATE "RequestThrottle" SET "count" = GREATEST("count" - 1, 0)
        WHERE "keyHash" = ${keyHash} AND "expiresAt" > ${now}
      `);
    }
  }
}
