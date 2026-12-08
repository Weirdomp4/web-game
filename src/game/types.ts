export type FruitId = 'cherry' | 'apple' | 'peach' | 'pear' | 'orange';
export type ToolId = 'shovel' | 'rod' | 'net' | 'axe' | 'umbrella' | 'watering_can';
export type WallId = 'wall_library' | 'wall_concrete' | 'wall_brick';
export type FloorId = 'floor_citrus' | 'floor_tatami' | 'floor_stone';
export type FishId =
  | 'fish_crucian' | 'fish_carp' | 'fish_bass' | 'fish_largebass'
  | 'fish_crawfish' | 'fish_goldfish' | 'fish_redsnapper' | 'fish_barred';
export type BugId = 'bug_yellow' | 'bug_monarch' | 'bug_ladybug' | 'bug_beetle';
export type FurnId = 'chair' | 'table' | 'lamp' | 'gyroid' | 'gyroid_blue' | 'gyroid_green' | 'cake' | 'radio' | 'tv' | 'aloe';

export type ItemId =
  | FruitId
  | ToolId
  | WallId
  | FloorId
  | FishId
  | BugId
  | FurnId
  | 'weed' | 'bells' | 'coin' | 'stationery' | 'present' | 'sapling';

export type Gender = 'boy' | 'girl';
export type BoyHairStyle =
  | 'boy00' | 'boy01' | 'boy02' | 'boy03' | 'boy04' | 'boy05'
  | 'boy06' | 'boy07' | 'boy08' | 'boy09' | 'boy10' | 'boy11'
  | 'boy_msd';
/** 'a' — полная причёска целиком; 'b' — обрезанная сверху голова под будущий головной убор */
export type BoyHeadVariant = 'a' | 'b';
export type HairColorId = 'brown' | 'lightbrown' | 'black' | 'ginger' | 'blonde' | 'pink' | 'blue' | 'green' | 'white';
export type CameraMode = 'acre' | 'follow';
export type LocationId = 'town' | 'home' | 'nook' | 'office';
export type WeatherKind = 'clear' | 'rain';

/** Письмо игрока, на которое житель ответит при ближайшей доставке почты */
export interface PendingReply {
  to: VillagerId | 'nook';
  text: string;
  at: number; // игровые минуты на момент отправки
}
export type InventoryTab = 'pockets' | 'fish' | 'profile' | 'bugs' | 'patterns';
export type InventoryMode = 'normal' | 'mail' | 'sell';
export type RadioTrack = 'off' | 'waltz' | 'imperial' | 'bossa';
export type ShirtPatternId = 'default' | 'nook' | 'star' | 'check';

export type VillagerId = 'stella' | 'buck' | 'puddles' | 'esport' | 'bud';
export type Species = 'cow' | 'horse' | 'frog' | 'cat' | 'lion';

export interface VillagerDef {
  id: VillagerId;
  name: string;
  species: Species;
  body: string;
  accent: string;
  belly: string;
  tagColor: string;
  voice: number;
  home: { x: number; z: number };
  wander: number;
  house: string;
}

export interface InvSlot {
  id: ItemId;
  count: number;
  value?: number;
  /** Для упакованного подарка (present) — что лежит внутри */
  giftInside?: ItemId;
  giftValue?: number;
}

export interface Letter {
  id: string;
  from: string;
  header: string;
  body: string;
  sign: string;
  read: boolean;
  paper: 'cream' | 'sky' | 'rose' | 'leaf';
  gift?: { id: ItemId; value?: number };
}

export interface BoardEntry {
  id: number;
  date: string;
  text: string;
  author: string;
}

export interface PlacedFurniture {
  uid: number;
  id: FurnId;
  x: number;
  z: number;
  rot: number;
  active?: boolean; // для гироидов / лампы / ТВ
}

export interface ShopItem {
  slotId: string;
  itemId: ItemId;
  price: number;
  sold: boolean;
  x: number;
  y: number;
  z: number;
  category: 'wall' | 'floor' | 'furn' | 'tool' | 'other';
}

/** Виды цветов Animal Crossing: City Folk (модели flw_* из fgObjSeason.brres) */
export type FlowerSpecies = 'cosmos' | 'tulip' | 'pansy' | 'rose';
/** Цвета цветка: обычные (r/w/y) и гибриды (o/p/v/b/g). Чёрные/золотые — редкие гибриды 2-го порядка. */
export type FlowerColor = 'r' | 'w' | 'y' | 'o' | 'p' | 'v' | 'b' | 'g';
export type FlowerStage = 'stem' | 'bud' | 'bloom';

