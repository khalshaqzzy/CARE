import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module';
import { PrismaService } from '../prisma.service';
import {
  AdminTftController,
  TftAccessController,
  TftAccessGuard,
  TftAdminAccessGuard,
  TftController,
} from './tft.controller';
import { TftDraftService } from './tft-drafts.service';
import { TftLaunchService } from './tft-launch.service';
import { TftNotifyService } from './tft-notify.service';
import { TftOrgService } from './tft-org.service';
import { TftService } from './tft.service';

/** Time for Team (PRD §49): reports, explanations, drafts, completion, reminders, Admin review. */
@Module({
  imports: [MediaModule],
  controllers: [TftAccessController, TftController, AdminTftController],
  providers: [
    PrismaService,
    TftAccessGuard,
    TftAdminAccessGuard,
    TftLaunchService,
    TftOrgService,
    TftNotifyService,
    TftDraftService,
    TftService,
  ],
  exports: [TftNotifyService],
})
export class TftModule {}
