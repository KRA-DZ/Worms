import { test as base, expect, type Page, type Locator } from '@playwright/test';

const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await use(page);
    expect(errors).toEqual([]);
  },
});

const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('last-bolt.match.v1')!));
async function choose(page: Page, name: string) {
  await page.locator('#inventory-toggle').click();
  await page.getByRole('button', { name, exact: true }).click();
  await expect(page.locator('#inventory-toggle')).toHaveAttribute('aria-expanded', 'false');
}
async function fire(page: Page) {
  await page.keyboard.down('Space');
  await page.waitForTimeout(300);
  await page.keyboard.up('Space');
}

test('local match starts, changes weapons, fires and hands over control', async ({ page }) => {
  const press = (button: Locator) => test.info().project.name === 'touch' ? button.tap() : button.click();
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'БОЙ ЗА СВАЛКУ' })).toBeVisible();
  await press(page.getByRole('button', { name: 'Вдвоём на одном экране' }));
  await expect(page.locator('#turn-label')).toHaveText('Ход 1 · Медные');
  await choose(page, 'Шлакобомба');
  await expect(page.locator('#inventory-toggle')).toHaveAttribute('title', 'Шлакобомба');
  await fire(page);
  await expect(page.getByRole('heading', { name: 'Ход команды «Стальные»' })).toBeVisible();
  await page.reload();
  await press(page.getByRole('button', { name: 'Продолжить бой' }));
  await expect(page.getByRole('heading', { name: 'Ход команды «Стальные»' })).toBeVisible();
  await press(page.getByRole('button', { name: 'Начать ход' }));
  await expect(page.locator('#turn-label')).toHaveText('Ход 2 · Стальные');
  await expect(page.locator('#inventory-toggle')).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('dry-dock and AI difficulty survive reload and an abandoned replacement prompt', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'БОЙ ЗА СВАЛКУ' })).toBeVisible();
  await page.locator('#match-settings summary').click();
  await page.getByLabel('Арена', { exact: true }).selectOption({ label: 'Сухой док' });
  await expect(page.locator('#arena-name')).toHaveText('Сухой док');
  await page.getByLabel('Сложность ИИ').selectOption({ label: 'Сложная' });
  await page.getByRole('button', { name: 'Играть против ИИ' }).click();
  await page.keyboard.press('r');
  await expect.poll(async () => (await saved(page)).aim.angle).toBe(36);
  await page.reload();
  await page.getByRole('button', { name: 'Продолжить бой' }).click();
  await expect(page.locator('#arena-name')).toHaveText('Сухой док');
  await expect(page.locator('#match-mode')).toHaveText('ИИ · сложная');
  await expect.poll(async () => (await saved(page)).aim.angle).toBe(36);

  await page.getByRole('button', { name: 'Пауза' }).click();
  await page.getByRole('button', { name: 'Сохранить и выйти' }).click();
  await page.getByRole('button', { name: 'Вдвоём на одном экране' }).click();
  await expect(page.getByRole('heading', { name: 'Начать новый бой?' })).toBeVisible();
  await page.getByRole('button', { name: 'Отмена' }).click();
  await expect(page.getByRole('button', { name: 'Продолжить бой' })).toBeVisible();
});

test('the fullscreen battle supports an air strike, team health and supply drops', async ({ page }) => {
  if (test.info().project.name === 'desktop') await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('./');
  await page.getByRole('button', { name: 'Вдвоём на одном экране' }).click();
  await expect(page.getByRole('timer', { name: 'Время хода' })).toHaveText(/^4[0-5]$/);
  await expect(page.locator('#steel-hp')).toHaveText('400');
  const supply = page.locator('#supply-caption');
  await expect(supply).toHaveText(/^Аирдроп · ход [34]$/);
  const dropTurn = Number((await supply.textContent())?.at(-1));
  const viewport = await page.evaluate(() => [window.innerWidth, window.innerHeight]);
  const canvas = page.locator('#game canvas');
  const box = await canvas.boundingBox();
  expect([box?.x,box?.y,box?.width,box?.height]).toEqual([0,0,...viewport]);
  await choose(page, 'Авиаудар');
  await canvas.click({ position: { x: viewport[0]*.5,y: viewport[1]*.4 } });
  await expect(page.getByRole('heading', { name: 'Ход команды «Стальные»' })).toBeVisible();
  await expect.poll(async () => (await saved(page)).ammo[0].air).toBe(0);
  await page.getByRole('button', { name: 'Начать ход' }).click();
  await fire(page);
  await expect(page.getByRole('heading', { name: 'Ход команды «Медные»' })).toBeVisible();
  if (dropTurn === 4) {
    await page.getByRole('button', { name: 'Начать ход' }).click();
    await fire(page);
    await expect(page.getByRole('heading', { name: 'Ход команды «Стальные»' })).toBeVisible();
  }
  await expect(supply).toHaveText('Аирдроп · 1 на арене');
});

