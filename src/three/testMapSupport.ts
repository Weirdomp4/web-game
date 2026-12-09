/* Опора персонажа на карте, собранной из тайлов ландшафта вокруг оси X.
 *
 * Модуль намеренно не зависит от React, Three.js и ассетов: сцена передаёт сюда
 * уже размещённые меши, а проверочные скрипты — те же данные из map_geo.bin.
 */

export interface SupportPoint {
  /** Расстояние от оси барабана до ступней персонажа. */
  radius: number;
  /** Ступни в воде: персонаж идёт вброд или стоит на мелководье. */
  wet: boolean;
}

export interface SupportRules {
  /** Максимальный подъём относительно текущей высоты персонажа. */
  stepUp: number;
  /** Максимальный спуск относительно текущей высоты персонажа. */
  stepDown: number;
}

export interface TerrainMeshSource {
  /** Имя материала исходного меша: по нему вода отличается от суши. */
  material: string;
  positions: ArrayLike<number>;
  index: ArrayLike<number> | null;
  /** Матрица меша в системе оси барабана (как Matrix4.elements). */
  matrix: ArrayLike<number>;
}

export interface BakedTerrain {
  /** Твёрдые поверхности, по 9 чисел на треугольник. */
  solid: number[];
  /** Поверхности воды в исходном положении, по 9 чисел на треугольник. */
  water: number[];
  maxRadius: number;
}

export type SurfaceKind = 'solid' | 'water';

/** Насколько глубоко персонаж заходит в воду, если дно глубже или его нет. */
export const WADE_DEPTH = 0.2;
/** Под твёрдой поверхностью ниже роста персонажа идти вброд нельзя. */
const HEADROOM = 1.25;
const WET_TOLERANCE = 0.03;
/** В пол попадают только поверхности, обращённые наружу от оси барабана. */
const MIN_OUTWARD_DOT = 0.12;

// Все 30 материалов тайлов grd_* делятся на три группы. Русло (m_river_cliff)
// и морское дно (m_sand_sea) — твёрдые: вода — это только сами поверхности.
const WATER_MATERIAL = /^m_(ocean|river\d*_(edge|pattern)|fall)/;
// Рябь, брызги и пена лежат поверх воды и песка и опорой не считаются.
const DECAL_MATERIAL = /^m_(hamon|kemuri|cross|wave_|z_highLight)/;

export function classifyTerrainMaterial(name: string): SurfaceKind | null {
  if (DECAL_MATERIAL.test(name)) return null;
  return WATER_MATERIAL.test(name) ? 'water' : 'solid';
}

