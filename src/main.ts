import { tacticalArena } from './game/tactical-arena';
import { CHARACTERS, CHARACTER_IDS, DEFAULT_STYLES, type CharacterId } from './game/characters';
import Phaser from 'phaser';
import { Battle, BOOST_COST, MAX_TURNS, type Mode } from './game/battle';
import { MATCH_KEY, MatchSlot } from './game/battle-save';
import { acceptsFuse, arenaWithSquads, robotNicknames, targetsFromAbove, AI_DIFFICULTIES, ARENAS, TEAMS, WEAPONS, WEAPON_IDS, type Arena, type Difficulty, type Direction, type WeaponId } from './game/content';
import { arenaBackdrop, IMAGE_FILES, SPRITES, weaponSprite } from './config/assets';
import { Field } from './game/field';
import {
  AD_REWARD, CASE_PRICE, DUPLICATE_REFUND, FIGHT_REWARD, PROFILE_KEY, RARITIES, SKINS,
  dailyMissions, MISSIONS, openCase, readProfile,
} from './game/profile';
import { Sound } from './game/audio';
import { connectYandex, watchAd } from './platform/yandex';
import { assetUrl } from './platform/assets';
import './style.css';

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

const copperArt = assetUrl(IMAGE_FILES[SPRITES.copper]);
byId<HTMLLinkElement>('game-icon').href = copperArt;

const menu = byId('menu');
const title = byId('dialog-title');
const dialog = byId<HTMLDialogElement>('dialog');
const dialogContents = byId('dialog-content');
const dialogClose = byId<HTMLButtonElement>('dialog-close');
const turnCaption = byId('turn-caption');
const controls = byId('battle-controls');
const squadSelect = byId<HTMLSelectElement>('squad-select');
const arenaSelect = byId<HTMLSelectElement>('arena-select');
const difficultySelect = byId<HTMLSelectElement>('difficulty-select');
const resumeButton = byId<HTMLButtonElement>('resume-match');
const boost = byId<HTMLButtonElement>('boost');
const supplyCaption = byId('supply-caption');
const matchClock = byId('match-clock');
const flightKeys = new Set<string>();
const walkKeys = new Set<string>();

const profile = readProfile({ getItem: key => localStorage.getItem(key) });
const skinOverride=byId<HTMLInputElement>("all-skins");
const styleRenders: (()=>void)[]=[];
const selectedStyles: [CharacterId, CharacterId] = [...DEFAULT_STYLES];
TEAMS.forEach((team, index) => {
  const panel = document.createElement('section');
  panel.className = 'team-style';
  panel.style.setProperty('--team', team.color);
  const title = `Команда ${index + 1} · ${team.name}`;
  panel.setAttribute('aria-label', title);
  panel.innerHTML = `<strong>${title}</strong><div><button type="button" aria-label="${title}, предыдущий стиль">‹</button>
    <img alt="" width="96" height="96"><button type="button" aria-label="${title}, следующий стиль">›</button></div>
    <span aria-live="polite"></span>`;
  const render = () => {
    const id = selectedStyles[index];
    panel.querySelector('img')!.src = assetUrl(IMAGE_FILES[id]);
    panel.querySelector('span')!.textContent = `${id} — ${CHARACTERS[id].name}`;
  };
  panel.querySelectorAll('button').forEach((button, direction) => button.onclick = () => {
    const choices = CHARACTER_IDS.filter(id => id !== selectedStyles[1-index] && (skinOverride.checked || profile.characters.includes(id)));
    const next = choices.indexOf(selectedStyles[index]) + (direction ? 1 : -1);
    selectedStyles[index] = choices[(next + choices.length) % choices.length];
    render();
  });
  styleRenders.push(render);
  const versus = byId('team-styles').querySelector('.versus')!;
  if (index === 0) versus.before(panel);
  else versus.after(panel);
  render();
});


const matchSlot = new MatchSlot({
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
  removeItem: key => localStorage.removeItem(key),
});
const sound = new Sound();
const firstArena = ARENAS[0];
let savedBattle: Battle | null = null;
let checkpointAt = -Infinity;
let checkpointPhase = '';
let saveInterrupted = false;
let platform: Awaited<ReturnType<typeof connectYandex>> = null;
let gameReady = false;
let gameplayMarked = false;
let externalPause = false;
let adPending = false;
let noticeTimer = 0;
type Modal = 'pause' | 'help' | 'handoff' | 'result' | 'collection' | 'replace' | 'hub' | null;
let modal: Modal = null;

const weaponKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'Z', 'X'];
const weaponCodes = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'KeyZ', 'KeyX'];
const weaponButtons = Object.fromEntries(WEAPON_IDS.map((id, index) => {
  const button = document.createElement('button');
  button.className = 'weapon';
  button.type = 'button';
  button.setAttribute('aria-label', WEAPONS[id].name);
  button.title = `${WEAPONS[id].name} · ${WEAPONS[id].hint}`;
  button.style.setProperty('--weapon-color', `#${WEAPONS[id].color.toString(16).padStart(6, '0')}`);
  button.innerHTML = `<img class="weapon-icon" src="${assetUrl(IMAGE_FILES[weaponSprite(id)])}" alt="" /><span class="ammo"></span>`;
  if (weaponKeys[index]) {
    button.title += ` · ${weaponKeys[index]}`;
    button.dataset.shortcut = weaponKeys[index];
  }
  button.addEventListener('click', () => selectWeapon(id));
  byId('weapons').append(button);
  return [id, button];
})) as Record<WeaponId, HTMLButtonElement>;
const categories: [string, WeaponId[]][] = [
  ['Взрывчатка', ['slag','mine','cluster','frost','scarab']],
  ['Огнестрел', ['bolt','prism','magnet','toaster','hammer','homing','flame']],
  ['Ближний бой', ['prod','bat','boomerang']],
  ['Авиаудары', ['air','stamp']],
  ['Инструменты', ['drill', 'jetpack','rope','teleport']],
];
let inspected: WeaponId | null = null;
for (const [name, ids] of categories) {
  const section = document.createElement('section');
  section.className = 'weapon-category';
  const heading = document.createElement('h3');
  heading.textContent = name;
  section.append(heading);
  for (const id of ids) {
    const button = weaponButtons[id];
    const inspect = () => { inspected = id; if (field.battle) describeWeapon(field.battle,id); };
    button.addEventListener('pointerenter', inspect);
    button.addEventListener('focus', inspect);
    section.append(button);
  }
  byId('weapons').append(section);
}

