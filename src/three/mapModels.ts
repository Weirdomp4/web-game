import * as THREE from 'three';
import { MAP, type MapMaterialMeta, type MapWrapMode } from '../assets/map/mapmeta';
import geoUrl from '../assets/map/map_geo.bin?url';
import texUrl from '../assets/map/map_tex.png?url';
import centerTextureUrl from '../../tools/map/texture-overrides/tex_center01out.png?url';
import townMesh0Uvs from '../assets/map/town_mesh0_uv.json';

const grassMaskUrls = import.meta.glob('../assets/map/grass_alpha/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** Viewer-only BRRES map models baked from Map models.zip. Not used by the game scene. */
interface MapAssets {
  geo: ArrayBuffer;
  textures: THREE.DataTexture[];
  centerTexture: THREE.Texture;
  grassMasks: Map<number, THREE.Texture>;
}

let assets: MapAssets | null = null;
let assetsPromise: Promise<MapAssets> | null = null;
const geometryCache = new Map<number, THREE.BufferGeometry>();
const materialCache: THREE.MeshLambertMaterial[] = [];
const repeatMaterialCache = new Map<number, THREE.MeshLambertMaterial>();
const repeatTextureCache = new Map<string, THREE.Texture>();
const grassRepeatTextureCache = new Map<number, THREE.Texture>();
let centerMaterialCache: THREE.MeshLambertMaterial | null = null;

export function mapReady(): boolean {
  return assets !== null;
}

async function fetchBinary(url: string): Promise<ArrayBuffer> {
  if (url.startsWith('data:')) {
    const binary = atob(url.slice(url.indexOf(',') + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`map asset fetch failed (${response.status})`);
  return response.arrayBuffer();
}

export function loadMapAssets(maskIds?: readonly number[]): Promise<MapAssets> {
  if (!assetsPromise) {
    assetsPromise = (async () => {
      const loadImage = (url: string) => new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = url;
      });
      const maskEntries = Object.entries(grassMaskUrls).map(([path, url]) => ({
        index: Number(path.split('/').pop()?.replace('.png', '')), url,
      })).filter((entry) => Number.isInteger(entry.index) && (!maskIds || maskIds.includes(entry.index)));
      const [geo, image, centerImage, loadedMasks] = await Promise.all([
        fetchBinary(geoUrl),
        loadImage(texUrl),
        loadImage(centerTextureUrl),
        Promise.all(maskEntries.map(async ({ index, url }) => [index, await loadImage(url)] as const)),
      ]);
      const header = new DataView(geo);
      if (geo.byteLength < 24 || header.getUint32(0, true) !== 0x4750414d) {
        throw new Error('map_geo.bin: неверный заголовок');
      }
      // Split atlas tiles into independent repeatable textures. Sampling the
      // packed atlas in a custom shader caused mip bleed and bad derivatives
      // at every fract() seam, visibly corrupting high-repeat map UVs.
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Не удалось прочитать текстурный атлас карты');
      context.drawImage(image, 0, 0);
      const atlasPixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const textures = MAP.textures.map(({ rect }) => {
        const x = Math.round(rect[0] * canvas.width);
        const y = Math.round(rect[1] * canvas.height);
        const width = Math.round((rect[2] - rect[0]) * canvas.width);
        const height = Math.round((rect[3] - rect[1]) * canvas.height);
        const data = new Uint8Array(width * height * 4);
        for (let row = 0; row < height; row++) {
          const sourceStart = ((y + row) * canvas.width + x) * 4;
          data.set(atlasPixels.subarray(sourceStart, sourceStart + width * 4), row * width * 4);
        }
        const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
        texture.flipY = false;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.MirroredRepeatWrapping;
        texture.wrapT = THREE.MirroredRepeatWrapping;
        texture.magFilter = THREE.LinearFilter;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.generateMipmaps = true;
        texture.anisotropy = 8;
        texture.needsUpdate = true;
        return texture;
      });
      const centerTexture = new THREE.Texture(centerImage);
      centerTexture.colorSpace = THREE.SRGBColorSpace;
      centerTexture.wrapS = THREE.MirroredRepeatWrapping;
      centerTexture.wrapT = THREE.MirroredRepeatWrapping;
      centerTexture.magFilter = THREE.LinearFilter;
      centerTexture.minFilter = THREE.LinearMipmapLinearFilter;
      centerTexture.generateMipmaps = true;
      centerTexture.anisotropy = 8;
      centerTexture.needsUpdate = true;
      const grassMasks = new Map<number, THREE.Texture>();
      for (const [index, source] of loadedMasks) {
        const mask = new THREE.Texture(source);
        mask.colorSpace = THREE.NoColorSpace;
        mask.flipY = false;
        mask.wrapS = THREE.ClampToEdgeWrapping;
        mask.wrapT = THREE.ClampToEdgeWrapping;
        mask.magFilter = THREE.LinearFilter;
        mask.minFilter = THREE.LinearMipmapLinearFilter;
        mask.generateMipmaps = true;
        mask.needsUpdate = true;
        grassMasks.set(index, mask);
      }
      assets = { geo, textures, centerTexture, grassMasks };
      return assets;
    })().catch((error: unknown) => {
      assetsPromise = null;
      throw error;
    });
  }
  return assetsPromise;
}

function blockGeometry(index: number): THREE.BufferGeometry {
  const cached = geometryCache.get(index);
  if (cached) return cached;
  if (!assets) throw new Error('map assets are not loaded');
  const meta = MAP.blocks[index];
  const view = new DataView(assets.geo);
  const header = new DataView(assets.geo);
  const posScale = header.getUint32(16, true);
  const uvScale = header.getFloat32(20, true);
  let offset = meta.off;

  const positions = new Float32Array(meta.nv * 3);
  for (let i = 0; i < positions.length; i++) {
    positions[i] = view.getInt16(offset, true) / posScale;
    offset += 2;
  }
  const normals = new Float32Array(meta.nv * 3);
  for (let i = 0; i < normals.length; i++) {
    normals[i] = view.getInt8(offset) / 127;
    offset += 1;
  }
  const uvs = new Float32Array(meta.nv * 2);
  for (let i = 0; i < uvs.length; i++) {
    uvs[i] = view.getInt16(offset, true) / uvScale;
    offset += 2;
  }
  const colors = new Uint8Array(meta.nv * 4);
  for (let i = 0; i < colors.length; i++) colors[i] = view.getUint8(offset++);
  // `nt` is the number of stored index values, not the triangle count.
  const indices = new Uint16Array(meta.nt);
  for (let i = 0; i < indices.length; i++) {
    indices[i] = view.getUint16(offset, true);
    offset += 2;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4, true));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));

  // UVs from the companion mesh0 city FBX are authored per triangle corner.
  // Split shared vertices at UV seams while preserving the original positions,
  // normals, colors, topology, and face order used by city collision code.
  if (index === 4194) {
    const sourceUvs = townMesh0Uvs as number[];
    if (sourceUvs.length !== meta.nt * 2) throw new Error('town mesh0 UV data length mismatch');
    const sourceAttributes = Object.entries(geometry.attributes);
    const remappedIndices = new Uint32Array(meta.nt);
    const remapped = new Map<string, number>();
    const copied: Record<string, number[]> = Object.fromEntries(
      sourceAttributes.map(([name]) => [name, []]),
    );
    const uvValues: number[] = [];
    for (let corner = 0; corner < meta.nt; corner++) {
      const original = indices[corner];
      const u = sourceUvs[corner * 2], v = sourceUvs[corner * 2 + 1];
      const key = `${original}:${u}:${v}`;
      let next = remapped.get(key);
      if (next === undefined) {
        next = remapped.size;
        remapped.set(key, next);
        for (const [name, attribute] of sourceAttributes) {
          for (let component = 0; component < attribute.itemSize; component++) {
            copied[name].push(attribute.getComponent(original, component));
          }
        }
        uvValues.push(u, v);
      }
      remappedIndices[corner] = next;
    }
    for (const [name, attribute] of sourceAttributes) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(copied[name], attribute.itemSize));
    }
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvValues, 2));
    geometry.setIndex(new THREE.BufferAttribute(remappedIndices, 1));
  }

  geometry.computeBoundingSphere();
  geometryCache.set(index, geometry);
  return geometry;
}

