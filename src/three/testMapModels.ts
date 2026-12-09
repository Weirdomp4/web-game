import * as THREE from 'three';
import layoutJson from '../assets/map/landscape-cylinder.json';
import { DRUM_CENTER_Y } from '../game/drum';
import {
  buildMapObject, createGrassMaskAtlas, disposeStretchedGeometries, stretchAroundAxisX, tileStretchFactor,
} from './mapModels';
import type { CityCollisionSet } from './cityCollisions';
import { FG_SCALE, FG_TREE_SCALE, envMergedGeometry, fgMaterial, fgReady } from './fgModels';
import { bakeTerrain, TerrainSupport, type SupportRules } from './testMapSupport';

// Тот же масштаб, что у города (CITY_SCALE в CityScene): карта и город — одна система единиц.
const SCALE = 0.041;
// Во сколько раз карта крупнее исходного масштаба 0.025, при котором подобраны
// геометрические допуски. Размер персонажа от этого не зависит — он задан моделью.
const GEOMETRY_RATIO = SCALE / 0.025;
const CELL_LENGTH = 512 * SCALE;
const PLAYER_RADIUS = 0.32;

interface TestLayout {
  version: number;
  axis: string;
  anchor: string;
  sectors: number;
  levels: number;
  placements: Record<string, { id: string }>;
}

export interface TestMapWorld {
  group: THREE.Group;
  collisions: CityCollisionSet;
  /** Опора персонажа: рельеф, брод по воде и щели между рядами тайлов. */
  support: TerrainSupport;
  minX: number;
  maxX: number;
  spawnX: number;
  spawnRadius: number;
  spawnAngle: number;
  maxRadius: number;
  tileCount: number;
  dispose: () => void;
}

const layout = layoutJson as TestLayout;

