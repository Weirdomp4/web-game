/* Библиотека «field goods» из оригинальных NW4R/BRRES-архивов Animal Crossing: City Folk:
 *   fgObjSeason00..21.brres — 166 объектов окружения (деревья A=дуб/фруктовое, B=пальма, C=ель × стадии 0-4,
 *                             пни, камни A-E, трава A-D, все цветы City Folk, клевер, репа, семена...)
 *                             × 22 сезонных варианта текстур (цветение сакуры, листва, осень, снег)
 *   fgItem.brres            — 91 модель предметов на земле (фрукты, инструменты, подарки, мешки колокольчиков...)
 *   fgdata.bin              — исходная таблица расстановки объектов
 *
 * Запечено в src/assets/fg/: fg_geo.bin (CCW, dedup, 4-bone skin), fg_tex.png (447 уникальных текстур
 * в одном атласе 2048×2956), fg_anims.bin (75 CHR0-клипов деревьев), fgmeta.ts (индекс).
 *
 * Все модели в «юнитах Wii» (1 клетка ≈ 40 юнитов). FG_SCALE переводит их в метры мира игры. */
import * as THREE from 'three';
import { FG, type FgModel } from '../assets/fg/fgmeta';
import geoUrl from '../assets/fg/fg_geo.bin?url';
import animUrl from '../assets/fg/fg_anims.bin?url';
import texUrl from '../assets/fg/fg_tex.png?url';

export const FG_SEASON_COUNT = 22;
/** Базовый масштаб растений/камней: 1 клетка City Folk ≈ 40 юнитов → 1 м мира (клетка игры). */
export const FG_SCALE = 1 / 40;
/** Предметы (яблоки, мешочки, монеты, листья мебели, инструменты) — ТОТ ЖЕ масштаб, что у игрока (0.041):
    в исходных City Folk-моделях мешочек = 16.7 юнитов при росте игрока 35.8 (46.6%), яблоко = 17.2 (48%),
    монета = 8.6 (24%) — при 0.041 все пропорции «предмет/житель» совпадают с оригинальными скриншотами 1-в-1. */
export const FG_ITEM_SCALE = 0.041;
/** Деревья в AC вдвое выше жителя (1.47 м): взрослый дуб (85 юнитов) → ≈ 3.4 м, низ кроны ≈ 0.65 м,
    т.е. стоя под деревом герой виден целиком (как в референсных кадрах). */
export const FG_TREE_SCALE = 1 / 25;
const DEG = Math.PI / 180;

interface FgBlockData {
  pos: Float32Array; nrm: Float32Array; uv: Float32Array;
  si: Uint16Array | null; sw: Float32Array | null;
  idx: Uint16Array; nv: number; nt: number; sk: number;
}

export interface FgAssets {
  blocks: Map<string, FgBlockData>;
  animBuf: ArrayBuffer;
  atlasTex: THREE.Texture;
}

export interface FgRig {
  name: string;
  group: THREE.Group;
  bones: THREE.Bone[] | null;
  boneNames: string[] | null;
  bind: number[][] | null;
  meshes: THREE.Mesh[];
  dispose: () => void;
}

let assets: FgAssets | null = null;
let assetsPromise: Promise<FgAssets> | null = null;

export function fgReady(): boolean { return assets !== null; }

