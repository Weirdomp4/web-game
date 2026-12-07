/* Мир: город 5×6 акров по 16×16 клеток — как в оригинальном Animal Crossing (GameCube).
   Поддерживает ямы, зарытые клады со звёздочкой, посадку и рост саженцев фруктовых деревьев. */
import type { FruitId, GroundItem, HiddenDrop, HoleData, ItemId, SaplingData, TreeData, TreeKind, WeedData, FlowerData } from './types';
import { VILLAGERS } from './villagers';
import { generateStarterFlowers } from './flowers';
import { now } from './runtime';
import { BUS_STOP, BUS_STOP_HALF_X, BUS_STOP_HALF_Z, BUS_STOP_HEIGHT } from './layout';

export const ACRE = 16;
export const TOWN_W = 80;
export const TOWN_H = 96;
export const ROWS = 'ABCDEF';
export const T = { GRASS: 0, WATER: 1, BRIDGE: 2, PLAZA: 3 } as const;

export const tiles = new Uint8Array(TOWN_W * TOWN_H);
export const blocked = new Uint8Array(TOWN_W * TOWN_H);

export const key = (gx: number, gz: number) => gz * TOWN_W + gx;
export const inTown = (gx: number, gz: number) => gx >= 0 && gz >= 0 && gx < TOWN_W && gz < TOWN_H;

export type HouseStyle = 'home' | 'cabin' | 'tall' | 'small' | 'shop' | 'police' | 'station' | 'office';
export interface HouseData {
  id: string; owner: string; gx: number; gz: number; w: number; h: number;
  wall: string; roof: string; style: HouseStyle; doorX: number; doorZ: number;
}
export interface Spot { gx: number; gz: number }

/** Море на юге острова (берег волнистый, как на карте Forest из AC:CF) */
export const SEA_Z = 90;
/** Река острова Forest (по видео): S-образная — с севера по x≈41 вниз, поворот на запад, затем на юг по x≈29 до моря */
export function isRiverCell(gx: number, gz: number): boolean {
  if (gz >= SEA_Z) return true;
  if (gz <= 26 && gx >= 40 && gx <= 42) return true;          // северный рукав
  if (gz >= 27 && gz <= 30 && gx >= 28 && gx <= 42) return true; // поворот на запад
  if (gz >= 31 && gz < SEA_Z && gx >= 28 && gx <= 30) return true; // южный рукав
  return false;
}
/** Диапазон x реки в строке gz (для мостов и отрисовки) */
export function riverSpanAt(gz: number): { x0: number; x1: number } | null {
  if (gz >= SEA_Z) return null;
  let x0 = -1, x1 = -1;
  for (let x = 0; x < TOWN_W; x++) if (isRiverCell(x, gz)) { if (x0 < 0) x0 = x; x1 = x; }
  return x0 >= 0 ? { x0, x1 } : null;
}
export const BRIDGE_ROWS = [44, 45, 84, 85]; // мосты через реку: средний и у моря (там спавн игрока)
export const PONDS = [
  { x: 64.5, z: 14.5, rx: 2.6, rz: 2.1 },  // пруд на северо-востоке (как на карте видео)
  { x: 58.5, z: 46.5, rx: 2.9, rz: 2.3 },  // пруд в центре
];
/** Точка появления игрока — на платформе остановки, куда он выходит из автобуса. */
export const SPAWN = { x: 27.35, z: 6.35 };
export const PLAZA: Spot = { gx: 44, gz: 12 };
export const PLAZA_END: Spot = { gx: 54, gz: 18 };
export const DUMP = { x0: 8, x1: 12, z0: 58, z1: 62 };
// Как в видео AC:CF: красный почтовый ящик и гироид у входа в дом, доска объявлений на площади
export const MAILBOX: Spot = { gx: 57, gz: 16 };
export const HOME_GYROID: Spot = { gx: 62, gz: 16 };
export const BOARD: Spot = { gx: 53, gz: 17 };
/** Почта (отдельно стоящий ящик obj_post) слева от площади */
export const POST: Spot = { gx: 41, gz: 13 };
/** Фонтан на площади (центр) — «колодец желаний» теперь у фонтана */
export const WELL: Spot = { gx: 49, gz: 15 };
export const DUMP_CAN: Spot = { gx: 10, gz: 60 };
export const DUMP_SIGN: Spot = { gx: 13, gz: 63 };

