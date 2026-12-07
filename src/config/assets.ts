import { CHARACTER_IDS } from '../game/characters';
import { WEAPON_IDS, type Arena, type WeaponId } from '../game/content';

function spriteFile(name: string): string {
  return `sprites/${name}.png`;
}

export const SPRITES = {
  copper: 'robot_copper',
  steel: 'robot_steel',
  ammo: 'crate_ammo',
  repair: 'crate_repair',
  case: 'crate_case',
  parachute: 'parachute',
  mineIdle: 'mine_idle',
  mineArmed: 'mine_armed',
  turn: 'turn_marker',
  target: 'target_marker',
  terrain: 'terrain_grain',
} as const;

const weaponArtwork: Partial<Record<WeaponId, string>> = {
  homing: 'bolt', boomerang: 'prism', flame: 'toaster', rope: 'mine', teleport: 'magnet',
  jetpack: 'hammer',
  prod: 'magnet', bat: 'hammer', drill: 'bolt',
  prism: 'chameleon',
  frost: 'snow_globe',
  bolt: 'squid',
  scarab: 'tomato',
  cluster: 'gramophone',
  hammer: 'donkey',
};

export const weaponSprite = (weapon: WeaponId): string => 'weapon_' + (weaponArtwork[weapon] ?? weapon);
const ranged = WEAPON_IDS.filter(id => id !== 'prod' && id !== 'bat' && id !== 'drill' && id !== 'jetpack' && id !== 'rope' && id !== 'teleport');
export const projectileSprite = (weapon: WeaponId): string => 'projectile_' + (weaponArtwork[weapon] ?? weapon);
const blastArtwork: Partial<Record<WeaponId,string>> = {homing:'bolt', boomerang:'prism', flame:'toaster'};
export const blastSprite = (weapon: WeaponId): string => 'blast_' + (blastArtwork[weapon] ?? weapon);
export const arenaBackdrop = (arena: Arena): string => 'background_' + (arena.landscape ?? arena.background);

const spriteKeys = [
  ...Object.values(SPRITES),
  'background_islands', 'background_citadel',
  ...WEAPON_IDS.map(weaponSprite),
  ...ranged.map(projectileSprite),
];

export const IMAGE_FILES: Record<string, string> = Object.fromEntries([
  ...spriteKeys.map(key => [key, spriteFile(key)] as const),
  ...CHARACTER_IDS.map(id => [id, `characters/${id}.png`] as const),
  ['background_yard', 'yard.webp'],
  ['background_shipyard', 'shipyard.webp'],
]);

export const BLAST_FRAMES = [...new Set(ranged.map(blastSprite))].map(key => {
  return { key, file: spriteFile(key), frameWidth: 64, frameHeight: 64 };
});
