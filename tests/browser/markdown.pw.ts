import { expect, test } from '@playwright/test';
import { FakeGoogle } from './fakeGoogle.js';
import { APP_HEADERS, APP_ORIGIN } from './origins.js';
import { cspViolations, servePagesHeaders, watchCsp } from './pagesHeaders.js';
import { createVault } from './steps.js';

test.beforeEach(async ({ context, page }) => {
  await new FakeGoogle().install(context);
  await servePagesHeaders(context, APP_ORIGIN, APP_HEADERS);
  await watchCsp(page);
});

test.afterEach(async ({ page }) => {
  expect(await cspViolations(page)).toEqual([]);
});

test('ticks to-do boxes in a Markdown note with a click and with Mod+Enter', async ({ page }) => {
  await createVault(page);
  await page.getByRole('button', { name: 'New tab' }).click();
  const editor = page.locator('.cm-content');
  await expect(editor).toBeFocused();
  // Line 1 names the note, so it is Markdown; pasted text skips list continuation.
  await page.keyboard.insertText('shopping.md\n- [ ] milk\n- [x] eggs\n\nend');

  const milk = page.getByRole('checkbox', { name: 'milk' });
  await expect(milk).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('checkbox', { name: 'eggs' })).toHaveAttribute('aria-checked', 'true');
  await milk.click();
  await expect(milk).toHaveAttribute('aria-checked', 'true');
  await expect(editor).toContainText('end');
  await expect(page.locator('.cm-line').nth(1)).toHaveText('✓ milk');

  // The keyboard: Mod+Enter on the item's line, which then shows its Markdown.
  await page.locator('.cm-line').nth(2).click();
  await expect(page.locator('.cm-line').nth(2)).toHaveText('- [x] eggs');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.locator('.cm-line').nth(2)).toHaveText('- [ ] eggs');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('bread');
  await expect(page.locator('.cm-line').nth(3)).toHaveText('- [ ] bread');
});
