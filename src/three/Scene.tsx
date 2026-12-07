import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import Ground from './Ground';
import Rain from './Rain';
import Trees from './Trees';
import Nature from './Nature';
import Props from './Props';
import GroundItems from './GroundItems';
import Villagers from './Villagers';
import Player from './Player';
import { HouseInterior, NookShopInterior } from './Interiors';
import OfficeInterior from './OfficeInterior';
import { NookGreetingModel } from '../ui/Intro';
import { runtime, now } from '../game/runtime';
import { useGame } from '../game/store';
import { applyTint } from '../game/assets';
import { acreOf, ACRE, SPAWN, TOWN_W, TOWN_H, getHomeExitPosition } from '../game/world';
import { audio } from '../game/audio';
import { isIntroCutscene } from '../game/introStages';

interface Key {
  h: number;
  ground: string;
  patch: string;
  leaf: string;
  tree: string;
  waterBase: string;
  waterCaustic: string;
  sky: string;
  sun: string;
  sunI: number;
  hemiI: number;
}

// grass.png уже содержит осенние треугольники, поэтому tint мягкий и атмосферный (как в видео AC:GC!)
const NIGHT: Omit<Key, 'h'> = { ground: '#8c90be', patch: '#9e98ae', leaf: '#7a74a0', tree: '#98a0d4', waterBase: '#182478', waterCaustic: '#6d86d8', sky: '#8890d0', sun: '#a8a8e0', sunI: 0.85, hemiI: 1.45 };
const DAWN: Omit<Key, 'h'>  = { ground: '#c8c4dc', patch: '#d2c282', leaf: '#b088a8', tree: '#f4ecff', waterBase: '#2c44c8', waterCaustic: '#9db8ff', sky: '#e2daf2', sun: '#ffe4d4', sunI: 1.38, hemiI: 1.42 };
const DAY: Omit<Key, 'h'>   = { ground: '#f2ecee', patch: '#eee2a8', leaf: '#c8c0c8', tree: '#ffffff', waterBase: '#2c66e0', waterCaustic: '#c8e4ff', sky: '#ffffff', sun: '#fff6e8', sunI: 1.65, hemiI: 1.25 };
const DUSK: Omit<Key, 'h'>  = { ground: '#f0cca8', patch: '#e8c47e', leaf: '#d4a682', tree: '#ffdec2', waterBase: '#303e9e', waterCaustic: '#e8b698', sky: '#ffc8a8', sun: '#ff9a60', sunI: 1.42, hemiI: 1.22 };

const KEYS: Key[] = [
  { h: 0, ...NIGHT }, { h: 5, ...NIGHT }, { h: 6.4, ...DAWN }, { h: 8.6, ...DAWN }, { h: 10.2, ...DAY },
  { h: 16.5, ...DAY }, { h: 18, ...DUSK }, { h: 19.6, ...NIGHT }, { h: 24, ...NIGHT },
];
/** Пасмурная палитра дождя — подмешивается к текущему времени суток */
const OVERCAST = {
  ground: '#9aa0b2', patch: '#a4a294', leaf: '#98a0ae', tree: '#c6ccd8',
  waterBase: '#24409c', waterCaustic: '#8aa0d8', sky: '#9ea8c2', sun: '#c8ced8',
};
const ocA = new THREE.Color();
function rainify(amt: number) {
  if (amt <= 0.001) return;
  const tin = runtime.tint;
  const k = amt * 0.6;
  tin.ground.lerp(ocA.set(OVERCAST.ground), k);
  tin.patch.lerp(ocA.set(OVERCAST.patch), k);
  tin.leaf.lerp(ocA.set(OVERCAST.leaf), k);
  tin.tree.lerp(ocA.set(OVERCAST.tree), k);
  tin.waterBase.lerp(ocA.set(OVERCAST.waterBase), k);
  tin.waterCaustic.lerp(ocA.set(OVERCAST.waterCaustic), k);
  tin.sky.lerp(ocA.set(OVERCAST.sky), k);
  tin.sun.lerp(ocA.set(OVERCAST.sun), k);
  tin.sunI *= 1 - 0.42 * amt;
  tin.hemiI *= 1 - 0.16 * amt;
}