/** Самая частая полоса радиусов твёрдых поверхностей — основная земля карты. */
function dominantGroundRadius(solid: number[], bin: number): number {
  const counts = new Map<number, number>();
  for (let offset = 0; offset < solid.length; offset += 9) {
    const cy = (solid[offset + 1] + solid[offset + 4] + solid[offset + 7]) / 3;
    const cz = (solid[offset + 2] + solid[offset + 5] + solid[offset + 8]) / 3;
    const key = Math.round(Math.hypot(cy, cz) / bin);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = 0, bestCount = -1;
  for (const [key, count] of counts) {
    if (count > bestCount) { best = key; bestCount = count; }
  }
  return best * bin;
}

/** Размещение декора на центрах внутренних клеток цилиндрической сетки. */
function buildGridNature(support: TerrainSupport, sectors: number, levels: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'grid-placed trees and stones';
  group.userData.natureInstances = [] as {
    mesh: THREE.InstancedMesh; index: number; base: THREE.Matrix4;
    kind: 'tree' | 'stone'; actionTime: number; cell: [number, number];
  }[];
  if (!fgReady()) return group;

  const season = 10;
  const treeNames = ['fg_treeA_4', 'fg_treeB_4'];
  const stoneNames = ['fg_stoneA', 'fg_stoneB', 'fg_stoneC', 'fg_stoneD', 'fg_stoneE'];
  const treeMaterial = fgMaterial(true, 0.5);
  const stoneMaterial = fgMaterial(true, 0.5);
  const geometries = new Map<string, THREE.BufferGeometry>();
  const modelKinds = new Map<string, 'tree' | 'stone'>();
  const boundsMinY = new Map<string, number>();

  const cacheModel = (name: string, kind: 'tree' | 'stone', modelScale: number) => {
    const geometry = envMergedGeometry(name, season, modelScale);
    if (!geometry) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    geometries.set(name, geometry);
    modelKinds.set(name, kind);
    boundsMinY.set(name, geometry.boundingBox?.min.y ?? 0);
  };
  treeNames.forEach((name) => cacheModel(name, 'tree', FG_TREE_SCALE));
  stoneNames.forEach((name) => cacheModel(name, 'stone', FG_SCALE * 1.08));

  const cells = new Map<string, { matrix: THREE.Matrix4; cell: [number, number] }[]>();
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const orientation = new THREE.Quaternion();
  const gridFacing = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  const span = Math.PI * 2 / sectors;

  // The outer ring is reserved. Every usable land cell gets exactly one object,
  // centered on its grid coordinates; all positions are snapped to terrain.
  for (let row = 1; row < sectors - 1; row++) {
    for (let column = 1; column < levels - 1; column++) {
      const hash = ((row * 73856093) ^ (column * 19349663) ^ 0x51ed270b) >>> 0;
      const tree = hash % 4 === 0;
      const name = tree
        ? treeNames[(hash >>> 5) % treeNames.length]
        : stoneNames[(hash >>> 11) % stoneNames.length];
      const geometry = geometries.get(name);
      if (!geometry) continue;

      // Tile coordinates are authored before tileRoot's Y half-turn. Convert
      // them once for the support query; the nature group receives the matching
      // half-turn, so its placement returns to the same authored grid cell.
      const x = -levels * CELL_LENGTH / 2 + (column + 0.5) * CELL_LENGTH;
      const angle = (row + 0.5) * span;
      const radius = support.dryTop(-x, -angle);
      if (radius === null) continue;

      const uniformScale = tree
        ? 0.94 + ((hash >>> 3) % 13) / 100
        : 0.9 + ((hash >>> 3) % 25) / 100;
      scale.setScalar(uniformScale);
      normal.set(0, Math.cos(angle), Math.sin(angle));
      orientation.setFromUnitVectors(up, normal);
      if (tree) {
        // Face the fixed grid-down direction (toward decreasing row), never the
        // current character/camera. The half-turn is around the cylinder normal.
        gridFacing.setFromAxisAngle(normal, Math.PI);
        orientation.multiply(gridFacing);
      }
      // No random position or yaw: the same grid cell always produces the same
      // cylinder-relative transform. Place model bottoms exactly on the support.
      const bottomOffset = 0.02 - (boundsMinY.get(name) ?? 0) * uniformScale;
      const surfaceRadius = radius + bottomOffset;
      position.set(x, Math.cos(angle) * surfaceRadius, Math.sin(angle) * surfaceRadius);
      matrix.compose(position, orientation, scale);
      const list = cells.get(name) ?? [];
      list.push({ matrix: matrix.clone(), cell: [row, column] });
      cells.set(name, list);
    }
  }

  for (const [name, entries] of cells) {
    const geometry = geometries.get(name);
    const kind = modelKinds.get(name);
    if (!geometry || !kind || entries.length === 0) continue;
    const mesh = new THREE.InstancedMesh(geometry, kind === 'tree' ? treeMaterial : stoneMaterial, entries.length);
    mesh.name = name;
    mesh.frustumCulled = false;
    entries.forEach(({ matrix: transform, cell }, index) => {
      mesh.setMatrixAt(index, transform);
      group.userData.natureInstances.push({
        mesh, index, base: transform.clone(), kind, actionTime: -1, cell,
      });
    });
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
  }
  return group;
}

/**
 * Собирает JSON редактора без изменения исходных anchor/scale тайлов.
 * Опора персонажа считается по реальным треугольникам земли и воды, поэтому
 * его высота следует рельефу собранной карты, а не примитивному цилиндру.
 */
export function buildTestMapWorld(rules: SupportRules): TestMapWorld {
  if (layout.version !== 1 || layout.axis !== 'X') throw new Error('Неподдерживаемый формат тестовой карты');
  const tileRoot = new THREE.Group();
  tileRoot.name = 'landscape-cylinder.json tiles';
  // Карта развёрнута на 180° вокруг вертикали вместе с осью барабана. Камера
  // сцены смотрит вдоль +Z, поэтому теперь север (ряд 0) уходит вдаль, юг с
  // морем обращён к камере, а восток находится справа — как в редакторе.
  tileRoot.rotation.y = Math.PI;
  const span = Math.PI * 2 / layout.sectors;
  const grassMaskAtlas = createGrassMaskAtlas(layout.sectors, layout.levels, (sector, level) => layout.placements[`${sector}:${level}`]?.id);
  const meshes: THREE.Mesh[] = [];

  for (const [key, placement] of Object.entries(layout.placements)) {
    const match = /^(\d+):(\d+)$/.exec(key);
    if (!match) continue;
    const sector = Number(match[1]), level = Number(match[2]);
    if (sector >= layout.sectors || level >= layout.levels) continue;
    // repeatTextures=true: текстуры тайлов должны повторяться, а не отражаться
    // зеркально (базовый wrap атласа — MirroredRepeatWrapping, как и в редакторе).
    const model = buildMapObject(placement.id, true, grassMaskAtlas ? {
      atlas: grassMaskAtlas, cell: [level, sector], grid: [layout.levels, layout.sectors],
    } : undefined);
    if (!model) throw new Error(`Тайл ${placement.id} не найден для клетки ${key}`);
    model.name = `test tile ${key} (${placement.id})`;
    model.userData.cellKey = key;
    // Исходные тайлы занимают 50°, а сектор сетки — 360°/N: без растяжения
    // между рядами оставались щели ~1,4°. Растягиваем тайл вдоль окружности,
    // чтобы он точно заполнял свой сектор.
    stretchAroundAxisX(model, tileStretchFactor(layout.sectors));
    model.scale.setScalar(SCALE);
    model.position.set(-layout.levels * CELL_LENGTH / 2 + level * CELL_LENGTH, 0, 0);
    model.rotation.x = sector * span;
    tileRoot.add(model);
    model.traverse((object) => {
      if (object instanceof THREE.Mesh) meshes.push(object);
    });
  }
  if (!meshes.length) throw new Error('Тестовая карта не содержит моделей');
  tileRoot.updateMatrixWorld(true);
  // Локальные матрицы тайлов после размещения не меняются — вращается только ось.
  // Замораживаем их, чтобы рендерер не пересчитывал 377 мешей каждый кадр.
  tileRoot.traverse((object) => { object.matrixAutoUpdate = false; });

  // Имя меша — это имя его материала (m_grass, m_ocean, …): по нему суша
  // отличается от воды. Матрица уже включает разворот tileRoot.
  const terrain = bakeTerrain(meshes.map((mesh) => ({
    material: mesh.name,
    positions: mesh.geometry.getAttribute('position').array,
    index: mesh.geometry.getIndex()?.array ?? null,
    matrix: mesh.matrixWorld.elements,
  })));
  if (!terrain.solid.length) throw new Error('На тестовой карте не найдено поверхностей для ходьбы');
  const support = new TerrainSupport(terrain, rules);

  const overlay = new THREE.Group();
  overlay.name = 'test landscape collision debug overlay';
  overlay.visible = false;
  const disposables: { dispose: () => void }[] = [];
  const addOverlay = (triangles: number[], color: string) => {
    if (!triangles.length) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(triangles, 3));
    const material = new THREE.MeshBasicMaterial({
      color, wireframe: true, transparent: true, opacity: 0.85,
      depthWrite: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 10;
    overlay.add(mesh);
    disposables.push(geometry, material);
  };
  addOverlay(terrain.solid, '#32e875');
  addOverlay(terrain.water, '#4aa8ff');

  // Пол и стены города здесь не нужны: опору на тайлах считает TerrainSupport.
  const collisions: CityCollisionSet = {
    group: new THREE.Group(),
    floor: [],
    wall: [],
    wallTriangles: [],
    overlay,
  };

  const bounds = new THREE.Box3().setFromObject(tileRoot);
  const minX = bounds.min.x + PLAYER_RADIUS;
  const maxX = bounds.max.x - PLAYER_RADIUS;

  // Точка появления: сухая поверхность под открытым небом, у которой в ±0.75° и
  // ±0.3 вдоль оси есть опора в пределах метра — внутренняя точка карты, а не
  // край обрыва, кромка моря или гребень внешнего вала. После разворота сектор s
  // занимает углы от −(s + 1)·span до −s·span; пробуем несколько долей внутри ряда.
  const isSpawnStable = (x: number, theta: number, radius: number): boolean => {
    for (const probeAngle of [theta - 0.75 * Math.PI / 180, theta + 0.75 * Math.PI / 180]) {
      const point = support.at(x, probeAngle, radius);
      if (!point || Math.abs(point.radius - radius) > GEOMETRY_RATIO) return false;
    }
    for (const dx of [-0.3, 0.3].map((d) => d * GEOMETRY_RATIO)) {
      const point = support.at(x + dx, theta, radius);
      if (!point || Math.abs(point.radius - radius) > GEOMETRY_RATIO) return false;
    }
    return true;
  };
  // Точка появления — на основной земле, а не у подножия скал или в каньонах.
  const groundRadius = dominantGroundRadius(terrain.solid, 0.1 * GEOMETRY_RATIO);
  let bestSpawn: { x: number; radius: number; theta: number; score: number } | null = null;
  // Число выборок вдоль оси растёт вместе с картой, чтобы шаг поиска остался прежним.
  // A coarse deterministic search avoids thousands of expensive triangle-grid
  // queries during startup. The support check itself still verifies safe footing.
  const xSamples = Math.max(36, layout.levels * 6);
  for (let sector = 0; sector < layout.sectors; sector++) {
    for (const fraction of [0.5]) {
      const theta = -(sector + fraction) * span;
      for (let sample = 0; sample < xSamples; sample++) {
        const x = minX + (maxX - minX) * sample / (xSamples - 1);
        const surfaces = support.drySurfaces(x, theta);
        for (const radius of surfaces) {
          // Открытое небо: над поверхностью ничего не нависает в рост персонажа.
          // 1.3 — рост персонажа (не масштабируется), 0.05 — допуск на поверхность карты.
          if (surfaces.some((v) => v > radius + 0.05 * GEOMETRY_RATIO && v < radius + 1.3)) continue;
          if (!isSpawnStable(x, theta, radius)) continue;
          // Веса считаем в исходных единицах карты (делим на GEOMETRY_RATIO), чтобы порядок выбора не менялся.
          // Place the start near the playable interior, where the new nature grid lives,
          // rather than on the excluded border row.
          const interiorCenter = (layout.sectors - 1) * 0.5;
          const score = Math.abs(x) / GEOMETRY_RATIO * 0.08 + Math.abs(sector - interiorCenter) * 0.2
            + Math.abs(radius - groundRadius) / GEOMETRY_RATIO * 3;
          if (!bestSpawn || score < bestSpawn.score) bestSpawn = { x, radius, theta, score };
        }
      }
    }
  }
  if (!bestSpawn) throw new Error('Не удалось найти точку появления на тестовой карте');

  const group = new THREE.Group();
  group.name = 'landscape-cylinder.json axle';
  group.position.set(0, DRUM_CENTER_Y, 0);
  group.rotation.x = -bestSpawn.theta;
  const nature = buildGridNature(support, layout.sectors, layout.levels);
  nature.rotation.y = Math.PI;
  group.add(tileRoot, overlay, nature);
  group.updateMatrixWorld(true);

  return {
    group,
    collisions,
    support,
    minX,
    maxX,
    spawnX: bestSpawn.x,
    spawnRadius: bestSpawn.radius,
    spawnAngle: -bestSpawn.theta,
    maxRadius: Math.max(1, terrain.maxRadius),
    tileCount: Object.keys(layout.placements).length,
    dispose: () => {
      disposables.forEach((item) => item.dispose());
      grassMaskAtlas?.dispose();
      disposeStretchedGeometries(tileRoot);
    },
  };
}

export const TEST_MAP_TILE_COUNT = Object.keys(layout.placements).length;
export const TEST_MAP_SECTORS = layout.sectors;
export const TEST_MAP_LEVELS = layout.levels;
