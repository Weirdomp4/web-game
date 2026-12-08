import { create } from 'zustand';
import {
  ITEMS, INVENTORY_SIZE, LETTER_SIZE, MAILBOX_SIZE,
  isTool, isWall, isFloor, isFurn, itemName,
} from './items';
import { VILLAGER_MAP, hooks, buildScript } from './villagers';
import { emit } from './events';
import { now, runtime } from './runtime';
import { audio } from './audio';
import { assignPlayerHouse, flowers, growAllSaplings, resetWorld, PLAYER_HOUSE_IDS, SPAWN, type PlayerHouseId } from './world';
import { ambientLetter, buildReplyLetter } from './mail';
import { flowerDailyUpdate, waterAllFlowers, rebuildFlowerIndex } from './flowers';
import type {
  BoardEntry, BoyHairStyle, BoyHeadVariant, BugId, CameraMode, DialogueChoice, DialogueState,
  FishId, FloorId, FlowerData, FurnId, Gender, HairColorId, InventoryMode, InventoryTab,
  InvSlot, ItemId, Letter, LocationId, PendingReply, PlacedFurniture, QuestState,
  IntroStage, RadioTrack, ShirtPatternId, ShopItem, Stats, Toast, ToolId, VillagerId, WallId, WeatherKind,
} from './types';
import { BOY_HAIR_IDS, HAIR_COLOR_MAP } from '../three/boyHeads';

const SAVE_KEY = 'dobutno-mori-browser-v2';

export type Phase = import('./types').Phase;
export type IrisState = 'open' | 'closing' | 'closed' | 'opening';

export interface GameState {
  phase: Phase;
  paused: boolean;
  /** Этап вступления новой игры (AC:CF): title → bus → rover → house → walk → office → done */
  introStage: IntroStage;
  introHouseIdx: number; // какой дом выбран на карте (индекс в списке кандидатов)
  homeHouseId: PlayerHouseId | null; // свободный участок, ставший домом игрока
  /** Без стандартных значений по умолчанию — игрок сам вводит имя и название города/острова! */
  townName: string;
  playerName: string;
  gender: Gender;
  boyHair: BoyHairStyle;
  boyHeadVariant: BoyHeadVariant;
  boyHairColor: HairColorId;
  faceStyle: number; // 0..7 (FaceTex.arc: boy 0..7, girl 8..15)
  skinTone: number;  // 0..7 (Palette.arc: 0..7)
  shoeStyle: number; // 0..19 (FaceTex.arc 34..53 + Palette.arc 72..91)
  cameraMode: CameraMode;
  shirtPattern: ShirtPatternId;
  minutes: number; // минут с полуночи (8:12 = 492, как в новых видео)

  // Локация и iris-переход
  location: LocationId;
  iris: IrisState;

  // Погода: почасовые броски, дождь приглушает свет и шумит (зонтик пригодится!)
  weather: WeatherKind;
  weatherLeft: number; // игровых минут до следующего броска погоды
  days: number; // счётчик игровых дней (для ежедневной почты)
  lastMailDay: number; // день, когда последний раз приходило «фоновое» письмо
  pendingReplies: PendingReply[]; // письма игрока, ожидающие ответа жителя
  writingLetter: { toName: string; toId: VillagerId | 'nook'; paper: Letter['paper'] } | null;

  // Инвентарь, инструмент в руках, перестановка слотов, почта и письма
  inventory: (InvSlot | null)[];
  equippedTool: ToolId | null;
  grabbedSlot: number | null;
  letters: (Letter | null)[];
  mailbox: (Letter | null)[];
  bells: number;

  // Состояние окон UI
  inventoryOpen: boolean;
  inventoryTab: InventoryTab;
  inventoryMode: InventoryMode;
  selectedSlot: number; // 0..14 — предметы, 100..109 — письма, 200..209 — ящик почты, -1 — экипированный инструмент
  submenuOpen: boolean;
  readingLetter: { source: 'letters' | 'mailbox'; index: number } | null;
  mapOpen: boolean;
  boardOpen: boolean;
  boardEntries: BoardEntry[];

  // Критерпедия (как в hi_fish.jpg)
  caughtFish: FishId[];
  caughtBugs: BugId[];

  // Дом игрока (как в hi_house.jpg)
  homeLights: boolean;
  homeWall: WallId;
  homeFloor: FloorId;
  homeRadio: RadioTrack;
  homeFurniture: PlacedFurniture[];

  // Магазин Nook 'n' Go (как в hi_nook.jpg)
  shopItems: ShopItem[];
  shopPreviewWall: WallId | null;
  shopPreviewFloor: FloorId | null;

  quest: QuestState;
  dialogue: DialogueState | null;
  toasts: Toast[];
  muted: boolean;
  worldVersion: number;
  hasSave: boolean;
  savedPreview: { playerName: string; townName: string; gender: Gender } | null;
  stats: Stats;
  prompt: string;

  setNames: (player: string, town: string) => void;
  setGender: (g: Gender) => void;
  setBoyHair: (style: BoyHairStyle) => void;
  setBoyHeadVariant: (v: BoyHeadVariant) => void;
  setBoyHairColor: (c: HairColorId) => void;
  setFaceStyle: (f: number) => void;
  setSkinTone: (t: number) => void;
  setShoeStyle: (s: number) => void;
  setShirtPattern: (p: ShirtPatternId) => void;
  toggleCameraMode: () => void;
  setPrompt: (p: string) => void;
  startGame: (fresh: boolean) => void;
  backToTitle: () => void;
  togglePause: () => void;
  setIntroStage: (st: IntroStage) => void;
  startNewGameIntro: () => void;

  // Переходы между городом / домом / Nook 'n' Go с круглым iris-переходом
  warpTo: (to: LocationId, x: number, z: number, rot: number, after?: () => void) => void;

  // Инвентарь / Почта / Продажа
  openInventory: (mode?: InventoryMode, tab?: InventoryTab) => void;
  setInventoryOpen: (b: boolean) => void;
  toggleInventory: () => void;
  setInventoryTab: (tab: InventoryTab) => void;
  selectSlot: (i: number) => void;
  setSubmenu: (b: boolean) => void;
  grabOrSwapSlot: (i: number) => void;
  equipFromSlot: (i: number) => void;
  unequipTool: () => void;
  unwrapPresentAt: (i: number) => void;

  // Письма и почтовый ящик
  openReadingLetter: (source: 'letters' | 'mailbox', index: number) => void;
  closeReadingLetter: () => void;
  takeLetterFromMailbox: (mailIdx: number) => void;
  detachGiftFromLetter: (source: 'letters' | 'mailbox', index: number) => void;
  deleteLetter: (source: 'letters' | 'mailbox', index: number) => void;

  // Написание писем жителям (кнопка «Ответить» при чтении)
  openLetterWriter: (toName: string, toId: VillagerId | 'nook', paper: Letter['paper']) => void;
  closeLetterWriter: () => void;
  sendLetter: (text: string) => void;

  // Погода
  toggleWeather: () => void;

  // Доска объявлений
  setBoardOpen: (b: boolean) => void;
  addBoardEntry: (text: string) => void;

  // Карта
  setMapOpen: (b: boolean) => void;
  toggleMap: () => void;

  // Предметы / деньги
  hasSpace: (id: ItemId) => boolean;
  addItem: (id: ItemId, n: number, value?: number, giftInside?: ItemId, giftValue?: number) => number;
  removeItemAt: (i: number, n: number) => void;
  removeItem: (id: ItemId, n: number) => boolean;
  hasItem: (id: ItemId) => boolean;
  addBells: (n: number) => void;
  recordFish: (id: FishId) => boolean;
  recordBug: (id: BugId) => boolean;

  // Дом игрока
  toggleHomeLights: () => void;
  setHomeRadio: (t: RadioTrack) => void;
  applyWallFromSlot: (i: number) => void;
  applyFloorFromSlot: (i: number) => void;
  placeFurnitureFromSlot: (i: number, x: number, z: number, rot: number) => void;
  pickupFurniture: (uid: number) => boolean;
  toggleFurnitureActive: (uid: number) => void;