function pastelColor(index: number): THREE.Color {
  // Spread missing-texture materials across a restrained pastel palette.
  const hue = ((index * 0.61803398875) % 1 + 1) % 1;
  return new THREE.Color().setHSL(hue, 0.36, 0.78);
}

function toThreeWrap(mode: MapWrapMode | undefined, fallback: THREE.Wrapping): THREE.Wrapping {
  if (mode === 'repeat') return THREE.RepeatWrapping;
  if (mode === 'clamp') return THREE.ClampToEdgeWrapping;
  if (mode === 'mirror') return THREE.MirroredRepeatWrapping;
  return fallback;
}

function grassRepeatTexture(index: number): THREE.Texture | undefined {
  const cached = grassRepeatTextureCache.get(index);
  if (cached) return cached;
  const source = assets?.textures[index];
  if (!source) return undefined;
  const texture = source.clone();
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  grassRepeatTextureCache.set(index, texture);
  return texture;
}

function mapMaterial(index: number): THREE.MeshLambertMaterial {
  const cached = materialCache[index];
  if (cached) return cached;
  if (!assets) throw new Error('map assets are not loaded');
  const meta: MapMaterialMeta = MAP.materials[index];
  const baseTexture = meta.texture >= 0 ? assets.textures[meta.texture] : undefined;
  let mapTexture = baseTexture;
  if (baseTexture && (meta.wrapS || meta.wrapT)) {
    mapTexture = baseTexture.clone();
    mapTexture.wrapS = toThreeWrap(meta.wrapS, THREE.MirroredRepeatWrapping);
    mapTexture.wrapT = toThreeWrap(meta.wrapT, THREE.MirroredRepeatWrapping);
    mapTexture.needsUpdate = true;
  }
  const hasTexture = mapTexture !== undefined;
  const opacity = meta.opacity ?? 1;
  const transparent = hasTexture && (meta.transparent || meta.blendMode === 'overlay' || opacity < 1);
  const material = new THREE.MeshLambertMaterial({
    map: mapTexture ?? null,
    color: hasTexture ? '#ffffff' : pastelColor(index),
    vertexColors: true,
    side: THREE.DoubleSide,
    alphaTest: hasTexture ? meta.alphaTest : 0,
    transparent,
    opacity,
    // Render the texture as a normal alpha overlay on the existing scene.
    blending: THREE.NormalBlending,
    depthWrite: !transparent,
  });
  materialCache[index] = material;
  return material;
}

