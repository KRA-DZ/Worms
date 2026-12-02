import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

test('a single downloaded HTML opens the styled menu and starts a battle without internet', { tag: '@file' }, async ({ page }, testInfo) => {
  const downloaded = testInfo.outputPath('Worms playtest', 'index.html');
  await mkdir(dirname(downloaded), { recursive: true });
  await copyFile(resolve('dist-offline/index.html'), downloaded);

  const errors: string[] = [];
  const network: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('request', request => {
    if (/^https?:/.test(request.url())) network.push(request.url());
  });
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(downloaded).href);

  await expect(page.getByRole('heading', { name: 'БОЙ ЗА СВАЛКУ' })).toBeVisible();
  await expect(page.locator('#menu')).toHaveCSS('background-image', /linear-gradient/);
  await expect.poll(() => page.locator('.brand img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.locator('#game canvas')).toBeVisible();
  await page.getByLabel('Арена', { exact: true }).selectOption('shipyard');
  await page.getByRole('button', { name: 'Вдвоём на одном экране' }).click();
  await expect(page.locator('#arena-name')).toHaveText('Старая верфь');
  await expect(page.locator('#turn-label')).toHaveText('Ход 1 · Медные');
  await page.getByRole('button', { name: /Огонь/ }).click();
  await expect(page.getByRole('heading', { name: 'Ход команды «Стальные»' })).toBeVisible();
  expect(network).toEqual([]);
  expect(errors).toEqual([]);
});

test('opening the source HTML directly explains how to start the game', { tag: '@file' }, async ({ page }) => {
  await page.goto(pathToFileURL(resolve('index.html')).href);
  await expect(page.getByRole('heading', { name: 'Запусти игру через VS Code' })).toBeVisible();
  await expect(page.getByText('npm run play')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Сборки игры на GitHub' })).toHaveAttribute('href', /github\.com\/KRA-DZ\/Worms\/actions/);
  await expect(page.getByText('Загрузка арены…')).toBeHidden();
});
