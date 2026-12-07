import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '@playwright/test';

test('Go Live can open the ready game from files in the repository checkout', async ({ page }, testInfo) => {
  const mount = testInfo.project.name === 'desktop' ? '' : '/Worms';
  if (!mount) await page.setViewportSize({ width: 1366, height: 768 });
  // Live Server inserts its reload script at the first literal closing body tag.
  const [entry, game] = (await Promise.all([
    readFile('index.html', 'utf8'),
    readFile('playtest/index.html', 'utf8'),
  ])).map(html => html.replace(/<\/body>/i, '<script>document.documentElement.dataset.liveReload = "on";</script></body>'));
  const htmlFiles = new Map([
    [mount + '/', entry],
    [mount + '/index.html', entry],
    [mount + '/playtest/index.html', game],
  ]);
  const server = createServer((request, response) => {
    const file = htmlFiles.get(new URL(request.url ?? '/', 'http://localhost').pathname);
    if (!file) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    }).end(file);
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  try {
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const errors: string[] = [];
    const sourceRequests: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if (/\/(?:src|node_modules)\//.test(new URL(request.url()).pathname)) sourceRequests.push(request.url());
    });
    await page.goto(origin + mount + '/index.html');
    await expect(page).toHaveURL(origin + mount + '/playtest/index.html');
    await expect(page.locator('html')).toHaveAttribute('data-live-reload', 'on');
    await expect(page.getByRole('heading', { name: 'БОЙ ЗА СВАЛКУ' })).toBeVisible();
    await expect(page.locator('#menu')).toHaveCSS('background-image', /linear-gradient/);
    await page.locator('#hub-battle').click();
    const teams = page.locator('.team-style');
    await teams.first().getByRole('button', { name: /следующий/ }).click();
    await expect(teams.first()).toContainText('D2 — Рыцарь в кастрюле');
    const portraits = await teams.locator('img').evaluateAll(async elements => Promise.all(elements.map(async element => {
      const portrait = element as HTMLImageElement;
      await portrait.decode();
      return [portrait.naturalWidth, portrait.naturalHeight];
    })));
    expect(portraits).toEqual([[128, 128], [128, 128]]);
    const arena = testInfo.project.name === 'desktop'
      ? { id: 'moss-citadel', name: 'Мшистая цитадель' }
      : { id: 'sky-islands', name: 'Небесные острова' };
    await page.locator('#match-settings summary').click();
    await page.getByLabel('Арена', { exact: true }).selectOption(arena.id);
    await page.getByRole('button', { name: 'Играть против ИИ' }).click();
    await expect(page.locator('#arena-name')).toHaveText(arena.name);
    await expect(page.getByRole('timer', { name: 'Время хода' })).toHaveText(/^4[0-5]$/);
    const sprites = await page.locator('#weapons button img').evaluateAll(icons =>
      icons.map(icon => {
        const image = icon as HTMLImageElement;
        return image.naturalWidth >= 64 && image.naturalHeight >= 32 && image.src.startsWith('data:image/png;');
      }));
    expect(sprites).toEqual(Array(21).fill(true));
    const fits = await page.locator('#game canvas').evaluate(canvas => {
      const field = canvas.parentElement!.getBoundingClientRect();
      const bounds = canvas.getBoundingClientRect();
      return bounds.left >= field.left - 1 && bounds.right <= field.right + 1;
    });
    expect(fits).toBe(true);
    expect(sourceRequests).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
