/* Структуры города из оригинальных NW4R-архивов Animal Crossing: City Folk:
 * fieldEurEngStrBrresS.arc (strBrres/*.brres) — дома жителей (TN_obj_house0..4), ваш дом (obj_myhome0..4),
 * автобус (obj_bus), остановка (obj_busstop0), мэрия (obj_office), магазин Тома Нука (obj_nc/ng/nk/nw),
 * доска объявлений (obj_bbs), почта (obj_post), фонтан (obj_fountain), палатки, мельница, маяк, музей... + текстуры
 * домов из obj_house_tex.brres (tex_house.*, tex_roof.* — варианты стен/крышей подменяются на лету).
 *
 * Запечено в src/assets/str/: str_geo.bin + str_tex.png (атлас 96 текстур) + strmeta.ts.
 * Масштаб как у персонажа: 35.8 юнита = 1.47 м → STR_SCALE = 0.041 (1 Wii-юнит ≈ 4.1 см). */
import * as THREE from 'three';
import { STR, type StrMesh, type StrModel } from '../assets/str/strmeta';
import { STR_ANIMS } from '../assets/str/stranims';
import geoUrl from '../assets/str/str_geo.bin?url';
import animUrl from '../assets/str/str_anims.bin?url';
import texUrl from '../assets/str/str_tex.png?url';

/** Базовый масштаб оригинала. Конкретные здания подгоняются под свой участок в Props.tsx.
 *  Модели STR не используют масштаб персонажа CHR: 240 yun у мэрии — это 8 клеток, а не 10 метров. */
export const STR_SCALE = 0.032;

interface BlockData {
  pos: Float32Array; nrm: Float32Array; uv: Float32Array;
  si: Uint16Array | null; sw: Float32Array | null;
  idx: Uint16Array; nv: number; nt: number; sk: number;
}
interface Assets { blocks: Map<string, BlockData>; animBuf: ArrayBuffer; atlasTex: THREE.Texture; }

let assets: Assets | null = null;
let assetsPromise: Promise<Assets> | null = null;
export function strReady(): boolean { return assets !== null; }