/**
 * Повторяющийся вариант материала — один на материал, а не клон на каждый меш.
 * Раньше buildMapObject клонировал материал и текстуру для каждого меша,
 * из-за чего одна и та же текстура атласа загружалась в GPU сотни раз.
 */
const grassBlendMaterialCache = new Map<string, THREE.MeshLambertMaterial>();
const grassUvGeometryCache = new Map<string, THREE.BufferGeometry>();
function projectedGrassUv(target: THREE.BufferGeometry, sources: THREE.BufferGeometry[], cacheKey: string, cell: [number, number], grid: [number, number]): THREE.BufferGeometry {
  const cached = grassUvGeometryCache.get(cacheKey);
  if (cached) return cached;
  const targetPositions = target.getAttribute('position');
  const triangles: { a: number[]; b: number[]; c: number[]; ua: number[]; ub: number[]; uc: number[] }[] = [];
  const candidates: { x: number; z: number; u: number; v: number }[] = [];
  for (const source of sources) {
    const positions = source.getAttribute('position'), uvs = source.getAttribute('uv'), index = source.index;
    for (let i = 0; i < positions.count; i++) candidates.push({ x: positions.getX(i), z: positions.getZ(i), u: uvs.getX(i), v: uvs.getY(i) });
    if (!index) continue;
    for (let i = 0; i + 2 < index.count; i += 3) {
      const vi = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      triangles.push({
        a: [positions.getX(vi[0]), positions.getY(vi[0]), positions.getZ(vi[0])],
        b: [positions.getX(vi[1]), positions.getY(vi[1]), positions.getZ(vi[1])],
        c: [positions.getX(vi[2]), positions.getY(vi[2]), positions.getZ(vi[2])],
        ua: [uvs.getX(vi[0]), uvs.getY(vi[0])], ub: [uvs.getX(vi[1]), uvs.getY(vi[1])], uc: [uvs.getX(vi[2]), uvs.getY(vi[2])],
      });
    }
  }
  const uv2 = new Float32Array(targetPositions.count * 2);
  for (let i = 0; i < targetPositions.count; i++) {
    const x = targetPositions.getX(i), y = targetPositions.getY(i), z = targetPositions.getZ(i);
    let bestDistance = Infinity, bestU = 0, bestV = 0, projected = false;
    for (const tri of triangles) {
      const [ax, ay, az] = tri.a, [bx, by, bz] = tri.b, [cx, cy, cz] = tri.c;
      const denominator = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(denominator) < 1e-8) continue;
      const wa = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / denominator;
      const wb = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / denominator;
      const wc = 1 - wa - wb;
      if (wa < -1e-4 || wb < -1e-4 || wc < -1e-4) continue;
      const height = wa * ay + wb * by + wc * cy, distance = Math.abs(height - y);
      if (distance >= bestDistance) continue;
      bestDistance = distance; projected = true;
      bestU = wa * tri.ua[0] + wb * tri.ub[0] + wc * tri.uc[0];
      bestV = wa * tri.ua[1] + wb * tri.ub[1] + wc * tri.uc[1];
    }
    if (!projected) {
      let distance = Infinity;
      for (const candidate of candidates) {
        const dx = candidate.x - x, dz = candidate.z - z, d = dx * dx + dz * dz;
        if (d < distance) { distance = d; bestU = candidate.u; bestV = candidate.v; }
      }
    }
    uv2[i * 2] = (cell[0] + bestU) / grid[0];
    uv2[i * 2 + 1] = (cell[1] + bestV) / grid[1];
  }
  const geometry = target.clone();
  geometry.setAttribute('uv2', new THREE.BufferAttribute(uv2, 2));
  grassUvGeometryCache.set(cacheKey, geometry);
  return geometry;
}
function grassBlendMaterial(base: THREE.MeshLambertMaterial, grass: THREE.Texture, mask: THREE.Texture, tile: number): THREE.MeshLambertMaterial {
  const key = `${base.uuid}:${grass.uuid}:${mask.uuid}:${tile}`;
  const cached = grassBlendMaterialCache.get(key);
  if (cached) return cached;
  const material = base.clone();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grassTexture = { value: grass };
    shader.uniforms.grassAlphaMask = { value: mask };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uv2;\nvarying vec2 vGrassLayerUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvGrassLayerUv = uv2;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D grassTexture;\nuniform sampler2D grassAlphaMask;\nvarying vec2 vGrassLayerUv;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nvec4 grassLayerColor = texture2D(grassTexture, vMapUv);\nfloat grassLayerAlpha = texture2D(grassAlphaMask, vGrassLayerUv).r;\ndiffuseColor.rgb = mix(diffuseColor.rgb, grassLayerColor.rgb, grassLayerAlpha);');
  };
  material.customProgramCacheKey = () => `soil-grass-blend-${tile}`;
  grassBlendMaterialCache.set(key, material);
  return material;
}

