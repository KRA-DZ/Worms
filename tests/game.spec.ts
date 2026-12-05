import { test, expect, type Locator } from '@playwright/test';

test('local match starts, changes weapons, fires and hands over control', async ({ page }) => {
  const errors: string[] = [];
  const press = (button: Locator) => test.info().project.name === 'touch' ? button.tap() : button.click();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'БОЙ ЗА СВАЛКУ' })).toBeVisible();
  await press(page.getByRole('button', { name: 'Вдвоём на одном экране' }));
  await expect(page.locator('#turn-label')).toHaveText('Ход 1 · Медные');
  await press(page.getByRole('button', { name: /Шлакобомба/ }));
  await expect(page.getByRole('button', { name: /Шлакобомба/ })).toHaveAttribute('aria-pressed', 'true');
  await press(page.getByRole('button', { name: /Огонь/ }));
  await expect(page.getByRole('heading', { name: 'Ход команды «Стальные»' })).toBeVisible();
  await page.reload();
  await press(page.getByRole('button', { name: 'Продолжить бой' }));
  await expect(page.getByRole('heading', { name: 'Ход команды «Стальные»' })).toBeVisible();
  await press(page.getByRole('button', { name: 'Начать ход' }));
  await expect(page.locator('#turn-label')).toHaveText('Ход 2 · Стальные');
  await expect(page.getByRole('button', { name: /Огонь/ })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(errors).toEqual([]);
});

test('shipyard and AI difficulty survive reload and an abandoned replacement prompt', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'БОЙ ЗА СВАЛКУ' })).toBeVisible();
  await page.getByLabel('Арена', { exact: true }).selectOption({ label: 'Старая верфь' });
  await expect(page.locator('#arena-name')).toHaveText('Старая верфь');
  await page.getByLabel('Сложность ИИ').selectOption({ label: 'Сложная' });
  await page.getByRole('button', { name: 'Играть против ИИ' }).click();
  const aim = page.getByRole('slider', { name: 'Угол выстрела' });
  await aim.evaluate((slider: HTMLInputElement) => {
    slider.value = '59';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(page.locator('#angle-value')).toHaveText('59°');
  await page.reload();
  await page.getByRole('button', { name: 'Продолжить бой' }).click();
  await expect(page.locator('#arena-name')).toHaveText('Старая верфь');
  await expect(page.locator('#match-mode')).toHaveText('ИИ · сложная');
  await expect(page.locator('#angle-value')).toHaveText('59°');

  await page.getByRole('button', { name: 'Пауза' }).click();
  await page.getByRole('button', { name: 'Сохранить и выйти' }).click();
  await page.getByRole('button', { name: 'Вдвоём на одном экране' }).click();
  await expect(page.getByRole('heading', { name: 'Начать новый бой?' })).toBeVisible();
  await page.getByRole('button', { name: 'Отмена' }).click();
  await expect(page.getByRole('button', { name: 'Продолжить бой' })).toBeVisible();
});

test('the battle HUD shows weapon damage, tracks a hit and announces supply drops', async ({ page }) => {
  if (test.info().project.name === 'desktop') await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('./');
  await page.getByRole('button', { name: 'Вдвоём на одном экране' }).click();
  await expect(page.getByRole('timer', { name: 'Время хода' })).toHaveText(/^2[0-8]$/);
  await expect(page.locator('#steel-hp')).toHaveText('400');
  await expect(page.locator('#supply-caption')).toHaveText('Аирдроп · ход 3');
  const controlsBottom = await page.locator('#battle-controls').evaluate(element => element.getBoundingClientRect().bottom + scrollY);
  expect(controlsBottom).toBeLessThanOrEqual(page.viewportSize()!.height);
  await page.getByRole('button', { name: 'Реактивный рывок' }).click();
  await expect(page.locator('#fuel')).toHaveText('68%');

  await page.getByRole('button', { name: /Авиаудар/ }).click();
  await expect(page.locator('#weapon-damage')).toHaveText('Урон до 72');
  await expect(page.getByRole('slider', { name: 'Угол выстрела' })).toBeDisabled();
  await page.getByRole('slider', { name: 'Цель авиаудара' }).evaluate((slider: HTMLInputElement) => {
    slider.value = '86';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.getByRole('button', { name: /Огонь/ }).click();
  await expect(page.getByRole('heading', { name: 'Ход команды «Стальные»' })).toBeVisible();
  await expect.poll(async () => Number(await page.locator('#steel-hp').textContent())).toBeLessThan(400);
  await page.getByRole('button', { name: 'Начать ход' }).click();
  await page.getByRole('button', { name: /Огонь/ }).click();
  await expect(page.getByRole('heading', { name: 'Ход команды «Медные»' })).toBeVisible();
  await expect(page.locator('#supply-caption')).toHaveText('Аирдроп · 1 на арене');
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
  await page.getByRole('button', { name: /Огонь/ }).click();
  await expect(page.locator('#turn-label')).toHaveText('Ход ИИ');
  await expect(page.locator('#turn-label')).toHaveText('Ход 3 · Медные', { timeout: 12_000 });
});

test('case rewards and equipped cosmetics persist after reload', async ({ page }) => {
  await page.addInitScript(() => {
    const key = 'last-bolt.profile.v1';
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify({
        version: 1, credits: 40, muted: true, owned: [], equipped: { robot: null, weapon: null },
      }));
    }
    Math.random = () => 0.04;
  });
  await page.goto('./');
  await page.getByRole('button', { name: /Открыть коллекцию/ }).click();
  await expect(page.getByLabel('Шансы выпадения')).toContainText('70%');
  await page.getByRole('button', { name: /Открыть · 40/ }).click();
  await expect(page.getByText('Новый скин: Красный оксид')).toBeVisible();
  await page.getByRole('button', { name: 'Надеть' }).click();
  await page.reload();
  await page.getByRole('button', { name: /Открыть коллекцию/ }).click();
  await expect(page.getByRole('button', { name: 'Снять' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /Открыть · 40/ })).toBeDisabled();
});

test('the expanded arsenal exposes new controls, icons and keyboard shortcuts', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('./');
  await page.getByRole('button', { name: 'Вдвоём на одном экране' }).click();
  await expect(page.locator('#weapons button canvas')).toHaveCount(12);
  await page.getByRole('button', { name: /Криосфера/ }).click();
  await expect(page.locator('#slag-fuse')).toBeVisible();
  await expect(page.locator('#slag-fuse')).toHaveValue('2');
  await page.getByRole('button', { name: /Скарабей/ }).click();
  await expect(page.getByRole('slider', { name: 'Угол выстрела' })).toBeDisabled();
  await page.keyboard.press('z');
  await expect(page.getByRole('button', { name: /Призма/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('slider', { name: 'Угол выстрела' })).toHaveAttribute('min', '0');
  await page.keyboard.press('x');
  await expect(page.getByRole('slider', { name: 'Цель обелиска' })).toBeEnabled();
  await page.getByRole('button', { name: /Огонь/ }).click();
  await expect(page.getByRole('button', { name: /Обелиск/ })).toContainText('0 зар.');
  await expect(page.getByRole('heading', { name: 'Ход команды «Стальные»' })).toBeVisible();
  expect(errors).toEqual([]);
});
