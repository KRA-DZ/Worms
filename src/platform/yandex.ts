interface YandexSdk {
  features?: {
    LoadingAPI?: { ready(): void };
    GameplayAPI?: { start(): void; stop(): void };
  };
  adv?: {
    showRewardedVideo(options: { callbacks: {
      onRewarded: () => void;
      onClose: () => void;
      onError: () => void;
    }}): void;
  };
  on?(event: 'game_api_pause' | 'game_api_resume', callback: () => void): void;
}

declare global {
  interface Window {
    YaGames?: { init(): Promise<YandexSdk> };
  }
}

export async function connectYandex(): Promise<YandexSdk | null> {
  try {
    if (!window.YaGames && import.meta.env.MODE === 'yandex') {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.async = true;
        script.src = '/sdk.js';
        script.onload = () => resolve();
        script.onerror = reject;
        document.head.append(script);
      });
    }
    return await window.YaGames?.init() ?? null;
  } catch {
    return null;
  }
}

export function watchAd(sdk: YandexSdk, grant: () => void): Promise<boolean> {
  if (!sdk.adv) return Promise.resolve(false);
  return new Promise(resolve => {
    let rewarded = false;
    let closed = false;
    const finish = () => {
      closed = true;
      resolve(rewarded);
    };
    try {
      sdk.adv!.showRewardedVideo({
        callbacks: {
          onRewarded: () => {
            if (rewarded || closed) return;
            rewarded = true;
            grant();
          },
          onClose: finish,
          onError: finish,
        },
      });
    } catch {
      finish();
    }
  });
}
