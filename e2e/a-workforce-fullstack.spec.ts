import { expect, test, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type { PrismaClient as PrismaClientType } from '../apps/api/node_modules/@prisma/client';
import { chooseBirthDate } from './helpers/auth-recovery';
const { PrismaClient } = createRequire(resolve('apps/api/package.json'))('@prisma/client') as {
  PrismaClient: new () => PrismaClientType;
};

const ORIGIN = 'http://127.0.0.1:4173';
const USERNAME = '000128';
const NEW_PASSWORD = 'care-member-e2e-123';
const MANAGER_PASSWORD = 'care-manager-e2e-123';
const enabled = process.env.FULLSTACK_E2E === '1';

// The seeded member `00000128` (Budi Santoso) starts with passwordChangeRequired.
// This smoke runs before the Admin full-stack journey (which later resets /
// deactivates the seeded workforce), so it starts from a fresh seed each run.
test.skip(
  !enabled,
  'Full-stack requires a running CARE API + seeded test DB (set FULLSTACK_E2E=1).',
);

test('member full-stack smoke: login, forced password, home and voice detail', async ({ page }) => {
  // The workforce bundle can take time to boot on a busy CI runner; give the
  // smoke room without loosening the assertion budgets.
  test.setTimeout(90_000);
  await page.goto(`${ORIGIN}/login`);
  await expect(page.getByRole('heading', { name: 'Masuk ke akun Anda' })).toBeVisible({
    timeout: 60_000,
  });
  await page.getByLabel('No. Reg').fill(USERNAME);
  await page.getByRole('button', { name: 'Lanjutkan' }).click();
  await confirmBirthDate(page);

  // The initial No. Reg password cannot be kept: no app page or API data is
  // reachable until a new password is set.
  await expect(page.getByRole('heading', { name: 'Buat password baru' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lain kali' })).toHaveCount(0);
  expect((await page.request.get(`${ORIGIN}/api/v1/voices/mine`)).status()).toBe(404);
  await page.goto(`${ORIGIN}/`);
  await expect(page).toHaveURL(/\/change-password$/);
  await setNewPassword(page, NEW_PASSWORD);

  // Member home loads real dashboard data from the seeded voices.
  await expect(page.getByRole('heading', { name: 'Budi Santoso' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('Pencahayaan area produksi kurang')).toBeVisible({
    timeout: 10_000,
  });

  // Open the seeded General voice and read its detail/timeline from the API.
  await page.getByRole('button', { name: 'Buka CARE-202608-900001' }).click();
  await expect(
    page.getByRole('heading', { name: 'Pencahayaan area produksi kurang' }),
  ).toBeVisible();
  await expect(page.getByText('Timeline')).toBeVisible();
});

// Seeded accounts carry the synthetic birth date 1990-02-28 (ADR-0088).
async function confirmBirthDate(page: Page) {
  await chooseBirthDate(page);
  await page.getByRole('button', { name: 'Lanjutkan' }).click();
}

async function setNewPassword(page: Page, password: string) {
  await expect(page.getByRole('heading', { name: 'Buat password baru' })).toBeVisible();
  // The required new-password field's accessible name is "Password baru *"; anchor
  // the regex at the start so it does not also match "Konfirmasi password baru".
  await page.getByLabel(/^Password baru/).fill(password);
  await page.getByLabel('Konfirmasi password baru').fill(password);
  await page.getByRole('button', { name: 'Simpan password' }).click();
}

// Scope and level come from the organization filter on the profile card.
async function pickDepartment(page: Page, option: string) {
  await page.getByRole('button', { name: 'Filter organisasi', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Filter organisasi' });
  await dialog.getByRole('combobox', { name: 'Department', exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
  await dialog.getByRole('button', { name: 'Selesai', exact: true }).click();
}

test('manager dashboard uses real hierarchy metadata and scoped aggregates', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`${ORIGIN}/login`);
  await page.getByLabel('No. Reg').fill('000003');
  await page.getByRole('button', { name: 'Lanjutkan' }).click();
  await confirmBirthDate(page);
  await setNewPassword(page, MANAGER_PASSWORD);
  await expect(page.getByRole('button', { name: 'Filter organisasi', exact: true })).toContainText(
    'Department A',
  );
  await expect(page.locator('.ops-status').first()).toHaveAttribute('data-total', '1');
  const db = new PrismaClient();
  const ids: string[] = [];
  try {
    const original = await db.voice.findUniqueOrThrow({
      where: { displayId: 'CARE-202608-900001' },
    });
    const sibling = await db.organizationUnit.findFirstOrThrow({
      where: { department: 'Department B' },
    });
    for (let i = 0; i < 16; i++) {
      const row = await db.voice.create({
        data: {
          ...original,
          id: crypto.randomUUID(),
          displayId: `CARE-202609-${910000 + i}`,
          anonymousAlias: `Dashboard-${i}`,
          ...(i < 11
            ? {}
            : {
                handlingOrganizationUnitId: sibling.id,
                handlingDirectorateSnapshot: sibling.directorate,
                handlingDivisionSnapshot: sibling.division,
                handlingDepartmentSnapshot: sibling.department,
                reporterOrganizationUnitId: sibling.id,
                reporterDirectorateSnapshot: sibling.directorate,
                reporterDivisionSnapshot: sibling.division,
                reporterDepartmentSnapshot: sibling.department,
              }),
        },
      });
      ids.push(row.id);
    }
    const total = page.locator('.ops-status').first();
    for (const basis of ['HANDLING', 'REPORTER']) {
      await page.goto(`/?basis=${basis}`);
      await expect(total).toHaveAttribute('data-total', '12');
      for (let round = 0; round < 2; round++) {
        await pickDepartment(page, 'Semua department');
        await expect(total).toHaveAttribute('data-total', '17');
        await pickDepartment(page, 'Department A');
        await expect(total).toHaveAttribute('data-total', '12');
      }
      await page.reload();
      await expect(total).toHaveAttribute('data-total', '12');
      await page.goBack();
      await expect(total).toHaveAttribute('data-total', '17');
      await page.goForward();
      await expect(total).toHaveAttribute('data-total', '12');
    }
  } finally {
    await db.voice.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  }
  await page.goto('/');
  await pickDepartment(page, 'Semua department');
  await expect(page.getByRole('button', { name: 'Filter organisasi', exact: true })).toContainText(
    'Division A',
  );
  const basis = page.getByRole('group', { name: 'Basis dashboard' });
  const team = basis.getByRole('button', { name: /^Voice Tim Saya/ });
  await team.click();
  await expect(team).toHaveAttribute('aria-pressed', 'true');
  // The real people endpoints answer within the Manager's own scope.
  for (const path of ['handlers', 'participation']) {
    const people = await page.request.get(`${ORIGIN}/api/v1/dashboard/${path}`);
    expect(people.ok()).toBe(true);
  }
  const aggregate = await page.request.get(`${ORIGIN}/api/v1/dashboard/general?basis=HANDLING`);
  expect(aggregate.ok()).toBe(true);
  const payload = await aggregate.json();
  expect(payload.total).toBe(1);
  expect(JSON.stringify(payload)).not.toContain('Pencahayaan area produksi kurang');
  const preview = await page.request.get(`${ORIGIN}/api/v1/dashboard/preview?basis=HANDLING`);
  const previewBody = await preview.json();
  expect(previewBody.items).toHaveLength(1);
  expect(previewBody.summary.total).toBe(1);
  await basis.getByRole('button', { name: /^Voice Untuk Saya/ }).click();
  await page.locator('.ops-actions__next').click();
  await expect(
    page.getByRole('heading', { name: 'Pencahayaan area produksi kurang' }),
  ).toBeVisible();
});

test('real lifecycle: monitor, process with opening note, close and reporter reopen', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const db = new PrismaClient();
  const managerContext = await browser.newContext();
  const reporterContext = await browser.newContext();
  const managerPage = await managerContext.newPage();
  const reporterPage = await reporterContext.newPage();
  let voiceId: string | undefined;
  try {
    const original = await db.voice.findUniqueOrThrow({
      where: { displayId: 'CARE-202608-900001' },
    });
    const created = await db.voice.create({
      data: {
        ...original,
        id: crypto.randomUUID(),
        displayId: 'CARE-202609-919999',
        title: 'Lifecycle fullstack',
        status: 'OPEN',
        version: 1,
        currentHandlerId: null,
      },
    });
    voiceId = created.id;
    const login = async (
      page: import('@playwright/test').Page,
      username: string,
      password: string,
    ) => {
      await page.goto(`${ORIGIN}/login`);
      await page.getByLabel('No. Reg').fill(username);
      await page.getByRole('button', { name: 'Lanjutkan' }).click();
      const passwordField = page.getByRole('textbox', { name: 'Password', exact: true });
      const birthDay = page.getByLabel('Tanggal', { exact: true });
      await expect
        .poll(
          async () =>
            new URL(page.url()).pathname !== '/login' ||
            (await passwordField.isVisible()) ||
            (await birthDay.isVisible()),
        )
        .toBe(true);
      if (await birthDay.isVisible()) await confirmBirthDate(page);
      else if (new URL(page.url()).pathname === '/login') {
        await page.getByRole('textbox', { name: 'Password', exact: true }).fill(password);
        await page.getByRole('button', { name: 'Masuk' }).click();
      }
      await page.waitForURL((url) => url.pathname !== '/login');
      if (new URL(page.url()).pathname === '/change-password') await setNewPassword(page, password);
      await expect(page.getByRole('banner').getByRole('button', { name: 'Keluar' })).toBeVisible();
    };
    await login(managerPage, '000003', MANAGER_PASSWORD);
    await managerPage.goto(`${ORIGIN}/voices/${voiceId}`);
    await managerPage.getByRole('button', { name: 'Respons', exact: true }).click();
    const sheet = managerPage.getByRole('dialog', { name: 'Respons' });
    await sheet
      .getByRole('textbox', { name: 'Pesan' })
      .fill('PIC memeriksa kondisi langsung di lokasi.');
    await sheet.getByRole('button', { name: 'Balas pesan', exact: true }).click();
    await expect(managerPage).toHaveURL(new RegExp(`/voices/${voiceId}/chat$`));
    await expect(managerPage.getByText('PIC memeriksa kondisi langsung di lokasi.')).toBeVisible();
    expect(await db.message.count({ where: { conversation: { voiceId } } })).toBe(1);
    await managerPage.goto(`${ORIGIN}/voices/${voiceId}`);
    await managerPage.getByRole('button', { name: 'Proses Voice', exact: true }).click();
    await managerPage.getByRole('button', { name: 'Hari ini', exact: true }).click();
    await managerPage.getByRole('button', { name: 'Mulai diproses' }).click();
    await managerPage.getByRole('button', { name: 'Selesaikan Voice' }).click();
    await managerPage
      .getByRole('textbox', { name: 'Catatan penyelesaian' })
      .fill('Pemeriksaan dan perbaikan selesai.');
    await managerPage.getByRole('dialog').getByRole('button', { name: 'Tutup Voice' }).click();
    await expect(managerPage.locator('[aria-current="step"]')).toHaveText('Selesai');
    await login(reporterPage, USERNAME, NEW_PASSWORD);
    await reporterPage.goto(`${ORIGIN}/voices/${voiceId}`);
    await reporterPage.getByRole('radio', { name: '2/5', exact: true }).click();
    await reporterPage
      .getByRole('textbox', { name: 'Tulis umpan balik' })
      .fill('Masih perlu pemeriksaan tambahan.');
    await reporterPage.getByRole('button', { name: 'Buka kembali', exact: true }).click();
    await expect(reporterPage.locator('[aria-current="step"]')).toHaveText('Diproses');
    await expect(reporterPage.locator('.voice-reopened').first()).toHaveText('Dibuka kembali');
    expect((await db.voice.findUniqueOrThrow({ where: { id: voiceId } })).status).toBe(
      'IN_PROGRESS',
    );
    expect(await db.message.count({ where: { conversation: { voiceId } } })).toBe(1);
  } finally {
    await managerContext.close();
    await reporterContext.close();
    if (voiceId) {
      await db.rating.deleteMany({ where: { closureCycle: { voiceId } } });
      await db.closureCycle.deleteMany({ where: { voiceId } });
      await db.message.deleteMany({ where: { conversation: { voiceId } } });
      // Opening the chat records a read marker per viewer.
      await db.conversationReadState.deleteMany({ where: { conversation: { voiceId } } });
      await db.conversation.deleteMany({ where: { voiceId } });
      await db.voiceReminder.deleteMany({ where: { voiceId } });
      await db.notification.deleteMany({ where: { voiceId } });
      await db.voiceEvent.deleteMany({ where: { voiceId } });
      await db.voiceHandlingTarget.deleteMany({ where: { voiceId } });
      await db.voice.delete({ where: { id: voiceId } });
    }
    await db.$disconnect();
  }
});
