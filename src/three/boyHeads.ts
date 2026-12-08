/* Каталог и 3D-сборщик 26 мужских голов (.psk: 13 причёсок × вариации A и B) в стиле Animal Crossing: City Folk.
   - Вариант A ('a'): причёска целиком (без головного убора)
   - Вариант B ('b'): обрезанная сверху голова для надевания головного убора
   - Материал 'h' использует оригинальную текстуру hout.png с родными UV из .psk:
       · низ текстуры (V ≈ 0.9–1.0)        — чистая кожа (подбородок, шея, ушки)
       · большой блок волос (V ≈ 0.44–0.8) — затылок и виски, с вырезом «шея под волосами»
       · диагональ сверху (V < 0.33)       — лоб и линия чёлки
   - «Макушка» в .psk — точечный UV (в оригинале красится отдельным цветом), поэтому она
     направляется на чистый тексел основного цвета волос.
   - Цвет волос — палитровая перекраска той же текстуры (как в City Folk): кожа не меняется,
     все волосяные тексели пересчитываются в выбранный цвет с сохранением теней. */
import * as THREE from 'three';
import { BOY_HEAD_PSK_B64 } from '../assets/player/boy/heads/packed';
import { HOUT_PAL, HOUT_ROWS, HOUT_SIZE } from '../assets/player/hair/houtTexels';
import { decodeBase64Bytes, parsePsk, type PskData, type PskFace } from './pskLoader';
import type { BoyHairStyle, BoyHeadVariant, HairColorId } from '../game/types';

export interface BoyHairDef {
  id: BoyHairStyle;
  code: string;
  name: string;
}

export const BOY_HAIR_STYLES: BoyHairDef[] = [
  { id: 'boy00', code: '00', name: 'Короткая' },
  { id: 'boy01', code: '01', name: 'С чубчиком' },
  { id: 'boy02', code: '02', name: 'Чёлка набок' },
  { id: 'boy03', code: '03', name: 'Ёжик' },
  { id: 'boy04', code: '04', name: 'Пробор' },
  { id: 'boy05', code: '05', name: 'Хохолок' },
  { id: 'boy06', code: '06', name: 'Горшок' },
  { id: 'boy07', code: '07', name: 'Классика' },
  { id: 'boy08', code: '08', name: 'С вихром' },
  { id: 'boy09', code: '09', name: 'Небрежная' },
  { id: 'boy10', code: '10', name: 'Аккуратная' },
  { id: 'boy11', code: '11', name: 'Пышная' },
  { id: 'boy_msd', code: 'MSD', name: 'Спросонья' },
];

export const BOY_HAIR_IDS: BoyHairStyle[] = BOY_HAIR_STYLES.map((s) => s.id);

export interface HairColorDef {
  id: HairColorId;
  name: string;
  hex: string;
}

/** Палитра цветов волос в духе Shampoodle из City Folk. «Каштан» — оригинальный цвет текстуры hout. */
export const HAIR_COLORS: HairColorDef[] = [
  { id: 'brown',      name: 'Каштан',   hex: '#554433' },
  { id: 'lightbrown', name: 'Русый',    hex: '#a8723e' },
  { id: 'black',      name: 'Чёрный',   hex: '#2e2938' },
  { id: 'ginger',     name: 'Рыжий',    hex: '#cc5511' },
  { id: 'blonde',     name: 'Блонд',    hex: '#eedd77' },
  { id: 'pink',       name: 'Розовый',  hex: '#ee7788' },
  { id: 'blue',       name: 'Бирюзовый', hex: '#48b2b2' },
  { id: 'green',      name: 'Зелёный',  hex: '#88cc55' },
  { id: 'white',      name: 'Белый',    hex: '#ddddcc' },
];

export const HAIR_COLOR_MAP = new Map<HairColorId, HairColorDef>(HAIR_COLORS.map((c) => [c.id, c]));

/** Цвет кожи лица из текстур глаз/рта (rgb 248,184,144) — к нему приводится кожа в текстуре волос */
export const BOY_SKIN_HEX = '#f8b890';
export const BOY_SKIN_RGB: [number, number, number] = [248, 184, 144];