export const houses: HouseData[] = [
  // Север: вокзал с автобусной остановкой (куда приезжает игрок в заставке AC:CF!)
  { id: 'station', owner: 'Вокзал', gx: 24, gz: 2, w: 6, h: 3, wall: '#f3e6c8', roof: '#b9553a', style: 'station', doorX: 27, doorZ: 5 },
  // Северная площадь: мэрия (слева) + дом игрока (справа, как на карте Forest)
  { id: 'office', owner: 'Мэрия', gx: 38, gz: 5, w: 8, h: 4, wall: '#e8e0d0', roof: '#8a8f9a', style: 'office', doorX: 42, doorZ: 9 },
  { id: 'home', owner: 'Ваш дом', gx: 58, gz: 12, w: 4, h: 3, wall: '#fff3dc', roof: '#ee8f2e', style: 'home', doorX: 60, doorZ: 15 },
  // Магазин Nook's Cranny восточнее площади
  { id: 'nook', owner: "Nook 'n' Go", gx: 64, gz: 24, w: 6, h: 4, wall: '#f7f2e6', roof: '#3d7fd6', style: 'shop', doorX: 66, doorZ: 28 },
  // Дома жителей — раскладка по карте Forest из видео
  { id: 'stella', owner: 'Стелла', gx: 12, gz: 8, w: 3, h: 3, wall: '#b07a4e', roof: '#6f4c2e', style: 'cabin', doorX: 13, doorZ: 11 },
  { id: 'buck', owner: 'Бак', gx: 70, gz: 6, w: 4, h: 3, wall: '#f0e7ca', roof: '#c83838', style: 'tall', doorX: 72, doorZ: 9 },
  { id: 'puddles', owner: 'Падлс', gx: 74, gz: 12, w: 3, h: 3, wall: '#f8bcd2', roof: '#3fae5a', style: 'tall', doorX: 75, doorZ: 15 },
  { id: 'esport', owner: 'Эспорт', gx: 20, gz: 36, w: 3, h: 3, wall: '#e1eaf8', roof: '#3a5fc0', style: 'tall', doorX: 21, doorZ: 39 },
  { id: 'bud', owner: 'Бад', gx: 14, gz: 48, w: 3, h: 3, wall: '#fdf2d0', roof: '#eabb3a', style: 'small', doorX: 15, doorZ: 51 },
  { id: 'rooney', owner: 'Руни', gx: 48, gz: 40, w: 3, h: 3, wall: '#d8e8c8', roof: '#4a8a5a', style: 'cabin', doorX: 49, doorZ: 43 },
  { id: 'marina', owner: 'Марина', gx: 56, gz: 80, w: 3, h: 3, wall: '#c8e8f8', roof: '#3a7fc0', style: 'small', doorX: 57, doorZ: 83 },
  { id: 'frita', owner: 'Фрита', gx: 64, gz: 82, w: 3, h: 3, wall: '#f8d8e8', roof: '#c05a8a', style: 'tall', doorX: 65, doorZ: 85 },
  { id: 'hazel', owner: 'Фундук', gx: 72, gz: 80, w: 3, h: 3, wall: '#e8e0f8', roof: '#6a4ac0', style: 'small', doorX: 73, doorZ: 83 },
];

/** Дома, которые можно выбрать в вступлении. Это свободные участки без привязанных жителей. */
export const PLAYER_HOUSE_IDS = ['rooney', 'marina', 'frita', 'hazel'] as const;
export type PlayerHouseId = typeof PLAYER_HOUSE_IDS[number];

const DEFAULT_HOUSES: HouseData[] = houses.map((h) => ({ ...h }));
const DEFAULT_MAILBOX: Spot = { gx: 57, gz: 16 };
const DEFAULT_HOME_GYROID: Spot = { gx: 62, gz: 16 };
const DEFAULT_PICKET_FENCES: Spot[] = [
  { gx: 57, gz: 12 }, { gx: 57, gz: 13 },
  { gx: 62, gz: 12 }, { gx: 62, gz: 13 },
];

let activePlayerHouseId: PlayerHouseId | null = null;

export const houseAt = new Map<number, HouseData>();
export const signs: (Spot & { owner: string })[] = [];
export const fences: Spot[] = [];
export const picketFences: Spot[] = [];
export const rocks: Spot[] = [];
export const bushes: Spot[] = [];
export const flowers: FlowerData[] = [];
export const trees: TreeData[] = [];
export const treeAt = new Map<number, TreeData>();
export const weeds: WeedData[] = [];
export const weedAt = new Map<number, WeedData>();
export const holes: HoleData[] = [];
export const holeAt = new Map<number, HoleData>();
export const saplings: SaplingData[] = [];
export const saplingAt = new Map<number, SaplingData>();
export const groundItems: GroundItem[] = [];

let nextTreeId = 1;
let nextHoleId = 1;
let nextSaplingId = 1;

let onChange: (() => void) | null = null;
export function setWorldListener(fn: () => void) { onChange = fn; }
export function worldChanged() { onChange?.(); }

export function tileAtWorld(x: number, z: number): number {
  const gx = Math.floor(x), gz = Math.floor(z);
  return inTown(gx, gz) ? tiles[key(gx, gz)] : T.WATER;
}

export function isBlocked(gx: number, gz: number): boolean {
  if (!inTown(gx, gz)) return true;
  const i = key(gx, gz);
  return blocked[i] === 1 || tiles[i] === T.WATER;
}

export function canStand(x: number, z: number, r = 0.28): boolean {
  return !isBlocked(Math.floor(x - r), Math.floor(z - r))
    && !isBlocked(Math.floor(x + r), Math.floor(z - r))
    && !isBlocked(Math.floor(x - r), Math.floor(z + r))
    && !isBlocked(Math.floor(x + r), Math.floor(z + r));
}