/** Цветок на клетке (как в AC:CF — ровно один цветок на клетку, стоит по сетке).
    stage: stem → bud → bloom после посадки; wilted — увял без полива (лечится лейкой/дождём). */
export interface FlowerData {
  id: number;
  gx: number;
  gz: number;
  species: FlowerSpecies;
  color: FlowerColor;
  stage: FlowerStage;
  wilted: boolean;
  watered: boolean;
  plantedDay: number;
  /** Гибрид 2-го порядка (для чёрных роз → золотые и т.п.) */
  hybridGen: number;
}

export type TreeKind = 'fruit' | 'hardwood' | 'cedar';
export type HiddenDrop = 'none' | 'bells' | 'furniture';

export interface TreeData {
  id: number;
  gx: number;
  gz: number;
  kind: TreeKind;
  fruit?: FruitId;
  fruitCount: number;
  regrowAt: number;
  hidden: HiddenDrop;
  hiddenUsed: boolean;
  rot: number;
  scale: number;
}

export interface HoleData {
  id: number;
  gx: number;
  gz: number;
  kind: 'empty' | 'buried';
  buriedItem?: ItemId;
  buriedValue?: number;
}

export interface SaplingData {
  id: number;
  gx: number;
  gz: number;
  kind: TreeKind;
  fruit?: FruitId;
  plantedAt: number; // в секундах now()
  growMinutes: number; // через сколько игровых минут (или ускоренных секунд) вырастет
}

export interface WeedData {
  id: number;
  gx: number;
  gz: number;
  x: number;
  z: number;
  variant: 0 | 1 | 2;
  scale: number;
  removed: boolean;
}

export interface GroundItem {
  id: number;
  kind: ItemId;
  value: number;
  giftInside?: ItemId;
  giftValue?: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rest: boolean;
  bounces: number;
  picked: boolean;
  pickT: number;
  pickFrom: { x: number; y: number; z: number } | null;
  rot: number;
  homeX: number;
  homeZ: number;
}

export interface DialogueChoice {
  at: number;
  options: string[];
  picked: number;
  resolved: boolean;
  resolve: (i: number) => string[];
}

export interface DialogueState {
  speaker: VillagerId | 'nook' | 'rover' | 'pelly' | null;
  tag?: string;
  tagColor?: string;
  lines: string[];
  index: number;
  choice?: DialogueChoice;
  onEnd?: (picked: number) => void;
  /** Если true — жёлтый системный пузырь (как радио в доме) */
  systemYellow?: boolean;
}

/** Этапы вступления City Folk: титул → разговор с Ровером в неподвижном салоне →
    прибытие → открытие дверей → высадка → прощание → закрытие дверей → отъезд →
    обучение камере → мэрия и Пелли → выбор дома → осмотр → Том Нук → свободная игра. */
export type IntroStage =
  | 'title'            // заглавный экран с логотипом (Press Start)
  | 'rover_talk'       // Ровер в салоне: часы, имя, пол, город, карта, три вопроса о внешности
  | 'bus_arrive'       // obj_bus_arrive: автобус подъезжает к остановке
  | 'bus_open'         // obj_bus_open
  | 'bus_exit'         // obj_bus_plyout + игрок выходит на платформу
  | 'rover_farewell'   // игрок поворачивается к автобусу, Ровер отправляет его в мэрию
  | 'bus_close'        // obj_bus_close
  | 'bus_departure'    // obj_bus_departure + обучление камере
  | 'walk_to_office'   // свободный поход до мэрии (подсказка-цель)
  | 'office_talk'      // Пелли в мэрии регистрирует игрока
  | 'pick_house'       // Пелли показывает карту и четыре свободных дома
  | 'walk_to_house'    // игрок идёт осматривать выбранный дом
  | 'house_preview'    // игрок внутри выбранного дома
  | 'nook_talk'        // Том Нук встречает игрока снаружи и предлагает ипотеку
  | 'done';            // свободная игра
export type Phase = 'start' | 'intro' | 'playing';

export interface Toast {
  id: number;
  text: string;
  icon?: ItemId;
}

export type QuestState = 'start' | 'asked' | 'has_item' | 'done';

export interface Stats {
  shaken: number;
  weeds: number;
  talks: number;
  picked: number;
  dug: number;
  planted: number;
  caught: number;
  sold: number;
  watered: number;
}