  // Магазин Nook 'n' Go
  setShopPreview: (wall: WallId | null, floor: FloorId | null) => void;
  buyShopItem: (slotId: string) => boolean;
  startSellToNook: (slotIdx: number) => void;
  talkToNook: () => void;

  // Диалоги и уведомления
  showToast: (text: string, icon?: ItemId) => void;
  setQuest: (q: QuestState) => void;
  say: (lines: string[], tag?: string, tagColor?: string, opts?: { systemYellow?: boolean; choice?: { at: number; options: string[]; resolve: (i: number) => string[] }; onEnd?: (picked: number) => void }) => void;
  talkTo: (id: VillagerId) => void;
  advanceDialogue: () => void;
  pickOption: (i: number) => void;
  closeDialogue: () => void;

  bumpWorld: () => void;
  toggleMute: () => void;
  addMinutes: (n: number) => void;
  addStat: (k: keyof Stats, n?: number) => void;
  save: () => void;
}

let toastId = 1;
let furnUid = 100;
let warpTimer: number | null = null;

const emptyInventory = (): (InvSlot | null)[] => Array.from({ length: INVENTORY_SIZE }, () => null);
const emptyLetters = (n: number): (Letter | null)[] => Array.from({ length: n }, () => null);

const starterInventory = (): (InvSlot | null)[] => {
  const inv = emptyInventory();
  inv[0] = { id: 'umbrella', count: 1 };
  inv[1] = { id: 'net', count: 1 };
  inv[2] = { id: 'shovel', count: 1 };
  inv[3] = { id: 'rod', count: 1 };
  inv[4] = { id: 'cherry', count: 3 };
  inv[5] = { id: 'peach', count: 1 };
  inv[6] = { id: 'aloe', count: 1 };
  inv[7] = { id: 'bells', count: 1, value: 100 };
  inv[8] = { id: 'chair', count: 1 };
  return inv;
};

function makeStarterLetters(player: string, town: string): (Letter | null)[] {
  const arr = emptyLetters(LETTER_SIZE);
  arr[0] = {
    id: 'l_mom_1',
    from: 'Мама',
    header: `Дорогой(ая) ${player}!`,
    body: `Как тебе живётся в новом городке «${town}»? Не забывай тепло одеваться по утрам и есть побольше фруктов. Посылаю тебе спелый персик — можешь его съесть или закопать лопатой в ямку, чтобы выросло дерево!`,
    sign: 'С любовью, Мама',
    read: false,
    paper: 'rose',
    gift: { id: 'peach' },
  };
  arr[1] = {
    id: 'l_stella_1',
    from: 'Стелла',
    header: `Привет, ${player}!`,
    body: `Рада, что ты теперь живёшь в «${town}»! Заглядывай как-нибудь к моей бревенчатой хижине у пруда — у меня есть к тебе небольшая просьба.`,
    sign: 'Твоя соседка Стелла',
    read: false,
    paper: 'cream',
  };
  return arr;
}

function makeStarterMailbox(player: string, town: string): (Letter | null)[] {
  const arr = emptyLetters(MAILBOX_SIZE);
  arr[0] = {
    id: 'm_nook_welcome',
    from: 'Том Нук',
    header: `Уважаемый(ая) ${player}!`,
    body: `Добро пожаловать в «${town}»! Мой магазин Nook 'n' Go на востоке от вашего дома открыт каждый день. Заходите за мебелью, обоями, полами и продавайте фрукты или рыбу!`,
    sign: 'Ваш Том Нук',
    read: false,
    paper: 'leaf',
    gift: { id: 'sapling' },
  };
  arr[1] = {
    id: 'm_hra_gift',
    from: 'Академия Уюта',
    header: `Приветствуем, ${player}!`,
    body: `Мы оценили ваш новый дом в «${town}». Для хорошего настроения дарим вам музыкального гироида — поставьте его в комнате и нажмите E, чтобы он танцевал!`,
    sign: 'Служба доставки',
    read: false,
    paper: 'sky',
    gift: { id: 'gyroid_blue' },
  };
  arr[2] = {
    id: 'm_chip',
    from: 'Чип',
    header: `Эй, ${player}!`,
    body: `Говорят, в реке и пруду «${town}» отличный клёв! Возьми удочку в руки через карманы (Tab) и закинь поплавок клавишей E. Увидимся на турнире!`,
    sign: 'Рыбак Чип',
    read: false,
    paper: 'sky',
    gift: { id: 'bells', value: 500 },
  };
  return arr;
}

function makeStarterBoard(town: string): BoardEntry[] {
  const d = new Date();
  const fmt = (daysAgo: number) => {
    const dt = new Date(d.getTime() - daysAgo * 86400000);
    return dt.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  };
  return [
    {
      id: 1,
      date: fmt(38),
      text: `Добро пожаловать на доску объявлений «${town}»! Здесь жители делятся новостями. Нажмите «Написать», чтобы оставить собственную заметку.`,
      author: 'Мэрия',
    },
    {
      id: 2,
      date: fmt(24),
      text: '~ Осенний совет ~\nТрясите деревья (E), чтобы собирать фрукты и находить спрятанные колокольчики! А если выкопать ямку лопатой и закопать фрукт — вырастет новое дерево.',
      author: 'Стелла',
    },
    {
      id: 3,
      date: fmt(14),
      text: 'Итоги рыболовного турнира!\nЧемпион: Бак — поймал окуня длиной 58 см!\nПриз отправлен по почте.',
      author: 'Чип',
    },
    {
      id: 4,
      date: fmt(3),
      text: `Внимание! В Nook 'n' Go завезли обои «Бетонная стена», татами (8 матов), инструменты и праздничную мебель! Также скупаю вишни и рыбу по выгодной цене.`,
      author: 'Том Нук',
    },
  ];
}

function makeStarterHomeFurniture(): PlacedFurniture[] {
  return [
    { uid: 1, id: 'tv', x: 0.0, z: -2.25, rot: 0, active: true },
    { uid: 2, id: 'radio', x: 1.4, z: -2.25, rot: 0, active: true },
    { uid: 3, id: 'table', x: -1.7, z: -2.15, rot: 0 },
    { uid: 4, id: 'cake', x: -1.7, z: -0.4, rot: 0 },
    { uid: 5, id: 'chair', x: 2.15, z: -0.6, rot: -Math.PI / 2 },
    { uid: 6, id: 'lamp', x: -2.3, z: -2.2, rot: 0, active: true },
    { uid: 7, id: 'gyroid', x: 1.35, z: -0.95, rot: 0, active: true },
    { uid: 8, id: 'gyroid_blue', x: -1.65, z: 1.15, rot: 0.25, active: true },
    { uid: 9, id: 'gyroid_green', x: 1.4, z: 1.05, rot: -0.25, active: true },
  ];
}