export function acreOf(x: number, z: number) {
  return {
    ac: Math.max(0, Math.min(4, Math.floor(x / ACRE))),
    ar: Math.max(0, Math.min(5, Math.floor(z / ACRE))),
  };
}
export function acreLabel(ac: number, ar: number) { return `${ROWS[ar]}-${ac + 1}`; }
export function villagersInAcre(ac: number, ar: number): string[] {
  return VILLAGERS.filter((v) => { const a = acreOf(v.home.x, v.home.z); return a.ac === ac && a.ar === ar; }).map((v) => v.name);
}

/** Плавный профиль арки каменного моста (высота Y настила по X) — мост лежит поперёк реки на строке z. */
export function bridgeHeightAt(x: number, z: number): number {
  const gz = Math.floor(z);
  if (!BRIDGE_ROWS.includes(gz)) return 0;
  const span = riverSpanAt(gz);
  if (!span) return 0;
  const x0 = span.x0 - 0.35;
  const x1 = span.x1 + 1.35;
  if (x < x0 || x > x1) return 0;
  const u = (x - x0) / (x1 - x0);
  return Math.sin(u * Math.PI) * 0.24;
}

/** Низкая оригинальная платформа obj_busstop0. Края плавно поднимаются
 *  от земли, поэтому на остановку можно войти пешком без прыжка. */
export function busStopHeightAt(x: number, z: number): number {
  const dx = Math.abs(x - BUS_STOP.x), dz = Math.abs(z - BUS_STOP.z);
  const edge = Math.min(BUS_STOP_HALF_X - dx, BUS_STOP_HALF_Z - dz);
  if (edge < -0.32) return 0;
  const u = Math.max(0, Math.min(1, (edge + 0.32) / 0.32));
  return BUS_STOP_HEIGHT * u;
}

export function groundHeightAt(x: number, z: number): number {
  return Math.max(bridgeHeightAt(x, z), busStopHeightAt(x, z));
}

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng = mulberry32(20010414);
const rand = () => rng();
const randi = (n: number) => Math.floor(rng() * n);
const chance = (p: number) => rng() < p;

function block(gx: number, gz: number) { if (inTown(gx, gz)) blocked[key(gx, gz)] = 1; }
function unblock(gx: number, gz: number) { if (inTown(gx, gz)) blocked[key(gx, gz)] = 0; }
const isFree = (gx: number, gz: number) => inTown(gx, gz) && tiles[key(gx, gz)] === T.GRASS && blocked[key(gx, gz)] === 0;

function restoreDefaultHouseLayout() {
  for (let i = 0; i < houses.length; i++) Object.assign(houses[i], DEFAULT_HOUSES[i]);
  Object.assign(MAILBOX, DEFAULT_MAILBOX);
  Object.assign(HOME_GYROID, DEFAULT_HOME_GYROID);
  picketFences.length = 0;
  for (const p of DEFAULT_PICKET_FENCES) picketFences.push({ ...p });
  activePlayerHouseId = null;
}

function rebuildHouseLookup() {
  houseAt.clear();
  for (const h of houses) {
    for (let x = h.gx; x < h.gx + h.w; x++) for (let z = h.gz; z < h.gz + h.h; z++) houseAt.set(key(x, z), h);
    for (let dz = 0; dz <= 2; dz++) {
      const k = key(h.doorX, h.doorZ + dz);
      if (!houseAt.has(k)) houseAt.set(k, h);
    }
  }
}

function rebuildHouseSigns() {
  // Временные геометрические таблички у домов удалены: оригинальные модели
  // уже содержат собственные вывески, а лишние столбики только заслоняли фасады.
  signs.length = 0;
}

export function getPlayerHouseId(): PlayerHouseId | null {
  return activePlayerHouseId;
}

export function getPlayerHouse(): HouseData {
  return houses.find((h) => h.id === 'home') ?? DEFAULT_HOUSES.find((h) => h.id === 'home')!;
}

export function getHomeExitPosition(): { x: number; z: number; rot: number } {
  const h = getPlayerHouse();
  return { x: h.doorX + 0.5, z: h.doorZ + 2.5, rot: 0 };
}

/** Переносит дом игрока на выбранный свободный участок и перестраивает связанные объекты мира. */
export function assignPlayerHouse(id: PlayerHouseId | null): boolean {
  const oldSigns = signs.map((s) => ({ ...s }));
  const oldPickets = picketFences.map((p) => ({ ...p }));
  const oldMailbox = { ...MAILBOX };
  const oldGyroid = { ...HOME_GYROID };

  restoreDefaultHouseLayout();

  if (id && (PLAYER_HOUSE_IDS as readonly string[]).includes(id)) {
    const target = houses.find((h) => h.id === id);
    const original = houses.find((h) => h.id === 'home');
    if (!target || !original) return false;

    original.id = 'vacant';
    original.owner = 'Свободный дом';
    target.id = 'home';
    target.owner = 'Ваш дом';
    activePlayerHouseId = id;

    MAILBOX.gx = target.doorX - 3;
    MAILBOX.gz = target.doorZ + 1;
    HOME_GYROID.gx = target.doorX + 2;
    HOME_GYROID.gz = target.doorZ + 1;

    picketFences.length = 0;
    for (let dz = 0; dz <= 1; dz++) {
      picketFences.push({ gx: target.gx - 1, gz: target.gz + dz });
      picketFences.push({ gx: target.gx + target.w, gz: target.gz + dz });
    }
  }

  rebuildHouseLookup();
  rebuildHouseSigns();

  // Старые объекты больше не занимают клетки; новые — занимают.
  for (const s of oldSigns) unblock(s.gx, s.gz);
  for (const p of oldPickets) unblock(p.gx, p.gz);
  unblock(oldMailbox.gx, oldMailbox.gz);
  unblock(oldGyroid.gx, oldGyroid.gz);

  for (const h of houses) {
    if (h.id === 'station') continue;
    for (let x = h.gx; x < h.gx + h.w; x++) for (let z = h.gz; z < h.gz + h.h; z++) block(x, z);
  }
  for (const p of picketFences) block(p.gx, p.gz);
  block(MAILBOX.gx, MAILBOX.gz);
  block(HOME_GYROID.gx, HOME_GYROID.gz);

  worldChanged();
  return id === null || activePlayerHouseId === id;
}