test('a credited rewarded video updates the saved balance through the SDK', async ({ page }) => {
  await page.addInitScript(() => {
    window.YaGames = {
      async init() {
        return {
          features: { LoadingAPI: { ready: () => document.body.dataset.sdkReady = '1' } },
          adv: { showRewardedVideo({ callbacks }) {
            callbacks.onRewarded();
            callbacks.onRewarded();
            callbacks.onClose();
          } },
        };
      },
    };
  });
  await page.goto('./');
  await expect(page.locator('body')).toHaveAttribute('data-sdk-ready', '1');
  await page.getByRole('button', { name: /Открыть коллекцию/ }).click();
  await page.getByRole('button', { name: /Смотреть рекламу/ }).click();
  await expect(page.getByRole('status')).toContainText('Награда за просмотр: +12');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Открыть коллекцию, баланс 12' })).toBeVisible();
});

test('AI responds and play can be paused and resumed', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Играть против ИИ' }).click();
  await page.getByRole('button', { name: 'Пауза' }).click();
  await expect(page.getByRole('heading', { name: 'Пауза' })).toBeVisible();
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await fire(page);
  await expect(page.locator('#turn-label')).toHaveText('Ход ИИ');
  await expect(page.locator('#turn-label')).toHaveText('Ход 3 · Медные', { timeout: 18_000 });
});

test('case rewards and equipped cosmetics persist after reload', async ({ page }) => {
  await page.addInitScript(() => {
    const key = 'last-bolt.profile.v1';
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify({
        version: 1, credits: 40, muted: true, owned: [], equipped: { robot: null, weapon: null },
      }));
    }
  });
  await page.goto('./');
  await expect(page.locator('#play-ai')).toBeVisible();
  await page.getByRole('button', { name: /Открыть коллекцию/ }).click();
  await expect(page.getByLabel('Шансы выпадения')).toContainText('70%');
  await page.getByRole('button', { name: /Открыть · 40/ }).click();
  const reward = page.locator('.case-message');
  await expect(reward).toContainText('Новый скин:');
  const skin = (await reward.innerText()).replace('Новый скин: ', '');
  await page.getByRole('button', { name: 'Надеть' }).click();
  await page.reload();
  await page.getByRole('button', { name: /Открыть коллекцию/ }).click();
  await expect(page.locator('.skin').filter({hasText:skin}).getByRole('button', { name: 'Снять' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /Открыть · 40/ })).toBeDisabled();
});

test('the expanded arsenal exposes new controls, icons and keyboard shortcuts', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Вдвоём на одном экране' }).click();
  await expect(page.locator('#weapons button img')).toHaveCount(21);
  for (const [name, id] of [
    ['Самонаводящаяся ракета', 'homing'], ['Бумеранг', 'boomerang'], ['Огнемёт', 'flame'],
    ['Верёвка-кошка', 'rope'], ['Телепорт', 'teleport'], ['Реактивный ранец', 'jetpack'],
    ['Тык', 'prod'], ['Бита', 'bat'], ['Бур', 'drill'],
  ]) {
    const icon = page.locator(`#weapons button[aria-label="${name}"] img`);
    await expect(icon).toHaveAttribute('src', `./assets/sprites/weapon_${id}.png`);
    expect(await icon.evaluate(async (image: HTMLImageElement) => {
      await image.decode();
      return image.naturalWidth;
    })).toBeGreaterThan(0);
  }

  await choose(page, 'Криосфера');
  await expect(page.locator('#slag-fuse')).toHaveValue('2');
  await choose(page, 'Скарабей');
  await expect(page.locator('#slag-fuse')).toBeHidden();
  await page.keyboard.press('z');
  await expect(page.locator('#inventory-toggle')).toHaveAttribute('title', 'Призма');
  await page.keyboard.press('x');
  await expect(page.locator('#inventory-toggle')).toHaveAttribute('title', 'Обелиск');
  await fire(page);
  await expect.poll(async () => (await saved(page)).ammo[0].stamp).toBe(0);
  await expect(page.getByRole('heading', { name: 'Ход команды «Стальные»' })).toBeVisible();
});