function makeShopItems(): ShopItem[] {
  // Расположение полок Nook 'n' Go как в v3_s02.jpg!
  return [
    // Верхний ряд полок (растение, обои, полы)
    { slotId: 's_aloe', itemId: 'aloe', price: 1200, sold: false, x: -2.7, y: 0.48, z: -1.9, category: 'furn' },
    { slotId: 's_wall_c', itemId: 'wall_concrete', price: 800, sold: false, x: -1.5, y: 0.48, z: -1.9, category: 'wall' },
    { slotId: 's_wall_b', itemId: 'wall_brick', price: 1200, sold: false, x: -0.4, y: 0.48, z: -1.9, category: 'wall' },
    { slotId: 's_lamp', itemId: 'lamp', price: 1800, sold: false, x: 0.8, y: 0.48, z: -1.9, category: 'furn' },
    // Средний ряд полок (ковры/полы, торт, бумага)
    { slotId: 's_floor_t', itemId: 'floor_tatami', price: 800, sold: false, x: -2.5, y: 0.48, z: -0.2, category: 'floor' },
    { slotId: 's_floor_s', itemId: 'floor_stone', price: 960, sold: false, x: -1.35, y: 0.48, z: -0.2, category: 'floor' },
    { slotId: 's_sapling', itemId: 'sapling', price: 60, sold: false, x: -0.25, y: 0.48, z: -0.2, category: 'other' },
    { slotId: 's_peach', itemId: 'peach', price: 800, sold: false, x: 0.75, y: 0.48, z: -0.2, category: 'other' },
    // Нижний ряд полок (инструменты и мебель)
    { slotId: 's_axe', itemId: 'axe', price: 400, sold: false, x: -2.4, y: 0.48, z: 1.55, category: 'tool' },
    { slotId: 's_jyoro', itemId: 'watering_can', price: 500, sold: false, x: -0.85, y: 0.48, z: 1.55, category: 'tool' },
    { slotId: 's_shovel', itemId: 'shovel', price: 500, sold: false, x: -1.3, y: 0.48, z: 1.55, category: 'tool' },
    { slotId: 's_cake', itemId: 'cake', price: 2400, sold: false, x: -0.2, y: 0.48, z: 1.55, category: 'furn' },
  ];
}

const freshStats = (): Stats => ({ shaken: 0, weeds: 0, talks: 0, picked: 0, dug: 0, planted: 0, caught: 0, sold: 0, watered: 0 });

interface SaveData {
  townName: string;
  playerName: string;
  gender: Gender;
  boyHair: BoyHairStyle;
  boyHeadVariant: BoyHeadVariant;
  boyHairColor: HairColorId;
  faceStyle?: number;
  skinTone?: number;
  shoeStyle?: number;
  cameraMode: CameraMode;
  shirtPattern: ShirtPatternId;
  homeHouseId?: PlayerHouseId | null;
  minutes: number;
  inventory: (InvSlot | null)[];
  equippedTool: ToolId | null;
  letters: (Letter | null)[];
  mailbox: (Letter | null)[];
  boardEntries: BoardEntry[];
  caughtFish: FishId[];
  caughtBugs: BugId[];
  homeLights: boolean;
  homeWall: WallId;
  homeFloor: FloorId;
  homeRadio: RadioTrack;
  homeFurniture: PlacedFurniture[];
  bells: number;
  quest: QuestState;
  muted: boolean;
  stats: Stats;
  weather: WeatherKind;
  weatherLeft: number;
  days: number;
  lastMailDay: number;
  pendingReplies: PendingReply[];
  flowers: FlowerData[];
}

function loadSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<SaveData>;
    if (!d || typeof d !== 'object') return null;
    const townName = typeof d.townName === 'string' ? d.townName.trim() : '';
    const playerName = typeof d.playerName === 'string' ? d.playerName.trim() : '';
    if (!townName || !playerName) return null; // без дефолтных имён!
    const inv = Array.isArray(d.inventory) ? d.inventory.slice(0, INVENTORY_SIZE) : emptyInventory();
    while (inv.length < INVENTORY_SIZE) inv.push(null);
    const validInv = inv.map((s) => (s && typeof s === 'object' && s.id in ITEMS
      ? { id: s.id, count: Math.max(1, s.count | 0), value: s.value, giftInside: s.giftInside, giftValue: s.giftValue }
      : null));
    const normLetters = (arr: unknown, len: number) => {
      const out = emptyLetters(len);
      if (Array.isArray(arr)) {
        for (let i = 0; i < Math.min(len, arr.length); i++) {
          const l = arr[i];
          if (l && typeof l === 'object' && typeof (l as Letter).body === 'string') out[i] = l as Letter;
        }
      }
      return out;
    };
    return {
      townName,
      playerName,
      gender: d.gender === 'girl' ? 'girl' : 'boy',
      boyHair: d.boyHair && BOY_HAIR_IDS.includes(d.boyHair) ? d.boyHair : 'boy00',
      boyHeadVariant: d.boyHeadVariant === 'b' ? 'b' : 'a',
      boyHairColor: d.boyHairColor && HAIR_COLOR_MAP.has(d.boyHairColor) ? d.boyHairColor : 'brown',
      faceStyle: typeof d.faceStyle === 'number' ? Math.max(0, Math.min(7, d.faceStyle | 0)) : (d.gender === 'girl' ? 1 : 0),
      skinTone: typeof d.skinTone === 'number' ? Math.max(0, Math.min(7, d.skinTone | 0)) : 0,
      shoeStyle: typeof d.shoeStyle === 'number' ? Math.max(0, Math.min(19, d.shoeStyle | 0)) : (d.gender === 'girl' ? 9 : 10),
      cameraMode: d.cameraMode === 'follow' ? 'follow' : 'acre',
      homeHouseId: d.homeHouseId && (PLAYER_HOUSE_IDS as readonly string[]).includes(d.homeHouseId) ? d.homeHouseId : null,
      shirtPattern: (['default', 'nook', 'star', 'check'] as ShirtPatternId[]).includes(d.shirtPattern as ShirtPatternId)
        ? (d.shirtPattern as ShirtPatternId) : 'default',
      minutes: typeof d.minutes === 'number' ? d.minutes : 8 * 60 + 12,
      inventory: validInv,
      equippedTool: d.equippedTool && d.equippedTool in ITEMS && isTool(d.equippedTool) ? d.equippedTool : null,
      letters: normLetters(d.letters, LETTER_SIZE),
      mailbox: normLetters(d.mailbox, MAILBOX_SIZE),
      boardEntries: Array.isArray(d.boardEntries) && d.boardEntries.length ? d.boardEntries : makeStarterBoard(townName),
      caughtFish: Array.isArray(d.caughtFish) ? d.caughtFish.filter((x) => x in ITEMS) as FishId[] : [],
      caughtBugs: Array.isArray(d.caughtBugs) ? d.caughtBugs.filter((x) => x in ITEMS) as BugId[] : [],
      homeLights: typeof d.homeLights === 'boolean' ? d.homeLights : true,
      homeWall: d.homeWall && d.homeWall in ITEMS && isWall(d.homeWall) ? d.homeWall : 'wall_library',
      homeFloor: d.homeFloor && d.homeFloor in ITEMS && isFloor(d.homeFloor) ? d.homeFloor : 'floor_citrus',
      homeRadio: (['off', 'waltz', 'imperial', 'bossa'] as RadioTrack[]).includes(d.homeRadio as RadioTrack) ? (d.homeRadio as RadioTrack) : 'imperial',
      homeFurniture: Array.isArray(d.homeFurniture) ? d.homeFurniture : makeStarterHomeFurniture(),
      bells: typeof d.bells === 'number' ? d.bells : 5411,
      quest: (['start', 'asked', 'has_item', 'done'] as QuestState[]).includes(d.quest as QuestState) ? (d.quest as QuestState) : 'start',
      muted: !!d.muted,
      stats: { ...freshStats(), ...(d.stats || {}) },
      weather: d.weather === 'rain' ? 'rain' : 'clear',
      weatherLeft: typeof d.weatherLeft === 'number' && d.weatherLeft > 0 ? d.weatherLeft : 30,
      days: typeof d.days === 'number' ? d.days : 0,
      lastMailDay: typeof d.lastMailDay === 'number' ? d.lastMailDay : 0,
      pendingReplies: Array.isArray(d.pendingReplies)
        ? d.pendingReplies.filter((p) => p && typeof p === 'object' && typeof (p as PendingReply).text === 'string'
            && ['stella', 'buck', 'puddles', 'esport', 'bud', 'nook'].includes((p as PendingReply).to))
            .slice(0, 5) as PendingReply[]
        : [],
      flowers: Array.isArray(d.flowers)
        ? (d.flowers as FlowerData[]).filter((f) => f && typeof f === 'object' && Number.isFinite(f.gx) && Number.isFinite(f.gz)
            && ['cosmos', 'tulip', 'pansy', 'rose'].includes(f.species) && 'rwycopvbg'.includes(f.color))
        : [],
    };
  } catch { return null; }
}