const FRUIT_BY_AREA: { x0: number; z0: number; x1: number; z1: number; fruit: FruitId }[] = [
  { x0: 44, z0: 0, x1: 80, z1: 32, fruit: 'cherry' },   // восток-север: вишня
  { x0: 44, z0: 32, x1: 80, z1: 60, fruit: 'apple' },   // восток-центр: яблоки
  { x0: 44, z0: 60, x1: 80, z1: 90, fruit: 'peach' },   // восток-юг у моря: персики
  { x0: 0, z0: 0, x1: 27, z1: 32, fruit: 'pear' },      // запад-север: груши
  { x0: 0, z0: 32, x1: 27, z1: 60, fruit: 'orange' },   // запад-центр: апельсины
  { x0: 0, z0: 60, x1: 80, z1: 90, fruit: 'peach' },    // юг у моря: персики
  { x0: 31, z0: 31, x1: 39, z1: 89, fruit: 'cherry' },  // полоса между рукавами реки: вишня
];
function fruitFor(gx: number, gz: number): FruitId {
  const f = FRUIT_BY_AREA.find((a) => gx >= a.x0 && gx < a.x1 && gz >= a.z0 && gz < a.z1);
  return f ? f.fruit : 'cherry';
}

function generate() {
  rng = mulberry32(20010414);
  tiles.fill(T.GRASS); blocked.fill(0);
  houseAt.clear(); signs.length = 0; fences.length = 0; picketFences.length = 0;
  rocks.length = 0; bushes.length = 0; flowers.length = 0;
  trees.length = 0; treeAt.clear(); weeds.length = 0; weedAt.clear();
  holes.length = 0; holeAt.clear(); saplings.length = 0; saplingAt.clear();
  groundItems.length = 0;
  nextTreeId = 1; nextHoleId = 1; nextSaplingId = 1;

  // Море на юге (волнистый берег) + S-образная река Forest + мосты + пруды
  for (let gz = 0; gz < TOWN_H; gz++) for (let gx = 0; gx < TOWN_W; gx++) {
    const wave = SEA_Z + (Math.abs(Math.sin(gx * 12.9898) * 43758.5453) % 1 > 0.5 ? 1 : 0);
    if (gz >= wave || isRiverCell(gx, gz)) tiles[key(gx, gz)] = T.WATER;
  }
  for (const z of BRIDGE_ROWS) {
    const span = riverSpanAt(z);
    if (span) for (let x = span.x0; x <= span.x1; x++) tiles[key(x, z)] = T.BRIDGE;
  }
  for (const pond of PONDS) {
    for (let gz = 0; gz < TOWN_H; gz++) for (let gx = 0; gx < TOWN_W; gx++) {
      const dx = (gx + 0.5 - pond.x) / pond.rx, dz = (gz + 0.5 - pond.z) / pond.rz;
      if (dx * dx + dz * dz <= 1) tiles[key(gx, gz)] = T.WATER;
    }
  }

  // Видимые земляные берты: север, запад и восток непроходимы.
  // Юг остаётся открытым к морю, но вода уже блокирует шаги за берег.
  for (let z = 0; z < TOWN_H; z++) { block(0, z); block(1, z); block(TOWN_W - 2, z); block(TOWN_W - 1, z); }
  for (let x = 0; x < TOWN_W; x++) { block(x, 0); block(x, 1); }

  // Северная площадь с фонтаном (как на карте Forest) + дорожки к вокзалу, дому и магазину
  for (let x = PLAZA.gx; x <= PLAZA_END.gx; x++) for (let z = PLAZA.gz; z <= PLAZA_END.gz; z++) tiles[key(x, z)] = T.PLAZA;
  // Площадь тянется до двери мэрии (doorZ=9) и до дома игрока
  for (let x = 38; x <= 46; x++) for (let z = 9; z <= PLAZA.gz - 1; z++) tiles[key(x, z)] = T.PLAZA;
  for (let x = 54; x <= 62; x++) for (let z = 12; z <= 19; z++) tiles[key(x, z)] = T.PLAZA;
  for (let z = 5; z <= PLAZA.gz - 1; z++) for (const x of [26, 27, 42, 43, 44, 49, 50]) tiles[key(x, z)] = T.PLAZA; // дорожки: к вокзалу, мэрии, фонтану
  for (let x = 55; x <= 60; x++) for (let z = 15; z <= 18; z++) tiles[key(x, z)] = T.PLAZA;   // к дому игрока
  for (let x = 55; x <= 66; x++) for (let z = 19; z <= 24; z++) if (x <= 58 || z >= 22) tiles[key(x, z)] = T.PLAZA; // к магазину

  // Здания. Остановка — отдельная проходимая платформа (см. busStopHeightAt),
  // поэтому её прямоугольник HouseData не должен создавать невидимых стен.
  for (const h of houses) {
    if (h.id === 'station') continue;
    // Коллизии повторяют visBbox оригинальной модели, а не прямоугольник карты.
    let x0 = h.gx, x1 = h.gx + h.w - 1, z0 = h.gz, z1 = h.gz + h.h - 1;
    if (h.id === 'home') { x0 = h.gx + 1; x1 = h.gx + h.w - 1; }
    else if (h.id === 'nook') { z0 = h.gz + 1; z1 = h.gz + 2; }
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { block(x, z); houseAt.set(key(x, z), h); }
    // Клетки двери и подхода к ней (2 клетки к югу) тоже ссылаются на дом — иначе «E — войти» не срабатывает
    for (let dz = 0; dz <= 2; dz++) { const k = key(h.doorX, h.doorZ + dz); if (!houseAt.has(k)) houseAt.set(k, h); }
  }
  // Автобус после вступления уезжает; на дороге не остаётся невидимой коллизии.

  // Почтовый ящик, декоративный гироид у двери, доска объявлений NOTICE, колодец, банка «Dump», знак свалки
  block(MAILBOX.gx, MAILBOX.gz);
  block(HOME_GYROID.gx, HOME_GYROID.gz);
  for (let x = BOARD.gx - 1; x <= BOARD.gx + 1; x++) block(x, BOARD.gz);
  // Фонтан занимает 3×3 клетки в центре площади
  for (let x = WELL.gx - 1; x <= WELL.gx + 1; x++) for (let z = WELL.gz - 1; z <= WELL.gz + 1; z++) block(x, z);
  block(DUMP_CAN.gx, DUMP_CAN.gz);
  block(DUMP_SIGN.gx, DUMP_SIGN.gz);

  // Белый заборчик возле вашего дома (как на кадрах v2_s01.jpg!)
  for (const p of [{ gx: 57, gz: 12 }, { gx: 57, gz: 13 }, { gx: 62, gz: 12 }, { gx: 62, gz: 13 }]) {
    picketFences.push(p); block(p.gx, p.gz);
  }

  // Забор Бака и ограда свалки
  for (const x of [68, 69, 70, 72, 73, 74]) { fences.push({ gx: x, gz: 9 }); block(x, 9); }
  for (let x = DUMP.x0; x <= DUMP.x1; x++) for (let z = DUMP.z0; z <= DUMP.z1; z++) {
    const interior = x > DUMP.x0 && x < DUMP.x1 && z > DUMP.z0 && z < DUMP.z1;
    const gate = z === DUMP.z1 && x > DUMP.x0 && x < DUMP.x1;
    if (!interior && !gate) { fences.push({ gx: x, gz: z }); block(x, z); }
  }

  // Защищённые клетки: перед дверями, точка появления, концы мостов, берег реки
  const prot = new Set<number>();
  const protect = (gx: number, gz: number, r = 1) => {
    for (let x = gx - r; x <= gx + r; x++) for (let z = gz - r; z <= gz + r; z++) prot.add(key(x, z));
  };
  for (const h of houses) { protect(h.doorX, h.doorZ + 2, 2); protect(h.doorX, h.doorZ + 4, 2); }
  protect(Math.floor(SPAWN.x), Math.floor(SPAWN.z), 3);
  protect(BOARD.gx, BOARD.gz, 1);
  for (const z of BRIDGE_ROWS) {
    const span = riverSpanAt(z);
    if (span) for (let x = span.x0 - 2; x <= span.x1 + 2; x++) prot.add(key(x, z));
  }
  const nearWater = (gx: number, gz: number) => {
    for (let x = gx - 1; x <= gx + 1; x++) for (let z = gz - 1; z <= gz + 1; z++) {
      if (inTown(x, z) && tiles[key(x, z)] === T.WATER) return true;
    }
    return false;
  };
  const nearHouse = (gx: number, gz: number) => {
    for (let x = gx - 1; x <= gx + 1; x++) for (let z = gz - 1; z <= gz + 1; z++) if (houseAt.has(key(x, z))) return true;
    return false;
  };
  const inPlaza = (gx: number, gz: number) =>
    (gx >= PLAZA.gx - 1 && gx <= PLAZA_END.gx + 1 && gz >= PLAZA.gz - 1 && gz <= PLAZA_END.gz + 2)
    || (gx >= 55 && gx <= 61 && gz >= 14 && gz <= 19); // площадка у дома игрока
  const inDump = (gx: number, gz: number) => gx >= DUMP.x0 - 1 && gx <= DUMP.x1 + 1 && gz >= DUMP.z0 - 1 && gz <= DUMP.z1 + 2;

  // Деревья (с дистанцией минимум 1 клетка друг от друга и от воды!)
  const all: Spot[] = [];
  for (let gz = 2; gz < TOWN_H; gz++) for (let gx = 0; gx < TOWN_W; gx++) all.push({ gx, gz });
  for (let i = all.length - 1; i > 0; i--) { const j = randi(i + 1); [all[i], all[j]] = [all[j], all[i]]; }
  const limit = Array.from({ length: 30 }, () => 6 + randi(4));
  const count = new Array(30).fill(0);
  const treeTiles = new Set<number>();
  for (const { gx, gz } of all) {
    const ac = Math.floor(gx / ACRE), ar = Math.floor(gz / ACRE), ai = ar * 5 + ac;
    if (count[ai] >= limit[ai]) continue;
    if (!isFree(gx, gz) || prot.has(key(gx, gz)) || nearHouse(gx, gz) || nearWater(gx, gz) || inPlaza(gx, gz) || inDump(gx, gz)) continue;
    if (gz >= SEA_Z - 2) continue; // пляж у моря — без деревьев
    let adjTree = false;
    for (let dx = -1; dx <= 1 && !adjTree; dx++) for (let dz = -1; dz <= 1; dz++) {
      if ((dx || dz) && treeTiles.has(key(gx + dx, gz + dz))) adjTree = true;
    }
    if (adjTree) continue;
    const r = rand();
    // Ели как в AC:GC — преимущественно в северной половине города!
    const kind: TreeKind = gz < 48 && r < 0.22 ? 'cedar' : r < 0.44 ? 'hardwood' : 'fruit';
    const hr = rand();
    const hidden: HiddenDrop = kind === 'cedar' ? (hr < 0.28 ? 'bells' : 'none') : hr < 0.35 ? 'bells' : hr < 0.48 ? 'furniture' : 'none';
    const tree: TreeData = {
      id: nextTreeId++, gx, gz, kind,
      fruit: kind === 'fruit' ? fruitFor(gx, gz) : undefined,
      fruitCount: kind === 'fruit' ? 3 : 0, regrowAt: 0, hidden, hiddenUsed: false,
      rot: rand() * Math.PI * 2, scale: 0.94 + rand() * 0.14,
    };
    trees.push(tree); treeAt.set(key(gx, gz), tree); treeTiles.add(key(gx, gz)); block(gx, gz); count[ai]++;
  }

  // Камни и кусты
  const removables: { gx: number; gz: number; type: 'tree' | 'rock' | 'bush' | 'removed' }[] = trees.map((t) => ({ gx: t.gx, gz: t.gz, type: 'tree' as const }));
  const place = (n: number, arr: Spot[], type: 'rock' | 'bush') => {
    let tries = 0;
    while (arr.length < n && tries++ < 4000) {
      const gx = randi(TOWN_W), gz = 2 + randi(TOWN_H - 2);
      if (!isFree(gx, gz) || prot.has(key(gx, gz)) || nearHouse(gx, gz) || nearWater(gx, gz) || inPlaza(gx, gz) || inDump(gx, gz)) continue;
      if (treeTiles.has(key(gx, gz))) continue;
      arr.push({ gx, gz }); block(gx, gz); removables.push({ gx, gz, type });
    }
  };
  place(14, rocks, 'rock');
  place(32, bushes, 'bush');

  // Гарантия проходимости
  const reach = () => {
    const seen = new Uint8Array(TOWN_W * TOWN_H);
    const q: number[] = [key(Math.floor(SPAWN.x), Math.floor(SPAWN.z))];
    seen[q[0]] = 1;
    for (let qi = 0; qi < q.length; qi++) {
      const i = q[qi], gx = i % TOWN_W, gz = Math.floor(i / TOWN_W);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = gx + dx, z = gz + dz;
        if (!inTown(x, z)) continue;
        const k = key(x, z);
        if (seen[k] || isBlocked(x, z)) continue;
        seen[k] = 1; q.push(k);
      }
    }
    return seen;
  };
  for (let guard = 0; guard < 600; guard++) {
    const seen = reach();
    let fixed = false;
    for (const r of removables) {
      if (r.type === 'removed') continue;
      const k = key(r.gx, r.gz);
      let adjReach = false, adjUnreach = false;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = r.gx + dx, z = r.gz + dz;
        if (!inTown(x, z) || isBlocked(x, z)) continue;
        if (seen[key(x, z)]) adjReach = true; else adjUnreach = true;
      }
      if (adjReach && adjUnreach) {
        const ti = trees.findIndex((t) => t.gx === r.gx && t.gz === r.gz);
        if (ti >= 0) { treeAt.delete(k); trees.splice(ti, 1); }
        const ri = rocks.findIndex((t) => t.gx === r.gx && t.gz === r.gz); if (ri >= 0) rocks.splice(ri, 1);
        const bi = bushes.findIndex((t) => t.gx === r.gx && t.gz === r.gz); if (bi >= 0) bushes.splice(bi, 1);
        unblock(r.gx, r.gz); r.type = 'removed'; fixed = true; break;
      }
    }
    if (!fixed) break;
  }

  const seen = reach();
  const freeTiles: Spot[] = [];
  for (let gz = 2; gz < TOWN_H; gz++) for (let gx = 0; gx < TOWN_W; gx++) {
    const k = key(gx, gz);
    if (tiles[k] === T.GRASS && !blocked[k] && seen[k]) freeTiles.push({ gx, gz });
  }
  for (let i = freeTiles.length - 1; i > 0; i--) { const j = randi(i + 1); [freeTiles[i], freeTiles[j]] = [freeTiles[j], freeTiles[i]]; }

  // Сорняки (3 варианта спрайта из weed.png!)
  let wid = 1;
  for (const { gx, gz } of freeTiles) {
    if (weeds.length >= 200) break;
    if (prot.has(key(gx, gz)) || chance(0.25)) continue;
    const x = gx + 0.32 + rand() * 0.36, z = gz + 0.32 + rand() * 0.36;
    const w: WeedData = {
      id: wid++, gx, gz, x, z,
      variant: (randi(3) as 0 | 1 | 2),
      scale: 0.9 + rand() * 0.28,
      removed: false,
    };
    weeds.push(w); weedAt.set(key(gx, gz), w);
  }

  // Зарытые клады со звёздочками (можно откопать лопатой!)
  const treasures: { gx: number; gz: number; item: ItemId; value?: number }[] = [
    { gx: 52, gz: 20, item: 'bells', value: 1000 },   // на площади
    { gx: 36, gz: 40, item: 'gyroid_blue' },          // западный берег реки
    { gx: 60, gz: 55, item: 'gyroid_green' },         // восточная роща
    { gx: 34, gz: 70, item: 'aloe' },                // юг
    { gx: 70, gz: 40, item: 'bells', value: 500 },    // восток
    { gx: 10, gz: 30, item: 'lamp' },                // запад
  ];
  for (const tr of treasures) {
    if (isFree(tr.gx, tr.gz) && !weedAt.has(key(tr.gx, tr.gz))) {
      const h: HoleData = { id: nextHoleId++, gx: tr.gx, gz: tr.gz, kind: 'buried', buriedItem: tr.item, buriedValue: tr.value };
      holes.push(h);
      holeAt.set(key(tr.gx, tr.gz), h);
    }
  }

  // 2 бумажки на свалке (как в видео v3_s04.jpg!)
  spawnGroundItem('aloe', 9.5, 59.5, { rest: true });
  spawnGroundItem('peach', 11.2, 61.0, { rest: true });

  // Цветы по геймплейному правилу AC:CF — кластеры по клеткам сетки (3-7 цветков одного вида, 80% одного цвета)
  generateStarterFlowers(freeTiles, rand, randi);
}

