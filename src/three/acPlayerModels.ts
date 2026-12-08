/* Аутентичный персонаж из оригинальных NW4R/BRRES-архивов Animal Crossing: City Folk (Wii).
   - Body.arc  : 22-костный скелет (MayaMtxGen3D, порядок Эйлера ZYX) + меши boy/girl (b0 + cloth)
   - Head.arc  : все 54 головы (13 boy + 13 girl × варианты A/B + hage00/01), крепятся прямо к кости `head`
   - FaceTex.arc: 16 лиц × 8 выражений глаз (e.0..e.7), 2 набора ртов × 6 (m.0..m.5), 20 текстур b0 (обувь/носки/шорты)
   - Palette.arc: 8 тонов кожи, 64 палитры волос (8 цветов Shampoodle × 8 тонов кожи), 20 палитр b0
   - Anm.brcha : 35 оригинальных CHR0-анимаций с кроссфейдом и оверлеем руки для инструментов */
import * as THREE from 'three';
import { CHR } from '../assets/chr/chrdata';
import geoUrl from '../assets/chr/geo.bin?url';
import animUrl from '../assets/chr/anims.bin?url';
import hairUrl from '../assets/chr/hair_atlas.png?url';
import eyeUrl from '../assets/chr/eye_atlas.png?url';
import mouthUrl from '../assets/chr/mouth_atlas.png?url';
import shoeUrl from '../assets/chr/shoe_atlas.png?url';
import type { BoyHairStyle, BoyHeadVariant, Gender, HairColorId, ShirtPatternId, ToolId } from '../game/types';
import type { BoyHeadInit, PlayerAnimInput, PlayerRig } from './playerModels';

type BlockMeta = { tag: string; off: number; nv: number; nt: number; sk: number };
type AnimMeta = { name: string; off: number; frames: number; loop: boolean; mask: number };
type Clip = { frames: number; loop: boolean; data: Float32Array };

type IndexAtlas = { w: number; h: number; data: Uint8Array };

interface Assets {
  blocks: Map<string, THREE.BufferGeometry>;
  anims: Map<string, Clip>;
  hairAtlas: IndexAtlas;
  eyeAtlas: IndexAtlas;
  mouthAtlas: IndexAtlas;
  shoeAtlas: IndexAtlas;
  palSkin: Uint8Array[]; // 8 × 64 (16 RGBA)
  palHair: Uint8Array[]; // 64 × 64 (8 colors × 8 tan levels)
  palB0: Uint8Array[];   // 20 × 64 (20 shoe/sock/shorts palettes)
}

export interface PlayerAppearance extends BoyHeadInit {
  face?: number; // 0..7 (мапится в 0..7 для мальчика, 8..15 для девочки)
  skin?: number; // 0..7 (уровень загара из Palette.arc)
  shoe?: number; // 0..19 (обувь/носки/шорты из FaceTex.arc 34..53 + Palette.arc 72..91)
}

export interface AcPlayerRig extends PlayerRig {
  toolAnchor: THREE.Group;
  setAppearance: (app: Partial<PlayerAppearance>) => void;
}

export const GIRL_HAIR_NAMES: Record<BoyHairStyle, string> = {
  boy00: 'Два хвостика',
  boy01: 'Каре с чёлкой',
  boy02: 'Короткая волна',
  boy03: 'Озорное каре',
  boy04: 'Хвост сзади',
  boy05: 'Две косички',
  boy06: 'Пучок-шишка',
  boy07: 'Мальчишечья',
  boy08: 'Локоны с пробором',
  boy09: 'Два пучка',
  boy10: 'Длинные прямые',
  boy11: 'Пышные кудри',
  boy_msd: 'Спросонья',
};

export const FACE_NAMES_BOY = ['Классика', 'Хитрые', 'Сонные', 'Бусинки', 'Сияющие', 'Дерзкие', 'Румяные', 'Распахнутые'];
export const FACE_NAMES_GIRL = ['Искристые', 'С ресничками', 'Румяные', 'С тенями', 'Классика', 'Выразительные', 'Сияющие', 'Бусинки'];
export const SKIN_SWATCHES = ['#ffbd94', '#ffb58c', '#f7ad84', '#e69c73', '#d68c63', '#c57b52', '#b56b42', '#a55a31'];

export const DEFAULT_BOY_SHOE = 10; // белые носки + синие кеды + тёмные шорты
export const DEFAULT_GIRL_SHOE = 9; // милые розовые туфельки с белой отделкой

const JOINTS = CHR.rig.names as unknown as string[];
const PARENTS = CHR.rig.parents as unknown as number[];
const SSC = CHR.rig.ssc as unknown as number[];
const JOINT_COUNT = JOINTS.length;
const RIGHT_ARM_INDICES = [
  JOINTS.indexOf('Rarm1'),
  JOINTS.indexOf('Rarm2'),
  JOINTS.indexOf('Rhand'),
].filter((i) => i >= 0);

/** Рост AC:CF-модели в сырых единицах ≈ 35.8 (от подошв Y=0 до макушки Y=35.8).
    35.8 × 0.041 ≈ 1.47 ед. мира — идеально совпадает с дверьми, жителями и камерой! */
const MODEL_SCALE = 0.041;
const DEG2RAD = Math.PI / 180;

const BIND_FLAT: number[][] = JOINTS.map((_, i) => [
  ...(CHR.rig.scale[i] as unknown as number[]),
  ...(CHR.rig.rot[i] as unknown as number[]),
  ...(CHR.rig.trans[i] as unknown as number[]),
]);

let assetsPromise: Promise<Assets> | null = null;
export function preloadPlayerAssets(): Promise<Assets> {
  if (!assetsPromise) assetsPromise = loadAssets();
  return assetsPromise;
}

