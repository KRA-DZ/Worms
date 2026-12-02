declare global {
  interface Window {
    lastBoltAssets?: Readonly<Record<string, string>>;
  }
}

export function assetUrl(filename: string): string {
  return window.lastBoltAssets?.[filename] ?? `${import.meta.env.BASE_URL}assets/${filename}`;
}