/** Переводит меши тайлов в систему оси барабана и оставляет поверхности для ходьбы. */
export function bakeTerrain(meshes: Iterable<TerrainMeshSource>): BakedTerrain {
  const solid: number[] = [], water: number[] = [];
  let maxRadius = 0;
  const v = new Float64Array(9);
  for (const mesh of meshes) {
    const kind = classifyTerrainMaterial(mesh.material);
    if (!kind) continue;
    const target = kind === 'water' ? water : solid;
    const { positions, index, matrix: m } = mesh;
    const corners = index ? index.length : positions.length / 3;
    for (let corner = 0; corner + 2 < corners; corner += 3) {
      for (let k = 0; k < 3; k++) {
        const source = (index ? index[corner + k] : corner + k) * 3;
        const x = positions[source], y = positions[source + 1], z = positions[source + 2];
        v[k * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
        v[k * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        v[k * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      }
      const e1x = v[3] - v[0], e1y = v[4] - v[1], e1z = v[5] - v[2];
      const e2x = v[6] - v[0], e2y = v[7] - v[1], e2z = v[8] - v[2];
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      const normalLength = Math.hypot(nx, ny, nz);
      if (normalLength < 1e-9) continue;
      const cy = (v[1] + v[4] + v[7]) / 3, cz = (v[2] + v[5] + v[8]) / 3;
      const centerRadius = Math.hypot(cy, cz);
      if (centerRadius < 1e-6) continue;
      if ((ny * cy + nz * cz) / (normalLength * centerRadius) < MIN_OUTWARD_DOT) continue;
      for (let i = 0; i < 9; i++) target.push(v[i]);
      for (let k = 0; k < 3; k++) maxRadius = Math.max(maxRadius, Math.hypot(v[k * 3 + 1], v[k * 3 + 2]));
    }
  }
  return { solid, water, maxRadius };
}

const TAU = Math.PI * 2;
const CELL_SIZE_X = 0.8;
const ANGLE_CELLS = 144;
const ANGLE_STEP = TAU / ANGLE_CELLS;
const EDGE_TOLERANCE = 1e-6;
const wrapCell = (cell: number) => ((cell % ANGLE_CELLS) + ANGLE_CELLS) % ANGLE_CELLS;

/**
 * Сетка «ось × угол» поверх треугольников. Луч от оси проверяет только
 * треугольники своей ячейки, а не все ~25 тысяч, как обычный Raycaster.
 */
export class SurfaceGrid {
  private readonly triangles: Float32Array;
  private readonly waterFrom: number;
  private readonly minX: number;
  private readonly cellsX: number;
  private readonly cellStart: Uint32Array;
  private readonly cellItems: Uint32Array;

  constructor(terrain: BakedTerrain) {
    const solidCount = terrain.solid.length / 9;
    const count = solidCount + terrain.water.length / 9;
    const triangles = new Float32Array(count * 9);
    triangles.set(terrain.solid, 0);
    triangles.set(terrain.water, solidCount * 9);
    let minX = Infinity, maxX = -Infinity;
    for (let i = 0; i < triangles.length; i += 3) {
      if (triangles[i] < minX) minX = triangles[i];
      if (triangles[i] > maxX) maxX = triangles[i];
    }
    if (!count) { minX = 0; maxX = 0; }
    const cellsX = Math.max(1, Math.floor((maxX - minX) / CELL_SIZE_X) + 1);

    // Диапазон ячеек каждого треугольника: x0, x1, a0, a1 (угол — до приведения по модулю).
    const spans = new Int32Array(count * 4);
    const cellStart = new Uint32Array(cellsX * ANGLE_CELLS + 1);
    for (let t = 0; t < count; t++) {
      const o = t * 9;
      const x0 = Math.min(triangles[o], triangles[o + 3], triangles[o + 6]);
      const x1 = Math.max(triangles[o], triangles[o + 3], triangles[o + 6]);
      const base = Math.atan2(triangles[o + 2], triangles[o + 1]);
      let lo = 0, hi = 0;
      for (let k = 1; k < 3; k++) {
        let delta = Math.atan2(triangles[o + k * 3 + 2], triangles[o + k * 3 + 1]) - base;
        delta -= Math.round(delta / TAU) * TAU;
        if (delta < lo) lo = delta;
        if (delta > hi) hi = delta;
      }
      const cx0 = Math.max(0, Math.floor((x0 - minX) / CELL_SIZE_X - 1e-3));
      const cx1 = Math.min(cellsX - 1, Math.floor((x1 - minX) / CELL_SIZE_X + 1e-3));
      const a0 = Math.floor((base + lo) / ANGLE_STEP - 1e-3);
      const a1 = Math.min(a0 + ANGLE_CELLS - 1, Math.floor((base + hi) / ANGLE_STEP + 1e-3));
      spans[t * 4] = cx0; spans[t * 4 + 1] = cx1; spans[t * 4 + 2] = a0; spans[t * 4 + 3] = a1;
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let a = a0; a <= a1; a++) cellStart[cx * ANGLE_CELLS + wrapCell(a) + 1]++;
      }
    }
    for (let i = 1; i < cellStart.length; i++) cellStart[i] += cellStart[i - 1];
    const cellItems = new Uint32Array(cellStart[cellStart.length - 1]);
    const cursor = cellStart.slice(0, cellStart.length - 1);
    for (let t = 0; t < count; t++) {
      for (let cx = spans[t * 4]; cx <= spans[t * 4 + 1]; cx++) {
        for (let a = spans[t * 4 + 2]; a <= spans[t * 4 + 3]; a++) {
          cellItems[cursor[cx * ANGLE_CELLS + wrapCell(a)]++] = t;
        }
      }
    }

    this.triangles = triangles;
    this.waterFrom = solidCount;
    this.minX = minX;
    this.cellsX = cellsX;
    this.cellStart = cellStart;
    this.cellItems = cellItems;
  }

  /** Радиусы всех поверхностей на луче от оси в точке x под углом angle: (0, cos, sin). */
  cast(x: number, angle: number, solidOut: number[], waterOut: number[]): void {
    solidOut.length = 0;
    waterOut.length = 0;
    const cx = Math.floor((x - this.minX) / CELL_SIZE_X);
    if (cx < 0 || cx >= this.cellsX) return;
    const turns = angle / TAU;
    const cell = cx * ANGLE_CELLS + wrapCell(Math.floor((turns - Math.floor(turns)) * ANGLE_CELLS));
    const dy = Math.cos(angle), dz = Math.sin(angle);
    const tri = this.triangles;
    for (let i = this.cellStart[cell]; i < this.cellStart[cell + 1]; i++) {
      const t = this.cellItems[i], o = t * 9;
      // Möller–Trumbore для луча из (x, 0, 0) в направлении (0, dy, dz).
      const ax = tri[o], ay = tri[o + 1], az = tri[o + 2];
      const e1x = tri[o + 3] - ax, e1y = tri[o + 4] - ay, e1z = tri[o + 5] - az;
      const e2x = tri[o + 6] - ax, e2y = tri[o + 7] - ay, e2z = tri[o + 8] - az;
      const px = dy * e2z - dz * e2y, py = dz * e2x, pz = -dy * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (det > -1e-12 && det < 1e-12) continue;
      const inv = 1 / det;
      const tx = x - ax, ty = -ay, tz = -az;
      const u = (tx * px + ty * py + tz * pz) * inv;
      if (u < -EDGE_TOLERANCE || u > 1 + EDGE_TOLERANCE) continue;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
      const w = (dy * qy + dz * qz) * inv;
      if (w < -EDGE_TOLERANCE || u + w > 1 + EDGE_TOLERANCE) continue;
      const radius = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (radius <= 1e-4) continue;
      (t >= this.waterFrom ? waterOut : solidOut).push(radius);
    }
  }
}

/** Вода держит персонажа, только если над уровнем брода нет твёрдой поверхности ниже его роста. */
function wadeLevel(waterRadius: number, solid: number[]): number | null {
  const level = waterRadius - WADE_DEPTH;
  for (const s of solid) if (s > level && s < level + HEADROOM) return null;
  return level;
}

function isWet(solidRadius: number, water: number[]): boolean {
  for (const w of water) {
    if (w >= solidRadius - WET_TOLERANCE && w <= solidRadius + WADE_DEPTH + WET_TOLERANCE) return true;
  }
  return false;
}

/** Ближайшая к текущей высоте поверхность в пределах допустимого шага. */
function chooseSupport(solid: number[], water: number[], currentRadius: number, rules: SupportRules): SupportPoint | null {
  let best: SupportPoint | null = null;
  let bestDelta = Infinity;
  const consider = (radius: number, wet: boolean) => {
    const delta = radius - currentRadius;
    if (delta > rules.stepUp || delta < -rules.stepDown) return;
    if (Math.abs(delta) >= bestDelta) return;
    bestDelta = Math.abs(delta);
    best = { radius, wet };
  };
  for (const s of solid) consider(s, isWet(s, water));
  for (const w of water) {
    const level = wadeLevel(w, solid);
    if (level !== null) consider(level, true);
  }
  return best;
}

// Тайлы рядов занимают 50°, а сектор при 7 рядах — 51,43°: между рядами остаётся
// щель ~1,4°. Если поверхности найдены по обе стороны от точки, это щель, а не край карты.
// Первые смещения ловят зазоры в сотые доли градуса у выступающих краёв тайлов.
const SEAM_OFFSETS = [0.03, 0.07, 0.15, 0.35, 0.7, 1.05, 1.4, 1.75].map((degrees) => degrees * Math.PI / 180);

export class TerrainSupport {
  readonly maxRadius: number;
  private readonly grid: SurfaceGrid;
  private readonly rules: SupportRules;
  private readonly solid: number[] = [];
  private readonly water: number[] = [];
  /** Углы по обе стороны от последней найденной щели. */
  private readonly seam: [number, number] = [0, 0];

  constructor(terrain: BakedTerrain, rules: SupportRules) {
    this.grid = new SurfaceGrid(terrain);
    this.rules = rules;
    this.maxRadius = terrain.maxRadius;
  }

  /** Опора в точке (x, angle) для персонажа, стоящего на высоте currentRadius. */
  at(x: number, angle: number, currentRadius: number): SupportPoint | null {
    if (this.cast(x, angle)) return chooseSupport(this.solid, this.water, currentRadius, this.rules);
    if (!this.findSeam(x, angle)) return null;
    const [before, after] = this.seam;
    this.cast(x, before);
    const a = chooseSupport(this.solid, this.water, currentRadius, this.rules);
    this.cast(x, after);
    const b = chooseSupport(this.solid, this.water, currentRadius, this.rules);
    if (!a || !b) return a ?? b;
    return Math.abs(a.radius - currentRadius) <= Math.abs(b.radius - currentRadius) ? a : b;
  }

  /**
   * В точке нет опоры в пределах шага, но это уступ: ниже есть поверхность, на
   * которую можно спрыгнуть. Обрыв выше шага и край карты уступом не считаются.
   */
  isDrop(x: number, angle: number, currentRadius: number): boolean {
    const limit = currentRadius + this.rules.stepUp;
    if (this.cast(x, angle)) return this.hasLandingBelow(limit);
    if (!this.findSeam(x, angle)) return false;
    const [before, after] = this.seam;
    this.cast(x, before);
    if (!this.hasLandingBelow(limit)) return false;
    this.cast(x, after);
    return this.hasLandingBelow(limit);
  }

  /** Все сухие твёрдые поверхности на луче, отсортированные по радиусу. */
  drySurfaces(x: number, angle: number): number[] {
    this.cast(x, angle);
    const out: number[] = [];
    for (const s of this.solid) if (!isWet(s, this.water)) out.push(s);
    return out.sort((a, b) => a - b);
  }

  /** Верхняя сухая поверхность в точке — для выбора места появления. */
  dryTop(x: number, angle: number): number | null {
    this.cast(x, angle);
    let top: number | null = null;
    for (const s of this.solid) if (top === null || s > top) top = s;
    if (top === null || isWet(top, this.water)) return null;
    for (const w of this.water) if (w > top) return null;
    return top;
  }

  /** Собирает поверхности на луче в solid/water; false — луч ничего не задел. */
  private cast(x: number, angle: number): boolean {
    this.grid.cast(x, angle, this.solid, this.water);
    return this.solid.length > 0 || this.water.length > 0;
  }

  /** Пустая точка считается щелью, если поверхности есть по обе стороны от неё. */
  private findSeam(x: number, angle: number): boolean {
    let before = NaN, after = NaN;
    for (const offset of SEAM_OFFSETS) {
      if (Number.isNaN(before) && this.cast(x, angle - offset)) before = angle - offset;
      if (Number.isNaN(after) && this.cast(x, angle + offset)) after = angle + offset;
      if (!Number.isNaN(before) && !Number.isNaN(after)) {
        this.seam[0] = before;
        this.seam[1] = after;
        return true;
      }
    }
    return false;
  }

  /** Все найденные поверхности лежат не выше limit, то есть путь не преграждает стена. */
  private hasLandingBelow(limit: number): boolean {
    for (const s of this.solid) if (s > limit) return false;
    for (const w of this.water) if (w - WADE_DEPTH > limit) return false;
    return this.solid.length > 0 || this.water.length > 0;
  }
}