const initialSave = loadSave();

export const useGame = create<GameState>()((set, get) => ({
  phase: 'start',
  paused: false,
  introStage: 'title',
  introHouseIdx: 0,
  homeHouseId: null,
  // Пустые строки — никаких стандартных имён острова и жителя!
  townName: '',
  playerName: '',
  gender: initialSave?.gender ?? 'boy',
  boyHair: initialSave?.boyHair ?? 'boy00',
  boyHeadVariant: initialSave?.boyHeadVariant ?? 'a',
  boyHairColor: initialSave?.boyHairColor ?? 'brown',
  faceStyle: initialSave?.faceStyle ?? ((initialSave?.gender ?? 'boy') === 'girl' ? 1 : 0),
  skinTone: initialSave?.skinTone ?? 0,
  shoeStyle: initialSave?.shoeStyle ?? ((initialSave?.gender ?? 'boy') === 'girl' ? 9 : 10),
  cameraMode: 'acre',
  shirtPattern: 'default',
  minutes: 8 * 60 + 12,

  location: 'town',
  iris: 'open',

  weather: 'clear',
  weatherLeft: 45,
  days: 0,
  lastMailDay: 0,
  pendingReplies: [],
  writingLetter: null,

  inventory: starterInventory(),
  equippedTool: null,
  grabbedSlot: null,
  letters: emptyLetters(LETTER_SIZE),
  mailbox: emptyLetters(MAILBOX_SIZE),
  bells: 5411,

  inventoryOpen: false,
  inventoryTab: 'pockets',
  inventoryMode: 'normal',
  selectedSlot: 0,
  submenuOpen: false,
  readingLetter: null,
  mapOpen: false,
  boardOpen: false,
  boardEntries: [],

  caughtFish: ['fish_crucian', 'fish_bass'],
  caughtBugs: ['bug_yellow'],

  homeLights: true,
  homeWall: 'wall_library',
  homeFloor: 'floor_citrus',
  homeRadio: 'imperial',
  homeFurniture: makeStarterHomeFurniture(),

  shopItems: makeShopItems(),
  shopPreviewWall: null,
  shopPreviewFloor: null,

  quest: 'start',
  dialogue: null,
  toasts: [],
  muted: false,
  worldVersion: 0,
  hasSave: !!initialSave,
  savedPreview: initialSave
    ? { playerName: initialSave.playerName, townName: initialSave.townName, gender: initialSave.gender }
    : null,
  stats: freshStats(),
  prompt: '',

  setPrompt: (p) => set({ prompt: p }),
  setGender: (gender) => set((s) => ({
    gender,
    faceStyle: gender === 'girl' && s.faceStyle === 0 ? 1 : gender === 'boy' && s.faceStyle === 1 ? 0 : s.faceStyle,
    shoeStyle: gender === 'girl' && s.shoeStyle === 10 ? 9 : gender === 'boy' && s.shoeStyle === 9 ? 10 : s.shoeStyle,
  })),
  setBoyHair: (boyHair) => set({ boyHair }),
  setBoyHeadVariant: (boyHeadVariant) => set({ boyHeadVariant }),
  setBoyHairColor: (boyHairColor) => set({ boyHairColor }),
  setFaceStyle: (faceStyle) => set({ faceStyle: ((faceStyle % 8) + 8) % 8 }),
  setSkinTone: (skinTone) => set({ skinTone: Math.max(0, Math.min(7, skinTone | 0)) }),
  setShoeStyle: (shoeStyle) => set({ shoeStyle: ((shoeStyle % 20) + 20) % 20 }),
  setShirtPattern: (shirtPattern) => set({ shirtPattern }),
  toggleCameraMode: () => set((s) => ({ cameraMode: s.cameraMode === 'acre' ? 'follow' : 'acre' })),

  setNames: (playerName, townName) => set((s) => {
    const player = playerName.trim().slice(0, 12);
    const town = townName.trim().slice(0, 12);
    if (s.phase !== 'intro') return { playerName: player, townName: town };
    return {
      playerName: player,
      townName: town,
      letters: makeStarterLetters(player, town),
      mailbox: makeStarterMailbox(player, town),
      boardEntries: makeStarterBoard(town),
    };
  }),

  startGame: (fresh) => {
    if (fresh) {
      const pName = get().playerName.trim();
      const tName = get().townName.trim();
      if (!pName || !tName) return; // запрещаем старт с пустыми именами
      localStorage.removeItem(SAVE_KEY);
      resetWorld();
      set({
        playerName: pName,
        townName: tName,
        inventory: starterInventory(),
        equippedTool: null,
        grabbedSlot: null,
        letters: makeStarterLetters(pName, tName),
        mailbox: makeStarterMailbox(pName, tName),
        boardEntries: makeStarterBoard(tName),
        caughtFish: ['fish_crucian', 'fish_bass'],
        caughtBugs: ['bug_yellow'],
        homeLights: true,
        homeWall: 'wall_library',
        homeFloor: 'floor_citrus',
        homeRadio: 'imperial',
        homeFurniture: makeStarterHomeFurniture(),
        shopItems: makeShopItems(),
        shopPreviewWall: null,
        shopPreviewFloor: null,
        bells: 5411,
        minutes: 8 * 60 + 12,
        quest: 'start',
        stats: freshStats(),
        shirtPattern: 'default',
        homeHouseId: null,
        weather: Math.random() < 0.35 ? 'rain' : 'clear',
        weatherLeft: 40 + Math.floor(Math.random() * 60),
        days: 0,
        lastMailDay: 0,
        pendingReplies: [],
      });
    } else {
      const d = loadSave();
      if (!d) return;
      assignPlayerHouse(d.homeHouseId ?? null);
      // Восстанавливаем цветы из сохранения (перезаписываем сгенерированные)
      if (d.flowers.length) {
        flowers.length = 0;
        for (const f of d.flowers) flowers.push(f);
        rebuildFlowerIndex();
      }
      set({
        townName: d.townName,
        playerName: d.playerName,
        gender: d.gender,
        boyHair: d.boyHair,
        boyHeadVariant: d.boyHeadVariant,
        boyHairColor: d.boyHairColor,
        faceStyle: d.faceStyle ?? (d.gender === 'girl' ? 1 : 0),
        skinTone: d.skinTone ?? 0,
        shoeStyle: d.shoeStyle ?? (d.gender === 'girl' ? 9 : 10),
        cameraMode: d.cameraMode,
        shirtPattern: d.shirtPattern,
        homeHouseId: d.homeHouseId ?? null,
        minutes: d.minutes,
        inventory: d.inventory,
        equippedTool: d.equippedTool,
        grabbedSlot: null,
        letters: d.letters,
        mailbox: d.mailbox,
        boardEntries: d.boardEntries,
        caughtFish: d.caughtFish,
        caughtBugs: d.caughtBugs,
        homeLights: d.homeLights,
        homeWall: d.homeWall,
        homeFloor: d.homeFloor,
        homeRadio: d.homeRadio,
        homeFurniture: d.homeFurniture,
        shopItems: makeShopItems(),
        shopPreviewWall: null,
        shopPreviewFloor: null,
        bells: d.bells,
        quest: d.quest,
        muted: d.muted,
        stats: d.stats,
        weather: d.weather,
        weatherLeft: d.weatherLeft,
        days: d.days,
        lastMailDay: d.lastMailDay,
        pendingReplies: d.pendingReplies,
      });
    }
    runtime.player.x = SPAWN.x;
    runtime.player.z = SPAWN.z;
    runtime.player.rot = 0;
    runtime.player.vx = 0;
    runtime.player.vz = 0;
    runtime.player.warping = false;
    runtime.fishing.state = 'idle';
    runtime.camera.indoorPreset = 0;
    audio.setBgmMode('town');
    audio.setRain(get().weather === 'rain');
    audio.setRainMuffle(false);
    set({
      phase: 'playing',
      location: 'town',
      iris: 'open',
      paused: false,
      inventoryOpen: false,
      inventoryTab: 'pockets',
      inventoryMode: 'normal',
      readingLetter: null,
      boardOpen: false,
      mapOpen: false,
      dialogue: null,
      toasts: [],
      selectedSlot: 0,
      submenuOpen: false,
    });
    get().save();
  },

  backToTitle: () => {
    get().save();
    const sv = loadSave();
    runtime.player.x = SPAWN.x;
    runtime.player.z = SPAWN.z;
    runtime.player.rot = 0;
    runtime.fishing.state = 'idle';
    audio.setBgmMode('town');
    set({
      phase: 'start',
      location: 'town',
      iris: 'open',
      paused: false,
      inventoryOpen: false,
      readingLetter: null,
      boardOpen: false,
      mapOpen: false,
      dialogue: null,
      writingLetter: null,
      // При возврате в меню не подставляем чужие/дефолтные имена в поля «Новой игры»
      playerName: '',
      townName: '',
      hasSave: !!sv,
      savedPreview: sv ? { playerName: sv.playerName, townName: sv.townName, gender: sv.gender } : null,
    });
  },

  togglePause: () => set((s) => ({ paused: !s.paused })),

  setIntroStage: (introStage) => set({ introStage }),

  startNewGameIntro: () => {
    const pName = get().playerName.trim() || 'житель';
    const tName = get().townName.trim() || 'город';
    localStorage.removeItem(SAVE_KEY);
    resetWorld();
    set({
      playerName: '',
      townName: '',
      hasSave: false,
      savedPreview: null,
      introHouseIdx: 0,
      inventory: starterInventory(),
      equippedTool: null,
      grabbedSlot: null,
      letters: makeStarterLetters(pName, tName),
      mailbox: makeStarterMailbox(pName, tName),
      boardEntries: makeStarterBoard(tName),
      caughtFish: ['fish_crucian', 'fish_bass'],
      caughtBugs: ['bug_yellow'],
      homeLights: true,
      homeWall: 'wall_library',
      homeFloor: 'floor_citrus',
      homeRadio: 'imperial',
      homeFurniture: makeStarterHomeFurniture(),
      shopItems: makeShopItems(),
      shopPreviewWall: null,
      shopPreviewFloor: null,
      bells: 0,
      minutes: 8 * 60 + 12,
      weather: 'clear',
      weatherLeft: 5 + Math.floor(Math.random() * 5),
      quest: 'start',
      stats: freshStats(),
      shirtPattern: 'default',
      homeHouseId: null,
      days: 0,
      lastMailDay: 0,
      pendingReplies: [],
    });
    runtime.player.x = SPAWN.x;
    runtime.player.z = SPAWN.z;
    runtime.player.rot = 0;
    runtime.player.vx = 0;
    runtime.player.vz = 0;
    runtime.player.warping = false;
    runtime.fishing.state = 'idle';
    runtime.camera.indoorPreset = 0;
    audio.setBgmMode('town');
    set({
      phase: 'intro',
      introStage: 'rover_talk',
      location: 'town',
      iris: 'open',
      paused: false,
      inventoryOpen: false,
      inventoryTab: 'pockets',
      inventoryMode: 'normal',
      readingLetter: null,
      boardOpen: false,
      mapOpen: false,
      dialogue: null,
      toasts: [],
      selectedSlot: 0,
      submenuOpen: false,
    });
  },

  warpTo: (to, x, z, rot, after) => {
    if (runtime.player.warping) return;
    runtime.player.warping = true;
    runtime.player.vx = 0;
    runtime.player.vz = 0;
    runtime.fishing.state = 'idle';
    audio.play('door');
    set({
      iris: 'closing',
      inventoryOpen: false,
      mapOpen: false,
      boardOpen: false,
      readingLetter: null,
      submenuOpen: false,
      dialogue: null,
      prompt: '',
    });
    if (warpTimer) window.clearTimeout(warpTimer);
    warpTimer = window.setTimeout(() => {
      runtime.player.x = x;
      runtime.player.z = z;
      runtime.player.rot = rot;
      runtime.camera.snap = true;
      runtime.camera.indoorPreset = 0;
      if (to === 'nook') {
        runtime.nook.x = 1.4;
        runtime.nook.z = 1.1;
        runtime.nook.rot = -0.35;
        audio.setBgmMode('nook');
      } else if (to === 'home') {
        audio.setHomeTrack(get().homeRadio);
      } else if (to === 'office') {
        audio.setBgmMode('town');
      } else {
        audio.setBgmMode('town');
      }
      audio.setRainMuffle(to !== 'town');
      set({ location: to, iris: 'closed', shopPreviewWall: null, shopPreviewFloor: null });
      window.setTimeout(() => {
        set({ iris: 'opening' });
        window.setTimeout(() => {
          runtime.player.warping = false;
          set({ iris: 'open' });
          after?.();
        }, 320);
      }, 110);
    }, 340);
  },

  openInventory: (mode = 'normal', tab = 'pockets') => set({
    inventoryOpen: true,
    inventoryMode: mode,
    inventoryTab: tab,
    mapOpen: false,
    boardOpen: false,
    submenuOpen: false,
    grabbedSlot: null,
    readingLetter: null,
    selectedSlot: mode === 'mail' ? 200 : 0,
  }),

  setInventoryOpen: (b) => set((s) => ({
    inventoryOpen: b,
    inventoryMode: b ? s.inventoryMode : 'normal',
    inventoryTab: b ? s.inventoryTab : 'pockets',
    mapOpen: b ? false : s.mapOpen,
    boardOpen: b ? false : s.boardOpen,
    submenuOpen: false,
    grabbedSlot: null,
    readingLetter: null,
  })),

  toggleInventory: () => {
    const s = get();
    if (s.inventoryOpen) s.setInventoryOpen(false);
    else s.openInventory('normal', 'pockets');
  },

  setInventoryTab: (tab) => set({ inventoryTab: tab, submenuOpen: false, grabbedSlot: null }),
  selectSlot: (i) => set({ selectedSlot: i, submenuOpen: false }),
  setSubmenu: (b) => set({ submenuOpen: b }),

  grabOrSwapSlot: (i) => {
    const s = get();
    if (i < 0 || i >= INVENTORY_SIZE) return;
    if (s.grabbedSlot === null) {
      if (s.inventory[i]) set({ grabbedSlot: i, submenuOpen: false });
      return;
    }
    if (s.grabbedSlot === i) {
      set({ grabbedSlot: null });
      return;
    }
    const inv = [...s.inventory];
    const tmp = inv[s.grabbedSlot];
    inv[s.grabbedSlot] = inv[i];
    inv[i] = tmp;
    audio.play('ui_move');
    set({ inventory: inv, grabbedSlot: null, selectedSlot: i, submenuOpen: false });
  },

  equipFromSlot: (i) => {
    const s = get();
    const slot = s.inventory[i];
    if (!slot || !isTool(slot.id)) return;
    const inv = [...s.inventory];
    const prev = s.equippedTool;
    inv[i] = prev ? { id: prev, count: 1 } : null;
    audio.play('pickup');
    set({ inventory: inv, equippedTool: slot.id, submenuOpen: false, grabbedSlot: null });
    s.showToast(`В руках: ${ITEMS[slot.id].name}`, slot.id);
  },

  unequipTool: () => {
    const s = get();
    if (!s.equippedTool) return;
    const emptyIdx = s.inventory.findIndex((x) => x === null);
    if (emptyIdx < 0) {
      audio.play('error');
      s.showToast('Нет свободного места в карманах!');
      return;
    }
    const inv = [...s.inventory];
    const tool = s.equippedTool;
    inv[emptyIdx] = { id: tool, count: 1 };
    runtime.fishing.state = 'idle';
    audio.play('ui_close');
    set({ inventory: inv, equippedTool: null, submenuOpen: false });
    s.showToast(`Убрано: ${ITEMS[tool].name}`, tool);
  },

  unwrapPresentAt: (i) => {
    const s = get();
    const slot = s.inventory[i];
    if (!slot || slot.id !== 'present') return;
    const inside: ItemId = slot.giftInside ?? 'peach';
    const inv = [...s.inventory];
    inv[i] = { id: inside, count: 1, value: slot.giftValue };
    audio.play('unwrap');
    emit('player:unwrap', { t: now() });
    set({ inventory: inv, submenuOpen: false });
    s.showToast(`В подарке: ${itemName(inside, slot.giftValue)}!`, inside);
  },

  openReadingLetter: (source, index) => {
    const s = get();
    const arr = source === 'letters' ? [...s.letters] : [...s.mailbox];
    const l = arr[index];
    if (!l) return;
    arr[index] = { ...l, read: true };
    audio.play('mail');
    if (source === 'letters') set({ letters: arr, readingLetter: { source, index }, submenuOpen: false });
    else set({ mailbox: arr, readingLetter: { source, index }, submenuOpen: false });
  },

  closeReadingLetter: () => set({ readingLetter: null }),

  takeLetterFromMailbox: (mailIdx) => {
    const s = get();
    const l = s.mailbox[mailIdx];
    if (!l) return;
    const freeIdx = s.letters.findIndex((x) => x === null);
    if (freeIdx < 0) {
      audio.play('error');
      s.showToast('Карман для писем полон (10/10)!');
      return;
    }
    const mb = [...s.mailbox];
    const lt = [...s.letters];
    mb[mailIdx] = null;
    lt[freeIdx] = l;
    audio.play('mail');
    set({ mailbox: mb, letters: lt, submenuOpen: false, selectedSlot: 100 + freeIdx });
    s.showToast(`Письмо от ${l.from} переложено в карман`);
  },

  detachGiftFromLetter: (source, index) => {
    const s = get();
    const arr = source === 'letters' ? [...s.letters] : [...s.mailbox];
    const l = arr[index];
    if (!l || !l.gift) return;
    const freeIdx = s.inventory.findIndex((x) => x === null);
    if (freeIdx < 0) {
      audio.play('error');
      s.showToast('Нет места в карманах для подарка!');
      return;
    }
    const inv = [...s.inventory];
    inv[freeIdx] = { id: 'present', count: 1, giftInside: l.gift.id, giftValue: l.gift.value };
    arr[index] = { ...l, gift: undefined };
    audio.play('pickup');
    if (source === 'letters') set({ letters: arr, inventory: inv, submenuOpen: false });
    else set({ mailbox: arr, inventory: inv, submenuOpen: false });
    s.showToast('Подарок снят с письма! Откройте его в карманах.', 'present');
  },

  deleteLetter: (source, index) => {
    const s = get();
    const arr = source === 'letters' ? [...s.letters] : [...s.mailbox];
    if (!arr[index]) return;
    arr[index] = null;
    audio.play('ui_close');
    if (source === 'letters') set({ letters: arr, submenuOpen: false, readingLetter: null });
    else set({ mailbox: arr, submenuOpen: false, readingLetter: null });
  },

  /* ---- Написание писем ---- */
  openLetterWriter: (toName, toId, paper) => set({ writingLetter: { toName, toId, paper }, readingLetter: null, submenuOpen: false }),
  closeLetterWriter: () => set({ writingLetter: null }),
  sendLetter: (text) => {
    const s = get();
    const clean = text.replace(/\s+/g, ' ').trim().slice(0, 240);
    if (!clean || !s.writingLetter) return;
    const toName = s.writingLetter.toName;
    set({
      pendingReplies: [...s.pendingReplies.slice(-4), { to: s.writingLetter.toId, text: clean, at: s.days * 1440 + s.minutes }],
      writingLetter: null,
    });
    audio.play('mail');
    s.showToast(`Письмо для «${toName}» отправлено! Ответ придёт с почтой`, 'stationery');
    s.save();
  },

  /* ---- Погода ---- */
  toggleWeather: () => {
    const s = get();
    const rain = s.weather !== 'rain';
    set({ weather: rain ? 'rain' : 'clear', weatherLeft: 35 + Math.floor(Math.random() * 70) });
    audio.setRain(rain);
    s.showToast(rain ? 'Пошёл дождь…' : 'Снова ясно!');
  },

  setBoardOpen: (b) => set((s) => ({
    boardOpen: b,
    inventoryOpen: b ? false : s.inventoryOpen,
    mapOpen: b ? false : s.mapOpen,
  })),

  addBoardEntry: (text) => {
    const clean = text.trim().slice(0, 180);
    if (!clean) return;
    const s = get();
    const nextId = s.boardEntries.reduce((m, e) => Math.max(m, e.id), 0) + 1;
    const date = new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
    const entry: BoardEntry = { id: nextId, date, text: clean, author: s.playerName };
    audio.play('board');
    set({ boardEntries: [...s.boardEntries.slice(-14), entry] });
    s.showToast('Объявление прикреплено к доске!');
    s.save();
  },

  setMapOpen: (b) => set((s) => ({
    mapOpen: b,
    inventoryOpen: b ? false : s.inventoryOpen,
    boardOpen: b ? false : s.boardOpen,
    submenuOpen: false,
  })),
  toggleMap: () => get().setMapOpen(!get().mapOpen),

  hasSpace: (id) => {
    const inv = get().inventory;
    const def = ITEMS[id];
    return inv.some((s) => !s || (s.id === id && def.stack > 1 && s.count < def.stack));
  },

  addItem: (id, n, value, giftInside, giftValue) => {
    const inv = [...get().inventory];
    const def = ITEMS[id];
    let left = n;
    if (def.stack > 1) {
      for (let i = 0; i < inv.length && left > 0; i++) {
        const s = inv[i];
        if (s && s.id === id && s.count < def.stack) {
          const add = Math.min(def.stack - s.count, left);
          inv[i] = { id, count: s.count + add };
          left -= add;
        }
      }
    }
    for (let i = 0; i < inv.length && left > 0; i++) {
      if (!inv[i]) {
        const add = Math.min(def.stack, left);
        inv[i] = { id, count: add, value, giftInside, giftValue };
        left -= add;
      }
    }
    set({ inventory: inv });
    return left;
  },

  removeItemAt: (i, n) => {
    const inv = [...get().inventory];
    const s = inv[i];
    if (!s) return;
    if (s.count - n <= 0) inv[i] = null; else inv[i] = { ...s, count: s.count - n };
    set({ inventory: inv, submenuOpen: false, grabbedSlot: null });
  },

  removeItem: (id, n) => {
    const inv = [...get().inventory];
    let left = n;
    for (let i = inv.length - 1; i >= 0 && left > 0; i--) {
      const s = inv[i];
      if (s && s.id === id) {
        const take = Math.min(s.count, left);
        left -= take;
        inv[i] = s.count - take > 0 ? { ...s, count: s.count - take } : null;
      }
    }
    set({ inventory: inv });
    return left === 0;
  },

  hasItem: (id) => get().inventory.some((s) => s && s.id === id),
  addBells: (n) => set((s) => ({ bells: Math.max(0, s.bells + n) })),

  recordFish: (id) => {
    const cur = get().caughtFish;
    if (cur.includes(id)) return false;
    set({ caughtFish: [...cur, id] });
    return true;
  },
  recordBug: (id) => {
    const cur = get().caughtBugs;
    if (cur.includes(id)) return false;
    set({ caughtBugs: [...cur, id] });
    return true;
  },

  /* ---- Дом игрока ---- */
  toggleHomeLights: () => {
    audio.play('light');
    set((s) => ({ homeLights: !s.homeLights }));
  },
  setHomeRadio: (track) => {
    set({ homeRadio: track });
    if (get().location === 'home') audio.setHomeTrack(track);
    audio.play('ui_move');
  },
  applyWallFromSlot: (i) => {
    const s = get();
    const slot = s.inventory[i];
    if (!slot || !isWall(slot.id)) return;
    const prev = s.homeWall;
    const inv = [...s.inventory];
    inv[i] = { id: prev, count: 1 };
    audio.play('unwrap');
    set({ homeWall: slot.id, inventory: inv, submenuOpen: false });
    s.showToast(`Новые обои: ${ITEMS[slot.id].name}`, slot.id);
  },
  applyFloorFromSlot: (i) => {
    const s = get();
    const slot = s.inventory[i];
    if (!slot || !isFloor(slot.id)) return;
    const prev = s.homeFloor;
    const inv = [...s.inventory];
    inv[i] = { id: prev, count: 1 };
    audio.play('unwrap');
    set({ homeFloor: slot.id, inventory: inv, submenuOpen: false });
    s.showToast(`Новый пол: ${ITEMS[slot.id].name}`, slot.id);
  },
  placeFurnitureFromSlot: (i, x, z, rot) => {
    const s = get();
    const slot = s.inventory[i];
    if (!slot || !isFurn(slot.id)) return;
    const cx = Math.max(-2.35, Math.min(2.35, x));
    const cz = Math.max(-2.25, Math.min(2.05, z));
    const item: PlacedFurniture = { uid: furnUid++, id: slot.id as FurnId, x: cx, z: cz, rot, active: true };
    const inv = [...s.inventory];
    inv[i] = null;
    audio.play('drop');
    set({ homeFurniture: [...s.homeFurniture, item], inventory: inv, submenuOpen: false, inventoryOpen: false });
    s.showToast(`Поставлено: ${ITEMS[slot.id].name}`, slot.id);
  },
  pickupFurniture: (uid) => {
    const s = get();
    const f = s.homeFurniture.find((x) => x.uid === uid);
    if (!f) return false;
    if (!s.hasSpace(f.id)) {
      audio.play('error');
      s.showToast('Нет места в карманах!');
      return false;
    }
    s.addItem(f.id, 1);
    audio.play('pickup');
    set({ homeFurniture: s.homeFurniture.filter((x) => x.uid !== uid) });
    s.showToast(`Убрано в карман: ${ITEMS[f.id].name}`, f.id);
    return true;
  },
  toggleFurnitureActive: (uid) => {
    set((s) => ({
      homeFurniture: s.homeFurniture.map((f) => (f.uid === uid ? { ...f, active: !f.active } : f)),
    }));
    audio.play('gyroid');
  },

  /* ---- Магазин Тома Нука (Nook 'n' Go) ---- */
  setShopPreview: (wall, floor) => set({ shopPreviewWall: wall, shopPreviewFloor: floor }),

  buyShopItem: (slotId) => {
    const s = get();
    const sh = s.shopItems.find((x) => x.slotId === slotId && !x.sold);
    if (!sh) return false;
    if (s.bells < sh.price) return false;
    if (!s.hasSpace(sh.itemId)) return false;
    s.addBells(-sh.price);
    s.addItem(sh.itemId, 1);
    audio.play('bells');
    emit('player:happy', { t: now() });
    set({
      shopItems: s.shopItems.map((x) => (x.slotId === slotId ? { ...x, sold: true } : x)),
      shopPreviewWall: null,
      shopPreviewFloor: null,
    });
    s.showToast(`Куплено: ${ITEMS[sh.itemId].name}`, sh.itemId);
    s.save();
    return true;
  },

  startSellToNook: (slotIdx) => {
    const s = get();
    const slot = s.inventory[slotIdx];
    if (!slot) return;
    const def = ITEMS[slot.id];
    if (def.price <= 0 || def.kind === 'quest' || def.kind === 'bells' || def.kind === 'present') {
      audio.play('error');
      s.setInventoryOpen(false);
      s.say(['Хм-м, извините, но эту вещь я купить не могу, да-да!'], 'Том Нук', '#a8e820', {
        onEnd: () => get().openInventory('sell', 'pockets'),
      });
      return;
    }
    const qty = slot.count;
    const total = def.price * qty;
    s.setInventoryOpen(false);
    const intro = qty > 1
      ? `Хотите продать «${def.name}», хм? У вас ${qty} шт. Хотите продать всё сразу?`
      : `Хотите продать «${def.name}», хм?`;
    set({
      dialogue: {
        speaker: 'nook',
        tag: 'Том Нук',
        tagColor: '#a8e820',
        lines: [intro, `Я готов заплатить ${total.toLocaleString('ru-RU')} колокольчиков. По рукам?`],
        index: 0,
        choice: {
          at: 1,
          options: ['Да, продаю!', 'Передумал(а)...'],
          picked: 0,
          resolved: false,
          resolve: (pick) => {
            if (pick === 0) {
              get().removeItemAt(slotIdx, qty);
              get().addBells(total);
              get().addStat('sold', qty);
              audio.play('bells');
              get().showToast(`+${total.toLocaleString('ru-RU')} колокольчиков`, 'bells');
              get().save();
              return ['Большое спасибо! Скажите, хотите продать что-нибудь ещё?'];
            }
            return ['Ах, вот как. Что-нибудь ещё?'];
          },
        },
        onEnd: () => {
          // Сразу можно продолжить продавать, как в v3_s03.jpg / v3_s04.jpg!
          set({
            dialogue: {
              speaker: 'nook',
              tag: 'Том Нук',
              tagColor: '#a8e820',
              lines: ['Что-нибудь ещё, да-да?'],
              index: 0,
              choice: {
                at: 0,
                options: ['Продать ещё', 'Нет, спасибо'],
                picked: 0,
                resolved: false,
                resolve: (p) => (p === 0 ? ['Давайте посмотрим, что у вас есть!'] : ['Хорошо! Осматривайтесь, если что — я рядом!']),
              },
              onEnd: (p) => { if (p === 0) get().openInventory('sell', 'pockets'); },
            },
          });
        },
      },
    });
  },

  talkToNook: () => {
    const s = get();
    set({
      dialogue: {
        speaker: 'nook',
        tag: 'Том Нук',
        tagColor: '#a8e820',
        lines: [`Добро пожаловать в Nook 'n' Go, ${s.playerName}! Чем могу помочь, да-да?`],
        index: 0,
        choice: {
          at: 0,
          options: ['Хочу кое-что продать!', 'Цены и товары', 'Просто смотрю'],
          picked: 0,
          resolved: false,
          resolve: (i) => {
            if (i === 0) return ['О, чудесно! Покажите в карманах, что хотите продать!'];
            if (i === 1) return ['Подходите к любому товару на полке и нажимайте E — можно даже примерить обои и полы прямо здесь!'];
            return ['Конечно-конечно! Не стесняйтесь осматриваться!'];
          },
        },
        onEnd: (i) => {
          if (i === 0) get().openInventory('sell', 'pockets');
        },
      },
    });
  },

  showToast: (text, icon) => {
    const id = toastId++;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, icon }] }));
    window.setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 2600);
  },

  setQuest: (q) => set({ quest: q }),

  say: (lines, tag, tagColor, opts) => set({
    dialogue: {
      speaker: tag === 'Том Нук' ? 'nook' : null,
      tag,
      tagColor,
      lines,
      index: 0,
      systemYellow: opts?.systemYellow,
      choice: opts?.choice
        ? { at: opts.choice.at, options: opts.choice.options, picked: 0, resolved: false, resolve: opts.choice.resolve }
        : undefined,
      onEnd: opts?.onEnd,
    },
  }),

  talkTo: (id) => {
    const s = get();
    const def = VILLAGER_MAP.get(id);
    if (!def || s.dialogue) return;
    const hour = Math.floor((s.minutes / 60) % 24);
    const script = buildScript(id, { player: s.playerName, quest: s.quest, hour, rain: s.weather === 'rain', hasItem: s.hasItem });
    const choice: DialogueChoice | undefined = script.choice
      ? { at: script.choice.at, options: script.choice.options, picked: 0, resolved: false, resolve: script.choice.resolve }
      : undefined;
    set({
      dialogue: {
        speaker: id, tag: def.name, tagColor: def.tagColor,
        lines: script.lines, index: 0, choice,
        onEnd: (picked) => {
          script.onEnd?.(picked);
          if (script.gift === 'bells') {
            get().showToast('+800 колокольчиков', 'bells');
            emit('player:happy', { t: now() });
            audio.play('gift');
          }
        },
      },
    });
    set((st) => ({ stats: { ...st.stats, talks: st.stats.talks + 1 } }));
    emit('talk:start', { id, t: now() });
    if (script.emote) emit('villager:emote', { id, kind: script.emote, t: now() });
  },

  advanceDialogue: () => {
    const d = get().dialogue;
    if (!d) return;
    if (d.choice && !d.choice.resolved && d.index === d.choice.at) return;
    if (d.index + 1 < d.lines.length) {
      set({ dialogue: { ...d, index: d.index + 1 } });
    } else {
      get().closeDialogue();
    }
  },

  pickOption: (i) => {
    const d = get().dialogue;
    if (!d || !d.choice || d.choice.resolved) return;
    const c = d.choice;
    const nextLines = c.resolve(i);
    if (nextLines.length === 0) {
      set({ dialogue: { ...d, choice: { ...c, picked: i, resolved: true } } });
      get().closeDialogue();
      return;
    }
    set({
      dialogue: {
        ...d,
        lines: [...d.lines.slice(0, d.index + 1), ...nextLines],
        choice: { ...c, picked: i, resolved: true },
        index: d.index + 1,
      },
    });
  },

  closeDialogue: () => {
    const d = get().dialogue;
    if (!d) return;
    const picked = d.choice ? d.choice.picked : -1;
    set({ dialogue: null });
    d.onEnd?.(picked);
    if (d.speaker && d.speaker !== 'nook') emit('talk:end', { id: d.speaker, t: now() });
  },

  bumpWorld: () => set((s) => ({ worldVersion: s.worldVersion + 1 })),
  toggleMute: () => set((s) => ({ muted: !s.muted })),

  addMinutes: (n) => {
    const s = get();
    const prev = s.minutes;
    const next = (prev + n) % 1440;
    set({ minutes: next, days: next < prev ? s.days + 1 : s.days });
    if (n >= 60) {
      const grown = growAllSaplings();
      if (grown > 0) get().showToast(`Выросло деревьев из саженцев: ${grown}!`, 'sapling');
    }
    // --- Погода: обратный отсчёт до следующего броска
    const left = s.weatherLeft - n;
    if (left <= 0) {
      const rain = Math.random() < 0.3;
      const dur = rain ? 35 + Math.floor(Math.random() * 80) : 50 + Math.floor(Math.random() * 130);
      const wasRain = s.weather === 'rain';
      set({ weather: rain ? 'rain' : 'clear', weatherLeft: dur });
      audio.setRain(rain);
      if (rain && !wasRain) {
        waterAllFlowers();
        get().showToast('Пошёл дождь… Зонтик в карманах пригодится! Цветы полены', 'umbrella');
      }
      else if (!rain && wasRain) get().showToast('Дождь закончился — выглянуло солнце!');
    } else {
      set({ weatherLeft: left });
    }
    // --- Почта: доставка в 9:00, 14:00 и 18:00 (учитываем переход через полночь)
    if (crossedTime(prev, next, 9 * 60) || crossedTime(prev, next, 14 * 60) || crossedTime(prev, next, 18 * 60)) {
      deliverDailyMail();
    }
    // --- Рассвет 6:00: цветы растут, вянут без полива и гибридизируют (как в AC:CF)
    if (crossedTime(prev, next, 6 * 60)) {
      const rained = s.weather === 'rain';
      if (rained) waterAllFlowers();
      const sum = flowerDailyUpdate(s.days, rained);
      if (sum.wilted > 0) get().showToast(`Увяли цветы: ${sum.wilted}. Полейте их лейкой сегодня!`);
      if (sum.died > 0) get().showToast(`Погибли от засухи цветы: ${sum.died}`);
      if (sum.hybrids > 0) get().showToast(`Вырос гибридный цветок! Новых цветов: ${sum.spawned}`, 'sapling');
      else if (sum.spawned > 0) get().showToast(`За ночь выросло новых цветов: ${sum.spawned}`);
      if (sum.wilted || sum.died || sum.spawned || sum.grew) get().save();
    }
  },

  addStat: (k, n = 1) => set((s) => ({ stats: { ...s.stats, [k]: s.stats[k] + n } })),

  save: () => {
    const s = get();
    if (s.phase !== 'playing' || !s.playerName.trim() || !s.townName.trim()) return;
    try {
      const data: SaveData = {
        townName: s.townName,
        playerName: s.playerName,
        gender: s.gender,
        boyHair: s.boyHair,
        boyHeadVariant: s.boyHeadVariant,
        boyHairColor: s.boyHairColor,
        faceStyle: s.faceStyle,
        skinTone: s.skinTone,
        shoeStyle: s.shoeStyle,
        cameraMode: s.cameraMode,
        shirtPattern: s.shirtPattern,
        homeHouseId: s.homeHouseId,
        minutes: s.minutes,
        inventory: s.inventory,
        equippedTool: s.equippedTool,
        letters: s.letters,
        mailbox: s.mailbox,
        boardEntries: s.boardEntries,
        caughtFish: s.caughtFish,
        caughtBugs: s.caughtBugs,
        homeLights: s.homeLights,
        homeWall: s.homeWall,
        homeFloor: s.homeFloor,
        homeRadio: s.homeRadio,
        homeFurniture: s.homeFurniture,
        bells: s.bells,
        quest: s.quest,
        muted: s.muted,
        stats: s.stats,
        weather: s.weather,
        weatherLeft: s.weatherLeft,
        days: s.days,
        lastMailDay: s.lastMailDay,
        pendingReplies: s.pendingReplies,
        flowers: flowers.slice(),
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch { /* ignore */ }
  },
}));