function describeWeapon(b: Battle,id: WeaponId): void {
  byId('inventory-name').textContent = WEAPONS[id].name;
  byId('inventory-hint').textContent = WEAPONS[id].hint;
  const spec=WEAPONS[id];
  byId('inventory-stats').textContent='Урон '+spec.damage+'  ·  Радиус '+spec.radius+' px  ·  Ветер '+(spec.wind ? '×'+spec.wind : '—');
  const count = b.ammo[b.activeTeam][id];
  byId('inventory-count').textContent = Number.isFinite(count) ? `×${count}` : '∞';
}
const movementButtons = ['move-left', 'jump', 'move-right', 'flip'].map(id => byId<HTMLButtonElement>(id));

ARENAS.forEach(arena => arenaSelect.add(new Option(arena.name, arena.id)));
Object.entries(AI_DIFFICULTIES).forEach(([id, difficulty]) => difficultySelect.add(new Option(difficulty.name, id)));
difficultySelect.value = 'normal';

const field = new Field({
  ready() {
    gameReady = true;
    byId('loading').hidden = true;
    menu.hidden = false;
  document.body.classList.remove('in-battle');
    updateProfile();
    refreshSaveMenu();
    platform?.features?.LoadingAPI?.ready();
  },
  changed: updateBattle,
  startedTurn: handoff,
  finished(battle) {
    const cleared = matchSlot.clear();
    let reward = 0;
    if (battle.mode === 'ai' && cleared !== 'superseded') {
      reward = battle.winner === 'draw' ? FIGHT_REWARD.draw : battle.winner === 0 ? FIGHT_REWARD.win : FIGHT_REWARD.loss;
      profile.matches++;
      profile.wins+=Number(battle.winner===0);
      profile.eliminations+=battle.robots.filter(r=>r.playerElimination).length;
      refreshDay();
      const gains=[battle.robots.reduce((sum,r)=>sum+(r.playerDamage??0),0),Number(battle.winner===0),battle.robots.filter(r=>r.playerDrowning).length];
      MISSIONS.forEach((m,i)=>profile.missions.progress[i]=Math.min(m.goal,profile.missions.progress[i]+gains[i]));
      profile.credits += reward;
      saveProfile();
    }
    const result = battle.winner === 'draw' ? 'Ничья' : battle.mode === 'ai'
      ? battle.winner === 0 ? 'Победа!' : 'ИИ победил'
      : `Победили ${TEAMS[battle.winner!].name}`;
    showDialog('result', result, `
      ${podium(battle)}
      ${reward ? `<p class="reward-line">Награда за бой <strong>+${reward} ◆</strong></p>` : ''}
      <div class="dialog-actions"><button class="button primary" data-action="rematch" type="button">Реванш</button>
      <button class="button secondary" data-action="home" type="button">В меню</button></div>`);
  },
}, sound);

new Phaser.Game({
  type: Phaser.CANVAS,
  parent: 'game',
  width: firstArena.width,
  height: firstArena.height,
  backgroundColor: firstArena.palette.air,
  scale: { mode: Phaser.Scale.RESIZE },
  pixelArt: false,
  antialias: true,
  fps: { smoothStep: false },
  input: { keyboard: false, gamepad: false },
  audio: { noAudio: true },
  scene: field,
  banner: false,
});

void connectYandex().then(sdk => {
  platform = sdk;
  if (!sdk) return;
  if (gameReady) sdk.features?.LoadingAPI?.ready();
  sdk.on?.('game_api_pause', () => {
    externalPause = true;
    syncPause();
  });
  sdk.on?.('game_api_resume', () => {
    externalPause = false;
    syncPause();
  });
  syncPause();
  if (modal === 'collection') renderCollection();
});

function syncPause(): void {
  const battle = field.battle;
  field.paused = modal !== null || document.hidden || externalPause;
  if (field.paused) {
    field.cancelCharge();
    inventory(false);
    flightKeys.clear();
    walkKeys.clear();
    if (battle) {
      battle.moveDirection = 0;
      battle.flightInput = { x: 0, y: 0 };
    }
    sound.suspend();
  } else if (battle) {
    sound.unlock();
  }
  const play = !!battle && !field.paused && battle.winner === null;
  if (platform && play !== gameplayMarked) {
    gameplayMarked = play;
    if (play) platform.features?.GameplayAPI?.start();
    else platform.features?.GameplayAPI?.stop();
  }
  if (battle) updateBattle(battle);
}