/* ---- Механика лопаты: копать, засыпать, закапывать и сажать деревья ---- */
export function canDigAt(gx: number, gz: number): boolean {
  if (!inTown(gx, gz)) return false;
  const k = key(gx, gz);
  if (tiles[k] !== T.GRASS) return false;
  if (blocked[k] === 1) return false;
  if (saplingAt.has(k)) return false;
  return true;
}

export function digAt(gx: number, gz: number): { status: 'dug' | 'unearthed' | 'filled' | 'blocked'; item?: ItemId; value?: number } {
  const k = key(gx, gz);
  const existing = holeAt.get(k);
  if (existing) {
    if (existing.kind === 'buried') {
      const item = existing.buriedItem ?? 'bells';
      const value = existing.buriedValue ?? 100;
      const idx = holes.findIndex((h) => h.id === existing.id);
      if (idx >= 0) holes.splice(idx, 1);
      holeAt.delete(k);
      worldChanged();
      return { status: 'unearthed', item, value };
    }
    // Пустая яма — засыпаем обратно!
    fillHole(gx, gz);
    return { status: 'filled' };
  }
  if (!canDigAt(gx, gz)) return { status: 'blocked' };
  // Если в клетке сорняк — убираем его
  const w = weedAt.get(k);
  if (w && !w.removed) w.removed = true;
  const h: HoleData = { id: nextHoleId++, gx, gz, kind: 'empty' };
  holes.push(h);
  holeAt.set(k, h);
  block(gx, gz); // через выкопанную яму нельзя пройти, как в AC:GC!
  worldChanged();
  return { status: 'dug' };
}

