/* Оригинальные текстуры Animal Crossing (GameCube) + вспомогательные текстуры интерьеров. */
import * as THREE from 'three';
import { applyFgTint } from '../three/fgModels';
import { applyStrTint } from '../three/strModels';
import oakTrunkUrl from '../assets/trees/oak_trunk.png';
import cedarTrunkUrl from '../assets/trees/cedar_trunk.png';
import oakLeafUrl from '../assets/trees/oak_leaf.png';
import cedarLeafUrl from '../assets/trees/cedar_leaf.png';
import grassUrl from '../assets/env/grass.png';
import waterUrl from '../assets/env/water.png';
import weedUrl from '../assets/env/weed.png';
import bridgeUrl from '../assets/env/bridge.png';
import boardUrl from '../assets/env/board.png';
import leafLogoUrl from '../assets/ui/leaf_logo.png';
import type { FloorId, ShirtPatternId, WallId } from './types';

export { leafLogoUrl };

const imgLoader = new THREE.TextureLoader();

function loadSpriteTex(url: string, repeatX = false, repeatY = false): THREE.Texture {
  const t = imgLoader.load(url);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = repeatX ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.wrapT = repeatY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  // Без mipmap, чтобы 1-битная альфа и чёткий пиксель-арт GC не размывались и не исчезали
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function loadRepeatTex(url: string, repeatX = 1, repeatY = 1): THREE.Texture {
  const t = imgLoader.load(url);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.repeat.set(repeatX, repeatY);
  t.needsUpdate = true;
  return t;
}

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Ctx = CanvasRenderingContext2D;
type Draw = (c: Ctx, w: number, h: number) => void;

function tex(w: number, h: number, draw: Draw, repeat = true): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d') as Ctx;
  draw(c, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
function wrapped(w: number, h: number, fn: (ox: number, oy: number) => void) {
  for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) fn(ox * w, oy * h);
}
const TAU = Math.PI * 2;
const PX = 16;
const W = 80, H = 96;

/** Концентрические «топографические» земляные проплешины как в AC:GC */
function makePatches() {
  return tex(W * PX, H * PX, (c) => {
    const r = mulberry32(5);
    for (let ar = 0; ar < 6; ar++) for (let ac = 0; ac < 5; ac++) {
      const n = 2 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const cx = (ac * 16 + 3 + r() * 10) * PX, cy = (ar * 16 + 3 + r() * 10) * PX;
        const R = (2.1 + r() * 3.1) * PX, p1 = r() * TAU, p2 = r() * TAU, a1 = 0.1 + r() * 0.16, a2 = 0.05 + r() * 0.1;
        const path = (s: number) => {
          c.beginPath();
          for (let i = 0; i <= 56; i++) {
            const th = (i / 56) * TAU;
            const rr = R * s * (1 + a1 * Math.sin(3 * th + p1) + a2 * Math.sin(5 * th + p2));
            const x = cx + Math.cos(th) * rr, y = cy + Math.sin(th) * rr * 0.85;
            if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
          }
          c.closePath();
        };
        c.lineJoin = 'round';
        path(1); c.fillStyle = '#ddd4a8'; c.fill(); c.strokeStyle = '#9a8c6c'; c.lineWidth = 4; c.stroke();
        for (let m = 1; m <= 5; m++) {
          const s = 1 - m * 0.19; if (s <= 0.12) break;
          path(s); c.strokeStyle = m % 2 ? '#c4b888' : '#e4dcad'; c.lineWidth = PX * 0.38 * s + 2; c.stroke();
        }
      }
    }
  }, false);
}

function makeRock() {
  return tex(128, 128, (c, w, h) => {
    c.fillStyle = '#a08c96'; c.fillRect(0, 0, w, h);
    const r = mulberry32(21);
    const cols = ['#8c7886', '#b8a6ae', '#7c6a78', '#cfc2be', '#9c8892'];
    for (let i = 0; i < 18; i++) {
      const x = r() * w, bw = 18 + r() * 18;
      c.fillStyle = cols[Math.floor(r() * cols.length)];
      c.fillRect(x, 0, bw, h);
      c.fillStyle = '#5f4d5a';
      c.fillRect(x, 0, 2, h);
    }
    // Зубчатая полоса травы/земли вдоль верхнего края обрыва (как в видео)
    c.fillStyle = '#6c5058';
    c.fillRect(0, 0, w, 16);
    c.fillStyle = '#d4c494';
    for (let x = 0; x < w; x += 16) {
      c.beginPath(); c.moveTo(x, 16); c.lineTo(x + 8, 34); c.lineTo(x + 16, 16); c.closePath(); c.fill();
    }
    c.fillStyle = '#8b9cc8';
    c.fillRect(0, h - 22, w, 22);
  });
}