function updateProfile(): void {
  sound.muted = profile.muted;
  if (profile.muted) sound.suspend();
  byId('credits').textContent = String(profile.credits);
  const soundButton = byId('sound-button');
  soundButton.setAttribute('aria-pressed', String(profile.muted));
  soundButton.setAttribute('aria-label', profile.muted ? 'Включить звук' : 'Выключить звук');
  field.robotSkin = SKINS.find(skin => skin.id === profile.equipped.robot) ?? null;
  field.weaponSkin = SKINS.find(skin => skin.id === profile.equipped.weapon) ?? null;
  byId('collection-button').setAttribute('aria-label', `Открыть коллекцию, баланс ${profile.credits}`);
}

function saveProfile(): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    notify('Браузер ограничил сохранение. Прогресс доступен до закрытия страницы.');
  }
  updateProfile();
}

function selectedArena(): Arena {
  return ARENAS.find(arena => arena.id === arenaSelect.value) ?? firstArena;
}

function showArena(arena: Arena): void {
  byId('arena-name').textContent = arena.name;
  const stage = byId('game').parentElement!;
  stage.style.aspectRatio = `${arena.width} / ${arena.height}`;
  stage.style.setProperty('--arena-background', `url("${assetUrl(IMAGE_FILES[arenaBackdrop(arena)])}")`);
  stage.style.setProperty('--arena-air', arena.palette.air);
}

function refreshSaveMenu(): void {
  savedBattle = matchSlot.read();
  resumeButton.hidden = !savedBattle;
  resumeButton.title = savedBattle ? `${savedBattle.arena.name} · Ход ${savedBattle.turn}` : '';
}

function checkpoint(battle: Battle, force = false): void {
  if (battle.phase === 'finished' || saveInterrupted) return;
  const time = performance.now();
  const phase = `${battle.turn}:${battle.phase}:${battle.jetpackFuel > 0}`;
  if (!force && phase === checkpointPhase && time - checkpointAt < 1000) return;
  const result = matchSlot.save(battle);
  checkpointAt = time;
  checkpointPhase = phase;
  if (result !== 'written') {
    saveInterrupted = true;
    notify(result === 'superseded' ? 'Сохранение обновилось в другой вкладке.' : 'Сохранение боя недоступно в этом браузере.');
  }
}

function handoff(battle: Battle): void {
  if (battle.mode !== 'local' || battle.phase!=='aim') return;
  const team = TEAMS[battle.activeTeam];
  showDialog('handoff', `Ход команды «${team.name}»`, `
    <p>Передай управление игроку этой команды. Таймер начнётся после подтверждения.</p>
    <button class="button primary wide" data-action="close" type="button">Начать ход</button>`);
}

function podium(battle: Battle): string {
  const names = robotNicknames(battle.teamStyles, battle.arena.spawn[0].length, battle.arena.layoutSeed ?? 0);
  const teams = ([0, 1] as const).map(team => {
    const winner = battle.winner === team;
    const rank = battle.winner === 'draw' ? 'Ничья' : winner ? '1 место' : '2 место';
    return `<article class="${winner ? 'champions' : ''}" style="--team:${TEAMS[team].color}">
      ${portrait(battle.teamStyles[team])}
      <div><b>${rank}</b><strong>${TEAMS[team].name}</strong><span>${battle.totalHp(team)} ОЗ</span></div>
    </article>`;
  });
  const hitter = battle.robots.reduce((a, b) => (a.damageDealt ?? 0) >= (b.damageDealt ?? 0) ? a : b);
  const survivor = battle.robots.reduce((a, b) => a.hp >= b.hp ? a : b);
  const awards = [
    hitter.damageDealt ? `<b>Гроза свалки</b> · ${names[hitter.id]} — ${hitter.damageDealt} урона`
      : '<b>Дипломаты года</b> · Ни одного попадания по врагу',
    survivor.hp ? `<b>Крепкий орешек</b> · ${names[survivor.id]} — ${survivor.hp} ОЗ`
      : '<b>Групповая эвакуация</b> · На арене никого не осталось',
  ];
  return `<div class="podium">${teams.join('')}</div>
    <ul class="awards">${awards.map(text => `<li>${text}</li>`).join('')}</ul>`;
}

function startNew(mode: Mode, styles: Battle['teamStyles'] = selectedStyles): void {
  const difficulty = mode === 'ai' ? difficultySelect.value as Difficulty : 'normal';
  const arena = tacticalArena(arenaWithSquads(selectedArena(), Number(squadSelect.value)), Math.floor(Math.random()*0x100000000));
  const turnSeconds = Number(byId<HTMLSelectElement>('turn-duration').value);
  const matchSeconds = Number(byId<HTMLSelectElement>('match-duration').value);
  enterBattle(new Battle(mode, arena, Math.random, difficulty, [...styles], turnSeconds, matchSeconds));
}

function requestNew(mode: Mode): void {
  if (!gameReady) return;
  refreshSaveMenu();
  if (!savedBattle) {
    startNew(mode);
    return;
  }
  showDialog('replace', 'Начать новый бой?', `
    <p>Новый бой займёт место текущего сохранения.</p>
    <div class="dialog-actions">
      <button class="button secondary" data-action="close" type="button">Отмена</button>
      <button class="button primary" data-action="new-${mode}" type="button">Начать новый бой</button>
    </div>`);
}