export function fillHole(gx: number, gz: number): boolean {
  const k = key(gx, gz);
  const existing = holeAt.get(k);
  if (!existing || existing.kind !== 'empty') return false;
  const idx = holes.findIndex((h) => h.id === existing.id);
  if (idx >= 0) holes.splice(idx, 1);
  holeAt.delete(k);
  unblock(gx, gz);
  worldChanged();
  return true;
}

/** Закапывает предмет в пустую яму: фрукт/саженец превращается в росток дерева, остальное — в клад-звёздочку! */
export function buryInHole(gx: number, gz: number, item: ItemId, value?: number): 'sapling' | 'buried' | null {
  const k = key(gx, gz);
  const existing = holeAt.get(k);
  if (!existing || existing.kind !== 'empty') return null;

  const fruitList: ItemId[] = ['cherry', 'apple', 'peach', 'pear', 'orange'];
  if (fruitList.includes(item) || item === 'sapling') {
    const idx = holes.findIndex((h) => h.id === existing.id);
    if (idx >= 0) holes.splice(idx, 1);
    holeAt.delete(k);
    unblock(gx, gz);
    const sap: SaplingData = {
      id: nextSaplingId++,
      gx, gz,
      kind: item === 'sapling' ? 'hardwood' : 'fruit',
      fruit: item === 'sapling' ? undefined : (item as FruitId),
      plantedAt: now(),
      growMinutes: 60, // вырастает через 1 игровой час (кнопка «+1 час» в паузе) или ~75 сек реального времени
    };
    saplings.push(sap);
    saplingAt.set(k, sap);
    worldChanged();
    return 'sapling';
  }

  existing.kind = 'buried';
  existing.buriedItem = item;
  existing.buriedValue = value;
  unblock(gx, gz); // по зарытой звёздочке можно ходить!
  worldChanged();
  return 'buried';
}

