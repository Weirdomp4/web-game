/* Цветы по геймплейным правилам Animal Crossing: City Folk (Nookipedia / AC Wiki «Flowers»):
   - ровно один цветок на клетку (стоят по сетке), 4 вида: космеи, тюльпаны, анютины глазки, розы
   - 3 обычных цвета (красный/белый/жёлтый) + 5 гибридов на каждый вид (скрещивание соседних клеток)
   - посаженный цветок: стебель (день 1) → бутон (день 2) → цветение (день 3)
   - без полива на рассвете (6:00) цветок может увянуть (вариант _x из fgObjSeason — коричневый);
     увядший лечится лейкой в тот же день или дождём, иначе на следующее утро погибает
   - полив здорового цветка предотвращает увядание на следующий день
   - бег по цветку: 30% шанс затоптать; лопата уничтожает цветок сразу
   - гибридизация: два цветка одного вида на соседних (в т.ч. по диагонали) клетках при наличии
     свободной соседней клетки; на рассвете может появиться 3-5 новых цветов за день,
     полив повышает шанс; дождь считается поливом всех цветов */
import type { FlowerColor, FlowerData, FlowerSpecies } from './types';
import { flowers, worldChanged, tileAtWorld, T, isBlocked, inTown, key } from './world';

export const FLOWER_SPECIES: FlowerSpecies[] = ['cosmos', 'tulip', 'pansy', 'rose'];

/** Русские названия */
export const FLOWER_SPECIES_RU: Record<FlowerSpecies, string> = {
  cosmos: 'Космея', tulip: 'Тюльпан', pansy: 'Анютины глазки', rose: 'Роза',
};
export const FLOWER_COLOR_RU: Record<FlowerColor, string> = {
  r: 'красный', w: 'белый', y: 'жёлтый', o: 'оранжевый', p: 'розовый', v: 'фиолетовый', b: 'чёрный', g: 'золотой',
};
export const FLOWER_COLOR_HEX: Record<FlowerColor, string> = {
  r: '#e0262c', w: '#f6f0f0', y: '#f6d94a', o: '#f08a2a', p: '#f49ac0', v: '#8a5ac8', b: '#2a2230', g: '#e8b820',
};
/** Суффиксы цветов в именах моделей fgObjSeason.brres (rd=red, wt=white, ye=yellow, or=orange,
    pi=pink, vi=violet, bk=black, gl=gold; у анютиных глазок вместо оранжевого — ry (red-yellow),
    вместо чёрного — bl (blue pansy), у розы золотая = gl) */
const MODEL_SUFFIX: Record<FlowerSpecies, Partial<Record<FlowerColor, string>>> = {
  cosmos: { r: 'rd', w: 'wt', y: 'ye', o: 'or', p: 'pi', v: 'vi', b: 'bk', g: 'ye' },
  tulip: { r: 'rd', w: 'wt', y: 'ye', o: 'or', p: 'pi', v: 'vi', b: 'bk', g: 'ye' },
  pansy: { r: 'rd', w: 'wt', y: 'ye', o: 'ry', p: 'pi', v: 'vi', b: 'bl', g: 'ye' },
  rose: { r: 'rd', w: 'wt', y: 'ye', o: 'or', p: 'pi', v: 'vi', b: 'bk', g: 'gl' },
};

/** Имя модели City Folk для цветка (вариант _x — увядшая текстура того же вида) */
export function flowerModelName(f: FlowerData, wilted = f.wilted): string {
  const suf = MODEL_SUFFIX[f.species][f.color] ?? 'rd';
  return `flw_${f.species}_${suf}${wilted && f.color !== 'g' ? '_x' : ''}`;
}

/** Все цвета вида, для которых есть модель: 3 базовых + гибриды из таблицы */
export function flowerColorsOf(species: FlowerSpecies): FlowerColor[] {
  const set = new Set<FlowerColor>([...FLOWER_BASE_COLORS[species]]);
  for (const r of HYBRID_RULES[species]) set.add(r.out);
  return [...set];
}

