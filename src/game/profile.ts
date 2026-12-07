import { CHARACTER_IDS, type CharacterId } from './characters';

export const MISSIONS = [
  {name:'Нанести 250 урона', goal:250, reward:20},
  {name:'Победить в одном бою', goal:1, reward:25},
  {name:'Сбросить врага в воду', goal:1, reward:15},
] as const;

export function dailyMissions(date = new Date()) {
  return {day:date.toLocaleDateString('sv-SE'), progress:[0,0,0], claimed:[false,false,false]};
}

export const CASE_PRICE = 40;
export const DUPLICATE_REFUND = 12;
export const AD_REWARD = 12;
export const FIGHT_REWARD = { win: 30, draw: 16, loss: 10 } as const;

export const RARITIES = [
  { id: 'common', name: 'Обычные', chance: 70, color: '#b7b2a7' },
  { id: 'rare', name: 'Редкие', chance: 25, color: '#86c3ff' },
  { id: 'epic', name: 'Эпические', chance: 5, color: '#e5a6ff' },
] as const;

type Rarity = typeof RARITIES[number]['id'];
export type SkinKind = 'robot' | 'weapon';

export interface Skin {
  id: string;
  name: string;
  kind: SkinKind;
  rarity: Rarity;
  tint: number;
}

export const SKINS: readonly Skin[] = [
  { id: 'rust', name: 'Красный оксид', kind: 'robot', rarity: 'common', tint: 0xff9180 },
  { id: 'tape', name: 'Сигнальная лента', kind: 'weapon', rarity: 'common', tint: 0xe9eb5f },
  { id: 'ice', name: 'Холодная сталь', kind: 'robot', rarity: 'rare', tint: 0x9de7ff },
  { id: 'circuit', name: 'Зелёный контур', kind: 'weapon', rarity: 'rare', tint: 0x78edba },
  { id: 'arc', name: 'Фиолетовая дуга', kind: 'robot', rarity: 'epic', tint: 0xe5a7ff },
  { id: 'furnace', name: 'Доменная печь', kind: 'weapon', rarity: 'epic', tint: 0xff774e },
];

export interface Profile {
  version: 1;
  credits: number;
  name: string;
  matches: number;
  wins: number;
  eliminations: number;
  characters: CharacterId[];
  missions: ReturnType<typeof dailyMissions>;
  muted: boolean;
  owned: string[];
  equipped: Record<SkinKind, string | null>;
}

export const PROFILE_KEY = 'last-bolt.profile.v1';

const defaultProfile = (): Profile => ({
  version: 1, name:"Игрок", matches:0, wins:0, eliminations:0, characters:["B1","D2","E2"], missions:dailyMissions(), credits: 0, muted: false, owned: [], equipped: { robot: null, weapon: null },
});

export function readProfile(storage: Pick<Storage, 'getItem'>): Profile {
  try {
    const saved = JSON.parse(storage.getItem(PROFILE_KEY) ?? 'null') as Partial<Profile> | null;
    if (saved?.version !== 1) return defaultProfile();
    const owned = Array.isArray(saved.owned) ? SKINS.filter(skin => saved.owned?.includes(skin.id)).map(skin => skin.id) : [];
    const equipped = (kind: SkinKind): string | null =>
      SKINS.find(skin => skin.kind === kind && skin.id === saved.equipped?.[kind] && owned.includes(skin.id))?.id ?? null;
    const defaults=defaultProfile();
    const count=(n:unknown)=>typeof n==='number' && Number.isSafeInteger(n) && n>=0 ? n : 0;
    const missions=defaults.missions;
    if (saved.missions?.day===missions.day) {
      missions.progress=MISSIONS.map((m,i)=>Math.min(m.goal,count(saved.missions?.progress?.[i])));
      missions.claimed=MISSIONS.map((_,i)=>saved.missions?.claimed?.[i]===true);
    }
    return {
      version: 1, missions,
      name:typeof saved.name==='string' && saved.name.trim()?saved.name.slice(0,30):defaults.name,
      matches:count(saved.matches), wins:count(saved.wins), eliminations:count(saved.eliminations),
      characters:CHARACTER_IDS.filter(id=>defaults.characters.includes(id)||(Array.isArray(saved.characters) && saved.characters.includes(id))),
      credits: Number.isSafeInteger(saved.credits) ? Math.max(0, saved.credits!) : 0,
      muted: saved.muted === true,
      owned,
      equipped: { robot: equipped('robot'), weapon: equipped('weapon') },
    };
  } catch {
    return defaultProfile();
  }
}

export function openCase(profile: Profile, random = Math.random): { skin: Skin; duplicate: boolean } | null {
  if (profile.credits < CASE_PRICE) return null;
  let roll = random() * 100;
  const rarity = RARITIES.find(item => {
    roll -= item.chance;
    return roll < 0;
  }) ?? RARITIES[2];
  const options = SKINS.filter(skin => skin.rarity === rarity.id);
  const skin = options[Math.min(options.length - 1, Math.floor(random() * options.length))];
  const duplicate = profile.owned.includes(skin.id);
  profile.credits -= CASE_PRICE;
  if (duplicate) profile.credits += DUPLICATE_REFUND;
  else profile.owned.push(skin.id);
  return { skin, duplicate };
}