export function promoteSapling(sap: SaplingData) {
  const k = key(sap.gx, sap.gz);
  const idx = saplings.findIndex((s) => s.id === sap.id);
  if (idx >= 0) saplings.splice(idx, 1);
  saplingAt.delete(k);
  if (!treeAt.has(k) && tiles[k] === T.GRASS) {
    const tr: TreeData = {
      id: nextTreeId++,
      gx: sap.gx, gz: sap.gz,
      kind: sap.kind,
      fruit: sap.fruit,
      fruitCount: sap.kind === 'fruit' ? 3 : 0,
      regrowAt: 0,
      hidden: sap.kind === 'fruit' ? 'none' : 'bells',
      hiddenUsed: false,
      rot: (sap.id * 1.7) % (Math.PI * 2),
      scale: 1.0,
    };
    trees.push(tr);
    treeAt.set(k, tr);
    block(sap.gx, sap.gz);
  }
  worldChanged();
}

export function growAllSaplings(): number {
  const list = [...saplings];
  for (const s of list) promoteSapling(s);
  return list.length;
}

export function findFacingEmptyHole(x: number, z: number, rot: number): HoleData | null {
  const dx = Math.sin(rot), dz = Math.cos(rot);
  for (const dist of [0.95, 1.35, 0.55]) {
    const gx = Math.floor(x + dx * dist), gz = Math.floor(z + dz * dist);
    const h = holeAt.get(key(gx, gz));
    if (h && h.kind === 'empty') return h;
  }
  return null;
}