/** Пересекает ли скачок минут prev→next момент t (с учётом полуночи) */
function crossedTime(prev: number, next: number, t: number): boolean {
  return next >= prev ? prev < t && next >= t : prev < t || next >= t;
}

/** Доставка почты: ответ на письмо игрока + одно «фоновое» письмо в день */
function deliverDailyMail() {
  const s = useGame.getState();
  if (s.phase !== 'playing' || !s.playerName || !s.townName) return;
  const mb = [...s.mailbox];
  const incoming: Letter[] = [];
  if (s.pendingReplies.length > 0) incoming.push(buildReplyLetter(s.pendingReplies[0], s.playerName));
  const ambientDue = s.days > s.lastMailDay;
  if (ambientDue) incoming.push(ambientLetter(s.days, s.playerName, s.townName));
  let placed = 0;
  for (const L of incoming) {
    const i = mb.findIndex((x) => x === null);
    if (i < 0) break;
    mb[i] = L;
    placed++;
  }
  if (placed === 0) return;
  const answered = s.pendingReplies.length > 0 && placed >= 1 ? 1 : 0;
  useGame.setState({
    mailbox: mb,
    pendingReplies: s.pendingReplies.slice(answered),
    lastMailDay: ambientDue && placed > answered ? s.days : s.lastMailDay,
  });
  audio.play('mail');
  s.showToast(
    placed > 1 ? 'Почтальон принёс письма! Загляните в ящик (Tab → почта)' : 'Вам письмо! Загляните в почтовый ящик (Tab)',
    'stationery',
  );
  s.save();
}

hooks.setQuest = (q) => useGame.getState().setQuest(q);
hooks.giveItem = (id) => {
  const s = useGame.getState();
  if (s.addItem(id, 1) === 0) {
    s.showToast(`Получено: ${ITEMS[id].name}`, id);
    emit('player:happy', { t: now() });
    audio.play('gift');
  } else {
    s.showToast('Инвентарь полон — предмет остался у жителя');
  }
};
hooks.takeItem = (id) => { useGame.getState().removeItem(id, 1); };
hooks.addBells = (n) => useGame.getState().addBells(n);