const cA = new THREE.Color(), cB = new THREE.Color();
function lerpCol(a: string, b: string, t: number, out: THREE.Color) { cA.set(a); cB.set(b); return out.copy(cA).lerp(cB, t); }
function lighting(hour: number) {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].h <= hour) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const t = Math.max(0, Math.min(1, (hour - a.h) / (b.h - a.h)));
  const tin = runtime.tint;
  lerpCol(a.ground, b.ground, t, tin.ground);
  lerpCol(a.patch, b.patch, t, tin.patch);
  lerpCol(a.leaf, b.leaf, t, tin.leaf);
  lerpCol(a.tree, b.tree, t, tin.tree);
  lerpCol(a.waterBase, b.waterBase, t, tin.waterBase);
  lerpCol(a.waterCaustic, b.waterCaustic, t, tin.waterCaustic);
  lerpCol(a.sky, b.sky, t, tin.sky);
  lerpCol(a.sun, b.sun, t, tin.sun);
  tin.sunI = a.sunI + (b.sunI - a.sunI) * t;
  tin.hemiI = a.hemiI + (b.hemiI - a.hemiI) * t;
  rainify(runtime.weather.amt);
}

const FOV = 28;
const BASE_PITCH = (40 * Math.PI) / 180;
const TALK_PITCH = (36 * Math.PI) / 180;
const SCROLL_DUR = 0.64;

const ACRE_PAD_X = 4.25;
const ACRE_PAD_Z = 3.5;
const LOOK_NORTH_OFFSET = -1.45;

function clamp(v: number, lo: number, hi: number) { return v < lo ? lo : v > hi ? hi : v; }
function easeInOutCubic(u: number) { return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }

function acreTarget(px: number, pz: number, ac: number, ar: number) {
  const x0 = ac * ACRE, z0 = ar * ACRE;
  return {
    x: clamp(px, x0 + ACRE_PAD_X, x0 + ACRE - ACRE_PAD_X),
    z: clamp(pz + LOOK_NORTH_OFFSET, z0 + ACRE_PAD_Z, z0 + ACRE - ACRE_PAD_Z),
  };
}

function OutdoorLights() {
  const hemi = useRef<THREE.HemisphereLight>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  useFrame(() => {
    const t = runtime.tint;
    applyTint(t.ground, t.patch, t.leaf, t.tree, t.waterBase, t.waterCaustic);
    if (hemi.current) {
      hemi.current.color.copy(t.sky);
      hemi.current.groundColor.copy(t.sky).multiplyScalar(0.64);
      hemi.current.intensity = t.hemiI;
    }
    if (sun.current) {
      sun.current.color.copy(t.sun);
      sun.current.intensity = t.sunI;
    }
  });
  return (
    <>
      <hemisphereLight ref={hemi} args={['#e2daf2', '#8c849c', 1.42]} />
      <directionalLight ref={sun} position={[6, 18, 12]} intensity={1.38} />
    </>
  );
}

/** Чёрный фон в интерьерах (как в AC:GC hi_house.jpg / hi_nook.jpg) и мягкий рассветный на улице.
    Под дождём небо плавно сереет. */
function ClearColorSync() {
  const { gl } = useThree();
  const location = useGame((s) => s.location);
  const cols = useMemo(() => ({
    clear: new THREE.Color('#6c6684'),
    rain: new THREE.Color('#565a70'),
    out: new THREE.Color(),
  }), []);
  useEffect(() => {
    if (location !== 'town') gl.setClearColor('#050508');
  }, [gl, location]);
  useFrame(() => {
    if (location !== 'town') return;
    cols.out.lerpColors(cols.clear, cols.rain, runtime.weather.amt);
    gl.setClearColor(cols.out);
  });
  return null;
}

/** Плавный разгон/затухание дождевой тонировки (amt → 0..1) */
function WeatherSync() {
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const target = useGame.getState().weather === 'rain' ? 1 : 0;
    const w = runtime.weather;
    w.amt += (target - w.amt) * Math.min(1, dt * 0.8);
  });
  return null;
}