export function findWaterInFront(x: number, z: number, rot: number): { x: number; z: number; isPond: boolean } | null {
  const dx = Math.sin(rot), dz = Math.cos(rot);
  for (const dist of [1.2, 1.7, 2.2]) {
    const wx = x + dx * dist, wz = z + dz * dist;
    const gx = Math.floor(wx), gz = Math.floor(wz);
    if (inTown(gx, gz) && tiles[key(gx, gz)] === T.WATER) {
      const isPond = PONDS.some((p) => {
        const pdx = (wx - p.x) / p.rx, pdz = (wz - p.z) / p.rz;
        return pdx * pdx + pdz * pdz <= 1.2;
      });
      return { x: wx, z: wz, isPond };
    }
  }
  return null;
}

export function baseYOf(kind: ItemId): number {
  switch (kind) {
    case 'cherry': return 0.14;
    case 'apple': case 'peach': case 'pear': case 'orange': return 0.2;
    case 'bells': return 0.18;
    case 'coin': return 0.05;
    case 'stationery': return 0.04;
    case 'present': return 0.19;
    case 'sapling': return 0.02;
    case 'weed': return 0.01;
    case 'shovel': case 'rod': case 'net': case 'axe': case 'umbrella': case 'watering_can': return 0.1;
    case 'wall_library': case 'wall_concrete': case 'wall_brick':
    case 'floor_citrus': case 'floor_tatami': case 'floor_stone': return 0.12;
    case 'fish_crucian': case 'fish_carp': case 'fish_bass': case 'fish_largebass':
    case 'fish_crawfish': case 'fish_goldfish': case 'fish_redsnapper': case 'fish_barred': return 0.14;
    case 'bug_yellow': case 'bug_monarch': case 'bug_ladybug': case 'bug_beetle': return 0.14;
    default: return 0;
  }
}

let itemId = 1;
export function spawnGroundItem(kind: ItemId, x: number, z: number, opts: Partial<GroundItem> = {}): GroundItem {
  const it: GroundItem = {
    id: itemId++, kind, value: 0, x, y: baseYOf(kind), z, vx: 0, vy: 0, vz: 0,
    rest: true, bounces: 0, picked: false, pickT: 0, pickFrom: null,
    rot: 0, homeX: x, homeZ: z, ...opts,
  };
  groundItems.push(it);
  worldChanged();
  return it;
}

export function removeGroundItem(id: number) {
  const i = groundItems.findIndex((g) => g.id === id);
  if (i >= 0) groundItems.splice(i, 1);
  worldChanged();
}

export function resetWorld() {
  restoreDefaultHouseLayout();
  generate();
  worldChanged();
}

generate();