const FLOWER_BASE_COLORS: Record<FlowerSpecies, FlowerColor[]> = {
  cosmos: ['r', 'w', 'y'],
  tulip: ['r', 'w', 'y'],
  pansy: ['r', 'w', 'y'],
  rose: ['r', 'w', 'y'],
};

/** Таблица гибридов City Folk (GameFAQs / Nookipedia): родители → потомок */
interface HybridRule { a: FlowerColor; b: FlowerColor; out: FlowerColor; gen: number }
const HYBRID_RULES: Record<FlowerSpecies, HybridRule[]> = {
  cosmos: [
    { a: 'r', b: 'w', out: 'p', gen: 1 },
    { a: 'r', b: 'y', out: 'o', gen: 1 },
    { a: 'r', b: 'r', out: 'b', gen: 1 },
  ],
  tulip: [
    { a: 'r', b: 'w', out: 'p', gen: 1 },
    { a: 'r', b: 'y', out: 'v', gen: 1 },
    { a: 'r', b: 'r', out: 'b', gen: 1 },
    { a: 'y', b: 'y', out: 'b', gen: 1 },  // чёрные тюльпаны: красный×красный или жёлтый×жёлтый
  ],
  pansy: [
    { a: 'r', b: 'y', out: 'o', gen: 1 },  // оранжевые (модель flw_pansy_ry)
    { a: 'r', b: 'r', out: 'v', gen: 1 },  // фиолетовые
    { a: 'w', b: 'w', out: 'b', gen: 1 },  // синие анютины глазки (модель flw_pansy_bl)
  ],
  rose: [
    { a: 'r', b: 'w', out: 'p', gen: 1 },
    { a: 'r', b: 'y', out: 'o', gen: 1 },
    { a: 'w', b: 'w', out: 'v', gen: 1 },
    { a: 'r', b: 'r', out: 'b', gen: 1 },
    // Золотая роза: чёрная роза, политая золотой лейкой (в AC:CF) — здесь: чёрная × фиолетовая под поливом
    { a: 'b', b: 'v', out: 'g', gen: 2 },
  ],
};

let nextFlowerId = 1;
const flowerAt = new Map<string, FlowerData>();

export function flowerKey(gx: number, gz: number) { return `${gx},${gz}`; }
export function flowerAtTile(gx: number, gz: number): FlowerData | undefined { return flowerAt.get(flowerKey(gx, gz)); }
export function rebuildFlowerIndex() {
  flowerAt.clear();
  for (const f of flowers) flowerAt.set(flowerKey(f.gx, f.gz), f);
}

/** Слот для kind-атрибута предметов: сумка семян вида цветка */
export function randomBaseColor(rng: () => number = Math.random): FlowerColor {
  return FLOWER_BASE_COLORS.cosmos[Math.floor(rng() * 3)];
}

/** Создать цветок на клетке (с проверкой свободности). day — текущий игровой день. */
export function placeFlower(gx: number, gz: number, species: FlowerSpecies, color: FlowerColor, day: number, stage: FlowerData['stage'] = 'bloom', gen = 0): FlowerData | null {
  if (!inTown(gx, gz) || isBlocked(gx, gz) || tileAtWorld(gx + 0.5, gz + 0.5) !== T.GRASS) return null;
  if (flowerAt.has(flowerKey(gx, gz))) return null;
  const f: FlowerData = {
    id: nextFlowerId++, gx, gz, species, color, stage, wilted: false, watered: false, plantedDay: day, hybridGen: gen,
  };
  flowers.push(f);
  flowerAt.set(flowerKey(gx, gz), f);
  worldChanged();
  return f;
}

export function removeFlower(id: number): boolean {
  const i = flowers.findIndex((f) => f.id === id);
  if (i < 0) return false;
  const f = flowers[i];
  flowers.splice(i, 1);
  flowerAt.delete(flowerKey(f.gx, f.gz));
  worldChanged();
  return true;
}

/** Полив лейкой клетки: лечит увядшее в тот же день, защищает здоровое от увядания завтра, повышает шанс гибрида. */
export function waterFlowerAt(gx: number, gz: number): FlowerData | null {
  const f = flowerAt.get(flowerKey(gx, gz));
  if (!f) return null;
  f.watered = true;
  f.wilted = false;
  worldChanged();
  return f;
}