const HOME_PRESETS = [
  { yaw: 0, pitch: 44 * Math.PI / 180, d: 12.2, ty: 0.35 },       // Классический прямой вид
  { yaw: -0.46, pitch: 38 * Math.PI / 180, d: 11.4, ty: 0.45 },   // Слева 3/4
  { yaw: 0.46, pitch: 38 * Math.PI / 180, d: 11.4, ty: 0.45 },    // Справа 3/4
  { yaw: 0, pitch: 26 * Math.PI / 180, d: 7.4, ty: 0.65 },        // Крупный план (как v2_s04.jpg!)
];

function CameraRig() {
  const { camera, size } = useThree();
  const look = useRef(new THREE.Vector3());

  useLayoutEffect(() => {
    const c = runtime.camera;
    const p = runtime.player;
    const a = acreOf(p.x, p.z);
    c.ac = a.ac; c.ar = a.ar;
    const tgt = acreTarget(p.x, p.z, a.ac, a.ar);
    c.cx = c.fromX = c.toX = tgt.x;
    c.cz = c.fromZ = c.toZ = tgt.z;
    c.cy = 0; c.yaw = 0; c.moving = false; c.snap = true;
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = now();
    const s = useGame.getState();
    const p = runtime.player;
    const c = runtime.camera;
    const aspect = size.width / Math.max(1, size.height);
    const tanHalf = Math.tan((FOV * Math.PI) / 360);

    // --- 1. Стартовый экран: дом и автобусная остановка на фоне деревянного логотипа
    if (s.phase === 'start') {
      const startD = aspect >= 1.2 ? 12.8 : 17.5;
      const k = c.snap ? 1 : 1 - Math.exp(-dt * 3.2);
      c.cx += (27.0 - c.cx) * k;
      c.cy += (1.15 - c.cy) * k;
      c.cz += (4.0 - c.cz) * k;
      c.d += (startD - c.d) * k;
      c.pitch += ((34 * Math.PI) / 180 - c.pitch) * k;
      c.yaw += (-0.18 - c.yaw) * k;
      c.snap = false;
      const hDist = Math.cos(c.pitch) * c.d;
      camera.position.set(c.cx + Math.sin(c.yaw) * hDist, c.cy + Math.sin(c.pitch) * c.d, c.cz + Math.cos(c.yaw) * hDist);
      look.current.set(c.cx, c.cy, c.cz);
      camera.lookAt(look.current);
      return;
    }

    // --- 2. Интерьер мэрии: неподвижная изометрическая камера, как в City Folk
    if (s.location === 'office') {
      const k = c.snap ? 1 : 1 - Math.exp(-dt * 6.5);
      c.cx += (0 - c.cx) * k;
      c.cy += (0.45 - c.cy) * k;
      c.cz += (-0.25 - c.cz) * k;
      c.d += (9.1 - c.d) * k;
      c.pitch += ((43 * Math.PI) / 180 - c.pitch) * k;
      c.yaw += (0 - c.yaw) * k;
      c.snap = false;
      const hDist = Math.cos(c.pitch) * c.d;
      camera.position.set(c.cx + Math.sin(c.yaw) * hDist, c.cy + Math.sin(c.pitch) * c.d, c.cz + Math.cos(c.yaw) * hDist);
      look.current.set(c.cx, c.cy, c.cz);
      camera.lookAt(look.current);
      return;
    }

    // --- 3. Интерьер дома (4 ракурса камеры по клавише C — как в v2_s04.jpg!)
    if (s.location === 'home') {
      const pr = HOME_PRESETS[c.indoorPreset % HOME_PRESETS.length];
      const follow = c.indoorPreset === 3 ? 0.6 : 0.22;
      const tx = p.x * follow;
      const tz = p.z * follow + 0.1;
      const k = c.snap ? 1 : 1 - Math.exp(-dt * 6.5);
      c.cx += (tx - c.cx) * k;
      c.cy += (pr.ty - c.cy) * k;
      c.cz += (tz - c.cz) * k;
      c.d += (pr.d - c.d) * k;
      c.pitch += (pr.pitch - c.pitch) * k;
      c.yaw += (pr.yaw - c.yaw) * k;
      c.snap = false;
      const hDist = Math.cos(c.pitch) * c.d;
      camera.position.set(c.cx + Math.sin(c.yaw) * hDist, c.cy + Math.sin(c.pitch) * c.d, c.cz + Math.cos(c.yaw) * hDist);
      look.current.set(c.cx, c.cy, c.cz);
      camera.lookAt(look.current);
      return;
    }

    // --- 3. Интерьер Nook 'n' Go (плавное сопровождение + наезд при разговоре с Томом Нуком!)
    if (s.location === 'nook') {
      const talking = s.dialogue?.speaker === 'nook' && !s.shopPreviewWall && !s.shopPreviewFloor;
      const tx = talking ? (p.x + runtime.nook.x) * 0.5 : clamp(p.x * 0.55, -1.8, 1.8);
      const tz = talking ? (p.z + runtime.nook.z) * 0.5 + 0.6 : clamp(p.z * 0.35 - 0.15, -1.1, 0.9);
      const td = talking ? 8.4 : 12.6;
      const tp = talking ? (36 * Math.PI) / 180 : (41 * Math.PI) / 180;
      const k = c.snap ? 1 : 1 - Math.exp(-dt * 6.5);
      c.cx += (tx - c.cx) * k;
      c.cy += ((talking ? 0.5 : 0.35) - c.cy) * k;
      c.cz += (tz - c.cz) * k;
      c.d += (td - c.d) * k;
      c.pitch += (tp - c.pitch) * k;
      c.yaw += (0 - c.yaw) * k;
      c.snap = false;
      camera.position.set(c.cx, c.cy + Math.sin(c.pitch) * c.d, c.cz + Math.cos(c.pitch) * c.d);
      look.current.set(c.cx, c.cy, c.cz);
      camera.lookAt(look.current);
      return;
    }

    // --- 4. Улица: диалог с жителем (плавный наезд и центрирование над облаком!)
    const baseD = Math.max(16.8, 6.4 / (tanHalf * Math.max(0.6, aspect)));
    const speakerId = s.dialogue?.speaker;
    const speaker = speakerId && speakerId !== 'nook' ? runtime.villagers.get(speakerId) : null;
    if (speaker) {
      const a = acreOf(p.x, p.z);
      c.ac = a.ac; c.ar = a.ar; c.moving = false;
      const midX = (p.x + speaker.x) * 0.5;
      const midZ = (p.z + speaker.z) * 0.5 + 0.78;
      const sep = Math.hypot(p.x - speaker.x, p.z - speaker.z);
      const talkD = clamp(7.8 + sep * 0.65, 8.0, 11.2);
      const k = 1 - Math.exp(-dt * 7.0);
      c.cx += (midX - c.cx) * k;
      c.cy += (0.52 - c.cy) * k;
      c.cz += (midZ - c.cz) * k;
      c.d += (talkD - c.d) * k;
      c.pitch += (TALK_PITCH - c.pitch) * k;
      c.yaw += (0 - c.yaw) * k;
      camera.position.set(c.cx, c.cy + Math.sin(c.pitch) * c.d, c.cz + Math.cos(c.pitch) * c.d);
      look.current.set(c.cx, c.cy, c.cz);
      camera.lookAt(look.current);
      return;
    }

    // --- 5. Улица: режим 'acre' (AC:GC) или 'follow'
    const a = acreOf(p.x, p.z);
    if (c.snap) {
      c.ac = a.ac; c.ar = a.ar; c.moving = false;
      const tgt = s.cameraMode === 'follow'
        ? { x: clamp(p.x, 4.5, TOWN_W - 4.5), z: clamp(p.z + LOOK_NORTH_OFFSET, 3.5, TOWN_H - 4.0) }
        : acreTarget(p.x, p.z, a.ac, a.ar);
      c.cx = c.fromX = c.toX = tgt.x;
      c.cz = c.fromZ = c.toZ = tgt.z;
      c.cy = 0; c.d = baseD; c.pitch = BASE_PITCH; c.yaw = 0;
      c.snap = false;
    } else if (s.cameraMode === 'follow') {
      c.ac = a.ac; c.ar = a.ar; c.moving = false;
      const tx = clamp(p.x, 4.5, TOWN_W - 4.5);
      const tz = clamp(p.z + LOOK_NORTH_OFFSET, 3.5, TOWN_H - 4.0);
      const k = 1 - Math.exp(-dt * 7.2);
      c.cx += (tx - c.cx) * k;
      c.cz += (tz - c.cz) * k;
    } else {
      if (a.ac !== c.ac || a.ar !== c.ar) {
        const dac = a.ac - c.ac, dar = a.ar - c.ar;
        const farJump = Math.abs(dac) + Math.abs(dar) > 1 || Math.hypot(p.x - c.cx, p.z - c.cz) > 20;
        c.ac = a.ac; c.ar = a.ar;
        const dest = acreTarget(p.x, p.z, a.ac, a.ar);
        if (farJump) {
          c.cx = c.fromX = c.toX = dest.x;
          c.cz = c.fromZ = c.toZ = dest.z;
          c.moving = false; c.transitionUntil = 0;
        } else {
          c.fromX = c.cx; c.fromZ = c.cz;
          c.toX = dest.x; c.toZ = dest.z;
          c.start = t; c.moving = true;
          c.pushX = Math.sign(dac); c.pushZ = Math.sign(dar);
          c.transitionUntil = t + 0.32;
          audio.play('scroll');
        }
      }
      if (c.moving) {
        const liveDest = acreTarget(p.x, p.z, c.ac, c.ar);
        c.toX = liveDest.x; c.toZ = liveDest.z;
        const u = Math.min(1, (t - c.start) / SCROLL_DUR);
        const e = easeInOutCubic(u);
        c.cx = c.fromX + (c.toX - c.fromX) * e;
        c.cz = c.fromZ + (c.toZ - c.fromZ) * e;
        if (u >= 1) c.moving = false;
      } else {
        const tgt = acreTarget(p.x, p.z, c.ac, c.ar);
        const k = 1 - Math.exp(-dt * 6.8);
        c.cx += (tgt.x - c.cx) * k;
        c.cz += (tgt.z - c.cz) * k;
      }
    }

    const kr = 1 - Math.exp(-dt * 6.0);
    c.cy += (0 - c.cy) * kr;
    c.d += (baseD - c.d) * kr;
    c.pitch += (BASE_PITCH - c.pitch) * kr;
    c.yaw += (0 - c.yaw) * kr;

    camera.position.set(c.cx, c.cy + Math.sin(c.pitch) * c.d, c.cz + Math.cos(c.pitch) * c.d);
    look.current.set(c.cx, c.cy, c.cz);
    camera.lookAt(look.current);
  });

  return null;
}

