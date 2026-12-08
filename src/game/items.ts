import type { BugId, FishId, FloorId, FruitId, FurnId, ItemId, ToolId, WallId } from './types';

export type ItemKind = 'fruit' | 'weed' | 'bells' | 'quest' | 'furniture' | 'tool' | 'present' | 'wall' | 'floor' | 'fish' | 'bug' | 'sapling';

export interface ItemDef {
  id: ItemId;
  name: string;
  desc: string;
  price: number; // цена продажи (покупки обычно price * 4)
  buyPrice?: number;
  stack: number;
  kind: ItemKind;
  color: string;
}

export const ITEMS: Record<ItemId, ItemDef> = {
  // Фрукты
  cherry: { id: 'cherry', name: 'Вишня', desc: 'Спелая черешня. Можно съесть, продать или закопать в ямку.', price: 100, buyPrice: 400, stack: 10, kind: 'fruit', color: '#d42a3a' },
  apple: { id: 'apple', name: 'Яблоко', desc: 'Хрустящее яблоко. Пахнет летом.', price: 100, buyPrice: 400, stack: 10, kind: 'fruit', color: '#e04a3a' },
  peach: { id: 'peach', name: 'Персик', desc: 'Мягкий пушистый персик. Можно посадить!', price: 500, buyPrice: 800, stack: 10, kind: 'fruit', color: '#f7a8a0' },
  pear: { id: 'pear', name: 'Груша', desc: 'Сладкая жёлтая груша.', price: 100, buyPrice: 400, stack: 10, kind: 'fruit', color: '#c9d93d' },
  orange: { id: 'orange', name: 'Апельсин', desc: 'Сочный апельсин в пористой кожуре.', price: 100, buyPrice: 400, stack: 10, kind: 'fruit', color: '#f39c2b' },

  // Инструменты
  shovel: { id: 'shovel', name: 'Лопата', desc: 'Копает ямы, откапывает клады и закапывает фрукты.', price: 125, buyPrice: 500, stack: 1, kind: 'tool', color: '#c63b3b' },
  rod: { id: 'rod', name: 'Удочка', desc: 'Подойдите к реке или пруду и нажмите E, чтобы закинуть.', price: 125, buyPrice: 500, stack: 1, kind: 'tool', color: '#4c7be0' },
  net: { id: 'net', name: 'Сачок', desc: 'Ловит бабочек и жуков в городе.', price: 125, buyPrice: 500, stack: 1, kind: 'tool', color: '#e8eff8' },
  axe: { id: 'axe', name: 'Топор', desc: 'Крепкий садовый топор.', price: 100, buyPrice: 400, stack: 1, kind: 'tool', color: '#58b4e8' },
  umbrella: { id: 'umbrella', name: 'Зонтик', desc: 'Яркий лепестковый зонтик от дождя и солнца.', price: 125, buyPrice: 500, stack: 1, kind: 'tool', color: '#e23a48' },
  watering_can: { id: 'watering_can', name: 'Лейка', desc: 'Поливает цветы: лечит увядшие и защищает здоровые от увядания. Без полива цветы вянут!', price: 125, buyPrice: 500, stack: 1, kind: 'tool', color: '#4a9ad8' },

  // Прочее
  weed: { id: 'weed', name: 'Сорняки', desc: 'Сорванные с корнем сорняки.', price: 5, stack: 10, kind: 'weed', color: '#b56738' },
  bells: { id: 'bells', name: 'Мешочек колокольчиков', desc: 'Положите его в кошелёк или закопайте.', price: 0, stack: 1, kind: 'bells', color: '#f2c14e' },
  coin: { id: 'coin', name: 'Монета (100 колок.)', desc: 'Сверкающая монетка — дерево уронило её при тряске! Положите в кошелёк.', price: 0, stack: 1, kind: 'bells', color: '#f8d24a' },
  stationery: { id: 'stationery', name: 'Бумага Стеллы', desc: 'Любимая бумага для писем Стеллы.', price: 0, buyPrice: 160, stack: 1, kind: 'quest', color: '#6aa8e0' },
  present: { id: 'present', name: 'Подарок', desc: 'Коробочка с красной ленточкой. Откройте её!', price: 0, stack: 1, kind: 'present', color: '#e23a48' },
  sapling: { id: 'sapling', name: 'Саженец дуба', desc: 'Закопайте в ямку, чтобы вырастить дерево.', price: 15, buyPrice: 60, stack: 5, kind: 'sapling', color: '#58b458' },

  // Обои и полы (как в видео у Тома Нука!)
  wall_library: { id: 'wall_library', name: 'Обои «Библиотека»', desc: 'Уютные книжные полки по всем стенам.', price: 420, buyPrice: 1680, stack: 1, kind: 'wall', color: '#6b4d37' },
  wall_concrete: { id: 'wall_concrete', name: 'Бетонная стена', desc: 'Строгие серые бетонные плиты.', price: 200, buyPrice: 800, stack: 1, kind: 'wall', color: '#9ca0a8' },
  wall_brick: { id: 'wall_brick', name: 'Каменная стена', desc: 'Классическая кладка уютного домика.', price: 300, buyPrice: 1200, stack: 1, kind: 'wall', color: '#8a8268' },
  floor_citrus: { id: 'floor_citrus', name: 'Цитрусовый ковёр', desc: 'Яркий оранжевый ковёр-апельсин.', price: 332, buyPrice: 1330, stack: 1, kind: 'floor', color: '#e88b26' },
  floor_tatami: { id: 'floor_tatami', name: 'Татами (8 матов)', desc: 'Традиционные плетёные маты из тростника.', price: 200, buyPrice: 800, stack: 1, kind: 'floor', color: '#b8b880' },
  floor_stone: { id: 'floor_stone', name: 'Каменный пол', desc: 'Прохладная мозаика из серого камня.', price: 240, buyPrice: 960, stack: 1, kind: 'floor', color: '#7a808a' },

  // Мебель (в инвентаре показывается фирменным зелёным листом!)
  chair: { id: 'chair', name: 'Деревянный стул', desc: 'Простой уютный стул для дома.', price: 300, buyPrice: 1200, stack: 1, kind: 'furniture', color: '#b07a45' },
  table: { id: 'table', name: 'Журнальный столик', desc: 'Невысокий столик из светлого дерева.', price: 420, buyPrice: 1680, stack: 1, kind: 'furniture', color: '#c99a62' },
  lamp: { id: 'lamp', name: 'Торшер', desc: 'Тёплый торшер с бежевым абажуром.', price: 450, buyPrice: 1800, stack: 1, kind: 'furniture', color: '#e8d28a' },
  gyroid: { id: 'gyroid', name: 'Жёлтый гироид', desc: 'Танцует и гудит в такт музыке!', price: 828, buyPrice: 1600, stack: 1, kind: 'furniture', color: '#d8bc3a' },
  gyroid_blue: { id: 'gyroid_blue', name: 'Синий гироид', desc: 'Редкий музыкальный гироид.', price: 828, stack: 1, kind: 'furniture', color: '#3b88d8' },
  gyroid_green: { id: 'gyroid_green', name: 'Зелёный гироид', desc: 'Бодро щёлкает и подпрыгивает.', price: 828, stack: 1, kind: 'furniture', color: '#5fa845' },
  cake: { id: 'cake', name: 'Праздничный торт', desc: 'Торт со свечами «Happy Birthday!».', price: 600, buyPrice: 2400, stack: 1, kind: 'furniture', color: '#fff2f4' },
  radio: { id: 'radio', name: 'Магнитофон', desc: 'Проигрывает любимые мелодии дома!', price: 500, buyPrice: 1980, stack: 1, kind: 'furniture', color: '#5878a8' },
  tv: { id: 'tv', name: 'Ретро-телевизор', desc: 'Тёплый ламповый телевизор в красном корпусе.', price: 450, buyPrice: 1800, stack: 1, kind: 'furniture', color: '#b83c32' },
  aloe: { id: 'aloe', name: 'Алоэ в горшке', desc: 'Неприхотливое комнатное растение.', price: 300, buyPrice: 1200, stack: 1, kind: 'furniture', color: '#52a858' },

  // Рыбы (из энциклопедии на видео!)
  fish_crucian: { id: 'fish_crucian', name: 'Карась', desc: 'Частый гость тихой реки.', price: 120, stack: 1, kind: 'fish', color: '#a8a290' },
  fish_carp: { id: 'fish_carp', name: 'Карп', desc: 'Крупная неторопливая рыба.', price: 300, stack: 1, kind: 'fish', color: '#c4a848' },
  fish_bass: { id: 'fish_bass', name: 'Окунь', desc: 'Бойкий зелёный окунь.', price: 200, stack: 1, kind: 'fish', color: '#6ca048' },
  fish_largebass: { id: 'fish_largebass', name: 'Большой окунь', desc: 'Опять большой окунь!', price: 300, stack: 1, kind: 'fish', color: '#528a3c' },
  fish_crawfish: { id: 'fish_crawfish', name: 'Рак', desc: 'Живёт в городском пруду.', price: 250, stack: 1, kind: 'fish', color: '#d8382c' },
  fish_goldfish: { id: 'fish_goldfish', name: 'Золотая рыбка', desc: 'Изящная оранжевая рыбка.', price: 1300, stack: 1, kind: 'fish', color: '#f48a26' },
  fish_redsnapper: { id: 'fish_redsnapper', name: 'Красный луциан', desc: 'Редкая алая рыба, ценится у Нука!', price: 3000, stack: 1, kind: 'fish', color: '#e23a3a' },
  fish_barred: { id: 'fish_barred', name: 'Полосатый оплегнат', desc: 'Яркая полосатая добыча.', price: 5000, stack: 1, kind: 'fish', color: '#4c5260' },

  // Насекомые
  bug_yellow: { id: 'bug_yellow', name: 'Жёлтая бабочка', desc: 'Порхает вокруг цветов.', price: 90, stack: 1, kind: 'bug', color: '#f2d83a' },
  bug_monarch: { id: 'bug_monarch', name: 'Бабочка-монарх', desc: 'Осенняя оранжевая красавица.', price: 140, stack: 1, kind: 'bug', color: '#e87c24' },
  bug_ladybug: { id: 'bug_ladybug', name: 'Божья коровка', desc: 'Приносит удачу садоводу.', price: 180, stack: 1, kind: 'bug', color: '#e02c32' },
  bug_beetle: { id: 'bug_beetle', name: 'Жук-рогач', desc: 'Сидит на коре деревьев.', price: 1000, stack: 1, kind: 'bug', color: '#5a3a26' },
};

