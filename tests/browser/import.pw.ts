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

// The import worker runs under the production CSP header too.
test.afterEach(async ({ page }) => {
  expect(await cspViolations(page)).toEqual([]);
});

test('imports text files from the file picker, skipping binary ones', async ({ page }) => {
  await createVault(page);
  await page.getByRole('button', { name: /^Personal/ }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import files…' }).click();
  await (await chooser).setFiles([
    { name: 'deploy.sh', mimeType: 'text/x-sh', buffer: Buffer.from('#!/bin/sh\r\necho deployed\r\n') },
    { name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00]) },
  ]);

  await expect(page.locator('aside').getByText('deploy.sh')).toBeVisible();
  await expect(page.locator('.cm-content')).toContainText('echo deployed');
  await expect(page.getByRole('alert')).toContainText('logo.png: not a text file');
});

test('imports a file dropped on the editor as a new note', async ({ page }) => {
  await createVault(page);
  await page.getByRole('button', { name: 'New tab' }).click();
  await expect(page.locator('.cm-content')).toBeFocused();
  await page.keyboard.type('scratch');

  await page.locator('.cm-content').evaluate((editor) => {
    const data = new DataTransfer();
    data.items.add(new File(['dropped text'], 'dropped.md', { type: 'text/markdown' }));
    for (const type of ['dragenter', 'dragover', 'drop']) {
      editor.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
    }
  });

  await expect(page.locator('aside').getByText('dropped.md')).toBeVisible();
  await expect(page.locator('.cm-content')).toHaveText('dropped text');
  await page.locator('aside').getByText('scratch').click();
  await expect(page.locator('.cm-content')).toHaveText('scratch');
});
