import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { HealthController } from './health.controller';
import { PrismaService } from './prisma.service';
import { HttpErrorFilter } from './common/http.filter';
import { correlationMiddleware } from './common/correlation.middleware';
import { AuthModule } from './auth/auth.module';
import { AdminModule } from './admin/admin.module';
import { ImportsModule } from './imports/imports.module';
import { VoicesModule } from './voices/voices.module';
import { NotificationsModule } from './notifications/notifications.module';
import { MetricsController } from './metrics.controller';
import { AiModule } from './ai/ai.module';
import { CategoriesModule } from './categories/categories.module';
import { ShopsModule } from './shops/shops.module';
import { EscalationModule } from './escalation/escalation.module';
import { AwayModule } from './away/away.module';
import { GuidesModule } from './guides/guides.module';
import { QuickRepliesModule } from './quick-replies/quick-replies.module';
import { TftModule } from './tft/tft.module';

@Module({
  imports: [
    AuthModule,
    CategoriesModule,
    AiModule,
    AdminModule,
    ImportsModule,
    VoicesModule,
    NotificationsModule,
    ShopsModule,
    EscalationModule,
    AwayModule,
    GuidesModule,
    QuickRepliesModule,
    TftModule,
  ],
  controllers: [HealthController, MetricsController],
  providers: [PrismaService, { provide: APP_FILTER, useClass: HttpErrorFilter }],
  exports: [PrismaService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(correlationMiddleware).forRoutes({ path: '*path', method: RequestMethod.ALL });
  }
}
