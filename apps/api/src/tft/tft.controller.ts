import {
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  Delete,
  Get,
  Header,
  Headers,
  Inject,
  Injectable,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { AccountKind } from '@prisma/client';
import type { Request, Response } from 'express';
import { Actor, Capabilities } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/auth.types';
import { forbiddenAsNotFound } from '../common/errors';
import { PHOTO_MAX, PHOTO_MAX_BYTES } from './rules/tft-options';
import { TftDraftService } from './tft-drafts.service';
import { TftLaunchService } from './tft-launch.service';
import { TftNotifyService } from './tft-notify.service';
import { TftService } from './tft.service';

/** Employee TFT routes answer 404 while CARE Admin keeps Time for Team closed. */
@Injectable()
export class TftAccessGuard implements CanActivate {
  constructor(@Inject(TftLaunchService) private readonly launch: TftLaunchService) {}
  async canActivate() {
    if (!(await this.launch.isOpen())) throw forbiddenAsNotFound();
    return true;
  }
}

/** CARE Admin prepares Time for Team before launch; Division Admin sees it once it is open. */
@Injectable()
export class TftAdminAccessGuard implements CanActivate {
  constructor(@Inject(TftLaunchService) private readonly launch: TftLaunchService) {}
  async canActivate(context: ExecutionContext) {
    const actor = context.switchToHttp().getRequest<Request>().actor;
    if (actor?.accountKind === AccountKind.CARE_ADMIN) return true;
    if (!(await this.launch.isOpen())) throw forbiddenAsNotFound();
    return true;
  }
}

const photos = FilesInterceptor('photos', PHOTO_MAX, {
  limits: { fileSize: PHOTO_MAX_BYTES, files: PHOTO_MAX },
});
const draftPhoto = FileInterceptor('photo', { limits: { fileSize: PHOTO_MAX_BYTES, files: 1 } });

function sendPhoto(response: Response, id: string, photo: { mimeType: string; buffer: Buffer }) {
  response
    .type(photo.mimeType)
    .setHeader('Content-Disposition', `inline; filename="${id}.webp"`)
    .send(photo.buffer);
}

/** Whether Time for Team is open; answers even while closed so the app can say so. */
@ApiTags('time-for-team')
@ApiCookieAuth()
@Controller('tft/access')
export class TftAccessController {
  constructor(@Inject(TftLaunchService) private readonly launch: TftLaunchService) {}

  @Get() access() {
    return this.launch.access();
  }
}

@ApiTags('time-for-team')
@ApiCookieAuth()
@UseGuards(TftAccessGuard)
@Controller('tft')
export class TftController {
  constructor(
    @Inject(TftService) private readonly tft: TftService,
    @Inject(TftNotifyService) private readonly notifications: TftNotifyService,
    @Inject(TftDraftService) private readonly drafts: TftDraftService,
  ) {}

  @Get('permissions') permissions(@Actor() actor: AuthActor) {
    return this.tft.permissions(actor);
  }
  @Get('units') units(@Actor() actor: AuthActor, @Query('activity') activity: string) {
    return this.tft.units(actor, activity);
  }
  @Get('locations') locations() {
    return this.tft.locations();
  }
  @Get('topics') topics(@Actor() actor: AuthActor, @Query('activity') activity: string) {
    return this.tft.topics(actor, activity);
  }
  @Get('feed') feed(@Actor() actor: AuthActor, @Query() query: Record<string, string>) {
    return this.tft.feed(actor, query);
  }
  @Get('feed/:id') feedItem(@Actor() actor: AuthActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.tft.feedItemById(actor, id);
  }
  @Get('organization') organization() {
    return this.tft.organization();
  }
  @Get('monitoring') monitoring(@Query() query: Record<string, string>) {
    return this.tft.monitoring(query);
  }
  @Get('trend') trend(@Query() query: Record<string, string>) {
    return this.tft.trend(query);
  }
  @Get('leaderboard') leaderboard(@Query() query: Record<string, string>) {
    return this.tft.leaderboard(query);
  }

  @Post('reports')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(photos)
  submit(
    @Actor() actor: AuthActor,
    @Body('data') data: unknown,
    @UploadedFiles() files: Express.Multer.File[] = [],
    @Headers('idempotency-key') key?: string,
  ) {
    return this.tft.submitReport(actor, data, files, key);
  }
  @Get('records/:id') editable(@Actor() actor: AuthActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.tft.editable(actor, id);
  }
  @Patch('reports/:id')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(photos)
  updateReport(
    @Actor() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body('data') data: unknown,
    @UploadedFiles() files: Express.Multer.File[] = [],
  ) {
    return this.tft.updateReport(actor, id, data, files);
  }
  @Delete('records/:id') delete(@Actor() actor: AuthActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.tft.deleteOwn(actor, id);
  }
  @Post('explanations') submitExplanation(
    @Actor() actor: AuthActor,
    @Body() body: unknown,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.tft.submitExplanation(actor, body, key);
  }
  @Patch('explanations/:id') updateExplanation(
    @Actor() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.tft.updateExplanation(actor, id, body);
  }

  @Get('photos/:id')
  @Header('Cache-Control', 'private, max-age=300')
  @Header('X-Content-Type-Options', 'nosniff')
  async photo(
    @Actor() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ) {
    sendPhoto(response, id, await this.tft.photo(actor, id, false));
  }

  /* BL-13 server drafts, one per account and form key. */
  @Get('drafts/:key') draft(@Actor() actor: AuthActor, @Param('key') key: string) {
    return this.drafts.get(actor, key);
  }
  @Put('drafts/:key') saveDraft(
    @Actor() actor: AuthActor,
    @Param('key') key: string,
    @Body() body: unknown,
  ) {
    return this.drafts.save(actor, key, body);
  }
  @Delete('drafts/:key') removeDraft(@Actor() actor: AuthActor, @Param('key') key: string) {
    return this.drafts.remove(actor, key);
  }
  @Post('drafts/:key/photos')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(draftPhoto)
  addDraftPhoto(
    @Actor() actor: AuthActor,
    @Param('key') key: string,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.drafts.addPhoto(actor, key, file);
  }
  @Delete('drafts/:key/photos/:photoId') removeDraftPhoto(
    @Actor() actor: AuthActor,
    @Param('key') key: string,
    @Param('photoId', ParseUUIDPipe) photoId: string,
  ) {
    return this.drafts.removePhoto(actor, key, photoId);
  }

  @Get('notifications') listNotifications(@Actor() actor: AuthActor) {
    return this.notifications.list(actor);
  }
  @Get('notifications/unread') unread(@Actor() actor: AuthActor) {
    return this.notifications.unread(actor);
  }
  @Post('notifications/read-all') readAll(@Actor() actor: AuthActor) {
    return this.notifications.readAll(actor);
  }
  @Post('notifications/:id/read') setRead(
    @Actor() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { read?: unknown },
  ) {
    return this.notifications.setRead(actor, id, body?.read !== false);
  }
}

@ApiTags('administration')
@ApiCookieAuth()
@UseGuards(TftAdminAccessGuard)
@Capabilities('CARE_ADMIN', 'DIVISION_ADMIN')
@Controller('admin/tft')
export class AdminTftController {
  constructor(
    @Inject(TftService) private readonly tft: TftService,
    @Inject(TftNotifyService) private readonly notifications: TftNotifyService,
    @Inject(TftLaunchService) private readonly launch: TftLaunchService,
  ) {}

  /* Launch controls: access and effective start date (CARE Admin changes them). */
  @Get('launch') launchSettings(@Actor() actor: AuthActor) {
    return this.launch.adminView(actor);
  }
  @Put('launch') updateLaunch(@Actor() actor: AuthActor, @Body() body: unknown) {
    return this.launch.update(actor, body);
  }

  @Get('summary') summary(@Actor() actor: AuthActor) {
    return this.tft.adminSummary(actor);
  }
  @Get('records') list(@Actor() actor: AuthActor, @Query() query: Record<string, string>) {
    return this.tft.adminList(actor, query);
  }
  @Get('records/:id') get(@Actor() actor: AuthActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.tft.adminGet(actor, id);
  }
  @Get('units') units(@Actor() actor: AuthActor, @Query('activity') activity: string) {
    return this.tft.adminUnits(actor, activity);
  }
  @Post('records/:id/assessment') assess(
    @Actor() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.tft.assess(actor, id, body);
  }
  @Patch('reports/:id') correctReport(
    @Actor() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.tft.adminCorrectReport(actor, id, body);
  }
  @Patch('explanations/:id') correctExplanation(
    @Actor() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.tft.adminCorrectExplanation(actor, id, body);
  }
  @Post('records/:id/delete') delete(
    @Actor() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.tft.adminDelete(actor, id, body);
  }
  @Get('notifications') listNotifications(@Actor() actor: AuthActor) {
    return this.notifications.list(actor);
  }
  @Post('notifications/read-all') readAll(@Actor() actor: AuthActor) {
    return this.notifications.readAll(actor);
  }
  @Post('notifications/:id/read') setRead(
    @Actor() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { read?: unknown },
  ) {
    return this.notifications.setRead(actor, id, body?.read !== false);
  }

  @Get('photos/:id')
  @Header('Cache-Control', 'private, max-age=300')
  @Header('X-Content-Type-Options', 'nosniff')
  async photo(
    @Actor() actor: AuthActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() response: Response,
  ) {
    sendPhoto(response, id, await this.tft.photo(actor, id, true));
  }
}