export const FRUITS: FruitId[] = ['cherry', 'apple', 'peach', 'pear', 'orange'];
export const TOOLS: ToolId[] = ['shovel', 'rod', 'net', 'axe', 'umbrella', 'watering_can'];
export const FURNITURE: FurnId[] = ['chair', 'table', 'lamp', 'gyroid', 'gyroid_blue', 'gyroid_green', 'cake', 'radio', 'tv', 'aloe'];
export const WALLS: WallId[] = ['wall_library', 'wall_concrete', 'wall_brick'];
export const FLOORS: FloorId[] = ['floor_citrus', 'floor_tatami', 'floor_stone'];
export const FISH_IDS: FishId[] = ['fish_crucian', 'fish_carp', 'fish_bass', 'fish_largebass', 'fish_crawfish', 'fish_goldfish', 'fish_redsnapper', 'fish_barred'];
export const BUG_IDS: BugId[] = ['bug_yellow', 'bug_monarch', 'bug_ladybug', 'bug_beetle'];

/** 40 ячеек (8×5) как на экране энциклопедии рыб в hi_fish.jpg */
export const FISH_SLOTS: (FishId | null)[] = [
  'fish_crucian', null, 'fish_carp', null, null, null, null, null,
  null, null, null, 'fish_bass', 'fish_largebass', 'fish_goldfish', null, null,
  null, null, null, null, null, null, null, null,
  null, null, null, null, null, null, null, null,
  'fish_crawfish', null, null, null, null, 'fish_redsnapper', 'fish_barred', null,
];