async function fetchBinary(url: string): Promise<ArrayBuffer> {
  if (url.startsWith('data:')) {
    const comma = url.indexOf(',');
    const b64 = url.slice(comma + 1);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Failed to load binary asset (${r.status})`);
  return r.arrayBuffer();
}

function loadIndexAtlas(url: string): Promise<IndexAtlas> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      const rgba = ctx.getImageData(0, 0, w, h).data;
      const data = new Uint8Array(w * h);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.min(15, Math.round(rgba[i * 4] / 17));
      }
      resolve({ w, h, data });
    };
    img.onerror = () => reject(new Error(`Failed to load texture atlas: ${url.slice(0, 48)}`));
    img.src = url;
  });
}

function parseHexPalette(hex: string): Uint8Array {
  const out = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function decodeAnims(buf: ArrayBuffer): Map<string, Clip> {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  const map = new Map<string, Clip>();
  const nch = JOINT_COUNT * 9;
  const fbytes = (nch + 3) >> 2;

  for (const meta of CHR.anims as unknown as AnimMeta[]) {
    const frames = dv.getUint16(meta.off, true);
    const loop = u8[meta.off + 2] !== 0;
    let cur = meta.off + 4 + fbytes;
    while (cur & 3) cur++;
    const data = new Float32Array(nch * frames);

    for (let j = 0; j < JOINT_COUNT; j++) {
      const bv = BIND_FLAT[j];
      for (let c = 0; c < 9; c++) {
        const gch = j * 9 + c;
        const mode = (u8[meta.off + 4 + (gch >> 2)] >> ((gch & 3) * 2)) & 3;
        const dst = gch * frames;
        if (mode === 0) {
          data.fill(bv[c], dst, dst + frames);
        } else if (mode === 1) {
          data.fill(dv.getFloat32(cur, true), dst, dst + frames);
          cur += 4;
        } else {
          for (let f = 0; f < frames; f++) {
            data[dst + f] = dv.getFloat32(cur, true);
            cur += 4;
          }
        }
      }
    }
    map.set(meta.name, { frames, loop, data });
  }
  return map;
}

async function loadAssets(): Promise<Assets> {
  const [geo, animBuf, hairAtlas, eyeAtlas, mouthAtlas, shoeAtlas] = await Promise.all([
    fetchBinary(geoUrl),
    fetchBinary(animUrl),
    loadIndexAtlas(hairUrl),
    loadIndexAtlas(eyeUrl),
    loadIndexAtlas(mouthUrl),
    loadIndexAtlas(shoeUrl),
  ]);

  const blocks = new Map<string, THREE.BufferGeometry>();
  for (const b of CHR.blocks as unknown as BlockMeta[]) {
    const nv = b.nv;
    const nt = b.nt;
    const p0 = b.off + 12;
    const pos = new Float32Array(geo.slice(p0, p0 + nv * 12));
    const nrm = new Float32Array(geo.slice(p0 + nv * 12, p0 + nv * 24));
    const uv = new Float32Array(geo.slice(p0 + nv * 24, p0 + nv * 32));
    let cur = p0 + nv * 32;

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));

    if (b.sk) {
      const jn = new Uint16Array(geo.slice(cur, cur + nv * 2));
      cur += nv * 2;
      const skinIndex = new Uint16Array(nv * 4);
      const skinWeight = new Float32Array(nv * 4);
      for (let i = 0; i < nv; i++) {
        skinIndex[i * 4] = jn[i] < JOINT_COUNT ? jn[i] : 0;
        // Обязательно weight = 1.0! Без этого WebGL подставляет (0,0,0,1) и всё замирает в root!
        skinWeight[i * 4] = 1.0;
      }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
    }

    const idx = new Uint16Array(geo.slice(cur, cur + nt * 6));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    blocks.set(b.tag, g);
  }

  return {
    blocks,
    anims: decodeAnims(animBuf),
    hairAtlas,
    eyeAtlas,
    mouthAtlas,
    shoeAtlas,
    palSkin: (CHR.palSkin as unknown as string[]).map(parseHexPalette),
    palHair: (CHR.palHair as unknown as string[]).map(parseHexPalette),
    palB0: (CHR.palB0 as unknown as string[]).map(parseHexPalette),
  };
}

/* --------------------- Палитровая декодировка текстур (NW4R C4, flipY = false) --------------------- */

function makeDataTex(
  rgba: Uint8Array,
  w: number,
  h: number,
  wrapS: THREE.Wrapping,
  wrapT: THREE.Wrapping,
  srgb = true,
): THREE.DataTexture {
  const t = new THREE.DataTexture(rgba, w, h, THREE.RGBAFormat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  // В NW4R v=0 находится вверху текстуры (y=0) -> flipY ОБЯЗАТЕЛЬНО false!
  t.flipY = false;
  t.wrapS = wrapS;
  t.wrapT = wrapT;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/** Строит 16-цветную палитру волос (индексы 0..4 — волосы, 5..10 — антиалиасинг к коже, 11 — кожа, 12..13 — тень кожи) */
function makeCustomHairPalette(
  hairHex: [number, number, number],
  darkHex: [number, number, number],
  skinPal: Uint8Array,
): Uint8Array {
  const out = new Uint8Array(64);
  const sr = skinPal[12 * 4], sg = skinPal[12 * 4 + 1], sb = skinPal[12 * 4 + 2];
  const [hr, hg, hb] = hairHex;
  const [dr, dg, db] = darkHex;
  const set = (i: number, r: number, g: number, b: number) => {
    out[i * 4] = Math.round(r);
    out[i * 4 + 1] = Math.round(g);
    out[i * 4 + 2] = Math.round(b);
    out[i * 4 + 3] = 255;
  };
  set(0, dr, dg, db);
  set(1, dr + (hr - dr) * 0.28, dg + (hg - dg) * 0.28, db + (hb - db) * 0.28);
  set(2, dr + (hr - dr) * 0.56, dg + (hg - dg) * 0.56, db + (hb - db) * 0.56);
  set(3, dr + (hr - dr) * 0.78, dg + (hg - dg) * 0.78, db + (hb - db) * 0.78);
  set(4, hr, hg, hb);
  // Плавный переход чёлки в кожу (6 шагов, как в оригинальном Palette.arc!)
  for (let i = 5; i <= 10; i++) {
    const k = (i - 4) / 7;
    set(i, hr + (sr - hr) * k, hg + (sg - hg) * k, hb + (sb - hb) * k);
  }
  set(11, sr, sg, sb);
  // Мягкая тень под волосами / у уха
  set(12, sr * 0.76 + dr * 0.24, sg * 0.76 + dg * 0.24, sb * 0.76 + db * 0.24);
  set(13, sr * 0.45 + dr * 0.55, sg * 0.45 + dg * 0.55, sb * 0.45 + db * 0.55);
  set(14, 0, 0, 0);
  set(15, 0, 0, 0);
  return out;
}

/** Прямой маппинг на 8 официальных Shampoodle-палитр Palette.arc[8..71] (× 8 тонов кожи!) + чёрный/русый */
function getHairPalette(assets: Assets, color: HairColorId, tan: number): Uint8Array {
  const skin = assets.palSkin[tan];
  switch (color) {
    case 'brown': return assets.palHair[0 * 8 + tan];      // c0: классический каштан (#554433)
    case 'lightbrown': return makeCustomHairPalette([168, 114, 62], [116, 72, 34], skin); // тёплый русый
    case 'black': return makeCustomHairPalette([48, 43, 56], [26, 23, 32], skin);         // мягкий чёрный
    case 'ginger': return assets.palHair[2 * 8 + tan];     // c2: рыжий (#cc5511)
    case 'blue': return assets.palHair[3 * 8 + tan];       // c3: фирменный бирюзово-синий City Folk (#55bbbb)
    case 'blonde': return assets.palHair[4 * 8 + tan];     // c4: блонд (#eedd77)
    case 'green': return assets.palHair[5 * 8 + tan];      // c5: зелёный (#88cc55)
    case 'pink': return assets.palHair[6 * 8 + tan];       // c6: розовый (#ee7788)
    case 'white': return assets.palHair[7 * 8 + tan];      // c7: серебристо-белый (#ddddcc)
    default: return assets.palHair[0 * 8 + tan];
  }
}

function decodeTile(
  atlas: IndexAtlas,
  sx: number,
  sy: number,
  w: number,
  h: number,
  pal: Uint8Array,
  transparentFill?: [number, number, number],
  forceOpaque = false,
): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const srcRow = (sy + y) * atlas.w + sx;
    const dstRow = y * w * 4;
    for (let x = 0; x < w; x++) {
      const idx = atlas.data[srcRow + x] * 4;
      const o = dstRow + x * 4;
      const a = pal[idx + 3];
      if (transparentFill && a === 0) {
        out[o] = transparentFill[0];
        out[o + 1] = transparentFill[1];
        out[o + 2] = transparentFill[2];
        out[o + 3] = 255;
      } else {
        out[o] = pal[idx];
        out[o + 1] = pal[idx + 1];
        out[o + 2] = pal[idx + 2];
        out[o + 3] = forceOpaque ? 255 : a;
      }
    }
  }
  return out;
}

/** Текстура волос + маска блика (specularMap): блестят ТОЛЬКО волосы (индексы 0..4), кожа матовая и бесшовная! */
function buildHairTextures(assets: Assets, headIdx: number, color: HairColorId, tan: number) {
  const sx = (headIdx % 9) * 64;
  const sy = Math.floor(headIdx / 9) * 64;
  const pal = getHairPalette(assets, color, tan);
  const rgba = decodeTile(assets.hairAtlas, sx, sy, 64, 64, pal, undefined, true);
  const spec = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) {
    const srcRow = (sy + y) * assets.hairAtlas.w + sx;
    const dstRow = y * 64 * 4;
    for (let x = 0; x < 64; x++) {
      const ci = assets.hairAtlas.data[srcRow + x];
      const v = ci <= 4 ? 210 : ci === 5 ? 90 : 0;
      const o = dstRow + x * 4;
      spec[o] = spec[o + 1] = spec[o + 2] = v;
      spec[o + 3] = 255;
    }
  }
  const wrap = headIdx === 26 || headIdx === 53 ? THREE.MirroredRepeatWrapping : THREE.ClampToEdgeWrapping;
  return {
    map: makeDataTex(rgba, 64, 64, wrap, wrap, true),
    spec: makeDataTex(spec, 64, 64, wrap, wrap, false),
  };
}

function buildBodyB0Texture(assets: Assets, shoeIdx: number, tan: number): THREE.DataTexture {
  const si = ((shoeIdx % 20) + 20) % 20;
  const sx = (si % 10) * 32;
  const sy = Math.floor(si / 10) * 32;
  const skin = assets.palSkin[tan];
  const skinFill: [number, number, number] = [skin[12 * 4], skin[12 * 4 + 1], skin[12 * 4 + 2]];
  const rgba = decodeTile(assets.shoeAtlas, sx, sy, 32, 32, assets.palB0[si], skinFill, false);
  // В Body.arc материал b0 использует WrapMode.MIRROR по обеим осям!
  return makeDataTex(rgba, 32, 32, THREE.MirroredRepeatWrapping, THREE.MirroredRepeatWrapping, true);
}

/* --------------------- 4-панельные Pro-Design наряды Animal Crossing: City Folk --------------------- */
// Точная UV-схема cloth из Body.arc (flipY = false):
//   y =   0..127 (v 0.00..0.25) : перед (y=0 воротник, y=127 низ рубашки/платья)
//   y = 128..255 (v 0.25..0.50) : спина (y=128 воротник, y=255 низ)
//   y = 256..383 (v 0.50..0.75) : правый рукав (y=256 плечо, y=383 манжета)
//   y = 384..511 (v 0.75..1.00) : левый рукав (y=384 плечо, y=511 манжета)
function buildClothTexture(gender: Gender, pattern: ShirtPatternId): THREE.CanvasTexture {
  const W = 128, P = 128;
  const c = document.createElement('canvas');
  c.width = W; c.height = P * 4;
  const ctx = c.getContext('2d')!;
  const isGirl = gender === 'girl';

  const drawStar = (cx: number, cy: number, rOut: number, rIn: number, fill: string, stroke?: string) => {
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      const r = k % 2 === 0 ? rOut : rIn;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  };

  const drawLeaf = (cx: number, cy: number, s: number, fill: string) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.45);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.ellipse(0, 0, s * 1.15, s * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f5f0dc';
    ctx.beginPath();
    ctx.arc(s * 0.45, -s * 0.35, s * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const paintPanel = (panelIdx: number) => {
    const y0 = panelIdx * P;
    const isSleeve = panelIdx >= 2;
    const isFront = panelIdx === 0;

    if (pattern === 'default') {
      if (isGirl) {
        // Культовое розово-кремовое полосатое платье AC:CF с белым воротничком и пояском
        ctx.fillStyle = '#f482a8';
        ctx.fillRect(0, y0, W, P);
        ctx.fillStyle = '#ffd6e6';
        for (let y = 16; y < P; y += 22) ctx.fillRect(0, y0 + y, W, 9);
        if (!isSleeve) {
          // Белый воротничок
          ctx.fillStyle = '#fff9f2';
          ctx.fillRect(0, y0, W, 16);
          ctx.fillStyle = '#e05c88';
          ctx.fillRect(0, y0 + 16, W, 3);
          // Поясок на талии + милая пряжка спереди
          ctx.fillStyle = '#e84c82';
          ctx.fillRect(0, y0 + 68, W, 11);
          if (isFront) {
            ctx.fillStyle = '#fff5b0';
            ctx.beginPath(); ctx.roundRect(54, y0 + 66, 20, 15, 4); ctx.fill();
            drawStar(64, y0 + 42, 14, 6.5, '#fff7cc', '#d8507c');
          }
          // Кружевной подол
          ctx.fillStyle = '#fff9f2';
          ctx.fillRect(0, y0 + P - 14, W, 14);
        } else {
          ctx.fillStyle = '#fff9f2';
          ctx.fillRect(0, y0 + P - 16, W, 16);
        }
      } else {
        // Фирменная футболка «#1 / классика» в духе City Folk: ярко-красная с кремовыми полосами и белым воротом
        ctx.fillStyle = '#d9413b';
        ctx.fillRect(0, y0, W, P);
        ctx.fillStyle = '#f7e9c4';
        ctx.fillRect(0, y0 + 36, W, 12);
        ctx.fillRect(0, y0 + 82, W, 10);
        if (!isSleeve) {
          ctx.fillStyle = '#fff6e0';
          ctx.fillRect(0, y0, W, 14);
          ctx.fillStyle = '#9e2824';
          ctx.fillRect(0, y0 + 14, W, 3);
          if (isFront) {
            // Классический яркий кружок со звёздочкой (в духе Villager AC:CF!)
            ctx.fillStyle = '#ffd94a';
            ctx.beginPath(); ctx.arc(64, y0 + 64, 21, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#9e2824'; ctx.lineWidth = 3; ctx.stroke();
            ctx.fillStyle = '#d9413b';
            ctx.font = '900 28px Nunito, Arial, sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText('1', 64, y0 + 65);
          }
          ctx.fillStyle = '#b22e29';
          ctx.fillRect(0, y0 + P - 11, W, 11);
        } else {
          ctx.fillStyle = '#fff6e0';
          ctx.fillRect(0, y0 + P - 16, W, 16);
        }
      }
    } else if (pattern === 'nook') {
      // Фирменная рабочая рубашка/фартук Тома Нука с зелёными листочками
      ctx.fillStyle = '#f5f0dc';
      ctx.fillRect(0, y0, W, P);
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          drawLeaf(16 + col * 32 + (row % 2 ? 16 : 0), y0 + 20 + row * 28, 9, '#4ea649');
        }
      }
      if (!isSleeve) {
        ctx.fillStyle = '#3b8c38';
        ctx.fillRect(0, y0, W, 15);
        ctx.fillRect(0, y0 + P - 12, W, 12);
        if (isFront) {
          ctx.fillStyle = '#479c43';
          ctx.fillRect(28, y0 + 64, 72, 52);
          ctx.strokeStyle = '#2d6e2a'; ctx.lineWidth = 3;
          ctx.strokeRect(28, y0 + 64, 72, 52);
          drawLeaf(64, y0 + 88, 12, '#d8ff9e');
        }
      } else {
        ctx.fillStyle = '#3b8c38';
        ctx.fillRect(0, y0 + P - 14, W, 14);
      }
    } else if (pattern === 'star') {
      // Легендарная Big Star Tee (синяя со звёздами)
      ctx.fillStyle = '#3468bf';
      ctx.fillRect(0, y0, W, P);
      ctx.fillStyle = '#285299';
      for (let x = 0; x < W; x += 32) ctx.fillRect(x, y0, 16, P);
      if (!isSleeve) {
        ctx.fillStyle = '#ffe466';
        ctx.fillRect(0, y0, W, 14);
        ctx.fillRect(0, y0 + P - 10, W, 10);
        if (isFront) {
          drawStar(64, y0 + 64, 28, 13, '#ffe45e', '#c99312');
        } else {
          drawStar(64, y0 + 62, 18, 8, '#ffe45e');
        }
        drawStar(22, y0 + 34, 7, 3.5, '#fff4b0');
        drawStar(106, y0 + 96, 7, 3.5, '#fff4b0');
      } else {
        drawStar(32, y0 + 64, 11, 5, '#ffe45e');
        drawStar(96, y0 + 64, 11, 5, '#ffe45e');
        ctx.fillStyle = '#ffe466';
        ctx.fillRect(0, y0 + P - 14, W, 14);
      }
    } else {
      // Уютная красно-кремовая клетка (Red Gingham / Plaid)
      ctx.fillStyle = '#f8f2e2';
      ctx.fillRect(0, y0, W, P);
      const cell = 16;
      for (let y = 0; y < P; y += cell) {
        for (let x = 0; x < W; x += cell) {
          const rx = (x / cell) & 1;
          const ry = (y / cell) & 1;
          if (rx === 0 && ry === 0) {
            ctx.fillStyle = '#d13a3a';
            ctx.fillRect(x, y0 + y, cell, cell);
          } else if (rx !== ry) {
            ctx.fillStyle = 'rgba(209,58,58,0.42)';
            ctx.fillRect(x, y0 + y, cell, cell);
          }
        }
      }
      if (!isSleeve) {
        ctx.fillStyle = '#fff9ee';
        ctx.fillRect(0, y0, W, 13);
        ctx.fillStyle = '#9c2222';
        ctx.fillRect(0, y0 + P - 10, W, 10);
        if (isFront && isGirl) {
          ctx.fillStyle = '#fff9ee';
          ctx.fillRect(0, y0 + 70, W, 8);
        }
      } else {
        ctx.fillStyle = '#fff9ee';
        ctx.fillRect(0, y0 + P - 13, W, 13);
      }
    }
  };

  for (let p = 0; p < 4; p++) paintPanel(p);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  // У девочки u-координаты рукавов идут до 2.06 -> RepeatWrapping по горизонтали!
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function makeShadow(): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(18,16,32,0.40)');
  g.addColorStop(0.65, 'rgba(18,16,32,0.16)');
  g.addColorStop(1, 'rgba(18,16,32,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.74), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.018;
  return mesh;
}

function resolveHeadIndex(gender: Gender, style: BoyHairStyle, variant: BoyHeadVariant): number {
  const bOff = variant === 'b' ? 27 : 0;
  const gOff = gender === 'girl' ? 13 : 0;
  if (style === 'boy_msd') return gOff + 12 + bOff;
  const num = Math.max(0, Math.min(11, parseInt(style.replace(/\D/g, ''), 10) || 0));
  return gOff + num + bOff;
}

/* --------------------- Внутреннее состояние аниматора --------------------- */
interface AnimRuntime {
  assets: Assets;
  bones: THREE.Bone[];
  eyeFrames: THREE.DataTexture[];   // 8 выражений: 0 open, 1 half, 2 closed, 3 sad, 4 angry, 5 happy, 6 shock, 7 wince
  mouthFrames: THREE.DataTexture[]; // 6 выражений: 0 smile, 1 half, 2 wide, 3 flat, 4 smallO, 5 wideO
  eyeMat: THREE.MeshPhongMaterial;
  mouthMat: THREE.MeshPhongMaterial;
  lastT: number;
  lastClip: string;
  initialized: boolean;
  curPos: THREE.Vector3[];
  curQuat: THREE.Quaternion[];
  curScl: THREE.Vector3[];
}

export async function createPlayerRig(gender: Gender, init: PlayerAppearance): Promise<AcPlayerRig> {
  const assets = await preloadPlayerAssets();

  const group = new THREE.Group();
  group.name = `ACCF_Player_${gender}`;

  const modelRoot = new THREE.Group();
  modelRoot.name = 'ACCF_ModelRoot';
  modelRoot.scale.setScalar(MODEL_SCALE);
  // В bind-pose подошвы ботинок лежат точно на Y = 0.00! Никаких костыльных смещений!
  modelRoot.position.set(0, 0, 0);
  group.add(modelRoot);

  // --- Сборка 22-костного скелета (порядок Эйлера строго 'ZYX' = NW4R Rz * Ry * Rx!)
  const bones: THREE.Bone[] = [];
  const boneMap: Record<string, THREE.Bone> = {};
  const baseQuat: Record<string, THREE.Quaternion> = {};

  for (let i = 0; i < JOINT_COUNT; i++) {
    const b = new THREE.Bone();
    b.name = JOINTS[i];
    b.rotation.order = 'ZYX';
    const tr = CHR.rig.trans[i] as unknown as number[];
    const rt = CHR.rig.rot[i] as unknown as number[];
    const sc = CHR.rig.scale[i] as unknown as number[];
    b.position.set(tr[0], tr[1], tr[2]);
    b.rotation.set(rt[0] * DEG2RAD, rt[1] * DEG2RAD, rt[2] * DEG2RAD, 'ZYX');
    b.scale.set(sc[0], sc[1], sc[2]);
    bones.push(b);
    boneMap[b.name] = b;
    baseQuat[b.name] = b.quaternion.clone();
    const p = PARENTS[i];
    if (p >= 0) bones[p].add(b);
    else modelRoot.add(b);
  }
  modelRoot.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  // --- Текущие параметры внешности
  const state = {
    style: init.style,
    variant: init.variant,
    color: init.color,
    face: Math.max(0, Math.min(7, init.face ?? (gender === 'girl' ? 1 : 0))),
    skin: Math.max(0, Math.min(7, init.skin ?? 0)),
    shoe: Math.max(0, Math.min(19, init.shoe ?? (gender === 'girl' ? DEFAULT_GIRL_SHOE : DEFAULT_BOY_SHOE))),
  };

  // --- Материалы с единым диффузным шейдером (нулевой шов между лицом, лбом, ушами и шеей!)
  const commonDiff = {
    color: new THREE.Color('#f7f4fb'),
    emissive: new THREE.Color('#241e2c'),
    shininess: 22,
    specular: new THREE.Color('#000000'),
  };

  let b0Tex = buildBodyB0Texture(assets, state.shoe, state.skin);
  const b0Mat = new THREE.MeshPhongMaterial({ ...commonDiff, map: b0Tex, side: THREE.FrontSide });

  const patternTex: Record<ShirtPatternId, THREE.CanvasTexture> = {
    default: buildClothTexture(gender, 'default'),
    nook: buildClothTexture(gender, 'nook'),
    star: buildClothTexture(gender, 'star'),
    check: buildClothTexture(gender, 'check'),
  };
  const clothMat = new THREE.MeshPhongMaterial({
    ...commonDiff,
    map: patternTex.default,
    side: gender === 'girl' ? THREE.DoubleSide : THREE.FrontSide,
  });

  // --- SkinnedMesh тела (вершины в model world bind-space, skinWeight = (1,0,0,0), CCW обход)
  const b0Geo = assets.blocks.get(`body_${gender}_b0`);
  const clothGeo = assets.blocks.get(`body_${gender}_cloth`);
  if (b0Geo) {
    const m = new THREE.SkinnedMesh(b0Geo, b0Mat);
    m.name = `body_${gender}_b0`;
    m.frustumCulled = false;
    modelRoot.add(m);
    m.bind(skeleton);
  }
  if (clothGeo) {
    const m = new THREE.SkinnedMesh(clothGeo, clothMat);
    m.name = `body_${gender}_cloth`;
    m.frustumCulled = false;
    modelRoot.add(m);
    m.bind(skeleton);
  }

  // --- Голова крепится НАПРЯМУЮ к кости `head`!
  // Кость `head` уже повёрнута на +90° по Z (от `base`), поэтому локальный +X головы идёт точно ВВЕРХ (+Y мира),
  // локальный -Y -> +X (левая сторона персонажа), локальный +Z -> +Z (лицо вперёд)!
  const headMount = new THREE.Group();
  headMount.name = 'ACCF_HeadMount';
  boneMap.head.add(headMount);

  const hatAnchor = new THREE.Group();
  hatAnchor.name = 'ACCF_HatAnchor';
  hatAnchor.position.set(16.8, 0, 0);
  hatAnchor.rotation.z = -Math.PI / 2;
  boneMap.head.add(hatAnchor);

  // Якорь в правой руке для 3D-инструментов (лопата, удочка, сачок, топор, зонтик)
  const toolAnchor = new THREE.Group();
  toolAnchor.name = 'ACCF_ToolAnchor';
  boneMap.Rhand.add(toolAnchor);

  const eyeMat = new THREE.MeshPhongMaterial({ ...commonDiff, side: THREE.FrontSide });
  const mouthMat = new THREE.MeshPhongMaterial({ ...commonDiff, side: THREE.FrontSide });
  const hairMat = new THREE.MeshPhongMaterial({
    color: new THREE.Color('#f7f4fb'),
    emissive: new THREE.Color('#241e2c'),
    shininess: 20,
    specular: new THREE.Color('#3b3632'), // мягкий фирменный блик City Folk (только на волосах через specularMap!)
    side: THREE.FrontSide,
  });

  const disposableHeadTex: THREE.Texture[] = [];
  let eyeFrames: THREE.DataTexture[] = [];
  let mouthFrames: THREE.DataTexture[] = [];
  let lastHeadGeoIdx = -1;
  let lastFaceKey = '';
  let lastHairKey = '';
  let lastB0Key = '';

  const animRt: AnimRuntime = {
    assets,
    bones,
    eyeFrames: [],
    mouthFrames: [],
    eyeMat,
    mouthMat,
    lastT: -1,
    lastClip: '',
    initialized: false,
    curPos: bones.map((b) => b.position.clone()),
    curQuat: bones.map((b) => b.quaternion.clone()),
    curScl: bones.map((b) => b.scale.clone()),
  };

  let rigRef!: AcPlayerRig;

  function rebuildAppearance() {
    const hIdx = resolveHeadIndex(gender, state.style, state.variant);
    const faceRow = (gender === 'girl' ? 8 : 0) + state.face;
    const mouthRow = gender === 'girl' ? 1 : 0;

    // 1. Геометрия головы (при смене причёски / варианта A-B)
    if (hIdx !== lastHeadGeoIdx) {
      lastHeadGeoIdx = hIdx;
      while (headMount.children.length) headMount.remove(headMount.children[0]);
      for (const part of ['h', 'e', 'm'] as const) {
        const g = assets.blocks.get(`head${hIdx}_${part}`);
        if (!g) continue;
        const mat = part === 'h' ? hairMat : part === 'm' ? mouthMat : eyeMat;
        const mesh = new THREE.Mesh(g, mat);
        mesh.name = `head${hIdx}_${part}`;
        mesh.frustumCulled = false;
        headMount.add(mesh);
      }
    }

    // 2. Текстура волос + маска блика (при смене головы, цвета или тона кожи)
    const hairKey = `${hIdx}:${state.color}:${state.skin}`;
    if (hairKey !== lastHairKey) {
      lastHairKey = hairKey;
      hairMat.map?.dispose();
      hairMat.specularMap?.dispose();
      const ht = buildHairTextures(assets, hIdx, state.color, state.skin);
      hairMat.map = ht.map;
      hairMat.specularMap = ht.spec;
      hairMat.needsUpdate = true;
    }

    // 3. Глаза (8 выражений) и рот (6 выражений)
    const faceKey = `${faceRow}:${mouthRow}:${state.skin}`;
    if (faceKey !== lastFaceKey) {
      lastFaceKey = faceKey;
      for (const t of disposableHeadTex) t.dispose();
      disposableHeadTex.length = 0;
      const skinPal = assets.palSkin[state.skin];
      eyeFrames = [];
      for (let fr = 0; fr < 8; fr++) {
        const rgba = decodeTile(assets.eyeAtlas, fr * 64, faceRow * 32, 64, 32, skinPal, undefined, true);
        const t = makeDataTex(rgba, 64, 32, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping, true);
        eyeFrames.push(t);
        disposableHeadTex.push(t);
      }
      mouthFrames = [];
      for (let fr = 0; fr < 6; fr++) {
        const rgba = decodeTile(assets.mouthAtlas, fr * 64, mouthRow * 32, 64, 32, skinPal, undefined, true);
        const t = makeDataTex(rgba, 64, 32, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping, true);
        mouthFrames.push(t);
        disposableHeadTex.push(t);
      }
      animRt.eyeFrames = eyeFrames;
      animRt.mouthFrames = mouthFrames;
      eyeMat.map = eyeFrames[0];
      eyeMat.needsUpdate = true;
      mouthMat.map = mouthFrames[0];
      mouthMat.needsUpdate = true;
      if (rigRef) {
        rigRef.eyes = { open: eyeFrames[0], half: eyeFrames[1], closed: eyeFrames[2], happy: eyeFrames[5] };
        rigRef.mouths = { normal: mouthFrames[0], open: mouthFrames[2] };
      }
    }

    // 4. Текстура тела b0 (обувь/носки/шорты + заливка рук/шеи/ног текущим тоном кожи!)
    const b0Key = `${state.shoe}:${state.skin}`;
    if (b0Key !== lastB0Key) {
      lastB0Key = b0Key;
      b0Tex.dispose();
      b0Tex = buildBodyB0Texture(assets, state.shoe, state.skin);
      b0Mat.map = b0Tex;
      b0Mat.needsUpdate = true;
    }
  }

  const shadow = makeShadow();
  group.add(shadow);

  rebuildAppearance();

  // Сразу ставим кадр 0 `nml_wait1`, чтобы персонаж не мелькал в T-позе до первого useFrame!
  const idleClip = assets.anims.get('nml_wait1');
  if (idleClip) {
    sampleClipToBones(idleClip, 0, bones, animRt.curPos, animRt.curQuat, animRt.curScl, 1, null);
    applyBoneTransforms(bones, animRt.curPos, animRt.curQuat, animRt.curScl);
    modelRoot.updateMatrixWorld(true);
    animRt.initialized = true;
  }

  rigRef = {
    group,
    modelRoot,
    bones: boneMap,
    baseQuat,
    legRest: new THREE.Quaternion(),
    armRest: { a: new THREE.Quaternion(), b: new THREE.Quaternion() },
    armSide: { a: 1, b: -1 },
    flexAxis: new THREE.Vector3(0, 1, 0),
    abdAxis: new THREE.Vector3(0, 0, 1),
    eyeMat: null,
    mouthMat: null,
    clothesMats: [],
    shadow,
    eyes: { open: eyeFrames[0], half: eyeFrames[1], closed: eyeFrames[2], happy: eyeFrames[5] },
    mouths: { normal: mouthFrames[0], open: mouthFrames[2] },
    boyHead: null,
    hatAnchor,
    toolAnchor,
    setBoyHead(style: BoyHairStyle, variant: BoyHeadVariant, color: HairColorId) {
      state.style = style;
      state.variant = variant;
      state.color = color;
      rebuildAppearance();
    },
    setAppearance(app: Partial<PlayerAppearance>) {
      if (app.style !== undefined) state.style = app.style;
      if (app.variant !== undefined) state.variant = app.variant;
      if (app.color !== undefined) state.color = app.color;
      if (app.face !== undefined) state.face = Math.max(0, Math.min(7, app.face | 0));
      if (app.skin !== undefined) state.skin = Math.max(0, Math.min(7, app.skin | 0));
      if (app.shoe !== undefined) state.shoe = Math.max(0, Math.min(19, app.shoe | 0));
      rebuildAppearance();
    },
    setPattern(p: ShirtPatternId) {
      clothMat.map = patternTex[p] ?? patternTex.default;
      clothMat.needsUpdate = true;
    },
    dispose() {
      b0Tex.dispose();
      Object.values(patternTex).forEach((t) => t.dispose());
      for (const t of disposableHeadTex) t.dispose();
      hairMat.map?.dispose();
      hairMat.specularMap?.dispose();
      b0Mat.dispose();
      clothMat.dispose();
      eyeMat.dispose();
      mouthMat.dispose();
      hairMat.dispose();
      shadow.geometry.dispose();
      const sm = shadow.material as THREE.MeshBasicMaterial;
      sm.map?.dispose();
      sm.dispose();
      skeleton.dispose();
    },
  };

  (rigRef as unknown as { __rt: AnimRuntime }).__rt = animRt;
  return rigRef;
}

/* --------------------- Интерполяция и сэмплинг CHR0 --------------------- */

const _tmpEuler = new THREE.Euler(0, 0, 0, 'ZYX');
const _tmpQuat = new THREE.Quaternion();
const _tmpPos = new THREE.Vector3();
const _tmpScl = new THREE.Vector3();

function lerpDeg(a: number, b: number, t: number): number {
  let d = b - a;
  d = (((d + 180) % 360) + 360) % 360 - 180;
  return a + d * t;
}

function sampleClipToBones(
  clip: Clip,
  normU: number,
  bones: THREE.Bone[],
  curPos: THREE.Vector3[],
  curQuat: THREE.Quaternion[],
  curScl: THREE.Vector3[],
  blend: number,
  onlyIndices: number[] | null,
) {
  const n = clip.frames;
  let ff: number;
  if (n <= 1) {
    ff = 0;
  } else if (clip.loop) {
    ff = (((normU % 1) + 1) % 1) * n;
  } else {
    ff = Math.max(0, Math.min(1, normU)) * (n - 1);
  }
  const f0 = Math.floor(ff) % n;
  const f1 = clip.loop ? (f0 + 1) % n : Math.min(n - 1, f0 + 1);
  const fFrac = n <= 1 ? 0 : ff - Math.floor(ff);
  const data = clip.data;

  const listLen = onlyIndices ? onlyIndices.length : bones.length;
  for (let idx = 0; idx < listLen; idx++) {
    const j = onlyIndices ? onlyIndices[idx] : idx;
    const base = j * 9 * n;
    const sampleLin = (c: number) => {
      const o = base + c * n;
      return data[o + f0] + (data[o + f1] - data[o + f0]) * fFrac;
    };
    const sampleRot = (c: number) => {
      const o = base + c * n;
      return lerpDeg(data[o + f0], data[o + f1], fFrac) * DEG2RAD;
    };

    _tmpScl.set(sampleLin(0), sampleLin(1), sampleLin(2));
    _tmpEuler.set(sampleRot(3), sampleRot(4), sampleRot(5), 'ZYX');
    _tmpQuat.setFromEuler(_tmpEuler);
    _tmpPos.set(sampleLin(6), sampleLin(7), sampleLin(8));

    if (blend >= 0.999) {
      curPos[j].copy(_tmpPos);
      curQuat[j].copy(_tmpQuat);
      curScl[j].copy(_tmpScl);
    } else {
      curPos[j].lerp(_tmpPos, blend);
      curQuat[j].slerp(_tmpQuat, blend);
      curScl[j].lerp(_tmpScl, blend);
    }
  }
}

/** Переносит позу в кости с поддержкой Maya Segment Scale Compensate (ssc) */
function applyBoneTransforms(bones: THREE.Bone[], curPos?: THREE.Vector3[], curQuat?: THREE.Quaternion[], curScl?: THREE.Vector3[]) {
  for (let j = 0; j < JOINT_COUNT; j++) {
    const b = bones[j];
    if (curPos && curQuat && curScl) {
      b.position.copy(curPos[j]);
      b.quaternion.copy(curQuat[j]);
      b.scale.copy(curScl[j]);
      const p = PARENTS[j];
      if (SSC[j] && p >= 0) {
        const ps = curScl[p];
        if (Math.abs(ps.x - 1) > 1e-3 || Math.abs(ps.y - 1) > 1e-3 || Math.abs(ps.z - 1) > 1e-3) {
          b.scale.set(
            curScl[j].x / (ps.x || 1),
            curScl[j].y / (ps.y || 1),
            curScl[j].z / (ps.z || 1),
          );
        }
      }
    }
  }
}

const TOOL_OVERLAY: Record<ToolId, string> = {
  umbrella: 'umb_wait1',
  shovel: 'scoop_wait1',
  net: 'net_wait1',
  axe: 'axe_wait1',
  rod: 'pole_wait1',
  watering_can: 'scoop_wait1', // лейку держат как лопату (оригинального jyoro-клипа для игрока в Anm.brcha нет)
};

interface ClipPick {
  name: string;
  u: number;
  allowToolOverlay: boolean;
  eyeOverride?: number;
  mouthOverride?: number;
}

function chooseClip(s: PlayerAnimInput): ClipPick {
  const a = s.action;
  if (a) {
    const u = Math.max(0, Math.min(1, (s.t - a.start) / Math.max(0.01, a.duration)));
    if (a.type === 'eat') {
      return {
        name: 'transF_eat1', u, allowToolOverlay: false,
        eyeOverride: u > 0.72 ? 5 : undefined,
        mouthOverride: s.mouthOpen ? 2 : 0,
      };
    }
    if (a.type === 'dig') return { name: 'scoop_dig1', u, allowToolOverlay: false };
    if (a.type === 'bury') return { name: 'scoop_bury1', u, allowToolOverlay: false };
    if (a.type === 'shake') return { name: 'tree_shake1', u, allowToolOverlay: false };
    if (a.type === 'pickup') return { name: 'pickup_get1', u, allowToolOverlay: false };
    if (a.type === 'pull') return { name: 'pickup_weeds1', u, allowToolOverlay: false };
    if (a.type === 'unwrap') return { name: 'mail_pass1', u, allowToolOverlay: false, eyeOverride: u > 0.65 ? 5 : undefined };
    if (a.type === 'swing') {
      return { name: s.holdingTool === 'axe' ? 'axe_swing1' : 'net_swing1', u, allowToolOverlay: false };
    }
  }

  if (s.fishingState === 'casting') return { name: 'pole_swing1', u: (s.t * 1.1) % 1, allowToolOverlay: false };
  if (s.fishingState === 'waiting') return { name: 'pole_wait_nibble1', u: (s.t * 0.42) % 1, allowToolOverlay: false };
  if (s.fishingState === 'bite') {
    return { name: 'pole_hit1', u: (s.t * 1.8) % 1, allowToolOverlay: false, eyeOverride: 6, mouthOverride: 4 };
  }
  if (s.fishingState === 'reeling') {
    return { name: 'pole_get1', u: (s.t * 1.2) % 1, allowToolOverlay: false, eyeOverride: 5, mouthOverride: 2 };
  }

  if (s.emote) {
    const u = Math.max(0, Math.min(1, s.emote.age / 1.35));
    if (s.emote.kind === 'happy') {
      return { name: 'mr_happy1', u: Math.min(1, u * 1.3), allowToolOverlay: false, eyeOverride: 5, mouthOverride: 2 };
    }
    if (s.emote.kind === 'shock') {
      return { name: 'startle1', u: Math.min(1, u * 1.1), allowToolOverlay: false, eyeOverride: 6, mouthOverride: 5 };
    }
    if (s.emote.kind === 'think') {
      return { name: 'mr_hatena1', u: Math.min(1, u * 1.2), allowToolOverlay: false, eyeOverride: 3, mouthOverride: 3 };
    }
    if (s.emote.kind === 'wave') {
      return { name: 'mr_clap1', u: (s.emote.age * 2.4) % 1, allowToolOverlay: false, eyeOverride: 5, mouthOverride: 2 };
    }
  }

  if (s.happyT >= 0) {
    return { name: 'mr_niko1', u: (s.happyT * 1.1) % 1, allowToolOverlay: false, eyeOverride: 5, mouthOverride: 2 };
  }

  if (s.skidding) {
    return { name: 'nml_slip1', u: 0, allowToolOverlay: true, eyeOverride: 7 };
  }

  if (s.talking) {
    const talkAlt = Math.floor(s.t * 1.2) % 2 === 0;
    const flap = Math.sin(s.t * 11) > 0.25;
    return {
      name: talkAlt ? 'nml_talk1' : 'nml_talk2',
      u: (s.t * 1.1) % 1,
      allowToolOverlay: false,
      mouthOverride: flap ? 1 : 0,
    };
  }

  const spd = Math.max(0, Math.min(1, s.speedRatio));
  if (s.moving && spd > 0.08) {
    const isRun = s.running && spd > 0.55;
    // Синхронизируем цикл шагов (32 кадра = 2 шага) с s.phase из Player.tsx (2π = 2 шага!)
    const u = s.phase / (Math.PI * 2);
    return { name: isRun ? 'nml_run1' : 'nml_walk1', u, allowToolOverlay: true };
  }

  // Спокойное дыхание idle: 64 кадра при ~30fps ≈ 2.13 сек на цикл
  return { name: 'nml_wait1', u: (s.t * 0.47) % 1, allowToolOverlay: true };
}

export function animatePlayerRig(rig: PlayerRig, s: PlayerAnimInput) {
  const rt = (rig as unknown as { __rt?: AnimRuntime }).__rt;
  if (!rt) return;

  const dt = rt.lastT < 0 ? 0.016 : Math.max(0.001, Math.min(0.05, s.t - rt.lastT));
  rt.lastT = s.t;

  rig.group.position.y = s.baseY;

  const pick = chooseClip(s);
  const clip = rt.assets.anims.get(pick.name) ?? rt.assets.anims.get('nml_wait1');
  if (!clip) return;

  // Плавный кроссфейд между клипами (0.09–0.12с) — без дёрганых скачков!
  const clipChanged = pick.name !== rt.lastClip;
  rt.lastClip = pick.name;
  const blend = !rt.initialized ? 1 : clipChanged ? Math.min(1, dt * 12) : 1 - Math.exp(-dt * 20);
  rt.initialized = true;

  sampleClipToBones(clip, pick.u, rt.bones, rt.curPos, rt.curQuat, rt.curScl, blend, null);

  // Оверлей правой руки для удержания инструмента (зонтик/лопата/сачок/топор/удочка) поверх idle/walk/run!
  if (pick.allowToolOverlay && s.holdingTool) {
    const ovName = TOOL_OVERLAY[s.holdingTool];
    const ovClip = rt.assets.anims.get(ovName);
    if (ovClip) {
      sampleClipToBones(ovClip, 0, rt.bones, rt.curPos, rt.curQuat, rt.curScl, 0.88, RIGHT_ARM_INDICES);
    }
  }

  applyBoneTransforms(rt.bones, rt.curPos, rt.curQuat, rt.curScl);

  // Лёгкий крен корпуса в поворотах (как в оригинальной AC:CF/AC:GC!)
  rig.modelRoot.rotation.z = -s.turnBank * 0.14;
  rig.modelRoot.rotation.x = s.skidding ? -0.18 : 0;
  const walkLift = s.moving ? Math.min(1, s.speedRatio) * 0.035 : 0;
  rig.modelRoot.position.y = s.happyT >= 0
    ? Math.abs(Math.sin(s.happyT * Math.PI * 3.2)) * 0.09
    : walkLift;

  // Тень чуть сужается, когда персонаж подпрыгивает
  const jumpLift = rig.modelRoot.position.y;
  const shScale = Math.max(0.76, 1 - jumpLift * 1.4);
  rig.shadow.scale.set(shScale, shScale, 1);

  // Обновляем мировую матрицу скелета (чтобы и голова, и якорь инструмента в руке были актуальны в этом кадре)
  rig.group.updateMatrixWorld(true);

  // --- Живая мимика лица (глаза e.0..e.7 и рот m.0..m.5)
  if (rt.eyeFrames.length === 8) {
    let eIdx = 0;
    if (pick.eyeOverride !== undefined) eIdx = pick.eyeOverride;
    else if (s.blinkTex === 'half') eIdx = 1;
    else if (s.blinkTex === 'closed') eIdx = 2;
    else if (s.blinkTex === 'happy') eIdx = 5;
    const targetEye = rt.eyeFrames[eIdx];
    if (rt.eyeMat.map !== targetEye) {
      rt.eyeMat.map = targetEye;
      rt.eyeMat.needsUpdate = true;
    }
  }
  if (rt.mouthFrames.length === 6) {
    const mIdx = pick.mouthOverride !== undefined ? pick.mouthOverride : (s.mouthOpen ? 2 : 0);
    const targetMouth = rt.mouthFrames[mIdx];
    if (rt.mouthMat.map !== targetMouth) {
      rt.mouthMat.map = targetMouth;
      rt.mouthMat.needsUpdate = true;
    }
  }
}