function makeBrick(a: string, b: string, mortar: string) {
  return tex(128, 128, (c, w, h) => {
    c.fillStyle = mortar; c.fillRect(0, 0, w, h);
    const r = mulberry32(31);
    const bh = 16, bw = 32;
    for (let row = 0; row < h / bh; row++) for (let col = -1; col < w / bw + 1; col++) {
      const x = col * bw + (row % 2) * (bw / 2), y = row * bh;
      c.fillStyle = r() < 0.5 ? a : b;
      wrapped(w, h, (ox, oy) => { c.fillRect(x + ox + 2, y + oy + 2, bw - 4, bh - 4); });
    }
  });
}

/** Классическая шестиугольная сине-серая каменная плитка площади/деревни из видео */
function makeHex() {
  return tex(128, 128, (c, w, h) => {
    c.fillStyle = '#3a4a78'; c.fillRect(0, 0, w, h);
    const r = mulberry32(17);
    for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
      const x = col * (w / 3) + (row % 2) * (w / 6) + w / 6, y = row * (h / 3) + h / 6, R = w / 5.4;
      const pts: [number, number][] = [];
      for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + Math.PI / 6; const rr = R * (0.88 + r() * 0.22); pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]); }
      wrapped(w, h, (ox, oy) => {
        c.fillStyle = '#9bb6dc'; c.beginPath(); pts.forEach(([px, py], i) => (i ? c.lineTo(px + ox, py + oy) : c.moveTo(px + ox, py + oy))); c.closePath(); c.fill();
        c.fillStyle = '#b4c9e6'; c.beginPath(); pts.forEach(([px, py], i) => { const qx = x + (px - x) * 0.66 + ox, qy = y + (py - y) * 0.66 + oy; i ? c.lineTo(qx, qy) : c.moveTo(qx, qy); }); c.closePath(); c.fill();
        c.fillStyle = '#7b94bc'; c.beginPath(); pts.forEach(([px, py], i) => { const qx = x + (px - x) * 0.34 + ox, qy = y + (py - y) * 0.34 + oy; i ? c.lineTo(qx, qy) : c.moveTo(qx, qy); }); c.closePath(); c.fill();
      });
    }
  });
}

function makePlanks() {
  return tex(128, 128, (c, w, h) => {
    c.fillStyle = '#b8824d'; c.fillRect(0, 0, w, h);
    const r = mulberry32(41);
    for (let y = 0; y < h; y += 16) {
      c.fillStyle = y % 32 ? '#ac7644' : '#c08b56'; c.fillRect(0, y, w, 16);
      c.fillStyle = '#6c4222'; c.fillRect(0, y, w, 2);
      for (let i = 0; i < 3; i++) { c.fillStyle = 'rgba(95,55,28,0.45)'; c.beginPath(); c.ellipse(r() * w, y + 4 + r() * 8, 3, 2, 0, 0, TAU); c.fill(); }
    }
  });
}

export function makeRoof(base: string) {
  return tex(128, 128, (c, w, h) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h);
    const r = mulberry32(51);
    for (let y = 0; y < h; y += 16) {
      c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(0, y + 12, w, 4);
      for (let x = ((y / 16) % 2) * 16; x < w; x += 32) c.fillRect(x, y, 2, 12);
      c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(0, y, w, 3);
      if (r() < 0.3) { c.fillStyle = 'rgba(0,0,0,0.09)'; c.fillRect(r() * w, y + 3, 10, 8); }
    }
  });
}