function enterBattle(battle: Battle, resume = false): void {
  closeDialog();
  sound.unlock();
  saveInterrupted = false;
  checkpointAt = -Infinity;
  checkpointPhase = '';
  byId<HTMLSelectElement>('turn-duration').value = String(battle.turnSeconds);
  byId<HTMLSelectElement>('match-duration').value = String(battle.matchSeconds);
  arenaSelect.value = battle.arena.id;
  squadSelect.value = String(battle.arena.spawn[0].length);
  if (battle.mode === 'ai') difficultySelect.value = battle.difficulty;
  showArena(battle.arena);
  menu.hidden = true;
  document.body.classList.add('in-battle');
  controls.hidden = false;
  for (const [index, color] of ['copper', 'steel'].entries()) {
    byId<HTMLImageElement>(color + '-portrait').src = assetUrl(IMAGE_FILES[battle.teamStyles[index]]);
  }
  byId('score').hidden = false;
  turnCaption.hidden = false;
  supplyCaption.hidden = false;
  byId('pause-button').hidden = false;
  byId('match-mode').textContent = battle.mode === 'ai'
    ? `ИИ · ${AI_DIFFICULTIES[battle.difficulty].name.toLowerCase()}` : 'Локальный бой';
  byId('steel-name').textContent = battle.mode === 'ai' ? 'Стальные · ИИ' : TEAMS[1].name;
  field.start(battle);
  byId('game').focus({ preventScroll: true });
  if (resume && battle.phase === 'aim') handoff(battle);
  syncPause();
}

function goHome(): void {
  if (field.battle) checkpoint(field.battle, true);
  const arena = selectedArena();
  showArena(arena);
  refreshSaveMenu();
  closeDialog();
  menu.hidden = false;
  document.body.classList.remove('in-battle');
  controls.hidden = true;
  byId('score').hidden = true;
  turnCaption.hidden = true;
  supplyCaption.hidden = true;
  matchClock.hidden = true;
  flightKeys.clear();
  byId('pause-button').hidden = true;
  byId('match-mode').textContent = '';
  field.menu(arena);
  syncPause();
  (savedBattle ? resumeButton : byId('play-ai')).focus();
}