async function fetchBin(url: string): Promise<ArrayBuffer> {
  if (url.startsWith('data:')) {
    const bin = atob(url.slice(url.indexOf(',') + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`str asset fetch failed (${r.status})`);
  return r.arrayBuffer();
}

export function loadStrAssets(): Promise<Assets> {
  if (!assetsPromise) {
    assetsPromise = (async () => {
      const [geo, animBuf, img] = await Promise.all([
        fetchBin(geoUrl),
        fetchBin(animUrl),
        new Promise<HTMLImageElement>((res, rej) => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = rej;
          im.src = texUrl;
        }),
      ]);
      const blocks = new Map<string, BlockData>();
      for (const b of STR.blocks) {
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
        // `nt` stores triangle count; each triangle has three 16-bit indices.
        const idx = new Uint16Array(geo.slice(cur, cur + b.nt * 6));
        blocks.set(b.tag, { pos, nrm, uv, si, sw, idx, nv: b.nv, nt: b.nt, sk: b.sk });
      }
      const atlasTex = new THREE.Texture(img);
      atlasTex.flipY = false;
      atlasTex.colorSpace = THREE.SRGBColorSpace;
      atlasTex.magFilter = THREE.LinearFilter;
      atlasTex.minFilter = THREE.LinearFilter;
      atlasTex.generateMipmaps = false;
      atlasTex.needsUpdate = true;
      assets = { blocks, animBuf, atlasTex };
      return assets;
    })();
  }
  return assetsPromise;
}

/* ---- атласный материал с wrap-эмуляцией внутри тайла (REPEAT/MIRROR в шейдере) ---- */
const WRAP_PARS = /* glsl */ `
attribute vec4 tileRect;
attribute vec2 tileWrap;
varying vec4 vTileRect;
varying vec2 vTileWrap;
varying vec2 vRawUv;
`;
const WRAP_VERT = /* glsl */ `
vTileRect = tileRect;
vTileWrap = tileWrap;
vRawUv = uv;
`;
const WRAP_FRAG_PARS = /* glsl */ `
varying vec4 vTileRect;
varying vec2 vTileWrap;
varying vec2 vRawUv;
float strWrap(float c, float mode) {
  if (mode > 1.5) { float f = mod(c, 2.0); return f > 1.0 ? 2.0 - f : f; }
  else if (mode > 0.5) { return fract(c); }
  return clamp(c, 0.0, 1.0);
}
`;
const WRAP_FRAG_UV = /* glsl */ `
vec2 strUv = vec2(strWrap(vRawUv.x, vTileWrap.x), strWrap(vRawUv.y, vTileWrap.y));
vec2 strHalf = vec2(0.5 / ${STR.atlas.w.toFixed(1)}, 0.5 / ${STR.atlas.h.toFixed(1)});
strUv = vTileRect.xy + strHalf + strUv * (vTileRect.zw - 2.0 * strHalf);
vec4 sampledDiffuseColor = texture2D( map, strUv );
diffuseColor *= sampledDiffuseColor;
`;

// У крыш домов игрока чёрный RGB — не цвет, а маска теней. В оригинале она
// накладывается на цвет материала крыши. Поэтому игнорируем RGB и затемняем
// выбранный цвет пропорционально alpha, оставляя саму крышу непрозрачной.
const ROOF_OVERLAY_FRAG_UV = /* glsl */ `
vec2 strUv = vec2(strWrap(vRawUv.x, vTileWrap.x), strWrap(vRawUv.y, vTileWrap.y));
vec2 strHalf = vec2(0.5 / ${STR.atlas.w.toFixed(1)}, 0.5 / ${STR.atlas.h.toFixed(1)});
strUv = vTileRect.xy + strHalf + strUv * (vTileRect.zw - 2.0 * strHalf);
vec4 roofShadow = texture2D( map, strUv );
diffuseColor.rgb *= 1.0 - roofShadow.a;
`;

// Тайлы с настоящим alpha-каналом из str_tex.png (окна, фары, листва, знаки, вода).
// alphaTest сохраняет порядок отрисовки и не даёт прозрачным граням закрывать салон автобуса.
const ALPHA_TILES = new Set([1,2,3,4,6,7,8,9,12,13,14,15,16,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,54,55,56,57,58,59,60,61,62,64,65,66,67,68,69,70,71,74,75,76,77,78,79,80,81,82,83,87,89,90,91,92,93,94,95,96]);

const matCache = new Map<string, THREE.MeshLambertMaterial>();
export function strMaterial(doubleSide: boolean, alphaTest = 0, alphaBlend = false, cutaway = false, luminanceAlpha = false): THREE.MeshLambertMaterial {
  const key = `${doubleSide ? 'd' : 's'}-${alphaTest}-${alphaBlend}-${cutaway ? 'cut' : 'full'}-${luminanceAlpha ? 'luma' : 'rgba'}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({
      map: assets!.atlasTex,
      alphaTest,
      // Альфа оригинала — cutout (окна/фары), не полупрозрачный блендинг.
      // depthWrite обязателен: иначе внутренние сиденья рисуются поверх кузова.
      transparent: luminanceAlpha,
      depthWrite: !luminanceAlpha,
      side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      // Для разговора в салоне показываем оригинальный интерьер срезаным
      // с ближней стороны (+Z), без процедурных стен и заглушек.
      clippingPlanes: cutaway ? [new THREE.Plane(new THREE.Vector3(0, 0, -1), 0.08)] : [],
      clipShadows: cutaway,
      emissive: new THREE.Color('#3c2c34'),
      emissiveIntensity: 0.48,
    });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${WRAP_PARS}`)
        .replace('#include <uv_vertex>', `#include <uv_vertex>\n${WRAP_VERT}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${WRAP_FRAG_PARS}`)
        .replace('#include <map_fragment>', WRAP_FRAG_UV);
      if (luminanceAlpha) {
        shader.fragmentShader = shader.fragmentShader.replace(
          'diffuseColor *= sampledDiffuseColor;',
          'diffuseColor.rgb = sampledDiffuseColor.rgb; diffuseColor.a *= max(sampledDiffuseColor.r, max(sampledDiffuseColor.g, sampledDiffuseColor.b)) * sampledDiffuseColor.a;',
        );
      }
    };
    m.customProgramCacheKey = () => `str-wrap-${key}`;
    matCache.set(key, m);
  }
  return m;
}

