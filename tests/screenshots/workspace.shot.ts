import { expect, test, type Page } from '@playwright/test';
import { FakeGoogle } from '../browser/fakeGoogle.js';
import { APP_HEADERS, APP_ORIGIN } from '../browser/origins.js';
import { servePagesHeaders } from '../browser/pagesHeaders.js';
import { createVault, PASSPHRASE } from '../browser/steps.js';
import { FOLDERS, LAUNCH_PLAN } from './demoNotes.js';

const OUT = new URL('../../docs/screenshots/', import.meta.url).pathname;

// Wide images at 1.5× (1800 × 1200), the phone one at 2× (780 × 1560).
test.use({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1.5, colorScheme: 'dark' });

/** Stores the theme preferences, then reloads and unlocks, as the app reads them when it starts. */
async function useTheme(page: Page, mode: 'light' | 'dark', theme: string): Promise<void> {
  await page.evaluate(
    ([m, key, id]) => {
      localStorage.setItem('ankylock.theme', m);
      localStorage.setItem(key, id);
    },
    [mode, `ankylock.theme.${mode}`, theme] as const,
  );
  await page.reload();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.locator('aside').getByRole('treeitem', { name: 'Work' })).toBeVisible();
}

/** Opens a note from the sidebar, the cursor on its last (empty) line so the preview shows it all. */
async function openNote(page: Page, name: string): Promise<void> {
  const folder = FOLDERS.find((f) => name in f.notes)?.name ?? '';
  const row = page.locator('aside').getByRole('treeitem', { name: folder, exact: true });
  if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click();
  await page.locator('aside').getByText(name, { exact: true }).click();
  await expect(page.getByRole('tab', { name: new RegExp(name.replace('.', '\\.')) })).toBeVisible();
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+End');
}

async function shot(page: Page, file: string): Promise<void> {
  // The blinking cursor and hover states stay out of the picture.
  await page.mouse.move(0, 0);
  await page.addStyleTag({ content: '.cm-cursor { display: none !important; }' });
  await page.screenshot({ path: `${OUT}${file}`, animations: 'disabled' });
}

test('screenshots', async ({ context, page }) => {
  await new FakeGoogle().install(context);
  await servePagesHeaders(context, APP_ORIGIN, APP_HEADERS);
  await createVault(page, 'Personal');

  for (const folder of FOLDERS) {
    await page.getByRole('button', { name: 'New folder' }).click();
    await page.getByRole('menuitem', { name: 'New folder' }).click();
    await page.keyboard.type(folder.name);
    await page.keyboard.press('Enter');
    await page.getByRole('treeitem', { name: folder.name }).click({ button: 'right' });
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('menuitem', { name: 'Import files…' }).click();
    await (await chooser).setFiles(
      Object.entries(folder.notes).map(([name, text]) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text) })),
    );
    for (const name of Object.keys(folder.notes)) await expect(page.locator('aside').getByText(name)).toBeVisible();
  }

  await useTheme(page, 'dark', 'default-dark');
  for (const name of ['retry.ts', 'groceries.md', 'launch-plan.md']) await openNote(page, name);
  await expect(page.locator('.cm-md-table table')).toBeVisible();
  await shot(page, 'workspace-dark.png');

  await useTheme(page, 'light', 'github-light');
  await openNote(page, 'launch-plan.md');
  await expect(page.locator('.cm-md-table table')).toBeVisible();
  await shot(page, 'markdown-light.png');

  await useTheme(page, 'dark', 'dracula');
  await openNote(page, 'retry.ts');
  await shot(page, 'code-dracula.png');
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });

  test('screenshot', async ({ context, page }) => {
    await new FakeGoogle().install(context);
    await servePagesHeaders(context, APP_ORIGIN, APP_HEADERS);
    await createVault(page, 'Personal');
    await page.getByRole('button', { name: /^Personal/ }).click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Import files…' }).click();
    await (await chooser).setFiles([{ name: 'launch-plan.md', mimeType: 'text/plain', buffer: Buffer.from(LAUNCH_PLAN) }]);
    await expect(page.locator('.cm-md-table table')).toBeVisible();
    await page.locator('.cm-content').click();
    await page.keyboard.press('ControlOrMeta+End');
    await shot(page, 'phone-dark.png');
  });
});