function updateBattle(battle: Battle): void {
  byId('active-robot').textContent = `Робот №${battle.activeId - (battle.activeTeam === 1 ? battle.arena.spawn[0].length : 0) + 1}`;
  checkpoint(battle);
  const enabled = field.playerCanAim;
  const retreat = byId('retreat-clock');
  retreat.hidden = battle.retreat <= 0;
  if (!retreat.hidden) retreat.textContent = `Отступление: ${battle.retreat.toFixed(1)}с`;
  if (battle.inventoryOpen) describeWeapon(battle,inspected ?? battle.weapon);
  const team = TEAMS[battle.activeTeam];
  byId('turn-clock').style.borderBottomColor = team.color;
  const ai = battle.mode === 'ai' && battle.activeTeam === 1;
  const fuse = byId<HTMLSelectElement>('slag-fuse');
  byId('fuse-control').hidden = !acceptsFuse(battle.weapon);
  fuse.disabled = !enabled;
  fuse.value = String(battle.aim.fuse ?? WEAPONS[battle.weapon].fuse);


  const spec = WEAPONS[battle.weapon];
  for (const [index, color] of ['copper', 'steel'].entries()) {
    const team = index as 0 | 1;
    const health = battle.totalHp(team);
    byId(color + '-hp').textContent = String(health);
    const bar = byId<HTMLProgressElement>(color + '-bar');
    bar.max = battle.arena.spawn[team].length * 100;
    bar.value = health;
    byId(color + '-fill').style.width = `${100 * health / bar.max}%`;
  }
  byId('turn-clock').textContent = String(Math.ceil(battle.remaining)).padStart(2, '0');
  byId('turn-clock').classList.toggle('urgent', battle.phase === 'aim' && battle.remaining <= 5);
  const caption = battle.phase === 'aim' ? ai ? 'Ход ИИ' : `Ход ${battle.turn} · ${team.name}` : battle.status;
  byId('turn-label').textContent = caption;
  turnCaption.style.setProperty('--team', team.color);
  const wind = byId('wind');
  const strength = Math.round(Math.abs(battle.wind));
  wind.querySelector('b')!.textContent = strength < 3 ? '·' : battle.wind < 0 ? '◂' : '▸';
  wind.setAttribute('aria-label', `Ветер ${Math.round(battle.wind)}`);
  wind.style.setProperty('--speed', `${1.4 - strength / 45}s`);
  wind.style.setProperty('--dir', battle.wind < 0 ? '-1' : '1');
  wind.style.setProperty('--length', `${4 + strength * .7}px`);
  const seconds = Math.ceil(battle.matchRemaining);
  matchClock.hidden = false;
  matchClock.classList.toggle('sudden-death', battle.suddenDeath);
  matchClock.textContent = battle.suddenDeath ? 'SUDDEN DEATH · Вода поднимается' :
    `До подъёма воды · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  if (!battle.jetpackFuel) flightKeys.clear();
  if (!field.playerCanMove || battle.jetpackFuel) walkKeys.clear();
  const pad = byId('pad');
  if (pad.classList.contains('flying') !== (battle.jetpackFuel > 0)) {
    pad.classList.toggle('flying', battle.jetpackFuel > 0);
    byId('jump').setAttribute('aria-label', battle.jetpackFuel ? 'Лететь вверх' : 'Прыжок');
    byId('flip').setAttribute('aria-label', battle.jetpackFuel ? 'Лететь вниз' : 'Сальто назад');
    byId('flip').textContent = battle.jetpackFuel ? '↓' : '↶';
    boost.textContent = battle.jetpackFuel ? '×' : '⇝';
    boost.setAttribute('aria-label', battle.jetpackFuel ? 'Сбросить ранец' : 'Реактивный рывок');
  }
  const nextDrop = battle.nextSupplyTurn;
  supplyCaption.hidden = battle.supplies.length === 0 && nextDrop > MAX_TURNS;
  supplyCaption.textContent = battle.supplies.length
    ? `Аирдроп · ${battle.supplies.length} на арене`
    : `Аирдроп · ход ${nextDrop}`;
  const preview = byId<HTMLImageElement>('weapon-preview');
  if (preview.dataset.weapon !== battle.weapon) {
    preview.src = weaponButtons[battle.weapon].querySelector('img')!.src;
    preview.dataset.weapon = battle.weapon;
  }
  const toggle = byId<HTMLButtonElement>('inventory-toggle');
  toggle.disabled = !enabled;
  byId('active-weapon-name').textContent = spec.name;
  toggle.title = spec.name;
  toggle.setAttribute('aria-label', `Арсенал · ${spec.name}`);
  const ammo = battle.ammo[battle.activeTeam][battle.weapon];
  byId('current-ammo').textContent = Number.isFinite(ammo) ? String(ammo) : '∞';
  if (!enabled) inventory(false);
  byId<HTMLButtonElement>('skip-turn').disabled = !enabled;
  boost.disabled = !field.playerCanMove || (!battle.jetpackFuel && battle.fuel < BOOST_COST);
  for (const button of movementButtons) button.disabled = !field.playerCanMove;
  for (const id of WEAPON_IDS) {
    const button = weaponButtons[id];
    const count = battle.ammo[battle.activeTeam][id];
    button.disabled = !enabled || count <= 0;
    button.classList.toggle('empty', count <= 0);
    button.setAttribute('aria-pressed', String(battle.weapon === id));
    button.querySelector('.ammo')!.textContent = Number.isFinite(count) ? count+'/'+WEAPONS[id].charges : '∞';
  }
}

function showDialog(kind: NonNullable<Modal>, heading: string, html: string): void {
  modal = kind;
  title.textContent = heading;
  dialogContents.innerHTML = (kind === 'hub'
    ? '<button class="text-button back-collection" data-action="collection">‹ Коллекция</button>' : '') + html;
  dialog.scrollTop = 0;
  dialogClose.hidden = kind === 'handoff' || kind === 'result' || kind === 'pause';
  if (!dialog.open) dialog.showModal();
  if (dialogClose.hidden) dialogContents.querySelector<HTMLElement>('button')?.focus();
  syncPause();
}

function closeDialog(): void {
  modal = null;
  if (dialog.open) dialog.close();
  syncPause();
  if (field.battle) byId('game').focus({ preventScroll: true });
}

function help(): void {
  const cards=[
    ['B1','A / D','Бег и управление в прыжке','↔'],
    ['D2','W / ↑','Прыжок вверх','↑'],
    [weaponSprite('slag'),'ЛКМ / Пробел','Удерживай для броска. Отпусти для выстрела','⤴'],
    [weaponSprite('prism'),'ЛКМ','Прямой выстрел сразу','→'],
    [SPRITES.ammo,'ПКМ / Tab','Открыть арсенал','▦'],
  ];
  showDialog('help','Как играть', '<div class="guide-grid">'+cards.map(([icon,key,caption,arrow])=>
    `<article><img src="${assetUrl(IMAGE_FILES[icon])}" alt=""><b>${arrow}</b><kbd>${key}</kbd><span>${caption}</span></article>`).join('')+'</div><p>Мышь — прицел · R / ↓ — угол · Backspace — сальто · E — рывок</p>');
}

function pause(): void {
  if (!field.battle || field.battle.winner !== null || modal) return;
  showDialog('pause', 'Пауза', `<div class="dialog-actions">
    <button class="button primary" data-action="close" type="button">Продолжить</button>
    <button class="button secondary" data-action="home" type="button">Сохранить и выйти</button></div>
    <div class="dialog-actions"><button class="text-button" data-action="help">Управление</button>
    <button class="text-button" data-action="sound" aria-pressed="${!profile.muted}">Звук ${profile.muted ? 'выкл' : 'вкл'}</button>
    <button class="text-button" data-action="collection">Коллекция</button></div>`);
}

function renderCollection(message = ''): void {
  const ad = platform?.adv
    ? `<button class="button secondary" data-action="ad" type="button" ${adPending ? 'disabled' : ''}>${adPending ? 'Загрузка рекламы…' : `Смотреть рекламу · +${AD_REWARD} ◆`}</button>`
    : '';
  const items = SKINS.map(skin => {
    const rarity = RARITIES.find(item => item.id === skin.rarity)!;
    const owned = profile.owned.includes(skin.id);
    const equipped = profile.equipped[skin.kind] === skin.id;
    return `<article class="skin" style="--rarity:${rarity.color}; --swatch:#${skin.tint.toString(16).padStart(6, '0')}">
      <span class="skin-icon" aria-hidden="true"><img src="${assetUrl(IMAGE_FILES[skin.kind === 'robot' ? selectedStyles[0] : weaponSprite('bolt')])}" alt=""></span>
      <div><strong>${skin.name}</strong><span>${skin.kind === 'robot' ? 'Робот' : 'Оружие'} · ${owned ? 'В коллекции' : 'Не открыт'}</span></div>
      ${owned ? `<button class="text-button" type="button" data-action="equip" data-id="${skin.id}" aria-pressed="${equipped}">${equipped ? 'Снять' : 'Надеть'}</button>` : ''}
    </article>`;
  });
  const odds = RARITIES.map(rarity => `<span style="--rarity:${rarity.color}">${rarity.name} <strong>${rarity.chance}%</strong></span>`).join('');
  showDialog('collection', 'Коллекция', `
    <nav class="dialog-actions" aria-label="Разделы коллекции">
      <button class="text-button" data-action="profile">Профиль</button>
      <button class="text-button" data-action="items">Инвентарь</button>
      <button class="text-button" data-action="quests">Задания</button>
      <button class="text-button" data-action="cases">Кейсы</button>
    </nav>
    <div class="case">
      <img class="case-art" src="${assetUrl(IMAGE_FILES[SPRITES.case])}" alt="" />
      <div><h3>Ящик со свалки</h3><span class="fine">Твой баланс <strong class="accent">${profile.credits} ◆</strong></span></div>
      <button class="button primary" data-action="case" type="button" ${profile.credits < CASE_PRICE || adPending ? 'disabled' : ''}>Открыть · ${CASE_PRICE} ◆</button>
    </div>
    <div class="odds" aria-label="Шансы выпадения">${odds}</div>
    <p class="fine">Один случайный скин. Предметы одной редкости равновероятны. Дубликат приносит ${DUPLICATE_REFUND} ◆. Валюту можно заработать в боях с ИИ.</p>
    ${message ? `<p class="case-message" role="status">${message}</p>` : ''}
    ${ad}<div class="skins">${items.join('')}</div>`);
}

function notify(message: string): void {
  const notice = byId('notice');
  notice.textContent = message;
  notice.hidden = false;
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => notice.hidden = true, 4300);
}

function selectWeapon(id: WeaponId): void {
  const battle = field.battle;
  if (!battle || !field.playerCanAim) return;
  field.cancelCharge();
  inventory(false);
  byId('game').focus({ preventScroll: true });
  battle.select(id);
  sound.play('select');
  updateBattle(battle);
}

function changeAim(change: Parameters<Battle['setAim']>[0]): void {
  const battle = field.battle;
  if (!battle || !field.playerCanAim) return;
  battle.setAim(change);
  updateBattle(battle);
}

function inventory(open: boolean): void {
  const panel = byId('inventory');
  if (field.battle) {
    field.battle.inventoryOpen = open;
    if (open) {
      field.battle.moveDirection = 0;
      walkKeys.clear();
      inspected = null;
      describeWeapon(field.battle,field.battle.weapon);
    }
  }
  panel.inert = !open;
  panel.classList.toggle('open', open);
  byId('inventory-toggle').setAttribute('aria-expanded', String(open));
  if (open) field.cancelCharge();
}

function toggleInventory(): void {
  if (field.playerCanAim) inventory(byId('inventory').inert);
}
byId('inventory-toggle').onclick = toggleInventory;
byId('game').addEventListener('pointerdown', event => {
  if (event.button === 0 && !byId('inventory').inert) {
    inventory(false);
    event.stopPropagation();
  }
}, true);
document.addEventListener('contextmenu', event => {
  if (!field.battle || modal) return;
  event.preventDefault();
  toggleInventory();
});
const padToggle = byId('pad-toggle');
byId('pad').hidden = !matchMedia('(pointer: coarse)').matches;
padToggle.setAttribute('aria-expanded', String(!byId('pad').hidden));
padToggle.onclick = () => {
  const pad = byId('pad');
  pad.hidden = !pad.hidden;
  padToggle.setAttribute('aria-expanded', String(!pad.hidden));
};

function refreshDay(): void {
  const today=dailyMissions();
  if (today.day!==profile.missions.day) profile.missions=today;
}

function portrait(id: CharacterId): string {
  return `<img alt="" src="${assetUrl(IMAGE_FILES[id])}">`;
}

function quests(): void {
  refreshDay();
  showDialog('hub','Ежедневные задания', '<p>Засчитываются результаты завершённых боёв против ИИ.</p>'+MISSIONS.map((m,i)=>{
    const value=profile.missions.progress[i], claimed=profile.missions.claimed[i];
    return `<article class="quest"><strong>${m.name}</strong><span>${value} / ${m.goal}</span>
      <progress max="${m.goal}" value="${value}"></progress><button class="button secondary" data-claim="${i}" ${claimed || value<m.goal?'disabled':''}>${claimed?'Получено':'Забрать · '+m.reward+' ⚙'}</button></article>`;
  }).join(''));
  dialogContents.querySelectorAll<HTMLButtonElement>('[data-claim]').forEach(button=>button.onclick=()=>{
    refreshDay();
    const i=Number(button.dataset.claim), m=MISSIONS[i];
    if (!profile.missions.claimed[i] && profile.missions.progress[i]>=m.goal) {
      profile.missions.claimed[i]=true;
      profile.credits+=m.reward;
      saveProfile();
    }
    quests();
  });
}

function cases(reveal?:CharacterId):void {
  const locked=CHARACTER_IDS.filter(id=>!profile.characters.includes(id));
  showDialog('hub','Кейсы',`<div class="character-case"><img src="${assetUrl(IMAGE_FILES[SPRITES.case])}" alt="Кейс">
    <strong>Кейс бойца</strong><span>Гайки · ${profile.credits}</span>
    <button id="buy-character" class="button primary" ${!locked.length || profile.credits<CASE_PRICE?'disabled':''}>${locked.length?'Открыть · '+CASE_PRICE+' ⚙':'Все бойцы открыты'}</button></div>
    ${reveal?`<div class="case-reel"><div>${[...CHARACTER_IDS,reveal].map(portrait).join('')}</div></div><p role="status">Новый боец · ${CHARACTERS[reveal].name}</p>`:''}
    `);
  const buy = byId<HTMLButtonElement>('buy-character');
  if (reveal && !buy.disabled) {
    buy.disabled = true;
    window.setTimeout(() => { buy.disabled = false; }, 950);
  }
  buy.onclick=()=>{
    if (profile.credits<CASE_PRICE || !locked.length) return;
    const id=locked[Math.floor(Math.random()*locked.length)];
    profile.credits-=CASE_PRICE;
    profile.characters.push(id);
    saveProfile();
    cases(id);
    sound.unlock();
    sound.play('case');
  };
}

skinOverride.onchange=()=>{
  if (!skinOverride.checked) selectedStyles.forEach((id,i)=>{
    if (!profile.characters.includes(id)) selectedStyles[i]=profile.characters.find(s=>s!==selectedStyles[1-i])!;
  });
  styleRenders.forEach(render=>render());
};
function showPlayerProfile(): void {
  const xp=profile.matches*20+profile.wins*30+profile.eliminations*5;
  showDialog('hub','Профиль',`<label class="player-name">Имя игрока <input id="player-name" maxlength="30"></label>
    <p>Уровень ${1+Math.floor(xp/100)} · ${xp%100} / 100 опыта</p><progress max="100" value="${xp%100}"></progress>
    <p>Бои с ИИ · ${profile.matches}　 Победы · ${profile.wins}　 Устранения · ${profile.eliminations}</p>`);
  const input=byId<HTMLInputElement>('player-name');
  input.value=profile.name;
  input.oninput=()=>{profile.name=input.value.trim() || 'Игрок';saveProfile();};
}

function showOwnedItems(): void {
  showDialog('hub','Инвентарь',`<h3>Бойцы</h3><div class="showcase">${CHARACTER_IDS.map(id=>
    `<article class="${profile.characters.includes(id)?'':'locked'}">${portrait(id)}<strong>${CHARACTERS[id].name}</strong><small>${profile.characters.includes(id)?id:'В кейсе'}</small></article>`).join('')}</div>
    <h3>Доступное оружие</h3><div class="showcase">${WEAPON_IDS.map(id=>
    `<article><img src="${assetUrl(IMAGE_FILES[weaponSprite(id)])}" alt=""><strong>${WEAPONS[id].name}</strong><small>Урон ${WEAPONS[id].damage} · Радиус ${WEAPONS[id].radius}</small></article>`).join('')}</div>`);
}

async function startRewardAd(): Promise<void> {
  if (!platform || adPending) return;
  adPending = true;
  renderCollection();
  const earned = await watchAd(platform, () => {
    profile.credits += AD_REWARD;
    saveProfile();
  });
  adPending = false;
  if (modal === 'collection') renderCollection(earned ? `Награда за просмотр: +${AD_REWARD} ◆` : 'Просмотр не засчитан. Попробуй позже.');
}

menu.addEventListener('click', event => {
  if (event.detail === 0 || (event.target as Element).closest('button, select, label, details, .team-style, h1')) return;
  field.dropAt(event.clientX, event.clientY);
});

arenaSelect.addEventListener('change', () => {
  const arena = selectedArena();
  showArena(arena);
  if (gameReady) field.menu(arena);
});
resumeButton.addEventListener('click', () => {
  refreshSaveMenu();
  if (savedBattle) enterBattle(savedBattle, true);
});
byId('play-ai').addEventListener('click', () => requestNew('ai'));
byId('play-local').addEventListener('click', () => requestNew('local'));
byId('pause-button').addEventListener('click', pause);
byId('help-button').addEventListener('click', help);
byId('collection-button').addEventListener('click', () => renderCollection());
byId('sound-button').addEventListener('click', () => {
  profile.muted = !profile.muted;
  saveProfile();
  if (!profile.muted) {
    sound.unlock();
    sound.play('select');
  }
});
dialogClose.addEventListener('click', closeDialog);
dialog.addEventListener('cancel', event => {
  event.preventDefault();
  if (modal !== 'handoff' && modal !== 'result') closeDialog();
});
dialog.addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
  if (!button || button.disabled) return;
  switch (button.dataset.action) {
    case 'help': help(); break;
    case 'profile': showPlayerProfile(); break;
    case 'items': showOwnedItems(); break;
    case 'quests': quests(); break;
    case 'cases': cases(); break;
    case 'collection': renderCollection(); break;
    case 'sound':
      byId('sound-button').click();
      button.setAttribute('aria-pressed', String(!profile.muted));
      button.textContent = profile.muted ? 'Звук выкл' : 'Звук вкл';
      break;
    case 'close': closeDialog(); break;
    case 'home': goHome(); break;
    case 'rematch': if (field.battle) startNew(field.battle.mode, field.battle.teamStyles); break;
    case 'new-ai': startNew('ai'); break;
    case 'new-local': startNew('local'); break;
    case 'case': {
      const result = openCase(profile);
      if (!result) return;
      saveProfile();
      renderCollection(result.duplicate ? `${result.skin.name} уже есть. Возврат +${DUPLICATE_REFUND} ◆` : `Новый скин: ${result.skin.name}`);
      sound.unlock();
      sound.play('case');
      break;
    }
    case 'equip': {
      const skin = SKINS.find(item => item.id === button.dataset.id);
      if (skin && profile.owned.includes(skin.id)) {
        profile.equipped[skin.kind] = profile.equipped[skin.kind] === skin.id ? null : skin.id;
        saveProfile();
        renderCollection();
      }
      break;
    }
    case 'ad': void startRewardAd(); break;
  }
});

byId<HTMLSelectElement>('slag-fuse').addEventListener('change', event => {
  changeAim({ fuse: Number((event.target as HTMLSelectElement).value) });
});

byId('skip-turn').addEventListener('click', () => {
  if (field.playerCanAim) field.battle?.skip();
});
byId('jump').addEventListener('click', () => {
  if (field.playerCanMove) field.battle?.jump();
});
boost.addEventListener('click', () => {
  if (!field.playerCanMove) return;
  if (field.battle?.jetpackFuel) field.battle.dropJetpack();
  else field.battle?.boost();
});
byId('flip').addEventListener('click', () => {
  if (field.playerCanMove) field.battle?.jump(true);
});

function move(direction: 0 | Direction): void {
  if (field.battle && (direction === 0 || field.playerCanMove)) field.battle.moveDirection = direction;
}

for (const [id, code, direction] of [
  ['move-left', 'Left', -1], ['move-right', 'Right', 1], ['jump', 'Up', 0], ['flip', 'Down', 0],
] as const) {
  const button = byId<HTMLButtonElement>(id);
  button.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !field.playerCanMove) return;
    if (field.battle?.jetpackFuel) {
      button.setPointerCapture(event.pointerId);
      flightKeys.add(code);
      updateFlightInput(field.battle);
    } else if (direction) {
      button.setPointerCapture(event.pointerId);
      move(direction);
    }
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(event, () => {
      if (flightKeys.delete(code) && field.battle) updateFlightInput(field.battle);
      if (direction && field.battle?.moveDirection === direction) move(0);
    });
  }
  button.addEventListener('click', event => {
    if (!direction || event.detail !== 0 || !field.playerCanMove) return;
    move(direction);
    window.setTimeout(() => {
      if (field.battle?.moveDirection === direction) move(0);
    }, 140);
  });
}

const flightCodes = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS'];

function updateFlightInput(battle: Battle): void {
  const pressed = (side: string, key: string) => Number(flightKeys.has('Arrow' + side) || flightKeys.has(key) || flightKeys.has(side));
  battle.flightInput = {
    x: pressed('Right', 'KeyD') - pressed('Left', 'KeyA'),
    y: pressed('Down', 'KeyS') - pressed('Up', 'KeyW'),
  };
}

window.addEventListener('keydown', event => {
  const battle = field.battle;
  if (!battle || modal) return;
  if (event.code === 'Escape') {
    event.preventDefault();
    if (!byId('inventory').inert) inventory(false); else pause();
    return;
  }
  if (event.code === 'Tab' || event.code === 'KeyI') {
    if (field.playerCanAim) {
      event.preventDefault();
      if (!event.repeat) toggleInventory();
    }
    return;
  }
  if (event.shiftKey && event.code.startsWith('Arrow')) {
    event.preventDefault();
    field.inspect(event.code==='ArrowLeft'?80:event.code==='ArrowRight'?-80:0,event.code==='ArrowUp'?80:event.code==='ArrowDown'?-80:0);
    return;
  }
  if (battle.rope && event.code==='Space' && field.playerCanMove) {
    event.preventDefault();
    if (!event.repeat) battle.releaseRope();
    return;
  }
  if (battle.jetpackFuel && field.playerCanMove && (event.code === 'Space' || flightCodes.includes(event.code))) {
    event.preventDefault();
    if (event.code === 'Space') {
      if (!event.repeat) {
        flightKeys.clear();
        battle.dropJetpack();
        updateBattle(battle);
      }
    } else {
      flightKeys.add(event.code);
      updateFlightInput(battle);
    }
    return;
  }
  if (!field.playerCanAim && !field.playerCanMove) return;
  if (!byId('inventory').inert && !weaponCodes.includes(event.code)) return;
  const target = event.target as HTMLElement;
  if (target.closest('select') || (target.matches('button:focus-visible') && ['Enter','Space'].includes(event.code))) return;
  const weapon = WEAPON_IDS[weaponCodes.indexOf(event.code)];
  if (weapon) {
    event.preventDefault();
    selectWeapon(weapon);
    return;
  }
  const codes = ['KeyR', 'KeyA', 'KeyD', 'KeyW', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Backspace', 'Space'];
  if (!codes.includes(event.code)) return;
  event.preventDefault();
  switch (event.code) {
    case 'ArrowLeft': case 'KeyA': case 'ArrowRight': case 'KeyD':
      if (field.playerCanMove) {
        walkKeys.add(event.code);
        steer();
      }
      break;
    case 'Backspace': if (!event.repeat) battle.jump(true); break;
    case 'Enter': case 'KeyW': case 'ArrowUp': if (!event.repeat) battle.jump(); break;
    case 'KeyE': if (!event.repeat) battle.boost(); break;
    case 'KeyQ': if (!event.repeat) changeAim({ direction: battle.aim.direction === 1 ? -1 : 1 }); break;
    case 'KeyR': case 'ArrowDown': {
      const delta = event.code === 'KeyR' ? 2 : -2;
      changeAim(targetsFromAbove(battle.weapon) ? { power: battle.aim.power + delta } : { angle: battle.aim.angle + delta });
      break;
    }
    case 'Space': if (!event.repeat) field.beginCharge('key'); break;
  }
});
window.addEventListener('keyup', event => {
  if (flightKeys.delete(event.code) && field.battle) updateFlightInput(field.battle);
  if (event.code === 'Space') field.releaseCharge('key');
  if (walkKeys.delete(event.code)) steer();
});

function steer(): void {
  const left = walkKeys.has('ArrowLeft') || walkKeys.has('KeyA');
  const right = walkKeys.has('ArrowRight') || walkKeys.has('KeyD');
  move(left === right ? 0 : left ? -1 : 1);
}

window.addEventListener('blur', () => {
  walkKeys.clear();
  flightKeys.clear();
  if (field.battle) updateFlightInput(field.battle);
  move(0);
  field.cancelCharge();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && field.battle) checkpoint(field.battle, true);
  syncPause();
});
window.addEventListener('pagehide', () => {
  if (field.battle) checkpoint(field.battle, true);
});
window.addEventListener('storage', event => {
  if (event.key === MATCH_KEY && !field.battle && modal !== 'replace') refreshSaveMenu();
});
byId('game').addEventListener('contextmenu', event => event.preventDefault());
