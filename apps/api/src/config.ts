import { z } from 'zod';
import { loadLocalEnv } from './load-local-env';

loadLocalEnv();

const optionalSecret = z.string().min(24).optional().or(z.literal(''));
const openAiReasoningEffort = z
  .enum(['', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
  .default('');
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(3).default(0),
  DATABASE_URL: z.string().url().startsWith('postgresql://'),
  MEDIA_ROOT: z.string().min(1).default('./media'),
  RELEASE_SHA: z.string().min(1).default('development'),
  SESSION_COOKIE_NAME: z.string().min(1).default('care_session'),
  SESSION_HASH_SECRET: z.string().min(32),
  SESSION_CSRF_SECRET: z.string().min(32),
  AUTH_THROTTLE_SECRET: z.string().min(32),
  CURSOR_SIGNING_SECRET: z.string().min(32),
  // Sessions stay signed in until logout; only this long without use ends them.
  SESSION_INACTIVE_DAYS: z.coerce.number().positive().max(365).default(90),
  CLOSURE_REVIEW_DAYS: z.coerce.number().int().min(1).max(30).default(2),
  OPENAI_API_KEY: optionalSecret,
  OPENAI_CONFIG_ENCRYPTION_KEY: z
    .string()
    .regex(/^[A-Za-z0-9_-]{43}$/)
    .optional()
    .or(z.literal('')),
  OPENAI_MODEL: z.string().optional().or(z.literal('')),
  OPENAI_BASE_URL: z.string().url().optional().or(z.literal('')),
  OPENAI_REASONING_EFFORT: openAiReasoningEffort,
  OPENAI_CONFIDENCE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.75),
  OPENAI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(90000).default(90000),
  VAPID_SUBJECT: z.string().optional().or(z.literal('')),
  VAPID_PUBLIC_KEY: optionalSecret,
  VAPID_PRIVATE_KEY: optionalSecret,
  PUSH_ENDPOINT_HOSTS: z
    .string()
    .default(
      'fcm.googleapis.com,updates.push.services.mozilla.com,web.push.apple.com,*.notify.windows.com',
    ),
  METRICS_TOKEN: optionalSecret,
  OUTBOX_ENABLED: z.enum(['true', 'false']).default('true'),
  PUSH_CANARY_ENDPOINT_HASH: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional()
    .or(z.literal('')),
  /** Time for Team: off until the business launches it; endpoints answer 404 and no reminders run. */
  TFT_ENABLED: z.enum(['true', 'false']).default('false'),
  /** First WIB date (YYYY-MM-DD) whose obligations count (INT-04); empty counts every date. */
  TFT_START_DATE: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal('')),
  /** Division whose members may also choose the PAD-only places. */
  TFT_PAD_DIVISION: z.string().min(1).default('Plant Administration Div'),
});

type ParsedConfig = z.infer<typeof schema>;
export type AppConfig = Omit<
  ParsedConfig,
  'OUTBOX_ENABLED' | 'PUSH_ENDPOINT_HOSTS' | 'TFT_ENABLED'
> & {
  OUTBOX_ENABLED: boolean;
  TFT_ENABLED: boolean;
  PUSH_ENDPOINT_HOSTS: string[];
};
let cached: AppConfig | undefined;

export function loadConfig(): AppConfig {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid runtime configuration fields: ${fields}`);
  }
  const value = parsed.data;
  if (value.NODE_ENV !== 'development' && value.NODE_ENV !== 'test') {
    for (const key of ['METRICS_TOKEN', 'OPENAI_CONFIG_ENCRYPTION_KEY'] as const) {
      if (!value[key]) throw new Error(`Missing required runtime configuration field: ${key}`);
    }
  }
  if (
    value.OPENAI_CONFIG_ENCRYPTION_KEY &&
    [
      value.SESSION_HASH_SECRET,
      value.SESSION_CSRF_SECRET,
      value.AUTH_THROTTLE_SECRET,
      value.CURSOR_SIGNING_SECRET,
    ].includes(value.OPENAI_CONFIG_ENCRYPTION_KEY)
  )
    throw new Error('OPENAI_CONFIG_ENCRYPTION_KEY must be distinct from other protection secrets');
  if (value.NODE_ENV === 'production') {
    for (const key of ['VAPID_SUBJECT', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY'] as const) {
      if (!value[key]) throw new Error(`Missing required runtime configuration field: ${key}`);
    }
  }
  cached = {
    ...value,
    OUTBOX_ENABLED: value.OUTBOX_ENABLED === 'true',
    TFT_ENABLED: value.TFT_ENABLED === 'true',
    PUSH_ENDPOINT_HOSTS: value.PUSH_ENDPOINT_HOSTS.split(',')
      .map((host) => host.trim())
      .filter(Boolean),
  };
  return cached;
}

export function resetConfigForTests() {
  cached = undefined;
}

export function redactedConfig(config = loadConfig()) {
  return {
    environment: config.NODE_ENV,
    releaseSha: config.RELEASE_SHA,
    mediaRoot: config.MEDIA_ROOT,
    openai: {
      configured: Boolean(config.OPENAI_API_KEY && config.OPENAI_MODEL && config.OPENAI_BASE_URL),
      model: config.OPENAI_MODEL || null,
      reasoningEffort: config.OPENAI_REASONING_EFFORT,
    },
    push: { configured: Boolean(config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY) },
  };
}
