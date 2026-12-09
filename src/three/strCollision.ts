import * as THREE from 'three';
import collisionUrl from '../assets/str/strCol.bin?url';
import { strModel, STR_SCALE } from './strModels';

/** Actual structure-collision triangles decoded from the original strCol.arc. */
export interface StrCollisionData {
  name: string;
  entry: string;
  source: 'strCol.arc';
  unitCount: number;
  triangleCount: number;
  attrCounts: Record<number, number>;
  triangleAttrs: Uint8Array;
  /** Triangle vertices in original Wii units, relative to the building actor origin. */
  positions: Float32Array;
  bounds: { min: [number, number, number]; max: [number, number, number] };
}

const COLLISION_ATTRS = new Set([3, 7, 8]); // STR_COL, STR_ENT_TO_RU, STR_ENT_TO_LU
const TRIANGLE_CORNERS = [
  [[16, 16], [32, 0], [0, 0]],
  [[16, 16], [0, 0], [0, 32]],
  [[16, 16], [0, 32], [32, 32]],
  [[16, 16], [32, 32], [32, 0]],
] as const;

let archivePromise: Promise<Map<string, Uint8Array>> | null = null;
const collisionCache = new Map<string, StrCollisionData | null>();

function u16be(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function u32be(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

function readArchiveString(bytes: Uint8Array, start: number): string {
  let end = start;
  while (end < bytes.length && bytes[end] !== 0) end++;
  return new TextDecoder('ascii').decode(bytes.subarray(start, end));
}

async function fetchCollisionArchive(): Promise<Uint8Array> {
  let bytes: Uint8Array;
  if (collisionUrl.startsWith('data:')) {
    const binary = atob(collisionUrl.slice(collisionUrl.indexOf(',') + 1));
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  } else {
    const response = await fetch(collisionUrl);
    if (!response.ok) throw new Error(`strCol.arc fetch failed (${response.status})`);
    bytes = new Uint8Array(await response.arrayBuffer());
  }
  return bytes;
}

/** Nintendo U8: 0x20-byte big-endian header followed by 0x0c-byte nodes and a string pool. */
function loadArchive(): Promise<Map<string, Uint8Array>> {
  if (!archivePromise) {
    archivePromise = (async () => {
      const bytes = await fetchCollisionArchive();
      if (bytes.length < 0x20 || u32be(bytes, 0) !== 0x55aa382d) {
        throw new Error('strCol.arc: неверная сигнатура U8');
      }
      const root = u32be(bytes, 0x04);
      if (root + 12 > bytes.length) throw new Error('strCol.arc: неверный корневой узел');
      const nodeCount = u32be(bytes, root + 8);
      const stringPool = root + nodeCount * 12;
      if (stringPool > bytes.length) throw new Error('strCol.arc: повреждена таблица узлов');
      const files = new Map<string, Uint8Array>();
      for (let i = 1; i < nodeCount; i++) {
        const node = root + i * 12;
        if (node + 12 > bytes.length) throw new Error('strCol.arc: обрезан узел');
        if (bytes[node] !== 0) continue; // directories are not collision files
        const nameOffset = (bytes[node + 1] << 16) | (bytes[node + 2] << 8) | bytes[node + 3];
        const dataOffset = u32be(bytes, node + 4);
        const size = u32be(bytes, node + 8);
        if (stringPool + nameOffset >= bytes.length || dataOffset + size > bytes.length) {
          throw new Error('strCol.arc: повреждена запись файла');
        }
        const name = readArchiveString(bytes, stringPool + nameOffset);
        files.set(name, bytes.subarray(dataOffset, dataOffset + size));
      }
      return files;
    })().catch((error: unknown) => {
      archivePromise = null;
      throw error;
    });
  }
  return archivePromise;
}

export async function loadStrCollision(name: string): Promise<StrCollisionData | null> {
  if (collisionCache.has(name)) return collisionCache.get(name) ?? null;
  const files = await loadArchive();
  const entry = `${name}.bin`;
  const bytes = files.get(entry);
  if (!bytes) {
    collisionCache.set(name, null);
    return null;
  }
  if (bytes.length !== 16 * 16 * 10) {
    throw new Error(`strCol.arc: ${entry} имеет неверный размер ${bytes.length}`);
  }

  const positions: number[] = [];
  const triangleAttrs: number[] = [];
  const attrCounts: Record<number, number> = {};
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let unitCount = 0;

  for (let index = 0; index < 256; index++) {
    const unit = index * 10;
    const attr = bytes[unit + 9];
    if (!COLLISION_ATTRS.has(attr)) continue;
    unitCount++;
    attrCounts[attr] = (attrCounts[attr] ?? 0) + 1;
    const flags = bytes[unit + 8];
    const baseY = ((flags >> 2) & 0x1f) * 7;
    const unitX = (index & 15) * 32 - 240;
    const unitZ = (index >> 4) * 32 - 240;

    for (let triangle = 0; triangle < 4; triangle++) {
      const packed = u16be(bytes, unit + triangle * 2);
      const heights = [packed & 0x1f, (packed >> 5) & 0x1f, (packed >> 10) & 0x1f];
      triangleAttrs.push(attr);
      for (let corner = 0; corner < 3; corner++) {
        const [cornerX, cornerZ] = TRIANGLE_CORNERS[triangle][corner];
        const x = unitX + cornerX;
        const y = baseY + heights[corner] * 7;
        const z = unitZ + cornerZ;
        positions.push(x, y, z);
        if (x < min[0]) min[0] = x;
        if (y < min[1]) min[1] = y;
        if (z < min[2]) min[2] = z;
        if (x > max[0]) max[0] = x;
        if (y > max[1]) max[1] = y;
        if (z > max[2]) max[2] = z;
      }
    }
  }

  const data: StrCollisionData = {
    name,
    entry,
    source: 'strCol.arc',
    unitCount,
    triangleCount: triangleAttrs.length,
    attrCounts,
    triangleAttrs: new Uint8Array(triangleAttrs),
    positions: new Float32Array(positions),
    bounds: { min, max },
  };
  collisionCache.set(name, data);
  return data;
}

const COLLISION_COLOR = new THREE.Color('#63e6ff');
const ENTRANCE_COLOR = new THREE.Color('#ffd166');

/** Build the same normalized transform as buildStrObject/buildStrRig, then draw real triangles. */
export function buildStrCollisionObject(data: StrCollisionData): THREE.Group | null {
  const model = strModel(data.name);
  const modelBounds = model?.visBbox ?? model?.bbox;
  if (!modelBounds) return null;
  const scale = STR_SCALE;
  const centerX = (modelBounds[0][0] + modelBounds[1][0]) * 0.5 * scale;
  const centerY = modelBounds[0][1] * scale;
  const centerZ = (modelBounds[0][2] + modelBounds[1][2]) * 0.5 * scale;
  const raw = data.positions;
  const positions = new Float32Array(raw.length);
  const colors = new Float32Array(raw.length);
  const linePositions: number[] = [];
  const lineColors: number[] = [];

  for (let triangle = 0; triangle < data.triangleCount; triangle++) {
    const color = data.triangleAttrs[triangle] === 3 ? COLLISION_COLOR : ENTRANCE_COLOR;
    const triangleOffset = triangle * 9;
    for (let corner = 0; corner < 3; corner++) {
      const source = triangleOffset + corner * 3;
      const target = source;
      positions[target] = raw[source] * scale - centerX;
      positions[target + 1] = raw[source + 1] * scale - centerY;
      positions[target + 2] = raw[source + 2] * scale - centerZ;
      colors[target] = color.r;
      colors[target + 1] = color.g;
      colors[target + 2] = color.b;
    }
    for (let edge = 0; edge < 3; edge++) {
      const a = triangleOffset + edge * 3;
      const b = triangleOffset + ((edge + 1) % 3) * 3;
      linePositions.push(
        positions[a], positions[a + 1], positions[a + 2],
        positions[b], positions[b + 1], positions[b + 2],
      );
      lineColors.push(color.r, color.g, color.b, color.r, color.g, color.b);
    }
  }

  const group = new THREE.Group();
  group.name = '__str_collision__';
  const surfaceGeometry = new THREE.BufferGeometry();
  surfaceGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  surfaceGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  surfaceGeometry.computeBoundingSphere();
  const surfaceMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.24,
    // Коллизии должны перекрываться с видимой поверхностью, а не светиться
    // сквозь крышу: дальние треугольники раньше выглядели как смещённые.
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const surface = new THREE.Mesh(surfaceGeometry, surfaceMaterial);
  surface.renderOrder = 1001;
  surface.frustumCulled = false;
  group.add(surface);

  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
  lineGeometry.setAttribute('color', new THREE.Float32BufferAttribute(lineColors, 3));
  lineGeometry.computeBoundingSphere();
  const lineMaterial = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthTest: true,
    depthWrite: false,
  });
  const lines = new THREE.LineSegments(lineGeometry, lineMaterial);
  lines.renderOrder = 1002;
  lines.frustumCulled = false;
  group.add(lines);

  group.userData.collisionSource = data.source;
  group.userData.collisionEntry = data.entry;
  group.userData.collisionUnitCount = data.unitCount;
  group.userData.collisionTriangleCount = data.triangleCount;
  group.userData.collisionAttrCounts = data.attrCounts;
  group.userData.dispose = () => {
    surfaceGeometry.dispose();
    surfaceMaterial.dispose();
    lineGeometry.dispose();
    lineMaterial.dispose();
  };
  return group;
}