test('dragging inspects the map without firing; right click opens inventory and release fires', async ({ page }) => {
  await page.goto('./');
  await page.locator('#play-local').click();
  const view = page.viewportSize()!;
  const x = view.width * .66, y = view.height * .45;
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -180);
  await page.mouse.down();
  await page.mouse.move(x - 100, y + 20, { steps: 6 });
  await page.mouse.up();
  await page.mouse.click(x, y, { button: 'right' });
  await expect(page.locator('#inventory-toggle')).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'Криосфера', exact: true }).click();
  await expect(page.locator('#inventory-toggle')).toHaveAttribute('aria-expanded', 'false');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(600);
  expect((await saved(page)).phase).toBe('aim');
  await page.mouse.up();
  await expect.poll(async () => (await saved(page)).ammo[0].frost).toBe(0);
  expect((await saved(page)).aim.power).toBeGreaterThan(40);
});

test('inventory freezes a custom clock and tactile tools expose their category and retreat', async ({page}) => {
  await page.goto('./');
  await page.locator('#match-settings summary').click();
  await page.locator('#turn-duration').selectOption('60');
  await page.locator('#play-local').click();
  await page.keyboard.press('Tab');
  await expect(page.locator('#inventory')).toBeVisible();
  await page.keyboard.press('i');
  await expect(page.locator('#inventory')).toBeHidden();
  await page.locator('#inventory-toggle').click();
  const clock=page.locator('#turn-clock');
  const stopped=await clock.textContent();
  await expect(page.getByRole('heading',{name:'Ближний бой'})).toBeVisible();
  const prod=page.getByRole('button',{name:'Тык',exact:true});
  await prod.focus();
  await expect(page.locator('#inventory-hint')).toContainText('без урона');
  await page.waitForTimeout(1200);
  await expect(clock).toHaveText(stopped!);
  await prod.click();
  await fire(page);
  await expect(page.locator('#retreat-clock')).toContainText('Отступление');
  await page.keyboard.press('Enter');
  await expect.poll(async()=> (await saved(page)).fuel).toBe(170);
  await expect(page.locator('#inventory-toggle')).toBeDisabled();
});

test('jetpack flies with WASD, cancels with Space and keeps the attack', async ({ page }) => {
  await page.goto('./');
  await page.locator('#play-local').click();
  await expect(page.locator('#match-clock')).toContainText('5:00');
  const before = await saved(page);
  await choose(page, 'Реактивный ранец');
  await page.keyboard.press('Space');
  await expect.poll(async () => (await saved(page)).jetpackFuel).toBeGreaterThan(0);
  await page.keyboard.down('KeyW');
  await expect.poll(async () => (await saved(page)).robots[before.activeId].y).toBeLessThan(before.robots[before.activeId].y - 24);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('Space');
  await expect.poll(async () => (await saved(page)).jetpackFuel).toBe(0);
  expect((await saved(page)).ammo.map((ammo: { jetpack: number }) => ammo.jetpack)).toEqual([1, 1]);
  await expect(page.locator('#inventory-toggle')).toBeEnabled();
  await fire(page);
  await expect.poll(async () => (await saved(page)).phase).not.toBe('aim');
});