export function createGrassMaskAtlas(
  sectors: number,
  levels: number,
  modelForCell: (sector: number, level: number) => string | undefined,
): THREE.DataTexture | null {
  if (!assets || sectors < 1 || levels < 1) return null;
  const cellSize = 16, width = levels * cellSize, height = sectors * cellSize;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.fillStyle = '#000'; context.fillRect(0, 0, width, height);
  for (let sector = 0; sector < sectors; sector++) for (let level = 0; level < levels; level++) {
    const id = modelForCell(sector, level);
    const tile = id ? Number(id.slice(0, 3)) : -1;
    const image = assets.grassMasks.get(tile)?.image;
    if (image) context.drawImage(image as CanvasImageSource, level * cellSize, sector * cellSize, cellSize, cellSize);
  }
  const pixels = context.getImageData(0, 0, width, height).data;
  const red = new Uint8Array(width * height);
  for (let i = 0; i < red.length; i++) red[i] = pixels[i * 4];
  const atlas = new THREE.DataTexture(red, width, height, THREE.RedFormat, THREE.UnsignedByteType);
  atlas.colorSpace = THREE.NoColorSpace;
  atlas.flipY = false;
  atlas.wrapS = THREE.ClampToEdgeWrapping;
  atlas.wrapT = THREE.ClampToEdgeWrapping;
  atlas.magFilter = THREE.LinearFilter;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.generateMipmaps = true;
  atlas.needsUpdate = true;
  return atlas;
}

