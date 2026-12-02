import { expect, it } from 'vitest';
import { CASE_PRICE, DUPLICATE_REFUND, openCase, readProfile } from '../src/game/profile';
import { watchAd, type connectYandex } from '../src/platform/yandex';

it('charges a case once, restores a refund for duplicates and preserves equipment', () => {
  const profile = readProfile({ getItem: () => null });
  expect(openCase(profile, () => 0)).toBeNull();
  profile.credits = CASE_PRICE * 2;
  const first = openCase(profile, () => 0)!;
  expect(first.duplicate).toBe(false);
  expect(profile.credits).toBe(CASE_PRICE);
  profile.equipped.robot = first.skin.id;
  expect(openCase(profile, () => 0)?.duplicate).toBe(true);
  expect(profile.credits).toBe(DUPLICATE_REFUND);
  expect(readProfile({ getItem: () => JSON.stringify(profile) })).toEqual(profile);
});

it('grants a reward only once and only after a credited ad callback', async () => {
  type Sdk = NonNullable<Awaited<ReturnType<typeof connectYandex>>>;
  let grants = 0;
  const sdk: Sdk = { adv: {
    showRewardedVideo({ callbacks }) {
      callbacks.onRewarded();
      callbacks.onRewarded();
      callbacks.onClose();
    },
  } };
  expect(await watchAd(sdk, () => grants++)).toBe(true);
  expect(grants).toBe(1);
  expect(await watchAd({ adv: { showRewardedVideo: ({ callbacks }) => callbacks.onError() } }, () => grants++)).toBe(false);
  expect(grants).toBe(1);
});