export const DEFAULT_PLAYER_HOUSE_ROOF = '#b85c3b';
export const DEFAULT_PLAYER_HOUSE_LIGHT = true;

export interface StrHouseAppearance {
  roofColor?: THREE.ColorRepresentation;
  interiorLight?: boolean;
}

function makePlayerHouseRoofMaterial(color: THREE.ColorRepresentation): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({
    map: assets!.atlasTex,
    color,
    transparent: false,
    alphaTest: 0,
    depthWrite: true,
    side: THREE.FrontSide,
    emissive: new THREE.Color('#3c2c34'),
    emissiveIntensity: 0.18,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WRAP_PARS}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n${WRAP_VERT}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${WRAP_FRAG_PARS}`)
      .replace('#include <map_fragment>', ROOF_OVERLAY_FRAG_UV);
  };
  material.customProgramCacheKey = () => 'str-player-house-roof-overlay';
  material.userData.strHouseRole = 'roof';
  material.userData.strHouseDedicated = true;
  return material;
}

function makePlayerHouseLightMaterial(enabled: boolean): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({
    color: enabled ? '#fff1a8' : '#41454b',
    emissive: new THREE.Color(enabled ? '#b59a45' : '#000000'),
    emissiveIntensity: enabled ? 0.32 : 0,
    transparent: false,
    depthWrite: true,
  });
  material.userData.strHouseRole = 'light';
  material.userData.strHouseDedicated = true;
  return material;
}

function strMeshMaterial(
  name: string,
  mesh: StrMesh,
  variant: StrVariant,
  doubleSide: boolean,
): THREE.MeshLambertMaterial {
  if (name === 'obj_ng' && mesh.mat === 'm_window') return strMaterial(doubleSide, 0, false, false, true);
  if (name.startsWith('obj_myhome')) {
    if (mesh.mat === 'm_roof') {
      return makePlayerHouseRoofMaterial(variant.roofColor ?? DEFAULT_PLAYER_HOUSE_ROOF);
    }
    if (mesh.mat === 'm_light') {
      return makePlayerHouseLightMaterial(variant.interiorLight ?? DEFAULT_PLAYER_HOUSE_LIGHT);
    }
  }
  const alpha = !variant.forceOpaque && ALPHA_TILES.has(resolveTile(mesh.img, variant.wall ?? 0, variant.roof ?? 1));
  return strMaterial(doubleSide || mesh.doubleSide || mesh.mat.includes('alpha'), alpha ? 0.04 : 0, false);
}

/** Меняет цвет крыши и внутренний свет уже собранного дома игрока. */
export function applyStrHouseAppearance(object: THREE.Object3D, appearance: StrHouseAppearance) {
  object.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      if (material.userData.strHouseRole === 'roof' && appearance.roofColor !== undefined) {
        (material as THREE.MeshLambertMaterial).color.set(appearance.roofColor);
      } else if (material.userData.strHouseRole === 'light' && appearance.interiorLight !== undefined) {
        const light = material as THREE.MeshLambertMaterial;
        light.color.set(appearance.interiorLight ? '#fff1a8' : '#41454b');
        light.emissive.set(appearance.interiorLight ? '#b59a45' : '#000000');
        light.emissiveIntensity = appearance.interiorLight ? 0.32 : 0;
      }
    }
  });
}

/** Освобождает только индивидуальные материалы домов игрока и скелеты ригов.
 *  Общие геометрии/материалы STR остаются в кэше проекта. */
export function disposeStrObject(object: THREE.Object3D) {
  const disposed = new Set<THREE.Material>();
  object.traverse((node) => {
    if (node instanceof THREE.SkinnedMesh) node.skeleton?.dispose();
    if (!(node instanceof THREE.Mesh)) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      if (!material.userData.strHouseDedicated || disposed.has(material)) continue;
      material.dispose();
      disposed.add(material);
    }
  });
}

export function applyStrTint(tint: THREE.Color, emissiveIntensity: number) {
  for (const m of matCache.values()) {
    m.color.copy(tint);
    m.emissiveIntensity = emissiveIntensity;
  }
}

export function strModel(name: string): StrModel | undefined {
  return STR.models.find((m) => m.name === name);
}

/** Логическая текстура → реальный тайл; для домов подменяем варианты стен/крыши (tex_house.N / tex_roof.N) */
function resolveTile(img: string | null, wall: number, roof: number): number {
  if (!img) return 0; // белый тайл-заглушка (tile 0)
  let name = img;
  if (img.startsWith('tex_house.')) name = `tex_house.${wall}`;
  else if (img.startsWith('tex_roof.')) name = `tex_roof.${roof}`;
  return STR.texNames[name] ?? STR.texNames[img] ?? 0;
}

/** Геометрия одного меша модели (собственные копии буферов, масштаб применяется при копировании — кэш не мутирует!) */
function meshGeometry(model: StrModel, meshIdx: number, wall: number, roof: number, scale: number, normalize = true): THREE.BufferGeometry | null {
  if (!assets) return null;
  const mm = model.meshes[meshIdx];
  // Несколько объектов MDL0 могут ссылаться на общий блок, но иметь свои
  // NodeMix/веса. Для скиннинга копию буферов нужно привязать к каждому объекту.
  const bd = !normalize && mm.skinBlock ? assets.blocks.get(mm.skinBlock) : assets.blocks.get(mm.block);
  if (!bd) return null;
  const tile = resolveTile(mm.img, wall, roof);
  const pos = new Float32Array(bd.pos.length);
  if (normalize) {
    const bounds = model.visBbox ?? model.bbox;
    if (!bounds) return null;
    const cx = (bounds[0][0] + bounds[1][0]) * 0.5 * scale;
    const cy = bounds[0][1] * scale;
    const cz = (bounds[0][2] + bounds[1][2]) * 0.5 * scale;
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] = bd.pos[i] * scale - cx;
      pos[i + 1] = bd.pos[i + 1] * scale - cy;
      pos[i + 2] = bd.pos[i + 2] * scale - cz;
    }
  } else {
    pos.set(bd.pos);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(bd.nrm), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bd.uv), 2));
  if (tile >= 0) {
    const t = STR.tiles[tile];
    const aw = STR.atlas.w, ah = STR.atlas.h;
    const rect = new Float32Array(bd.nv * 4);
    const wr = new Float32Array(bd.nv * 2);
    for (let i = 0; i < bd.nv; i++) {
      rect[i * 4] = t.x / aw; rect[i * 4 + 1] = t.y / ah; rect[i * 4 + 2] = t.w / aw; rect[i * 4 + 3] = t.h / ah;
      wr[i * 2] = mm.wrap[0]; wr[i * 2 + 1] = mm.wrap[1];
    }
    g.setAttribute('tileRect', new THREE.BufferAttribute(rect, 4));
    g.setAttribute('tileWrap', new THREE.BufferAttribute(wr, 2));
  }
  if (bd.sk && bd.si && bd.sw) {
    g.setAttribute('skinIndex', new THREE.BufferAttribute(bd.si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(bd.sw, 4));
  }
  g.setIndex(new THREE.BufferAttribute(bd.idx, 1));
  g.computeBoundingSphere();
  return g;
}

export interface StrVariant {
  scale?: number;
  wall?: number;
  roof?: number;
  interior?: boolean;
  roofColor?: THREE.ColorRepresentation;
  interiorLight?: boolean;
  /** Treat every texel as opaque for this model. */
  forceOpaque?: boolean;
}
const geoCache = new Map<string, THREE.BufferGeometry[]>();

/** Готовая оригинальная модель с нормализованным центром и уровнем земли. */
export function buildStrObject(name: string, variant: StrVariant = {}): THREE.Group | null {
  const model = strModel(name);
  if (!model || !assets) return null;
  // Nook 'n' Go has skinned sign/door meshes attached to its source joints;
  // render those in the authored bind pose instead of dropping their hierarchy.
  if (name === 'obj_ng' && model.joints) return buildStrRig(name, variant)?.group ?? null;
  const scale = variant.scale ?? STR_SCALE;
  const wall = variant.wall ?? 0;
  const roof = variant.roof ?? 1;
  const key = `${name}|${wall}|${roof}|${scale.toFixed(6)}|n`;
  let geos = geoCache.get(key);
  if (!geos) {
    geos = [];
    for (let i = 0; i < model.meshes.length; i++) {
      const geometry = meshGeometry(model, i, wall, roof, scale);
      if (geometry) geos.push(geometry);
    }
    if (geos.length) geoCache.set(key, geos);
  }
  if (!geos.length) return null;
  const group = new THREE.Group();
  group.name = name;
  for (let i = 0; i < model.meshes.length; i++) {
    const geometry = geos[i];
    if (!geometry) continue;
    const mm = model.meshes[i];
    // m_light — дополнительный световой объём. Наружные фары уже в текстурах
    // obj_bus/obj_bus_wip; непрозрачные конусы не являются частью модели автобуса.
    if (name === 'obj_bus' && mm.mat === 'm_light') continue;
    const doubleSide = name === 'obj_museum' || mm.doubleSide || mm.mat.includes('alpha');
    const mesh = new THREE.Mesh(geometry, strMeshMaterial(name, mm, variant, doubleSide));
    mesh.name = mm.mat;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}

export interface StrRig {
  name: string;
  group: THREE.Group;
  bones: THREE.Bone[];
  boneNames: string[];
  bind: number[][];
  meshes: THREE.Mesh[];
  skeleton: THREE.Skeleton;
  dispose: () => void;
}

/** Оригинальная STR-модель с настоящим скелетом NW4R и SkinnedMesh.
 *  Геометрия остаётся в исходных Wii-единицах; масштаб/центрирование применяются
 *  к внешней группе, поэтому boneInverses и CHR0-переводы согласованы. */
export function buildStrRig(name: string, variant: StrVariant = {}): StrRig | null {
  const model = strModel(name);
  if (!model || !assets || !model.joints) return null;
  const scale = variant.scale ?? STR_SCALE;
  const wall = variant.wall ?? 0;
  const roof = variant.roof ?? 1;
  const key = `${name}|${wall}|${roof}|${scale.toFixed(6)}|raw|${variant.interior ? 'i' : 'o'}`;
  let geos = geoCache.get(key);
  if (!geos) {
    geos = [];
    for (let i = 0; i < model.meshes.length; i++) {
      const geometry = meshGeometry(model, i, wall, roof, 1, false);
      if (geometry) geos.push(geometry);
    }
    if (geos.length) geoCache.set(key, geos);
  }
  if (!geos.length) return null;
  const jm = model.joints;
  const bind = jm.names.map((_, i) => [...jm.scale[i], ...jm.rot[i], ...jm.trans[i]]);
  const bones = jm.names.map((nm, i) => {
    const b = new THREE.Bone();
    b.name = nm;
    b.rotation.order = 'ZYX';
    b.position.fromArray(jm.trans[i]);
    b.rotation.set(jm.rot[i][0] * Math.PI / 180, jm.rot[i][1] * Math.PI / 180, jm.rot[i][2] * Math.PI / 180, 'ZYX');
    b.scale.fromArray(jm.scale[i]);
    return b;
  });
  const rigGroup = new THREE.Group();
  rigGroup.name = `${name}_rig`;
  jm.parents.forEach((p, i) => { if (p >= 0) bones[p].add(bones[i]); else rigGroup.add(bones[i]); });
  const meshes: THREE.Mesh[] = [];
  for (let i = 0; i < model.meshes.length; i++) {
    const geometry = geos[i];
    if (!geometry) continue;
    const mm = model.meshes[i];
    if (name === 'obj_bus' && mm.mat === 'm_light') continue;
    // В салоне наружные грани автобуса должны быть видны изнутри; иначе
    // оригинальная геометрия превращается в «разрезанный» каркас.
    const doubleSide = !!variant.interior || mm.doubleSide || mm.mat.includes('alpha');
    const material = name === 'obj_ng'
      ? strMeshMaterial(name, mm, variant, doubleSide)
      : name.startsWith('obj_myhome')
        ? strMeshMaterial(name, mm, variant, doubleSide)
        : strMaterial(doubleSide, ALPHA_TILES.has(resolveTile(mm.img, wall, roof)) ? 0.04 : 0, false, !!variant.interior);
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = mm.mat;
    mesh.frustumCulled = false;
    rigGroup.add(mesh);
    meshes.push(mesh);
  }
  const bounds = model.visBbox ?? model.bbox;
  const group = new THREE.Group();
  group.name = name;
  group.add(rigGroup);
  if (bounds) {
    group.scale.setScalar(scale);
    group.position.set(
      -(bounds[0][0] + bounds[1][0]) * 0.5 * scale,
      -bounds[0][1] * scale,
      -(bounds[0][2] + bounds[1][2]) * 0.5 * scale,
    );
  } else {
    group.scale.setScalar(scale);
  }
  group.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  for (const mesh of meshes) {
    if (mesh instanceof THREE.SkinnedMesh) mesh.bind(skeleton);
  }
  return { name, group, bones, skeleton, boneNames: [...jm.names], bind, meshes, dispose: () => disposeStrObject(group) };
}

const animEuler = new THREE.Euler(0, 0, 0, 'ZYX');
/** Кадр оригинального CHR0 v5 клипа автобуса (u: 0..1). */
export function applyStrAnim(rig: StrRig, clipName: string, u: number): boolean {
  if (!assets) return false;
  const meta = STR_ANIMS.find((a) => a.name === clipName);
  if (!meta) return false;
  const dv = new DataView(assets.animBuf);
  const frames = meta.frames;
  const ff = meta.loop ? (((u % 1) + 1) % 1) * frames : Math.max(0, Math.min(1, u)) * (frames - 1);
  const f0 = Math.floor(ff) % frames;
  const f1 = meta.loop ? (f0 + 1) % frames : Math.min(frames - 1, f0 + 1);
  const t = ff - Math.floor(ff);
  const clipIdx = new Map(meta.joints.map((name, i) => [name, i]));
  const nj = meta.joints.length;
  for (let j = 0; j < rig.bones.length; j++) {
    const values = rig.bind[j];
    const ci = clipIdx.get(rig.boneNames[j]);
    let v = values;
    if (ci !== undefined) {
      v = new Array<number>(9);
      for (let c = 0; c < 9; c++) {
        const a = dv.getFloat32(meta.off + (f0 * nj + ci) * 36 + c * 4, true);
        const b = dv.getFloat32(meta.off + (f1 * nj + ci) * 36 + c * 4, true);
        v[c] = a + (b - a) * t;
      }
    }
    const bone = rig.bones[j];
    bone.scale.set(v[0], v[1], v[2]);
    animEuler.set(v[3] * Math.PI / 180, v[4] * Math.PI / 180, v[5] * Math.PI / 180, 'ZYX');
    bone.quaternion.setFromEuler(animEuler);
    bone.position.set(v[6], v[7], v[8]);
  }
  return true;
}

/** Варианты домов жителей: (стена tex_house.N, крыша tex_roof.N) — разные цвета как в City Folk */
export const HOUSE_VARIANTS: { wall: number; roof: number }[] = [
  { wall: 0, roof: 1 },
  { wall: 1, roof: 3 },
  { wall: 2, roof: 5 },
  { wall: 5, roof: 7 },
  { wall: 8, roof: 0 },
  { wall: 0, roof: 2 },
];
export const HOUSE_MODELS = ['TN_obj_house0', 'TN_obj_house1', 'TN_obj_house2', 'TN_obj_house3', 'TN_obj_house4'];