/** Дождь считается поливом всех цветов (как в AC:CF: «precipitation will also revive flowers»). */
export function waterAllFlowers() {
  let n = 0;
  for (const f of flowers) {
    if (!f.watered || f.wilted) n++;
    f.watered = true;
    f.wilted = false;
  }
  if (n) worldChanged();
  return n;
}

/** Утро (6:00) — обработка всех цветков за прошедший день. Возвращает сводку для уведомлений. */
export function flowerDailyUpdate(day: number, rainedYesterday: boolean, rng: () => number = Math.random) {
  const summary = { wilted: 0, died: 0, grew: 0, spawned: 0, hybrids: 0 };
  const wiltChanceBase = 0.12;
  const survivors: FlowerData[] = [];
  for (const f of flowers) {
    const k = flowerKey(f.gx, f.gz);
    // 1. Увядшие, не политые вчера — погибают
    if (f.wilted && !f.watered && !rainedYesterday) {
      flowerAt.delete(k);
      summary.died++;
      continue;
    }
    // 2. Увядшие, но политые/под дождём — ожили вчера (waterFlowerAt уже сбросило wilted)
    // 3. Рост посаженных: stem → bud → bloom
    if (f.stage !== 'bloom') {
      const age = day - f.plantedDay;
      const next: FlowerData['stage'] = age >= 2 ? 'bloom' : age === 1 ? 'bud' : 'stem';
      if (next !== f.stage) { f.stage = next; summary.grew++; }
    }
    // 4. Новое увядание: только для здоровых, не политых вчера (и не было дождя); золотые розы не вянут
    const wasWatered = f.watered || rainedYesterday;
    if (!wasWatered && f.color !== 'g' && f.stage === 'bloom' && rng() < wiltChanceBase) {
      f.wilted = true;
      summary.wilted++;
    }
    f.watered = false;
    survivors.push(f);
  }
  // Пересобираем массив (удалённые погибли)
  if (summary.died) {
    flowers.length = 0;
    for (const f of survivors) flowers.push(f);
  }
  // 5. Гибридизация и самосев: 3-5 новых цветов за день по всему городу (как в AC:CF)
  if (survivors.length) {
    const parents = survivors.filter((f) => f.stage === 'bloom' && !f.wilted);
    const budget = 3 + Math.floor(rng() * 3);
    const used = new Set<string>(flowers.map((f) => flowerKey(f.gx, f.gz)));
    let attempts = 0;
    while (summary.spawned < budget && attempts < 200 && parents.length) {
      attempts++;
      const pa = parents[Math.floor(rng() * parents.length)];
      // 60% — попытка скрестить с соседом того же вида, 40% — простое размножение родителя
      const neighbours = neighbourFlowers(pa.gx, pa.gz).filter((n) => n.species === pa.species && n.stage === 'bloom' && !n.wilted);
      const useHybrid = neighbours.length && rng() < 0.6;
      let species = pa.species, color = pa.color, gen = pa.hybridGen;
      if (useHybrid) {
        const pb = neighbours[Math.floor(rng() * neighbours.length)];
        const rule = matchHybrid(pa, pb);
        if (rule) {
          // Гибрид реже: ~35% chance при наличии правила, иначе потомок цвета одного из родителей
          if (rng() < 0.35) { color = rule.out; gen = rule.gen; summary.hybrids++; }
          else { const from = rng() < 0.5 ? pa : pb; color = from.color; gen = from.hybridGen; }
        } else {
          const from = rng() < 0.5 ? pa : pb; color = from.color; gen = from.hybridGen;
        }
      }
      // Полив повышает шанс потомства (в AC:CF watering increases reproduction chance)
      if (!(pa.watered || rainedYesterday) && rng() < 0.45) continue;
      const spot = freeNeighbourCell(pa.gx, pa.gz, used);
      if (!spot) continue;
      const nf: FlowerData = {
        id: nextFlowerId++, gx: spot.gx, gz: spot.gz, species, color, stage: 'bloom', wilted: false, watered: false,
        plantedDay: day, hybridGen: gen,
      };
      if (!flowerColorsOf(species).includes(color)) { color = 'r'; gen = 0; }
      flowers.push(nf);
      flowerAt.set(flowerKey(nf.gx, nf.gz), nf);
      used.add(flowerKey(spot.gx, spot.gz));
      summary.spawned++;
    }
  }
  rebuildFlowerIndex();
  worldChanged();
  return summary;
}

