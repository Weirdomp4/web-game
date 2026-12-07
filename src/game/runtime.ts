import * as THREE from 'three';

export const now = () => performance.now() / 1000;

export type PlayerActionType = 'shake' | 'pull' | 'pickup' | 'eat' | 'talk' | 'dig' | 'bury' | 'swing' | 'unwrap';
export interface PlayerAction { type: PlayerActionType; start: number; duration: number }

export interface VillagerRuntime {
  id: string;
  x: number;
  z: number;
  rot: number;
  state: 'idle' | 'walk' | 'talk';
  timer: number;
  tx: number;
  tz: number;
  moving: boolean;
  phase: number;
  speed: number;
  emote: 'greet' | 'happy' | 'think' | null;
  emoteT: number;
  nod: number;
}

export interface FishingRuntime {
  state: 'idle' | 'casting' | 'waiting' | 'bite' | 'reeling';
  bobX: number;
  bobY: number;
  bobZ: number;
  timer: number;
  biteAt: number;
  expiresAt: number;
  isPond: boolean;
}

export const runtime = {
  player: {
    x: 27.35, y: 0.025, z: 6.35, rot: 0,
    vx: 0, vz: 0,
    speed: 0,
    skidUntil: 0,
    skidDx: 0, skidDz: 0,
    turnBank: 0,
    moving: false, running: false,
    action: null as PlayerAction | null,
    acreAc: 3, acreAr: 1,
    emote: null as 'happy' | 'shock' | 'think' | 'wave' | null,
    emoteT: -10,
    warping: false,
    previewYaw: 0,
  },
  /** Новый прототип карты: горизонтальный барабан с осью X. */
  drum: {
    angle: 0,
    angularVelocity: 0,
    playerX: 0,
    playerRot: Math.PI,
    moving: false,
    running: false,
    speedRatio: 0,
    phase: 0,
  },
  nook: {
    x: 1.5, z: -0.4, rot: 0, moving: false, phase: 0,
  },
  fishing: {
    state: 'idle', bobX: 0, bobY: -0.42, bobZ: 0, timer: 0, biteAt: 0, expiresAt: 0, isPond: false,
  } as FishingRuntime,
  camera: {
    ac: 3, ar: 1,
    cx: 27.35, cy: 0, cz: 6.35,
    d: 16.8,
    pitch: (40 * Math.PI) / 180,
    yaw: 0,
    fromX: 54.5, fromZ: 23.2, toX: 54.5, toZ: 23.2,
    start: -10, moving: false,
    transitionUntil: 0,
    pushX: 0, pushZ: 0,
    snap: true,
    /** Внутри дома: 0 = прямо, 1 = слева 3/4, 2 = справа 3/4, 3 = крупный план */
    indoorPreset: 0,
  },
  villagers: new Map<string, VillagerRuntime>(),
  /** Погода: amt плавно стремится к 0/1 и используется тонировкой сцены */
  weather: { amt: 0 },
  tint: {
    ground: new THREE.Color('#c6bed8'),
    patch: new THREE.Color('#c8ba78'),
    leaf: new THREE.Color('#b088a8'),
    tree: new THREE.Color('#f4ecff'),
    waterBase: new THREE.Color('#2840c8'),
    waterCaustic: new THREE.Color('#a6c0ff'),
    sky: new THREE.Color('#e2d8f2'),
    sun: new THREE.Color('#ffe2d0'),
    sunI: 1.42,
    hemiI: 1.42,
  },
};

export function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  d = ((d + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * t;
}

export function angleDiff(a: number, b: number): number {
  let d = b - a;
  return ((d + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
}