function TimeTicker() {
  const acc = useRef(0);
  useFrame((_, dt) => {
    const s = useGame.getState();
    if (s.phase !== 'playing' || s.paused) return;
    acc.current += dt;
    if (acc.current >= 60) { acc.current -= 60; s.addMinutes(1); }
  });
  return null;
}

function ClockSync() {
  const minutes = useGame((s) => s.minutes);
  useEffect(() => { lighting((minutes / 60) % 24); }, [minutes]);
  useFrame(() => { lighting((useGame.getState().minutes / 60) % 24); });
  return null;
}

function WorldSwitch() {
  const location = useGame((s) => s.location);
  const phase = useGame((s) => s.phase);
  const introStage = useGame((s) => s.introStage);
  const inBus = phase === 'intro' && isIntroCutscene(introStage);
  if (inBus) return null;
  const nookPos = getHomeExitPosition();
  return (
    <>
      {location === 'town' && (
        <>
          <OutdoorLights />
          <fog attach="fog" args={['#c5e2e8', 42, 135]} />
          <Ground />
          <Trees />
          <Nature />
          <Props />
          <GroundItems />
          <Villagers />
          <Rain />
          {phase === 'intro' && introStage === 'nook_talk' && <NookGreetingModel position={[nookPos.x - 1.25, 0, nookPos.z - 0.2]} />}
        </>
      )}
      {location === 'home' && <HouseInterior />}
      {location === 'nook' && <NookShopInterior />}
      {location === 'office' && <OfficeInterior />}
      {phase !== 'start' && <Player />}
    </>
  );
}

export default function Scene() {
  return (
    <Canvas
      dpr={[1, 1.75]}
      camera={{ fov: FOV, near: 0.3, far: 240, position: [SPAWN.x + 1.5, 4.2, SPAWN.z + 5.8] }}
      gl={{ toneMapping: THREE.NoToneMapping, antialias: true, powerPreference: 'high-performance' }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <ClearColorSync />
      <ClockSync />
      <WeatherSync />
      <WorldSwitch />
      <CameraRig />
      <TimeTicker />
    </Canvas>
  );
}