function matchHybrid(a: FlowerData, b: FlowerData): HybridRule | null {
  const rules = HYBRID_RULES[a.species];
  for (const r of rules) {
    const pairOk = (r.a === a.color && r.b === b.color) || (r.a === b.color && r.b === a.color);
    if (pairOk) return r;
  }
  return null;
}

function neighbourFlowers(gx: number, gz: number): FlowerData[] {
  const out: FlowerData[] = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dz) continue;
    const f = flowerAt.get(flowerKey(gx + dx, gz + dz));
    if (f) out.push(f);
  }
  return out;
}

function freeNeighbourCell(gx: number, gz: number, used: Set<string>): { gx: number; gz: number } | null {
  const cands: { gx: number; gz: number }[] = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dz) continue;
    const x = gx + dx, z = gz + dz;
    if (!inTown(x, z) || isBlocked(x, z) || tileAtWorld(x + 0.5, z + 0.5) !== T.GRASS) continue;
    const k = flowerKey(x, z);
    if (used.has(k)) continue;
    cands.push({ gx: x, gz: z });
  }
  if (!cands.length) return null;
  return cands[Math.floor(Math.random() * cands.length)];
}

/** Генерация стартовых цветов (вызывается из world.generate): кластеры по 3-7 клеток одного вида, 80% одного цвета */
export function generateStarterFlowers(candidates: { gx: number; gz: number }[], rng: () => number, pick: (n: number) => number) {
  nextFlowerId = 1;
  flowers.length = 0;
  flowerAt.clear();
  const occupied = new Set<string>(candidates.map((c) => String(key(c.gx, c.gz))));
  let clusters = 0;
  for (let c = 0; c < 26 && candidates.length; c++) {
    const center = candidates[pick(candidates.length)];
    if (flowerAt.has(flowerKey(center.gx, center.gz))) continue;
    const species = FLOWER_SPECIES[pick(FLOWER_SPECIES.length)];
    const color = FLOWER_BASE_COLORS[species][pick(3)];
    const n = 3 + pick(5);
    let placed = 0;
    // Разрастаемся от центра по соседним свободным клеткам (по сетке!)
    const frontier = [center];
    const seen = new Set<string>([flowerKey(center.gx, center.gz)]);
    while (frontier.length && placed < n) {
      const cell = frontier.splice(pick(frontier.length), 1)[0];
      const k = flowerKey(cell.gx, cell.gz);
      if (!occupied.has(String(key(cell.gx, cell.gz))) || flowerAt.has(k)) continue;
      const f: FlowerData = {
        id: nextFlowerId++, gx: cell.gx, gz: cell.gz, species,
        color: rng() < 0.8 ? color : FLOWER_BASE_COLORS[species][pick(3)],
        stage: 'bloom', wilted: false, watered: false, plantedDay: 0, hybridGen: 0,
      };
      flowers.push(f);
      flowerAt.set(k, f);
      placed++;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nk = flowerKey(cell.gx + dx, cell.gz + dz);
        if (!seen.has(nk)) { seen.add(nk); frontier.push({ gx: cell.gx + dx, gz: cell.gz + dz }); }
      }
    }
    if (placed) clusters++;
  }
  rebuildFlowerIndex();
  return clusters;
}

/** Можно ли топтать: бег через цветок (30% в AC:CF). Возвращает true, если цветок затоптан. */
export function trampleCheck(f: FlowerData, rng: () => number = Math.random): boolean {
  if (rng() >= 0.3) return false;
  removeFlower(f.id);
  return true;
}
