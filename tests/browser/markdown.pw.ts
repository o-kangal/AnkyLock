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

test('inserts elements from the / menu and formats with the toolbar and shortcuts', async ({ page }) => {
  await createVault(page);
  await page.getByRole('button', { name: 'New tab' }).click();
  const editor = page.locator('.cm-content');
  await expect(editor).toBeFocused();
  await page.keyboard.insertText('plan.md\n');
  // Markdown loads on first use; the toolbar shows once it has.
  await expect(page.getByRole('toolbar')).toBeVisible();

  await page.keyboard.type('/head');
  const menu = page.getByRole('listbox', { name: 'Insert' });
  await expect(menu.getByRole('option')).toHaveText(['Heading 1#', 'Heading 2##', 'Heading 3###']);
  // The menu ignores arrows and Enter for 75 ms after it opens, so keys meant for the text never pick.
  await page.waitForTimeout(100);
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('option', { selected: true })).toHaveText('Heading 2##');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Goals');
  await expect(menu).toBeHidden();

  // Escape keeps the typed text: a / can always be written.
  await page.keyboard.press('Enter');
  await page.keyboard.type('a /b');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await page.keyboard.type(' c');
  await page.keyboard.press('Shift+Home');
  await page.keyboard.press('ControlOrMeta+B');
  await page.getByRole('toolbar').getByRole('button', { name: 'Strikethrough' }).click();
  // The cursor's line shows its Markdown; the heading above is in preview.
  await expect(page.locator('.cm-line').nth(2)).toHaveText('**~~a /b c~~**');
  await expect(page.locator('.cm-line').nth(1)).toHaveText('Goals');
});

test('inserts a table, fills it with Tab and shows it as a table away from the cursor', async ({ page }) => {
  await createVault(page);
  await page.getByRole('button', { name: 'New tab' }).click();
  await expect(page.locator('.cm-content')).toBeFocused();
  await page.keyboard.insertText('budget.md\n');
  const toolbar = page.getByRole('toolbar');
  await expect(toolbar).toBeVisible();

  await toolbar.getByRole('button', { name: 'Table' }).click();
  await expect(toolbar.getByRole('button', { name: 'Add row' })).toBeVisible();
  for (const cell of ['Item', 'Cost', 'Note', 'Tea', '4']) {
    await page.keyboard.type(cell);
    await page.keyboard.press('Tab');
  }
  // Each Tab aligns the table.
  await expect(page.locator('.cm-line').nth(1)).toHaveText('| Item | Cost | Note |');
  await expect(page.locator('.cm-line').nth(3)).toHaveText('| Tea  | 4    |      |');

  // Enter on the empty last row leaves the table, which then shows as a table without the
  // row and column buttons.
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('after');
  await expect(page.locator('.cm-line').last()).toHaveText('after');
  const table = page.locator('.cm-md-table table');
  await expect(table.locator('th')).toHaveText(['Item', 'Cost', 'Note']);
  await expect(table.locator('td').first()).toHaveText('Tea');
  await expect(toolbar.getByRole('button', { name: 'Add row' })).toBeHidden();

  // The arrow keys go into the table too.
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(table).toBeHidden();
  await page.keyboard.press('ControlOrMeta+End');
  await expect(table).toBeVisible();

  // A click on a cell puts the cursor there, in the table's Markdown.
  await table.locator('td').nth(1).click();
  await expect(table).toBeHidden();
  await page.keyboard.type('.50');
  await expect(page.locator('.cm-line').nth(3)).toHaveText('| Tea  | 4.50 |      |');
});