export const BUG_SLOTS: (BugId | null)[] = [
  'bug_yellow', 'bug_monarch', null, null, null, null, null, null,
  null, null, 'bug_ladybug', null, null, null, null, null,
  null, null, null, null, 'bug_beetle', null, null, null,
  null, null, null, null, null, null, null, null,
  null, null, null, null, null, null, null, null,
];

export const INVENTORY_SIZE = 15;
export const LETTER_SIZE = 10;
export const MAILBOX_SIZE = 10;

export function isTool(id: ItemId): id is ToolId { return ITEMS[id].kind === 'tool'; }
export function isFruit(id: ItemId): id is FruitId { return ITEMS[id].kind === 'fruit'; }
export function isFurn(id: ItemId): id is FurnId { return ITEMS[id].kind === 'furniture'; }
export function isWall(id: ItemId): id is WallId { return ITEMS[id].kind === 'wall'; }
export function isFloor(id: ItemId): id is FloorId { return ITEMS[id].kind === 'floor'; }

export function itemName(kind: ItemId, value?: number): string {
  if (kind === 'bells') return `${(value ?? 0).toLocaleString('ru-RU')} колок.`;
  if (kind === 'coin') return `Монета (${(value ?? 100).toLocaleString('ru-RU')} колок.)`;
  return ITEMS[kind].name;
}
