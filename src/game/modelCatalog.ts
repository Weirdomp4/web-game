import { STR } from '../assets/str/strmeta';
import { FG } from '../assets/fg/fgmeta';
import { MAP } from '../assets/map/mapmeta';

export type ModelCategory = 'player' | 'structures' | 'map' | 'nature' | 'items';
export type ModelSource = 'player' | 'str' | 'map' | 'env' | 'item';

export interface ModelEntry {
  id: string;
  name: string;
  label: string;
  category: ModelCategory;
  source: ModelSource;
  meshes: number;
  joints: number;
}

export const MODEL_CATEGORIES: { id: 'all' | ModelCategory; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'player', label: 'Игрок' },
  { id: 'structures', label: 'Структуры' },
  { id: 'map', label: 'Карта' },
  { id: 'nature', label: 'Окружение' },
  { id: 'items', label: 'Предметы' },
];

const STR_LABELS: Record<string, string> = {
  TN_obj_house0: 'Дом жителя 1',
  TN_obj_house1: 'Дом жителя 2',
  TN_obj_house2: 'Дом жителя 3',
  TN_obj_house3: 'Дом жителя 4',
  TN_obj_house4: 'Дом жителя 5',
  obj_balloon: 'Воздушный шар',
  obj_balloonC: 'Праздничный шар',
  obj_bbs: 'Доска объявлений',
  obj_bbs_bird: 'Птица на доске',
  obj_buildsite: 'Строительная площадка',
  obj_bus: 'Автобус',
  obj_busstop0: 'Остановка автобуса',
  obj_carnival_bord: 'Карнавальная доска',
  obj_cdbbs: 'Городская доска объявлений',
  obj_cdnum: 'Номерной знак',
  obj_check0: 'Стойка проверки 0',
  obj_check1: 'Стойка проверки 1',
  obj_check2: 'Стойка проверки 2',
  obj_fountain: 'Фонтан',
  obj_harvest0: 'Праздник урожая 0',
  obj_harvest1: 'Праздник урожая 1',
  obj_lighthouse: 'Маяк',
  obj_museum: 'Музей',
  obj_myhome0: 'Дом игрока 1',
  obj_myhome1: 'Дом игрока 2',
  obj_myhome2: 'Дом игрока 3',
  obj_myhome3: 'Дом игрока 4',
  obj_myhome4: 'Дом игрока 5',
  obj_nc: 'Магазин Нука — Classic',
  obj_ng: 'Магазин Нука — Deluxe',
  obj_nk: 'Магазин Нука — Mega',
  obj_nw: 'Магазин Нука — Wide',
  obj_office: 'Ратуша',
  obj_post: 'Почтовый ящик',
  obj_str_common: 'Общие элементы структур',
  obj_tailor: 'Ателье',
  obj_tent0: 'Палатка 0',
  obj_tent1: 'Палатка 1',
  obj_windmill: 'Мельница',
  ufo0: 'НЛО 0',
  ufo1: 'НЛО 1',
};

const ITEM_LABELS: Record<string, string> = {
  fg_apple: 'Яблоко', fg_cherry: 'Вишня', fg_orange: 'Апельсин',
  fg_peach: 'Персик', fg_pear: 'Груша', fg_coconut: 'Кокос',
  fg_coin: 'Монета', fg_moneybag: 'Мешок с колокольчиками',
  fg_axe: 'Топор', fg_net: 'Сачок', fg_pole: 'Удочка', fg_scoop: 'Лопата',
  fg_jyoro: 'Лейка', fg_sling: 'Рогатка', fg_umbrella: 'Зонт',
  fg_present: 'Подарок', fg_present_gr: 'Зелёный подарок',
  fg_letter: 'Письмо', fg_bottle_mail: 'Письмо в бутылке',
  fg_fossil: 'Ископаемое', fg_bone: 'Кость', fg_key: 'Ключ',
  fg_music: 'Музыкальная пластинка', fg_paper: 'Бумага',
  fg_paperbag: 'Бумажный пакет', fg_cake: 'Торт', fg_candy: 'Конфета',
  fg_chocolate: 'Шоколад', fg_egg: 'Яйцо', fg_seed: 'Семена',
  fg_seedling: 'Саженец', fg_seedling_c: 'Саженец C',
  fg_leaf: 'Лист', fg_tane: 'Семечко', fg_kabu: 'Репа',
  fg_honeycomb: 'Соты', fg_carp: 'Карп', fg_bivalve: 'Двустворчатый моллюск',
};

function envLabel(name: string): string {
  if (name.startsWith('fg_treeA')) return `Дуб · ${name}`;
  if (name.startsWith('fg_treeB')) return `Пальма · ${name}`;
  if (name.startsWith('fg_treeC')) return `Ель · ${name}`;
  if (name.startsWith('fg_stone')) return `Камень · ${name}`;
  if (name.startsWith('fg_grass')) return `Трава · ${name}`;
  if (name.startsWith('flw_')) return `Цветок · ${name}`;
  if (name.includes('clover')) return `Клевер · ${name}`;
  return name;
}

function itemLabel(name: string): string {
  return ITEM_LABELS[name] ?? name;
}

function mapLabel(name: string): string {
  if (name.startsWith('grd_')) return `Ландшафт · ${name}`;
  if (name.startsWith('idr_') || name.startsWith('sun_')) return `Интерьер · ${name}`;
  if (name.startsWith('town')) return `Город · ${name}`;
  return name;
}

/** Каталог строится напрямую из metadata оригинальных ассетов проекта. */
export const MODEL_CATALOG: ModelEntry[] = [
  {
    id: 'player:current', name: 'player_current', label: 'Текущий персонаж',
    category: 'player', source: 'player', meshes: 0, joints: 0,
  },
  ...STR.models.map((m): ModelEntry => ({
    id: `str:${m.name}`,
    name: m.name,
    label: STR_LABELS[m.name] ?? m.name,
    category: 'structures',
    source: 'str',
    meshes: m.meshes.length,
    joints: m.joints?.names.length ?? 0,
  })),
  ...MAP.models.map((m): ModelEntry => ({
    id: `map:${m.id}`,
    name: m.id,
    label: mapLabel(m.name),
    category: 'map',
    source: 'map',
    meshes: m.blocks.length,
    joints: 0,
  })),
  ...FG.envModels.map((m): ModelEntry => ({
    id: `env:${m.name}`,
    name: m.name,
    label: envLabel(m.name),
    category: 'nature',
    source: 'env',
    meshes: m.meshes.length,
    joints: m.joints?.names.length ?? 0,
  })),
  ...FG.itemModels.map((m): ModelEntry => ({
    id: `item:${m.name}`,
    name: m.name,
    label: itemLabel(m.name),
    category: 'items',
    source: 'item',
    meshes: m.meshes.length,
    joints: m.joints?.names.length ?? 0,
  })),
];

export const MODEL_COUNTS = MODEL_CATEGORIES.map((category) => ({
  ...category,
  count: category.id === 'all'
    ? MODEL_CATALOG.length
    : MODEL_CATALOG.filter((m) => m.category === category.id).length,
}));