export function boyHeadKey(style: BoyHairStyle, variant: BoyHeadVariant): string {
  return style === 'boy_msd' ? `boy_msd_${variant}` : `${style}${variant}`;
}

/** Итоговый вариант головы: когда позже будет надет головной убор, автоматически вернёт 'b'. */
export function effectiveBoyHeadVariant(preferred: BoyHeadVariant, hasHat = false): BoyHeadVariant {
  return hasHat ? 'b' : preferred;
}

/**
 * Убирает 1-пиксельную коричневую полоску старой шапки (y=0: rgb(160,104,56)) из текстур глаз мальчика,
 * заменяя её на чистый цвет кожи для бесшовного стыка со лбом новых .psk-голов.
 */
export function makeCleanBoyEyeTexture(url: string): THREE.Texture {
  const cv = document.createElement('canvas');
  cv.width = 32;
  cv.height = 16;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = BOY_SKIN_HEX;
  ctx.fillRect(0, 0, 32, 16);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const img = new Image();
  img.onload = () => {
    cv.width = img.width || 32;
    cv.height = img.height || 16;
    ctx.drawImage(img, 0, 0);
    const id = ctx.getImageData(0, 0, cv.width, Math.min(2, cv.height));
    const d = id.data;
    for (let x = 0; x < cv.width; x++) {
      const o = x * 4;
      if (d[o] < 190 && d[o + 1] < 140 && d[o + 2] < 95) {
        d[o] = BOY_SKIN_RGB[0];
        d[o + 1] = BOY_SKIN_RGB[1];
        d[o + 2] = BOY_SKIN_RGB[2];
        d[o + 3] = 255;
      }
    }
    ctx.putImageData(id, 0, 0);
    tex.needsUpdate = true;
  };
  img.src = url;
  return tex;
}

/* ---------------- Перекраска текстуры hout под цвет волос ---------------- */

const SRC_SKIN = HOUT_PAL[0];
const SRC_HAIR = HOUT_PAL[1];
const HAIR_DIR = [0, 1, 2].map((i) => SRC_HAIR[i] - SRC_SKIN[i]);
const HAIR_DENOM = HAIR_DIR.reduce((a, v) => a + v * v, 0) || 1;
/** Доля «волос» в каждом цвете палитры: 0 — кожа, 1 — основной цвет волос */
const PAL_T: number[] = HOUT_PAL.map((c) =>
  Math.max(0, Math.min(1, c.reduce((a, v, i) => a + (v - SRC_SKIN[i]) * HAIR_DIR[i], 0) / HAIR_DENOM)),
);

/** Чистый тексел основного цвета волос (col 56, row 36) в UV Three.js (V перевёрнут) */
const HAIR_TEXEL_UV: [number, number] = [(56 + 0.5) / HOUT_SIZE, 1 - (36 + 0.5) / HOUT_SIZE];

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const hairTexCache = new Map<HairColorId, THREE.CanvasTexture>();