test('hub persists a player name, one quest payout and a case unlock',async ({page})=>{
  await page.addInitScript(()=>{
    if (localStorage.getItem('last-bolt.profile.v1')) return;
    localStorage.setItem('last-bolt.profile.v1',JSON.stringify({version:1,credits:20,
      missions:{day:new Date().toLocaleDateString('sv-SE'),progress:[250,0,0],claimed:[false,false,false]}}));
  });
  await page.goto('./');
  await page.locator('#collection-button').click();
  await page.locator('[data-action="profile"]').click();
  await page.locator('#player-name').fill('Лис');
  await page.locator('#player-name').press('Tab');
  await page.locator('#dialog-close').click();
  await page.locator('#collection-button').click();
  await page.locator('[data-action="quests"]').click();
  const claim=page.locator('[data-claim="0"]');
  await claim.click();
  await expect(claim).toBeDisabled();
  await page.locator('#dialog-close').click();
  await page.locator('#collection-button').click();
  await page.locator('[data-action="cases"]').click();
  await page.locator('#buy-character').click();
  await expect(page.getByRole('status')).toContainText('Новый боец');
  await page.reload();
  await expect(page.locator('#credits')).toHaveText('0');
  await page.locator('#collection-button').click();
  await page.locator('[data-action="profile"]').click();
  await expect(page.locator('#player-name')).toHaveValue('Лис');
  await page.locator('#dialog-close').click();
  await page.locator('#collection-button').click();
  await page.locator('[data-action="items"]').click();
  await expect(page.locator('.showcase').first().locator('article:not(.locked)')).toHaveCount(4);
});

test('all weapon art decodes, HUD stays clear and a restored victory pays once before rematch', async ({page}) => {
  await page.goto('./');
  await page.locator('#collection-button').click();
  await page.locator('[data-action="items"]').click();
  const sources = await page.locator('.showcase').last().locator('img').evaluateAll(async images =>
    Promise.all((images as HTMLImageElement[]).map(async image => {
      await image.decode();
      return image.src;
    })));
  expect(new Set(sources).size).toBe(21);
  await page.locator('.back-collection').click();
  await page.locator('#dialog-close').click();
  await page.locator('#play-ai').click();
  await expect(page.locator('#score')).toBeVisible();
  expect(await page.evaluate(() => {
    const score = document.querySelector('#score')!.getBoundingClientRect();
    return [...document.querySelectorAll('#pad, #inventory-toggle, #pad-toggle')].every(element => {
      const box = element.getBoundingClientRect();
      return box.right <= score.left || box.left >= score.right || box.bottom <= score.top || box.top >= score.bottom;
    });
  })).toBe(true);
  await page.locator('#pause-button').click();
  await page.locator('[data-action="home"]').click();
  await page.evaluate(() => {
    const key = 'last-bolt.match.v1';
    const match = JSON.parse(localStorage.getItem(key)!);
    match.teamStyles = ['D2', 'B1'];
    match.robots[0].damageDealt = 100;
    for (const robot of match.robots) if (robot.team === 1) robot.hp = 0;
    Object.assign(match.robots.at(-1), {playerDamage:100, playerElimination:true});
    match.phase = 'settling';
    localStorage.setItem(key, JSON.stringify(match));
  });
  await page.reload();
  await page.locator('#resume-match').click();
  await expect(page.locator('.podium .champions')).toContainText('Медные');
  await expect(page.locator('.awards')).toContainText('100 урона');
  await page.locator('[data-action="rematch"]').click();
  await expect(page.locator('#inventory-toggle')).toBeEnabled();
  expect((await saved(page)).teamStyles).toEqual(['D2','B1']);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('last-bolt.profile.v1')!)))
    .toMatchObject({matches:1, wins:1, credits:30, eliminations:1, missions:{progress:[100,1,0]}});
});

test('jetpack responds to the on-screen pad and a direct shot commits on key down', async ({page}) => {
  await page.goto('./');
  await page.locator('#play-ai').click();
  if (await page.locator('#pad').isHidden()) await page.locator('#pad-toggle').click();
  const before = await saved(page);
  await choose(page, 'Реактивный ранец');
  await page.keyboard.press('Space');
  const up = page.getByRole('button', {name:'Лететь вверх'});
  await up.hover();
  await page.mouse.down();
  await expect.poll(async () => (await saved(page)).robots[0].y).toBeLessThan(before.robots[0].y - 10);
  await page.mouse.up();
  await page.getByRole('button', {name:'Сбросить ранец'}).click();
  await expect(page.locator('#inventory-toggle')).toBeEnabled();
  await page.locator('#game').focus();
  await page.keyboard.down('Space');
  await expect.poll(async () => (await saved(page)).phase).not.toBe('aim');
  await page.keyboard.up('Space');
});