function makeSign(text: string, bg: string, fg: string, w = 256, h = 96, stripe?: string) {
  return tex(w, h, (c) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    if (stripe) { c.fillStyle = stripe; c.fillRect(0, h - 18, w, 18); c.fillRect(0, 0, w, 10); }
    const fs = Math.min(Math.floor(h * 0.52), Math.floor((w * 0.86) / Math.max(1, text.length * 0.62)));
    c.fillStyle = fg; c.font = `900 ${fs}px "Nunito", "Arial Rounded MT Bold", Arial, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 5; c.strokeStyle = 'rgba(0,0,0,0.25)'; c.strokeText(text, w / 2, h / 2 - 2);
    c.fillText(text, w / 2, h / 2 - 2);
  }, false);
}

function makeShirt() {
  return tex(64, 64, (c, w, h) => {
    c.fillStyle = '#9a4f3c'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#f3e6c8';
    for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 16) {
      c.beginPath(); c.moveTo(x + 8, y + 2); c.lineTo(x + 13, y + 8); c.lineTo(x + 8, y + 14); c.lineTo(x + 3, y + 8); c.closePath(); c.fill();
    }
    c.fillStyle = '#5a2f2a'; c.fillRect(0, 14, w, 3); c.fillRect(0, 46, w, 3);
  });
}

/** Текстура узоров одежды для вкладки карандаша в инвентаре (32×128 тайл как в Clothes guide.txt!) */
function makePatternShirt(kind: Exclude<ShirtPatternId, 'default'>) {
  return tex(128, 32, (c) => {
    for (let k = 0; k < 4; k++) {
      const ox = k * 32;
      if (kind === 'nook') {
        // Сине-бело-оранжевая полосатая форма Nook 'n' Go
        for (let x = 0; x < 32; x += 8) {
          c.fillStyle = x % 16 === 0 ? '#2b6fd4' : '#f8f6ee';
          c.fillRect(ox + x, 0, 8, 32);
        }
        c.fillStyle = '#f28c26';
        c.fillRect(ox, 20, 32, 4);
      } else if (kind === 'star') {
        c.fillStyle = '#2684d4'; c.fillRect(ox, 0, 32, 32);
        c.fillStyle = '#ffe04a';
        c.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? 11 : 5;
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          const px = ox + 16 + Math.cos(a) * r, py = 16 + Math.sin(a) * r;
          if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
        }
        c.closePath(); c.fill();
      } else {
        for (let y = 0; y < 32; y += 8) for (let x = 0; x < 32; x += 8) {
          c.fillStyle = ((x / 8 + y / 8) % 2 === 0) ? '#3da658' : '#fef2b0';
          c.fillRect(ox + x, y, 8, 8);
        }
      }
    }
  });
}

/* ---- Текстуры интерьеров (из видео hi_nook.jpg и hi_house.jpg!) ---- */
function makeNookFloor() {
  return tex(128, 128, (c) => {
    for (let r = 0; r < 2; r++) for (let col = 0; col < 2; col++) {
      const x = col * 64, y = r * 64;
      const dark = (r + col) % 2 === 0;
      c.fillStyle = dark ? '#1f8a3e' : '#3eb854';
      c.fillRect(x, y, 64, 64);
      c.fillStyle = dark ? '#2aa04a' : '#58cf66';
      c.beginPath(); c.roundRect(x + 8, y + 8, 48, 48, 10); c.fill();
      c.strokeStyle = '#197032'; c.lineWidth = 2; c.strokeRect(x, y, 64, 64);
    }
  });
}

function makeCitrusFloor() {
  return tex(256, 256, (c, w, h) => {
    c.fillStyle = '#3b3c8c'; c.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    // Ковёр-апельсин точно как в hi_house.jpg!
    c.fillStyle = '#d9581a'; c.beginPath(); c.arc(cx, cy, 122, 0, TAU); c.fill();
    c.fillStyle = '#f28a22'; c.beginPath(); c.arc(cx, cy, 114, 0, TAU); c.fill();
    c.fillStyle = '#f7d652'; c.beginPath(); c.arc(cx, cy, 102, 0, TAU); c.fill();
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * TAU + 0.08;
      const a1 = ((i + 1) / 8) * TAU - 0.08;
      c.fillStyle = i % 2 === 0 ? '#c83e22' : '#d6521e';
      c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, 94, a0, a1); c.closePath(); c.fill();
    }
    c.fillStyle = '#f7d652'; c.beginPath(); c.arc(cx, cy, 18, 0, TAU); c.fill();
    c.fillStyle = '#d9581a'; c.beginPath(); c.arc(cx, cy, 8, 0, TAU); c.fill();
  }, false);
}

function makeTatamiFloor() {
  return tex(128, 128, (c, w, h) => {
    c.fillStyle = '#c4c48a'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) { c.fillStyle = y % 6 === 0 ? 'rgba(90,90,45,0.14)' : 'rgba(255,255,220,0.1)'; c.fillRect(0, y, w, 1.5); }
    c.strokeStyle = '#355232'; c.lineWidth = 6;
    c.strokeRect(3, 3, 122, 60); c.strokeRect(3, 65, 122, 60);
  });
}

function makeStoneFloor() {
  return tex(128, 128, (c, w, h) => {
    c.fillStyle = '#3e424c'; c.fillRect(0, 0, w, h);
    const r = mulberry32(73);
    const cols = ['#7a828f', '#8d94a0', '#6d7582', '#9ba2ad', '#646c78'];
    for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
      const x = col * 32 + (row % 2) * 14, y = row * 32;
      wrapped(w, h, (ox, oy) => {
        c.fillStyle = cols[Math.floor(r() * cols.length)];
        c.beginPath(); c.roundRect(x + ox + 2, y + oy + 2, 27, 27, 6); c.fill();
      });
    }
  });
}

function makeLibraryWall() {
  return tex(128, 128, (c, w, h) => {
    c.fillStyle = '#4e3726'; c.fillRect(0, 0, w, h);
    const r = mulberry32(99);
    const bookCols = ['#a83838', '#2f5f9e', '#3a7a4a', '#c99636', '#7a4888', '#b8623a', '#d8cfbe'];
    for (let s = 0; s < 4; s++) {
      const y = s * 32;
      c.fillStyle = '#322216'; c.fillRect(4, y + 6, w - 8, 22);
      let x = 6;
      while (x < w - 12) {
        const bw = 5 + Math.floor(r() * 6);
        const bh = 14 + Math.floor(r() * 7);
        c.fillStyle = bookCols[Math.floor(r() * bookCols.length)];
        c.fillRect(x, y + 28 - bh, bw - 1, bh);
        x += bw;
      }
      c.fillStyle = '#745238'; c.fillRect(0, y + 26, w, 6);
      c.fillStyle = '#5c3f2a'; c.fillRect(0, y, w, 4);
    }
  });
}

function makeConcreteWall() {
  return tex(128, 128, (c, w, h) => {
    c.fillStyle = '#9c9ea6'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#6c6e76'; c.lineWidth = 2;
    for (let y = 0; y < h; y += 32) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    for (let x = 0; x < w; x += 64) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
    c.fillStyle = '#5a5c64';
    for (let y = 16; y < h; y += 32) for (let x = 16; x < w; x += 32) {
      c.beginPath(); c.arc(x, y, 2.5, 0, TAU); c.fill();
    }
  });
}

function makeBrickWall() {
  return makeBrick('#968b6e', '#82775b', '#4a4332');
}

function makeStarHole() {
  return tex(64, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    // Классическая звёздочка-трещина зарытого клада AC:GC!
    c.strokeStyle = '#3a2c24'; c.lineWidth = 6; c.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      c.beginPath(); c.moveTo(32, 32); c.lineTo(32 + Math.cos(a) * 20, 32 + Math.sin(a) * 16); c.stroke();
    }
    c.fillStyle = '#241a16';
    c.beginPath(); c.ellipse(32, 32, 7, 5, 0, 0, TAU); c.fill();
  }, false);
}

function makeDugHole() {
  return tex(64, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    // Внешний валик земли
    c.fillStyle = '#a08c5c';
    c.beginPath(); c.ellipse(32, 33, 27, 22, 0, 0, TAU); c.fill();
    c.strokeStyle = '#6c5a38'; c.lineWidth = 3; c.stroke();
    // Стенка ямки
    c.fillStyle = '#5e4b2c';
    c.beginPath(); c.ellipse(32, 32, 22, 17, 0, 0, TAU); c.fill();
    // Тёмная глубина
    c.fillStyle = '#1a1410';
    c.beginPath(); c.ellipse(32, 35, 19, 13, 0, 0, TAU); c.fill();
  }, false);
}

const lam = (o: THREE.MeshLambertMaterialParameters) => new THREE.MeshLambertMaterial(o);

const waterCausticA = loadRepeatTex(waterUrl, 24, 30);
const waterCausticB = loadRepeatTex(waterUrl, 18, 22);

export const TX = {
  // ---- Оригинальные текстуры из Google Drive ----
  ground: loadRepeatTex(grassUrl, 1, 1),
  waterA: waterCausticA,
  waterB: waterCausticB,
  weed: loadSpriteTex(weedUrl, false, false),
  bridge: loadSpriteTex(bridgeUrl, false, false),
  board: loadSpriteTex(boardUrl, false, false),
  oakTrunk: loadSpriteTex(oakTrunkUrl, false),
  cedarTrunk: loadSpriteTex(cedarTrunkUrl, false),
  oakLeaf: loadSpriteTex(oakLeafUrl, false),
  cedarLeaf: loadSpriteTex(cedarLeafUrl, true),

  // ---- Вспомогательные процедурные текстуры ----
  patches: makePatches(),
  rock: makeRock(),
  brickBlue: makeBrick('#7f95c4', '#6f86b8', '#465684'),
  brickRed: makeBrick('#b95a5a', '#a84e50', '#e6d6a8'),
  hex: makeHex(),
  planks: makePlanks(),
  shirt: makeShirt(),
  starHole: makeStarHole(),
  dugHole: makeDugHole(),
  nookSign: makeSign("Nook 'n' Go", '#2f6fd0', '#ffffff', 512, 96, '#f0a030'),
  policeSign: makeSign('ПОЛИЦИЯ', '#3f66c8', '#ffffff', 256, 80),
  dumpSign: makeSign('СВАЛКА', '#b07a45', '#fff3d6', 256, 96),
  stationSign: makeSign('ВОКЗАЛ', '#b9553a', '#fff3d6', 256, 80),
  welcomeMat: makeSign('WELCOME', '#3ba048', '#f6f2c8', 320, 128, '#287a34'),

  // ---- Узоры одежды ----
  patterns: {
    nook: makePatternShirt('nook'),
    star: makePatternShirt('star'),
    check: makePatternShirt('check'),
  },

  // ---- Интерьеры ----
  nookFloor: makeNookFloor(),
  walls: {
    wall_library: makeLibraryWall(),
    wall_concrete: makeConcreteWall(),
    wall_brick: makeBrickWall(),
  } as Record<WallId, THREE.CanvasTexture>,
  floors: {
    floor_citrus: makeCitrusFloor(),
    floor_tatami: makeTatamiFloor(),
    floor_stone: makeStoneFloor(),
  } as Record<FloorId, THREE.CanvasTexture>,
};

TX.nookFloor.repeat.set(4, 4);
TX.floors.floor_tatami.repeat.set(3, 3);
TX.floors.floor_stone.repeat.set(3, 3);
TX.walls.wall_library.repeat.set(3, 1);
TX.walls.wall_concrete.repeat.set(3, 1);
TX.walls.wall_brick.repeat.set(3, 1);

export const MAT = {
  // Оригинальная текстура травы уже в осенних тонах → мягкий атмосферный свет
  ground: lam({ map: TX.ground, emissive: '#28202c', emissiveIntensity: 0.38 }),
  patch: lam({ map: TX.patches, transparent: true, depthWrite: false, emissive: '#2a2414', emissiveIntensity: 0.25 }),
  cliff: lam({ map: TX.rock }),
  plaza: lam({ map: TX.hex }),

  // Двухслойная вода на основе оригинальной water.png (alpha [0..119])!
  waterBase: new THREE.MeshBasicMaterial({ color: '#2840c8' }),
  waterA: new THREE.MeshBasicMaterial({ map: TX.waterA, color: '#9cb8ff', transparent: true, opacity: 0.9, depthWrite: false }),
  waterB: new THREE.MeshBasicMaterial({ map: TX.waterB, color: '#c8dbff', transparent: true, opacity: 0.55, depthWrite: false }),

  // Оригинальные текстуры моста, доски объявлений и сорняков
  bridge: lam({ map: TX.bridge, alphaTest: 0.45, side: THREE.DoubleSide, emissive: '#22243a', emissiveIntensity: 0.35 }),
  board: lam({ map: TX.board, alphaTest: 0.45, side: THREE.DoubleSide, emissive: '#281d18', emissiveIntensity: 0.35 }),
  weed: lam({ map: TX.weed, alphaTest: 0.45, side: THREE.DoubleSide, emissive: '#2b241c', emissiveIntensity: 0.38 }),

  // Оригинальные текстуры деревьев и кустов
  oakTrunk: lam({ map: TX.oakTrunk, alphaTest: 0.45, side: THREE.DoubleSide, emissive: '#3a2b34', emissiveIntensity: 0.55 }),
  cedarTrunk: lam({ map: TX.cedarTrunk, alphaTest: 0.45, side: THREE.DoubleSide, emissive: '#382a32', emissiveIntensity: 0.55 }),
  oakLeaf: lam({ map: TX.oakLeaf, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, emissive: '#3c2c34', emissiveIntensity: 0.48 }),
  cedarLeaf: lam({ map: TX.cedarLeaf, alphaTest: 0.38, side: THREE.DoubleSide, vertexColors: true, emissive: '#3c2c34', emissiveIntensity: 0.48 }),
  bush: lam({ map: TX.oakLeaf, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, emissive: '#2c222e', emissiveIntensity: 0.4 }),

  dugHole: new THREE.MeshBasicMaterial({ map: TX.dugHole, transparent: true, depthWrite: false }),
  starHole: new THREE.MeshBasicMaterial({ map: TX.starHole, transparent: true, depthWrite: false }),
  rock: lam({ map: TX.rock }),
  brickBlue: lam({ map: TX.brickBlue }),
  brickRed: lam({ map: TX.brickRed }),
  plank: lam({ map: TX.planks }),
  white: lam({ color: '#f7f3ea' }),
  dark: lam({ color: '#4a3a34' }),
  shadow: new THREE.MeshBasicMaterial({ color: 0x12101f, transparent: true, opacity: 0.3, depthWrite: false }),
};

/** Атмосферная окраска по времени суток (не «забивает» родные цвета оригинальных текстур!). */
export function applyTint(
  ground: THREE.Color,
  patch: THREE.Color,
  _leaf: THREE.Color,
  treeTint: THREE.Color,
  waterBase: THREE.Color,
  waterCaustic: THREE.Color,
) {
  MAT.ground.color.copy(ground);
  MAT.patch.color.copy(patch);
  MAT.oakTrunk.color.copy(treeTint);
  MAT.cedarTrunk.color.copy(treeTint);
  MAT.oakLeaf.color.copy(treeTint);
  MAT.cedarLeaf.color.copy(treeTint);
  MAT.bush.color.copy(treeTint).multiplyScalar(0.82);
  MAT.weed.color.copy(treeTint);
  MAT.bridge.color.copy(treeTint).lerp(new THREE.Color('#ffffff'), 0.25);
  MAT.board.color.copy(treeTint).lerp(new THREE.Color('#ffffff'), 0.35);
  MAT.waterBase.color.copy(waterBase);
  MAT.waterA.color.copy(waterCaustic);
  MAT.waterB.color.copy(waterCaustic).lerp(new THREE.Color('#ffffff'), 0.35);

  const luma = treeTint.r * 0.3 + treeTint.g * 0.5 + treeTint.b * 0.2;
  const em = Math.max(0.16, luma * 0.48);
  // Оригинальные BRRES-объекты City Folk (деревья, камни, цветы, предметы, дома, автобус) — та же подкраска
  applyFgTint(treeTint, em * 0.85);
  applyStrTint(treeTint, em * 0.9);
  MAT.ground.emissiveIntensity = em * 0.65;
  MAT.oakTrunk.emissiveIntensity = em;
  MAT.cedarTrunk.emissiveIntensity = em;
  MAT.oakLeaf.emissiveIntensity = em * 0.85;
  MAT.cedarLeaf.emissiveIntensity = em * 0.85;
  MAT.bush.emissiveIntensity = em * 0.68;
  MAT.weed.emissiveIntensity = em * 0.72;
}