function getHairTexture(colorId: HairColorId): THREE.CanvasTexture {
  const hit = hairTexCache.get(colorId);
  if (hit) return hit;
  const def = HAIR_COLOR_MAP.get(colorId) ?? HAIR_COLORS[0];
  const hair = hexToRgb(def.hex);
  // Пересчитываем палитру: кожа → цвет лица, всё остальное — смесь кожа↔новый цвет по доле PAL_T
  const pal = HOUT_PAL.map((_, i) => {
    const t = PAL_T[i];
    return [0, 1, 2].map((k) => Math.round(BOY_SKIN_RGB[k] + (hair[k] - BOY_SKIN_RGB[k]) * t));
  });
  const cv = document.createElement('canvas');
  cv.width = HOUT_SIZE;
  cv.height = HOUT_SIZE;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(HOUT_SIZE, HOUT_SIZE);
  for (let y = 0; y < HOUT_SIZE; y++) {
    const row = HOUT_ROWS[y];
    for (let x = 0; x < HOUT_SIZE; x++) {
      const c = pal[parseInt(row.charAt(x), 16)];
      const o = (y * HOUT_SIZE + x) * 4;
      img.data[o] = c[0];
      img.data[o + 1] = c[1];
      img.data[o + 2] = c[2];
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  hairTexCache.set(colorId, tex);
  return tex;
}

/* ---------------- Геометрия голов ---------------- */

const pskCache = new Map<string, PskData>();
function getPsk(key: string): PskData {
  const hit = pskCache.get(key);
  if (hit) return hit;
  const b64 = BOY_HEAD_PSK_B64[key];
  if (!b64) throw new Error(`Не найдена модель головы: ${key}`);
  const parsed = parsePsk(decodeBase64Bytes(b64));
  pskCache.set(key, parsed);
  return parsed;
}

const geoCache = new Map<string, THREE.BufferGeometry>();

const posKey = (p: [number, number, number]) =>
  `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)},${Math.round(p[2] * 10)}`;

/** Координаты PSK (+X=вперёд, +Y=вверх, +Z=влево) → Three.js (+X=вправо, +Y=вверх, +Z=вперёд) */
function pskToThree(p: [number, number, number]): [number, number, number] {
  return [-p[2], p[1] - 0.5, p[0]];
}

/** Группы материалов итоговой геометрии */
const MAT_EYE = 0;
const MAT_MOUTH = 1;
const MAT_HAIR = 2;
const MAT_CAP = 3;

/**
 * Строит геометрию головы с 4 группами материалов:
 *   0: e.0 — глаза (родные UV текстур глаз)
 *   1: m.0 — рот (родные UV текстуры рта)
 *   2: h   — кожа + волосы (родные UV текстуры hout)
 *   3: внутренняя крышка среза (только для варианта B)
 */
function getHeadGeometry(style: BoyHairStyle, variant: BoyHeadVariant): THREE.BufferGeometry {
  const key = boyHeadKey(style, variant);
  const hit = geoCache.get(key);
  if (hit) return hit;

  const psk = getPsk(key);
  const { points, wedges, faces, materials } = psk;

  const eFaces: PskFace[] = [];
  const mFaces: PskFace[] = [];
  const hFaces: PskFace[] = [];
  for (const f of faces) {
    const mn = materials[f.matIndex] ?? '';
    if (mn === 'e.0') eFaces.push(f);
    else if (mn === 'm.0') mFaces.push(f);
    else hFaces.push(f);
  }

  // Связные компоненты внутри 'h' (по общему индексу wedge)
  const adj = new Map<number, number[]>();
  hFaces.forEach((f, ti) => {
    for (const w of [f.w0, f.w1, f.w2]) {
      let arr = adj.get(w);
      if (!arr) { arr = []; adj.set(w, arr); }
      arr.push(ti);
    }
  });
  const visited = new Uint8Array(hFaces.length);
  const comps: number[][] = [];
  for (let i = 0; i < hFaces.length; i++) {
    if (visited[i]) continue;
    const st = [i];
    visited[i] = 1;
    const comp: number[] = [];
    while (st.length) {
      const q = st.pop()!;
      comp.push(q);
      const f = hFaces[q];
      for (const w of [f.w0, f.w1, f.w2]) {
        const nbs = adj.get(w);
        if (!nbs) continue;
        for (const nb of nbs) {
          if (!visited[nb]) { visited[nb] = 1; st.push(nb); }
        }
      }
    }
    comps.push(comp);
  }

  // Точечные UV-островки: подбородок и ушки — кожа; макушка/затылок — одноцветные волосы
  const remapToHair = new Uint8Array(wedges.length);
  for (const tris of comps) {
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxAbsZ = 0;
    for (const ti of tris) {
      const f = hFaces[ti];
      for (const wi of [f.w0, f.w1, f.w2]) {
        const wg = wedges[wi];
        const pt = points[wg.pointIndex];
        if (wg.u < minU) minU = wg.u; if (wg.u > maxU) maxU = wg.u;
        if (wg.v < minV) minV = wg.v; if (wg.v > maxV) maxV = wg.v;
        if (pt[0] < minX) minX = pt[0]; if (pt[0] > maxX) maxX = pt[0];
        if (pt[1] < minY) minY = pt[1]; if (pt[1] > maxY) maxY = pt[1];
        const az = Math.abs(pt[2]);
        if (az > maxAbsZ) maxAbsZ = az;
      }
    }
    const isPoint = maxU - minU < 0.012 && maxV - minV < 0.012;
    if (!isPoint) continue;
    const isChin = minY < 1.6;
    const isEar = maxAbsZ > 11.2 && minY > 4.2 && maxY < 10.6 && minX > -4.0 && maxX < 4.5;
    if (isChin || isEar) continue;
    // Точечные островки на макушке/затылке → одноцветные волосы (в оригинале — отдельный цвет)
    if (minX < 2.0) {
      for (const ti of tris) {
        const f = hFaces[ti];
        remapToHair[f.w0] = 1; remapToHair[f.w1] = 1; remapToHair[f.w2] = 1;
      }
    }
  }

  // Сглаженные нормали по 3D-позиции (winding order в .psk обратный: w0, w2, w1)
  const smoothNrm = new Map<string, [number, number, number]>();
  const triVerts = (f: PskFace): number[] => [f.w0, f.w2, f.w1];
  for (const f of faces) {
    const [a0, b0, c0] = triVerts(f).map((wi) => pskToThree(points[wedges[wi].pointIndex]));
    const abx = b0[0] - a0[0], aby = b0[1] - a0[1], abz = b0[2] - a0[2];
    const acx = c0[0] - a0[0], acy = c0[1] - a0[1], acz = c0[2] - a0[2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    for (const wi of [f.w0, f.w1, f.w2]) {
      const pk = posKey(points[wedges[wi].pointIndex]);
      const cur = smoothNrm.get(pk);
      if (cur) { cur[0] += nx; cur[1] += ny; cur[2] += nz; }
      else smoothNrm.set(pk, [nx, ny, nz]);
    }
  }
  for (const [, n] of smoothNrm) {
    const len = Math.hypot(n[0], n[1], n[2]) || 1;
    n[0] /= len; n[1] /= len; n[2] /= len;
  }

  const posArr: number[] = [];
  const nrmArr: number[] = [];
  const uvArr: number[] = [];
  const groups: { start: number; count: number; materialIndex: number }[] = [];

  const pushTri = (f: PskFace, isHair: boolean) => {
    for (const wi of triVerts(f)) {
      const wg = wedges[wi];
      const rawP = points[wg.pointIndex];
      const p3 = pskToThree(rawP);
      const n = smoothNrm.get(posKey(rawP)) ?? [0, 1, 0];
      posArr.push(p3[0], p3[1], p3[2]);
      nrmArr.push(n[0], n[1], n[2]);
      // Оригинальные UV: в .psk V отсчитывается сверху вниз → для Three.js переворачиваем
      if (isHair && remapToHair[wi]) uvArr.push(HAIR_TEXEL_UV[0], HAIR_TEXEL_UV[1]);
      else uvArr.push(wg.u, 1 - wg.v);
    }
  };
  const addGroup = (matIdx: number, fill: () => void) => {
    const start = posArr.length / 3;
    fill();
    const count = posArr.length / 3 - start;
    if (count > 0) groups.push({ start, count, materialIndex: matIdx });
  };

  addGroup(MAT_EYE, () => { for (const f of eFaces) pushTri(f, false); });
  addGroup(MAT_MOUTH, () => { for (const f of mFaces) pushTri(f, false); });
  addGroup(MAT_HAIR, () => { for (const f of hFaces) pushTri(f, true); });

  // Вариант B: закрываем верхний открытый контур среза веером по реальным граничным рёбрам
  if (variant === 'b') {
    const edgeCount = new Map<string, { a: [number, number, number]; b: [number, number, number]; count: number }>();
    const regEdge = (pA: [number, number, number], pB: [number, number, number]) => {
      const ka = posKey(pA), kb = posKey(pB);
      if (ka === kb) return;
      const keyUndir = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const cur = edgeCount.get(keyUndir);
      if (cur) cur.count++;
      else edgeCount.set(keyUndir, { a: pA, b: pB, count: 1 });
    };
    for (const f of faces) {
      const p0 = points[wedges[f.w0].pointIndex];
      const p1 = points[wedges[f.w2].pointIndex];
      const p2 = points[wedges[f.w1].pointIndex];
      regEdge(p0, p1);
      regEdge(p1, p2);
      regEdge(p2, p0);
    }
    const rimEdges: { a: [number, number, number]; b: [number, number, number] }[] = [];
    for (const e of edgeCount.values()) {
      if (e.count === 1 && e.a[1] > 12.2 && e.b[1] > 12.2) {
        const ra = Math.hypot(e.a[0], e.a[2]);
        const rb = Math.hypot(e.b[0], e.b[2]);
        if (ra < 11.4 && rb < 11.4) rimEdges.push({ a: e.a, b: e.b });
      }
    }
    if (rimEdges.length >= 3) {
      let cx = 0, cy = 0, cz = 0;
      for (const e of rimEdges) {
        const ta = pskToThree(e.a);
        cx += ta[0]; cy += ta[1]; cz += ta[2];
      }
      cx /= rimEdges.length;
      cy = cy / rimEdges.length - 0.15;
      cz /= rimEdges.length;
      addGroup(MAT_CAP, () => {
        for (const e of rimEdges) {
          const a = pskToThree(e.a);
          const b = pskToThree(e.b);
          const abx = b[0] - a[0], abz = b[2] - a[2];
          const acx = cx - a[0], acz = cz - a[2];
          const ny = abz * acx - abx * acz;
          const verts = ny >= 0 ? [a, b, [cx, cy, cz]] : [b, a, [cx, cy, cz]];
          for (const vt of verts) {
            posArr.push(vt[0], vt[1], vt[2]);
            nrmArr.push(0, 1, 0);
            uvArr.push(HAIR_TEXEL_UV[0], HAIR_TEXEL_UV[1]);
          }
        }
      });
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrmArr, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  for (const gr of groups) geo.addGroup(gr.start, gr.count, gr.materialIndex);

  geoCache.set(key, geo);
  return geo;
}

export interface BoyHeadInstance {
  group: THREE.Group;
  mesh: THREE.Mesh;
  eyeMat: THREE.MeshLambertMaterial;
  mouthMat: THREE.MeshLambertMaterial;
  setStyle: (style: BoyHairStyle, variant: BoyHeadVariant) => void;
  setColor: (colorId: HairColorId) => void;
  dispose: () => void;
}

/**
 * Создаёт подключаемый 3D-объект головы мальчика (для прикрепления к headAnchor на кости bone21).
 * Масштаб 1 = единицы PSK (ширина черепа ~20.8, подбородок на y = 0, лицо вдоль +Z).
 */
export function createBoyHeadInstance(
  initialStyle: BoyHairStyle,
  initialVariant: BoyHeadVariant,
  initialColor: HairColorId,
  eyeTex: THREE.Texture,
  mouthTex: THREE.Texture,
): BoyHeadInstance {
  const tint = new THREE.Color('#f4f0f8');
  const em = new THREE.Color('#221c28');
  const colorDef = HAIR_COLOR_MAP.get(initialColor) ?? HAIR_COLORS[0];

  const eyeMat = new THREE.MeshLambertMaterial({ name: 'e.0', map: eyeTex, color: tint, emissive: em });
  const mouthMat = new THREE.MeshLambertMaterial({ name: 'm.0', map: mouthTex, color: tint, emissive: em });
  const hairMat = new THREE.MeshLambertMaterial({ name: 'h', map: getHairTexture(initialColor), color: tint, emissive: em });
  const capMat = new THREE.MeshLambertMaterial({ name: 'h_cap', color: new THREE.Color(colorDef.hex), emissive: em, side: THREE.DoubleSide });
  const mats = [eyeMat, mouthMat, hairMat, capMat];

  const group = new THREE.Group();
  group.name = 'boy_psk_head';
  const mesh = new THREE.Mesh(getHeadGeometry(initialStyle, initialVariant), mats);
  mesh.frustumCulled = false;
  group.add(mesh);

  let curColor = initialColor;

  return {
    group,
    mesh,
    eyeMat,
    mouthMat,
    setStyle: (style, variant) => {
      mesh.geometry = getHeadGeometry(style, variant);
    },
    setColor: (colorId) => {
      curColor = colorId;
      const def = HAIR_COLOR_MAP.get(colorId) ?? HAIR_COLORS[0];
      hairMat.map = getHairTexture(colorId);
      hairMat.needsUpdate = true;
      capMat.color.set(def.hex);
    },
    dispose: () => {
      mats.forEach((m) => m.dispose());
      void curColor;
    },
  };
}