async function fetchBin(url: string): Promise<ArrayBuffer> {
  if (url.startsWith('data:')) {
    const bin = atob(url.slice(url.indexOf(',') + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`fg asset fetch failed (${r.status})`);
  return r.arrayBuffer();
}

function parseBlocks(geo: ArrayBuffer): Map<string, FgBlockData> {
  const out = new Map<string, FgBlockData>();
  for (const b of FG.blocks) {
    const p0 = b.off + 12;
    const pos = new Float32Array(geo.slice(p0, p0 + b.nv * 12));
    const nrm = new Float32Array(geo.slice(p0 + b.nv * 12, p0 + b.nv * 24));
    const uv = new Float32Array(geo.slice(p0 + b.nv * 24, p0 + b.nv * 32));
    let cur = p0 + b.nv * 32;
    let si: Uint16Array | null = null;
    let sw: Float32Array | null = null;
    if (b.sk) {
      const rawSi = new Uint16Array(geo.slice(cur, cur + b.nv * 8));
      const rawSw = new Uint8Array(geo.slice(cur + b.nv * 8, cur + b.nv * 12));
      si = new Uint16Array(b.nv * 4);
      sw = new Float32Array(b.nv * 4);
      for (let i = 0; i < b.nv * 4; i++) { si[i] = rawSi[i]; sw[i] = rawSw[i] / 255; }
      cur += b.nv * 12;
    }
    const idx = new Uint16Array(geo.slice(cur, cur + b.nt * 6));
    out.set(b.tag, { pos, nrm, uv, si, sw, idx, nv: b.nv, nt: b.nt, sk: b.sk });
  }
  return out;
}

export function loadFgAssets(): Promise<FgAssets> {
  if (!assetsPromise) {
    assetsPromise = (async () => {
      const [geo, animBuf, img] = await Promise.all([
        fetchBin(geoUrl),
        fetchBin(animUrl),
        new Promise<HTMLImageElement>((res, rej) => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = () => rej(new Error('fg atlas load failed'));
          im.src = texUrl;
        }),
      ]);
      const atlasTex = new THREE.Texture(img);
      atlasTex.flipY = false; // NW4R: v=0 — верх текстуры
      atlasTex.colorSpace = THREE.SRGBColorSpace;
      atlasTex.wrapS = THREE.ClampToEdgeWrapping;
      atlasTex.wrapT = THREE.ClampToEdgeWrapping;
      atlasTex.magFilter = THREE.NearestFilter; // пиксель-арт City Folk без размытия
      atlasTex.minFilter = THREE.LinearFilter;
      atlasTex.generateMipmaps = false;
      atlasTex.needsUpdate = true;
      assets = { blocks: parseBlocks(geo), animBuf, atlasTex };
      return assets;
    })();
  }
  return assetsPromise;
}

/* --------------------- Общий материал атласа с wrap-эмуляцией в шейдере ---------------------
 * Атрибут tileRect (x0,y0,w,h в UV атласа) + wrap-коды упакованы в tileWrap (ws, wt).
 * В фрагментном шейдере UV заворачивается (REPEAT=fract, MIRROR=треугольная волна, CLAMP) ВНУТРИ тайла,
 * поэтому в одном атласе можно хранить текстуры с любым режимом обёртки без расширения тайлов. */

const WRAP_SHADER_PARS = /* glsl */ `
attribute vec4 tileRect;
attribute vec2 tileWrap;
varying vec4 vTileRect;
varying vec2 vTileWrap;
varying vec2 vRawUv;
`;
const WRAP_SHADER_VERT = /* glsl */ `
vTileRect = tileRect;
vTileWrap = tileWrap;
vRawUv = uv;
`;
const WRAP_FRAG_PARS = /* glsl */ `
varying vec4 vTileRect;
varying vec2 vTileWrap;
varying vec2 vRawUv;
float fgWrap(float c, float mode) {
  if (mode > 1.5) { // MIRROR
    float f = mod(c, 2.0);
    return f > 1.0 ? 2.0 - f : f;
  } else if (mode > 0.5) { // REPEAT
    return fract(c);
  }
  return clamp(c, 0.0, 1.0); // CLAMP
}
`;
const WRAP_FRAG_UV = /* glsl */ `
vec2 fgUv = vec2(fgWrap(vRawUv.x, vTileWrap.x), fgWrap(vRawUv.y, vTileWrap.y));
// Полпикселя внутрь тайла, чтобы билинейный фильтр не затянул соседний тайл
vec2 fgHalf = vec2(0.5 / 2048.0, 0.5 / ${FG.atlas.h.toFixed(1)});
fgUv = vTileRect.xy + fgHalf + fgUv * (vTileRect.zw - 2.0 * fgHalf);
vec4 sampledDiffuseColor = texture2D( map, fgUv );
diffuseColor *= sampledDiffuseColor;
`;

function makeFgMaterial(side: THREE.Side, alphaTest: number): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    map: assets!.atlasTex,
    alphaTest,
    side,
    emissive: new THREE.Color('#3c2c34'),
    emissiveIntensity: 0.48,
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WRAP_SHADER_PARS}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n${WRAP_SHADER_VERT}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${WRAP_FRAG_PARS}`)
      .replace('#include <map_fragment>', WRAP_FRAG_UV);
  };
  mat.customProgramCacheKey = () => `fg-wrap-${side}-${alphaTest}`;
  return mat;
}

const matCache = new Map<string, THREE.MeshLambertMaterial>();
/** Все fg-объекты делят несколько материалов (меняются applyFgTint) */
export function fgMaterial(doubleSide: boolean, alphaTest = 0.5): THREE.MeshLambertMaterial {
  const key = `${doubleSide ? 'd' : 's'}-${alphaTest}`;
  let m = matCache.get(key);
  if (!m) {
    m = makeFgMaterial(doubleSide ? THREE.DoubleSide : THREE.FrontSide, alphaTest);
    matCache.set(key, m);
  }
  return m;
}

/** Атмосферная подкраска по времени суток — вызывается из applyTint сцены. */
export function applyFgTint(tint: THREE.Color, emissiveIntensity: number) {
  for (const m of matCache.values()) {
    m.color.copy(tint);
    m.emissiveIntensity = emissiveIntensity;
  }
}

function tileAttributes(nv: number, tileIdx: number, wrap: string[] | null) {
  const t = FG.tiles[tileIdx];
  const aw = FG.atlas.w, ah = FG.atlas.h;
  const rect = new Float32Array(nv * 4);
  const wr = new Float32Array(nv * 2);
  const code = (w: string | undefined) => (w === 'MIRROR' ? 2 : w === 'REPEAT' ? 1 : 0);
  const ws = code(wrap?.[0]), wt = code(wrap?.[1]);
  for (let i = 0; i < nv; i++) {
    rect[i * 4] = t.x / aw; rect[i * 4 + 1] = t.y / ah; rect[i * 4 + 2] = t.w / aw; rect[i * 4 + 3] = t.h / ah;
    wr[i * 2] = ws; wr[i * 2 + 1] = wt;
  }
  return { rect, wr };
}

/** Собирает BufferGeometry меша с собственной копией вершин (никогда не мутирует общий кэш bd.pos!). */
export function fgGeometry(
  blockTag: string,
  tileIdx: number,
  wrap: string[] | null,
  withSkin = false,
  scale = 1,
): THREE.BufferGeometry | null {
  if (!assets) return null;
  const bd = assets.blocks.get(blockTag);
  if (!bd || tileIdx < 0) return null;
  const pos = new Float32Array(bd.pos.length);
  if (scale === 1) {
    pos.set(bd.pos);
  } else {
    for (let i = 0; i < pos.length; i++) pos[i] = bd.pos[i] * scale;
  }
  const nrm = new Float32Array(bd.nrm);
  const uv = new Float32Array(bd.uv);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const { rect, wr } = tileAttributes(bd.nv, tileIdx, wrap);
  g.setAttribute('tileRect', new THREE.BufferAttribute(rect, 4));
  g.setAttribute('tileWrap', new THREE.BufferAttribute(wr, 2));
  if (withSkin && bd.sk && bd.si && bd.sw) {
    g.setAttribute('skinIndex', new THREE.BufferAttribute(bd.si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(bd.sw, 4));
  }
  g.setIndex(new THREE.BufferAttribute(bd.idx, 1));
  g.computeBoundingSphere();
  return g;
}

export function envModel(name: string): FgModel | undefined {
  return FG.envModels.find((m) => m.name === name);
}
export function itemModel(name: string): FgModel | undefined {
  return FG.itemModels.find((m) => m.name === name);
}

/** Сезонный тайл меша окружения */
export function envSeasonTile(meshIdx: number, season: number): number {
  const s = ((season % FG_SEASON_COUNT) + FG_SEASON_COUNT) % FG_SEASON_COUNT;
  return FG.seasonMeshTile[s][meshIdx];
}

const envGeoCache = new Map<string, THREE.BufferGeometry>();
const itemGeoCache = new Map<string, THREE.BufferGeometry>();

/** Объединённая геометрия всех мешей env-модели (кэшируется по имени, сезону и масштабу). */
export function envMergedGeometry(name: string, season = 0, scale = 1): THREE.BufferGeometry | null {
  const m = envModel(name);
  if (!m || !assets) return null;
  const key = `${name}:${season}:${scale.toFixed(6)}`;
  const cached = envGeoCache.get(key);
  if (cached) return cached;
  const parts: THREE.BufferGeometry[] = [];
  for (const mi of m.meshes) {
    const mm = FG.envMeshes[mi];
    const g = fgGeometry(mm.block, envSeasonTile(mi, season), mm.wrap, false, scale);
    if (g) parts.push(g);
  }
  const merged = mergeFg(parts);
  if (merged) envGeoCache.set(key, merged);
  return merged;
}

/** Объединённая геометрия всех мешей item-модели (кэшируется по имени и масштабу). */
export function itemMergedGeometry(name: string, scale = 1): THREE.BufferGeometry | null {
  const m = itemModel(name);
  if (!m || !assets) return null;
  const key = `${name}:${scale.toFixed(6)}`;
  const cached = itemGeoCache.get(key);
  if (cached) return cached;
  const parts: THREE.BufferGeometry[] = [];
  for (const mi of m.meshes) {
    const mm = FG.itemMeshes[mi];
    const g = fgGeometry(mm.block, mm.tile ?? -1, mm.wrap, false, scale);
    if (g) parts.push(g);
  }
  const merged = mergeFg(parts);
  if (merged) itemGeoCache.set(key, merged);
  return merged;
}

function mergeFg(parts: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!parts.length) return null;
  if (parts.length === 1) return parts[0];
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.attributes.position.count; ni += p.index!.count; }
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  const rect = new Float32Array(nv * 4), wr = new Float32Array(nv * 2);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const p of parts) {
    const n = p.attributes.position.count;
    pos.set(p.attributes.position.array as Float32Array, vo * 3);
    nrm.set(p.attributes.normal.array as Float32Array, vo * 3);
    uv.set(p.attributes.uv.array as Float32Array, vo * 2);
    rect.set(p.attributes.tileRect.array as Float32Array, vo * 4);
    wr.set(p.attributes.tileWrap.array as Float32Array, vo * 2);
    const pi = p.index!.array;
    for (let i = 0; i < pi.length; i++) idx[io + i] = pi[i] + vo;
    vo += n; io += pi.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('tileRect', new THREE.BufferAttribute(rect, 4));
  g.setAttribute('tileWrap', new THREE.BufferAttribute(wr, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

/* --------------------- Скелетные объекты (деревья с анимацией тряски/рубки) --------------------- */

function buildRigged(model: FgModel, tileFor: (meshIdx: number) => number, meshTable: typeof FG.envMeshes, doubleSide: boolean): FgRig | null {
  if (!assets) return null;
  const group = new THREE.Group();
  group.name = model.name;
  let bones: THREE.Bone[] | null = null;
  let bind: number[][] | null = null;
  let skeleton: THREE.Skeleton | null = null;
  if (model.joints) {
    const jm = model.joints;
    bind = jm.names.map((_, i) => [...jm.scale[i], ...jm.rot[i], ...jm.trans[i]]);
    const bs = jm.names.map((nm, i) => {
      const b = new THREE.Bone();
      b.name = nm;
      b.rotation.order = 'ZYX'; // NW4R/Maya: Rz·Ry·Rx
      b.position.fromArray(jm.trans[i]);
      b.rotation.set(jm.rot[i][0] * DEG, jm.rot[i][1] * DEG, jm.rot[i][2] * DEG, 'ZYX');
      b.scale.fromArray(jm.scale[i]);
      return b;
    });
    jm.parents.forEach((p, i) => { if (p >= 0) bs[p].add(bs[i]); else group.add(bs[i]); });
    bones = bs;
    group.updateMatrixWorld(true);
    skeleton = new THREE.Skeleton(bs);
  }
  const meshes: THREE.Mesh[] = [];
  for (const mi of model.meshes) {
    const mm = meshTable[mi];
    const bd = assets.blocks.get(mm.block);
    if (!bd) continue;
    const g = fgGeometry(mm.block, tileFor(mi), mm.wrap, !!(bd.sk && skeleton));
    if (!g) continue;
    const mat = fgMaterial(doubleSide || mm.cull !== 'BACK');
    let mesh: THREE.Mesh;
    if (bd.sk && skeleton) {
      const sm = new THREE.SkinnedMesh(g, mat);
      sm.bind(skeleton);
      mesh = sm;
    } else {
      mesh = new THREE.Mesh(g, mat);
    }
    mesh.name = mm.mat;
    mesh.frustumCulled = false;
    group.add(mesh);
    meshes.push(mesh);
  }
  return {
    name: model.name, group, bones, boneNames: model.joints ? [...model.joints.names] : null, bind, meshes,
    dispose() { meshes.forEach((m) => m.geometry.dispose()); skeleton?.dispose(); },
  };
}

/** Дерево/объект с костями (fg_treeA_4_t и т. п.) для анимации тряски и рубки. */
export function buildFgObject(name: string, season = 0, doubleSide = false): FgRig | null {
  const m = envModel(name);
  if (!m) return null;
  return buildRigged(m, (mi) => envSeasonTile(mi, season), FG.envMeshes, doubleSide);
}

export function buildFgItem(name: string, doubleSide = false): FgRig | null {
  const m = itemModel(name);
  if (!m) return null;
  return buildRigged(m, (mi) => FG.itemMeshes[mi].tile ?? -1, FG.itemMeshes, doubleSide);
}

const _e = new THREE.Euler(0, 0, 0, 'ZYX');

/** Кадр оригинальной CHR0-анимации (u: 0..1). Неанимированные каналы остаются в bind-позе. */
export function applyFgAnim(rig: FgRig, clipName: string, u: number): boolean {
  if (!rig.bones || !rig.bind || !rig.boneNames || !assets) return false;
  const meta = FG.anims.find((a) => a.name === clipName);
  if (!meta) return false;
  const buf = assets.animBuf;
  const dv = new DataView(buf);
  const bytes = new Uint8Array(buf);
  const frames = meta.frames;
  const ff = meta.loop ? (((u % 1) + 1) % 1) * frames : Math.max(0, Math.min(1, u)) * (frames - 1);
  const f0 = Math.floor(ff) % frames;
  const f1 = meta.loop ? (f0 + 1) % frames : Math.min(frames - 1, f0 + 1);
  const t = ff - Math.floor(ff);
  const nj = meta.joints.length;
  const fbytes = (nj * 9 + 3) >> 2;
  let ptr = meta.off + 4 + fbytes;
  while (ptr & 3) ptr++;
  const clipIdx = new Map<string, number>();
  meta.joints.forEach((jn, i) => clipIdx.set(jn, i));
  // payload идёт по порядку суставов клипа, поэтому сначала собираем значения в порядке клипа
  const vals: number[][] = [];
  for (let ci = 0; ci < nj; ci++) {
    const v: number[] = new Array(9).fill(NaN);
    for (let c = 0; c < 9; c++) {
      const gch = ci * 9 + c;
      const mode = (bytes[meta.off + 4 + (gch >> 2)] >> ((gch & 3) * 2)) & 3;
      if (mode === 1) { v[c] = dv.getFloat32(ptr, true); ptr += 4; }
      else if (mode === 2) {
        const a = dv.getFloat32(ptr + f0 * 4, true);
        const b = dv.getFloat32(ptr + f1 * 4, true);
        v[c] = a + (b - a) * t;
        ptr += frames * 4;
      }
    }
    vals.push(v);
  }
  for (let j = 0; j < rig.bones.length; j++) {
    const b = rig.bind[j];
    const ci = clipIdx.get(rig.boneNames[j]);
    const v = ci === undefined ? b : vals[ci].map((x, k) => (Number.isNaN(x) ? b[k] : x));
    const bone = rig.bones[j];
    bone.scale.set(v[0], v[1], v[2]);
    _e.set(v[3] * DEG, v[4] * DEG, v[5] * DEG, 'ZYX');
    bone.quaternion.setFromEuler(_e);
    bone.position.set(v[6], v[7], v[8]);
  }
  return true;
}

/* --------------------- fgdata.bin --------------------- */
export interface FgPlacement { flag: number; type: number; x: number; y: number }
export function fgPlacements(): FgPlacement[] {
  return FG.fgdata.records.map((r) => ({ flag: r.flag, type: r.type, x: r.x, y: r.y }));
}