function repeatMaterial(index: number): THREE.MeshLambertMaterial {
  const cached = repeatMaterialCache.get(index);
  if (cached) return cached;
  const base = mapMaterial(index);
  const material = base.clone();
  if (base.map) {
    const meta = MAP.materials[index];
    const wrapS = toThreeWrap(meta.wrapS, THREE.RepeatWrapping);
    const wrapT = toThreeWrap(meta.wrapT, THREE.RepeatWrapping);
    const key = `${meta.texture}|${wrapS}|${wrapT}`;
    let texture = repeatTextureCache.get(key);
    if (!texture) {
      texture = base.map.clone();
      texture.wrapS = wrapS;
      texture.wrapT = wrapT;
      texture.needsUpdate = true;
      repeatTextureCache.set(key, texture);
    }
    material.map = texture;
  }
  repeatMaterialCache.set(index, material);
  return material;
}

export interface GrassMaskProjection { atlas: THREE.Texture; cell: [number, number]; grid: [number, number] }

/** Build one baked map model. Shared geometry/materials stay cached for the viewer. */
export function buildMapObject(id: string, repeatTextures = false, grassProjection?: GrassMaskProjection): THREE.Group | null {
  if (!assets) return null;
  const model = MAP.models.find((entry) => entry.id === id);
  if (!model) return null;
  const group = new THREE.Group();
  group.name = model.id;
  group.userData.mapSource = 'Map models.zip';
  group.userData.mapFile = model.file;
  const alphaTile = Number(model.id.slice(0, 3));
  const mask = grassProjection?.atlas ?? assets.grassMasks.get(alphaTile);
  const grassLayers = model.blocks.filter((entry) => MAP.materials[entry.material].hideSecondGrassLayer);
  const grassSources = grassLayers.map((entry) => blockGeometry(entry.block));
  const grassTextureIndex = grassLayers.length ? MAP.materials[grassLayers[0].material].texture : -1;
  const grassTexture = grassTextureIndex >= 0 ? grassRepeatTexture(grassTextureIndex) : undefined;
  const projectedCacheKey = `${model.id}:${grassLayers.map((entry) => entry.block).join(',')}`;
  for (const [meshIndex, mesh] of model.blocks.entries()) {
    const meta = MAP.materials[mesh.material];
    let material = mapMaterial(mesh.material);
    if (repeatTextures && material.map && !(meta.wrapS && meta.wrapT)) {
      material = repeatMaterial(mesh.material);
    }
    if (id === '240' && meshIndex === 0) {
      // Use the requested standalone texture with the FBX UVs and repeat it beyond UV boundaries.
      if (!centerMaterialCache) {
        const mirroredMaterial = material.clone();
        mirroredMaterial.map = assets.centerTexture.clone();
        mirroredMaterial.map.wrapS = THREE.MirroredRepeatWrapping;
        mirroredMaterial.map.wrapT = THREE.MirroredRepeatWrapping;
        mirroredMaterial.map.needsUpdate = true;
        centerMaterialCache = mirroredMaterial;
      }
      material = centerMaterialCache;
    }
    let geometry = blockGeometry(mesh.block);
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    if (meta.name === 'm_soil' && grassSources.length && grassTexture && mask) {
      const cell: [number, number] = grassProjection?.cell ?? [0, 0];
      const grid: [number, number] = grassProjection?.grid ?? [1, 1];
      geometry = projectedGrassUv(geometry, grassSources, `${projectedCacheKey}:${mesh.block}:${cell.join(',')}:${grid.join(',')}`, cell, grid);
      material = grassBlendMaterial(material, grassTexture, mask, alphaTile);
    }
    const object = new THREE.Mesh(geometry, material);
    object.name = MAP.materials[mesh.material].name;
    if (meta.hideSecondGrassLayer) object.visible = false;
    if (id === '240' && meshIndex === 0) {
      // In townNW_0 mesh0, faces 368–400 are the upward-facing treads of its
      // three stair runs. Also tag only their edge-adjacent triangles as
      // stair collision geometry; the rest of mesh0 remains ordinary walls.
      const index = object.geometry.index;
      if (index) {
        const treadFaces = new Set<number>(Array.from({ length: 33 }, (_, i) => 368 + i));
        const treadEdges = new Set<string>();
        const edgeKey = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`;
        for (const face of treadFaces) {
          const a = index.getX(face * 3), b = index.getX(face * 3 + 1), c = index.getX(face * 3 + 2);
          treadEdges.add(edgeKey(a, b)); treadEdges.add(edgeKey(b, c)); treadEdges.add(edgeKey(c, a));
        }
        const collisionFaces = new Set(treadFaces);
        for (let face = 0; face < index.count / 3; face++) {
          const a = index.getX(face * 3), b = index.getX(face * 3 + 1), c = index.getX(face * 3 + 2);
          if (treadEdges.has(edgeKey(a, b)) || treadEdges.has(edgeKey(b, c)) || treadEdges.has(edgeKey(c, a))) {
            collisionFaces.add(face);
          }
        }
        object.userData.cityStairTreadFaces = treadFaces;
        object.userData.cityStairCollisionFaces = collisionFaces;
      }
    }
    // frustumCulled остаётся включённым (по умолчанию): Three.js отсекает меши
    // вне кадра по bounding sphere геометрии, поэтому рисуются только видимые
    // полигоны. Меши тайлов неподвижны, а bounding sphere у блоков посчитан.
    group.add(object);
  }
  return group;
}

/** Угловой размер, под который созданы тайлы ландшафта: 50°. */
export const TILE_AUTHORED_SPAN = (50 * Math.PI) / 180;

/** Коэффициент растяжения тайла по окружности, чтобы N тайлов сомкнулись без щелей. */
export function tileStretchFactor(sectors: number): number {
  return (Math.PI * 2 / Math.max(1, sectors)) / TILE_AUTHORED_SPAN;
}

/**
 * Клонирует геометрию каждого меша и растягивает её по окружности вокруг оси X
 * (полярный ремап: радиус и координата вдоль оси сохраняются). Закрывает щели
 * между тайлами: исходный тайл занимает 50°, а сектор сетки — 360°/N.
 */
export function stretchAroundAxisX(group: THREE.Group, factor: number): void {
  if (Math.abs(factor - 1) < 1e-4) return;
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const geometry = object.geometry.clone();
    const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i), z = pos.getZ(i);
      const radius = Math.hypot(y, z);
      if (radius < 1e-6) continue;
      const angle = Math.atan2(z, y) * factor;
      pos.setY(i, Math.cos(angle) * radius);
      pos.setZ(i, Math.sin(angle) * radius);
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    geometry.userData.stretchedClone = true;
    object.geometry = geometry;
  });
}

/** Освобождает геометрии, склонированные stretchAroundAxisX (общий кэш не трогается). */
export function disposeStretchedGeometries(group: THREE.Group): void {
  group.traverse((object) => {
    if (object instanceof THREE.Mesh && object.geometry.userData.stretchedClone) {
      object.geometry.dispose();
    }
  });
}
