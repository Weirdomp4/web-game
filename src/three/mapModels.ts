import * as THREE from 'three';
import { MAP, type MapMaterialMeta } from '../assets/map/mapmeta';
import geoUrl from '../assets/map/map_geo.bin?url';
import texUrl from '../assets/map/map_tex.png?url';
import centerTextureUrl from '../../tools/map/texture-overrides/tex_center01out.png?url';
import townMesh0Uvs from '../assets/map/town_mesh0_uv.json';

/** Viewer-only BRRES map models baked from Map models.zip. Not used by the game scene. */
interface MapAssets {
  geo: ArrayBuffer;
  textures: THREE.DataTexture[];
  centerTexture: THREE.Texture;
}

let assets: MapAssets | null = null;
let assetsPromise: Promise<MapAssets> | null = null;
const geometryCache = new Map<number, THREE.BufferGeometry>();
const materialCache: THREE.MeshLambertMaterial[] = [];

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

export function loadMapAssets(): Promise<MapAssets> {
  if (!assetsPromise) {
    assetsPromise = (async () => {
      const loadImage = (url: string) => new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = url;
      });
      const [geo, image, centerImage] = await Promise.all([
        fetchBinary(geoUrl),
        loadImage(texUrl),
        loadImage(centerTextureUrl),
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
      assets = { geo, textures, centerTexture };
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

function mapMaterial(index: number): THREE.MeshLambertMaterial {
  const cached = materialCache[index];
  if (cached) return cached;
  if (!assets) throw new Error('map assets are not loaded');
  const meta: MapMaterialMeta = MAP.materials[index];
  const mapTexture = meta.texture >= 0 ? assets.textures[meta.texture] : undefined;
  const hasTexture = mapTexture !== undefined;
  const material = new THREE.MeshLambertMaterial({
    map: mapTexture ?? null,
    color: hasTexture ? '#ffffff' : pastelColor(index),
    vertexColors: true,
    side: THREE.DoubleSide,
    alphaTest: hasTexture ? meta.alphaTest : 0,
    transparent: hasTexture && meta.transparent,
    depthWrite: !hasTexture || !meta.transparent,
  });
  materialCache[index] = material;
  return material;
}

/** Build one baked map model. Shared geometry/materials stay cached for the viewer. */
export function buildMapObject(id: string): THREE.Group | null {
  if (!assets) return null;
  const model = MAP.models.find((entry) => entry.id === id);
  if (!model) return null;
  const group = new THREE.Group();
  group.name = model.id;
  group.userData.mapSource = 'Map models.zip';
  group.userData.mapFile = model.file;
  for (const [meshIndex, mesh] of model.blocks.entries()) {
    let material = mapMaterial(mesh.material);
    if (id === '240' && meshIndex === 0) {
      // Use the requested standalone texture with the FBX UVs. Mirrored repeat
      // reflects tex_center01out beyond both UV boundaries instead of clamping.
      const mirroredMaterial = material.clone();
      mirroredMaterial.map = assets.centerTexture.clone();
      mirroredMaterial.map.wrapS = THREE.MirroredRepeatWrapping;
      mirroredMaterial.map.wrapT = THREE.MirroredRepeatWrapping;
      mirroredMaterial.map.needsUpdate = true;
      material = mirroredMaterial;
    }
    const object = new THREE.Mesh(blockGeometry(mesh.block), material);
    object.name = MAP.materials[mesh.material].name;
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
    object.frustumCulled = false;
    group.add(object);
  }
  return group;
}
