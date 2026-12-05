export const CHARACTERS = {
  B1: { name: 'Волшебник', hand: [102, 91] },
  D2: { name: 'Рыцарь в кастрюле', hand: [111, 92] },
  D3: { name: 'Утка в каске', hand: [108, 87] },
  E2: { name: 'Паровой робот', hand: [111, 90] },
  E3: { name: 'Ящер-пират', hand: [107, 86] },
  F1: { name: 'Тыквоголовый', hand: [107, 91] },
  F3: { name: 'Зомби', hand: [105, 88] },
} as const;

export type CharacterId = keyof typeof CHARACTERS;
export type TeamStyles = readonly [CharacterId, CharacterId];
export const CHARACTER_IDS = Object.keys(CHARACTERS) as CharacterId[];
export const DEFAULT_STYLES: TeamStyles = ['B1', 'E2'];

export function restoreStyles(value: unknown): TeamStyles {
  if (Array.isArray(value) && value.length === 2 && value[0] !== value[1] &&
      value.every(id => CHARACTER_IDS.includes(id))) return [value[0], value[1]];
  return DEFAULT_STYLES;
}
