/* Игрок: плавная AC:GC-физика движения (разгон, торможение, 180°-занос на бегу с пылью,
   наклон в поворотах, арочная высота мостов), 3D-инструмент в руках (лопата/удочка/сачок/топор/зонтик),
   рыбалка с поплавком, копание и закапывание ям, входы в дом и Nook 'n' Go, интеракции внутри помещений! */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { input } from '../game/input';
import { runtime, now, lerpAngle, angleDiff } from '../game/runtime';
import { emit, on } from '../game/events';
import { audio } from '../game/audio';
import {
  canStand, treeAt, weedAt, houseAt, holeAt, key, groundItems,
  SPAWN, BOARD, MAILBOX, HOME_GYROID, WELL, DUMP_CAN, DUMP_SIGN,
  spawnGroundItem, digAt, fillHole, findWaterInFront, groundHeightAt,
  tileAtWorld, T, canDigAt, getHomeExitPosition,
} from '../game/world';
import { BUG_IDS, FISH_IDS, ITEMS, itemName, isWall, isFloor } from '../game/items';
import { flowerAtTile, waterFlowerAt, trampleCheck, removeFlower, FLOWER_SPECIES_RU, FLOWER_COLOR_RU } from '../game/flowers';
import { onOfficeEnterDuringIntro, onPlayerHouseEnterDuringIntro, onPlayerHouseExitDuringIntro } from '../game/intro';
import type { FloorId, ToolId, VillagerId, WallId } from '../game/types';
import { createPlayerRig, animatePlayerRig, preloadPlayerAssets, type AcPlayerRig } from './acPlayerModels';
import { M } from './Characters';

const WALK = 3.15, RUN = 5.15, R = 0.28;
const ACCEL = 22, DECEL = 24;
type ActionType = 'shake' | 'pull' | 'pickup' | 'eat' | 'dig' | 'bury' | 'swing' | 'unwrap';
type Action = { type: ActionType; start: number; duration: number };

interface DustPuff { x: number; y: number; z: number; vx: number; vz: number; age: number; max: number }
const MAX_DUST = 24;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

/** 3D-модель инструмента в правой руке игрока (также используется в живом 3D-бюсте в карманах) */
export function HandheldTool({ tool }: { tool: ToolId }) {
  switch (tool) {
    case 'shovel':
      return (
        <group rotation={[0.58, -0.12, 0.12]}>
          <mesh position={[0, 0.16, 0]} material={M('#8b5a2b')}><cylinderGeometry args={[0.024, 0.024, 0.72, 6]} /></mesh>
          <mesh position={[0, -0.20, 0]} rotation={[0, 0, Math.PI / 2]} material={M('#c63434')}><cylinderGeometry args={[0.022, 0.022, 0.16, 6]} /></mesh>
          <mesh position={[0, 0.58, 0.02]} scale={[1, 1.35, 0.25]} material={M('#6c7684')}><coneGeometry args={[0.14, 0.26, 6]} /></mesh>
        </group>
      );
    case 'rod':
      return (
        <group rotation={[0.76, 0, 0.06]}>
          <mesh position={[0, 0.62, 0]} material={M('#3d6fd6')}><cylinderGeometry args={[0.012, 0.026, 1.45, 6]} /></mesh>
          <mesh position={[0, 0.12, 0.04]} material={M('#f2c14e')}><sphereGeometry args={[0.05, 8, 6]} /></mesh>
        </group>
      );
    case 'net':
      return (
        <group rotation={[0.58, 0, 0.08]}>
          <mesh position={[0, 0.36, 0]} material={M('#7c5230')}><cylinderGeometry args={[0.02, 0.022, 0.92, 6]} /></mesh>
          <mesh position={[0, 0.96, 0]} rotation={[Math.PI / 2, 0, 0]} material={M('#3d6fd6')}><torusGeometry args={[0.2, 0.022, 6, 14]} /></mesh>
          <mesh position={[0, 0.96, -0.18]} rotation={[-Math.PI / 2, 0, 0]} material={M('#f4f7fc')}><coneGeometry args={[0.19, 0.38, 10]} /></mesh>
        </group>
      );
    case 'axe':
      return (
        <group rotation={[0.54, -0.1, 0.14]}>
          <mesh position={[0, 0.22, 0]} material={M('#7c4a26')}><cylinderGeometry args={[0.025, 0.025, 0.72, 6]} /></mesh>
          <mesh position={[0, 0.50, 0.1]} material={M('#7ad0f5')}><boxGeometry args={[0.05, 0.24, 0.24]} /></mesh>
        </group>
      );
    case 'umbrella':
      return (
        <group position={[0.08, 0.06, -0.16]} rotation={[-0.22, 0, -0.1]}>
          <mesh position={[0, 0.48, 0]} material={M('#8a522a')}><cylinderGeometry args={[0.018, 0.018, 1.08, 6]} /></mesh>
          <mesh position={[0, 1.04, 0]} material={M('#e43648')}><coneGeometry args={[0.72, 0.34, 10]} /></mesh>
          <mesh position={[0, 1.08, 0]} material={M('#ffde59')}><sphereGeometry args={[0.14, 8, 6]} /></mesh>
        </group>
      );
    case 'watering_can':
      return (
        <group position={[0.02, -0.02, 0.04]} rotation={[0.35, 0, -0.5]}>
          <mesh position={[0, 0.12, 0]} material={M('#4a9ad8')}><cylinderGeometry args={[0.13, 0.15, 0.24, 10]} /></mesh>
          <mesh position={[0.2, 0.17, 0]} rotation={[0, 0, -1.05]} material={M('#4a9ad8')}><cylinderGeometry args={[0.022, 0.035, 0.32, 6]} /></mesh>
          <mesh position={[0.33, 0.26, 0]} rotation={[0, 0, -1.05]} material={M('#7ec8f0')}><cylinderGeometry args={[0.06, 0.03, 0.05, 8]} /></mesh>
          <mesh position={[-0.13, 0.2, 0]} rotation={[0, 0, 0.5]} material={M('#3570a8')}><torusGeometry args={[0.08, 0.018, 6, 10, Math.PI]} /></mesh>
        </group>
      );
  }
}

export default function Player() {
  const gender = useGame((s) => s.gender);
  const boyHair = useGame((s) => s.boyHair);
  const boyHeadVariant = useGame((s) => s.boyHeadVariant);
  const boyHairColor = useGame((s) => s.boyHairColor);
  const faceStyle = useGame((s) => s.faceStyle);
  const skinTone = useGame((s) => s.skinTone);
  const shoeStyle = useGame((s) => s.shoeStyle);
  const shirtPattern = useGame((s) => s.shirtPattern);
  const equippedTool = useGame((s) => s.equippedTool);
  const location = useGame((s) => s.location);

  const [rig, setRig] = useState<AcPlayerRig | null>(null);

  useEffect(() => {
    let cancelled = false;
    let created: AcPlayerRig | null = null;
    void preloadPlayerAssets();
    const stNow = useGame.getState();
    void createPlayerRig(gender, {
      style: stNow.boyHair,
      variant: stNow.boyHeadVariant,
      color: stNow.boyHairColor,
      face: stNow.faceStyle,
      skin: stNow.skinTone,
      shoe: stNow.shoeStyle,
    }).then((r) => {
      if (cancelled) { r.dispose(); return; }
      created = r;
      const cur = useGame.getState();
      r.setAppearance({
        style: cur.boyHair,
        variant: cur.boyHeadVariant,
        color: cur.boyHairColor,
        face: cur.faceStyle,
        skin: cur.skinTone,
        shoe: cur.shoeStyle,
      });
      r.setPattern(cur.shirtPattern);
      // Не показываем bind/T-pose между созданием модели и первым игровым кадром.
      r.group.position.set(runtime.player.x, 0, runtime.player.z);
      r.group.rotation.y = runtime.player.rot;
      animatePlayerRig(r, {
        phase: 0, moving: false, running: false, speedRatio: 0, skidding: false,
        turnBank: 0, baseY: runtime.player.y, holdingTool: null,
        fishingState: 'idle', action: null, talking: false, happyT: -1, emote: null,
        t: 0, blinkTex: 'open', mouthOpen: false,
      });
      setRig(r);
    });
    return () => {
      cancelled = true;
      created?.dispose();
      setRig(null);
    };
  }, [gender]);

  useEffect(() => {
    rig?.setAppearance({
      style: boyHair,
      variant: boyHeadVariant,
      color: boyHairColor,
      face: faceStyle,
      skin: skinTone,
      shoe: shoeStyle,
    });
  }, [rig, boyHair, boyHeadVariant, boyHairColor, faceStyle, skinTone, shoeStyle]);

  useEffect(() => {
    rig?.setPattern(shirtPattern);
  }, [rig, shirtPattern]);

  useEffect(() => {
    const dbg = (window as unknown as { __ac?: Record<string, unknown> }).__ac;
    if (dbg && rig) dbg.playerRig = rig;
  }, [rig]);

  const toolGroup = useRef<THREE.Group>(null);
  const bobberRef = useRef<THREE.Group>(null);
  const emoteSprite = useRef<THREE.Sprite>(null);
  const dustGeo = useMemo(() => new THREE.SphereGeometry(0.16, 8, 6), []);
  const dustMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#f2f4f8', transparent: true, opacity: 0.78, depthWrite: false }), []);
  const dustMesh = useRef<THREE.InstancedMesh>(null);
  const dusts = useRef<DustPuff[]>([]);

  // Текстура восклицательного знака при поклёвке рыбы / эмоции
  const biteTex = useMemo(() => {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
    const c = cv.getContext('2d')!;
    c.fillStyle = '#fff59d'; c.beginPath(); c.arc(32, 32, 26, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#d83030'; c.lineWidth = 5; c.stroke();
    c.fillStyle = '#d83030'; c.font = '900 40px Nunito, Arial, sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('!', 32, 34);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, []);

  const st = useRef({
    phase: 0,
    stepAcc: 0,
    dustAcc: 0,
    cooldown: 0,
    lastPrompt: '',
    action: null as Action | null,
    nextBlink: 2.5,
    blinkStart: -10,
    happyUntil: 0,
    happyStart: -10,
  });

  const spawnDust = (x: number, y: number, z: number, vx: number, vz: number, max = 0.42) => {
    if (dusts.current.length >= MAX_DUST) dusts.current.shift();
    dusts.current.push({ x, y, z, vx, vz, age: 0, max });
  };

  useEffect(() => {
    runtime.player.x = SPAWN.x;
    runtime.player.z = SPAWN.z;
    runtime.player.rot = 0;
    const off1 = on('talk:end', () => { st.current.cooldown = now() + 0.45; });
    const offHappy = on('player:happy', ({ t }) => { st.current.happyStart = t; st.current.happyUntil = t + 1.25; });
    const offEmote = on('player:emote', ({ kind, t }) => {
      runtime.player.emote = kind;
      runtime.player.emoteT = t;
      if (kind === 'happy') { st.current.happyStart = t; st.current.happyUntil = t + 1.2; }
    });
    const offUnwrap = on('player:unwrap', ({ t }) => {
      st.current.action = { type: 'unwrap', start: t, duration: 0.6 };
      st.current.happyUntil = t + 1.1;
    });
    const offEat = on('player:eat', ({ t }) => {
      st.current.action = { type: 'eat', start: t, duration: 0.92 };
      st.current.happyUntil = t + 1.35;
      audio.play('eat');
    });
    const offBury = on('hole:bury', ({ t }) => {
      st.current.action = { type: 'bury', start: t, duration: 0.62 };
      st.current.cooldown = t + 0.68;
      audio.play('bury');
    });
    const offDrop = on('item:drop', ({ item, value, giftInside, giftValue }) => {
      const p = runtime.player;
      const dx = Math.sin(p.rot), dz = Math.cos(p.rot);
      let x = p.x + dx * 0.9, z = p.z + dz * 0.9;
      if (!canStand(x, z, 0.15)) { x = p.x; z = p.z; }
      spawnGroundItem(item, x, z, {
        value, giftInside, giftValue,
        x, y: 0.5, z, vx: dx * 0.85, vz: dz * 0.85, vy: 0.4, rest: false, homeX: x, homeZ: z,
      });
      audio.play('drop');
    });
    return () => { off1(); offHappy(); offEmote(); offUnwrap(); offEat(); offBury(); offDrop(); };
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = now();
    const p = runtime.player;
    const cam = runtime.camera;
    const fsh = runtime.fishing;
    const s = useGame.getState();
    const g = st.current;

    if (g.action && t - g.action.start > g.action.duration) g.action = null;
    const inTransition = s.phase === 'playing' && s.location === 'town' && t < cam.transitionUntil;
    const introWalk = s.phase === 'intro' && ['walk_to_office', 'walk_to_house', 'house_preview'].includes(s.introStage);
    const uiBlocked = (s.phase !== 'playing' && !introWalk) || s.inventoryOpen || s.mapOpen || s.boardOpen || s.paused || !!s.dialogue || p.warping;
    const busy = g.action !== null;

    // --- Рыбалка (обновление таймера поклёвки)
    if (fsh.state !== 'idle') {
      if (s.location !== 'town' || s.equippedTool !== 'rod') {
        fsh.state = 'idle';
      } else if (fsh.state === 'casting' && t >= fsh.timer) {
        fsh.state = 'waiting';
        audio.play('splash');
      } else if (fsh.state === 'waiting' && t >= fsh.biteAt) {
        fsh.state = 'bite';
        fsh.expiresAt = t + 1.45;
        audio.play('bite');
      } else if (fsh.state === 'bite' && t >= fsh.expiresAt) {
        fsh.state = 'idle';
        audio.play('splash');
        s.showToast('Рыба сорвалась...');
      } else if (fsh.state === 'reeling' && t >= fsh.timer) {
        fsh.state = 'idle';
      }
    }

    // --- Плавная физика движения (разгон, торможение, 180°-занос, наклон в поворотах!)
    const isSkidding = t < p.skidUntil;
    let targetVx = 0, targetVz = 0;
    let wantRun = false;

    if (inTransition && !uiBlocked && !busy && fsh.state === 'idle') {
      targetVx = cam.pushX * 2.2;
      targetVz = cam.pushZ * 2.2;
    } else if (!uiBlocked && !busy && fsh.state === 'idle') {
      const ax = input.axis();
      if (ax.x !== 0 || ax.y !== 0) {
        wantRun = (input.isDown('ShiftLeft') || input.isDown('ShiftRight')) && s.location === 'town';
        const len = Math.hypot(ax.x, ax.y);
        const wx = ax.x / len, wz = ax.y / len;
        const curSp = Math.hypot(p.vx, p.vz);
        // Проверяем резкий разворот на бегу (>125°) → фирменный AC:GC-занос!
        if (!isSkidding && s.location === 'town' && curSp > RUN * 0.72) {
          const dot = (p.vx * wx + p.vz * wz) / curSp;
          if (dot < -0.58) {
            p.skidUntil = t + 0.21;
            p.skidDx = p.vx / curSp;
            p.skidDz = p.vz / curSp;
            audio.play('skid');
            spawnDust(p.x - p.skidDx * 0.15, p.y + 0.1, p.z - p.skidDz * 0.15, p.skidDx * 0.8 + 0.3, p.skidDz * 0.8, 0.45);
            spawnDust(p.x - p.skidDx * 0.15, p.y + 0.1, p.z - p.skidDz * 0.15, p.skidDx * 0.8 - 0.3, p.skidDz * 0.8, 0.45);
          }
        }
        const sp = wantRun ? RUN : WALK * (s.location === 'town' ? 1 : 0.86);
        targetVx = wx * sp;
        targetVz = wz * sp;
      }
    }

    if (t < p.skidUntil) {
      // Во время заноса гасим старую скорость со скольжением
      const damp = Math.exp(-dt * 11);
      p.vx *= damp;
      p.vz *= damp;
    } else {
      const hasInput = targetVx !== 0 || targetVz !== 0;
      const rate = hasInput ? ACCEL : DECEL;
      const k = 1 - Math.exp(-dt * rate);
      p.vx += (targetVx - p.vx) * k;
      p.vz += (targetVz - p.vz) * k;
      if (!hasInput && Math.hypot(p.vx, p.vz) < 0.08) { p.vx = 0; p.vz = 0; }
    }

    const curSpeed = Math.hypot(p.vx, p.vz);
    const moving = curSpeed > 0.15;
    const running = curSpeed > WALK * 1.16;

    if (moving && !uiBlocked) {
      const nx = p.x + p.vx * dt;
      const nz = p.z + p.vz * dt;
      if (s.location === 'town') {
        if (canStand(nx, p.z, R) && !villagerAt(nx, p.z)) p.x = nx; else p.vx = 0;
        if (canStand(p.x, nz, R) && !villagerAt(p.x, nz)) p.z = nz; else p.vz = 0;
      } else if (s.location === 'home') {
        const lim = 2.68;
        const canIn = (tx: number, tz: number) => {
          if (tx < -lim || tx > lim || tz < -lim || tz > 3.1) return false;
          for (const f of s.homeFurniture) {
            if (Math.hypot(tx - f.x, tz - f.z) < 0.56) return false;
          }
          return true;
        };
        if (canIn(nx, p.z)) p.x = nx; else p.vx = 0;
        if (canIn(p.x, nz)) p.z = nz; else p.vz = 0;
        // Выход из дома при шаге на входную ступеньку!
        if (p.z > 2.86 && Math.abs(p.x) < 0.88 && !p.warping) {
          if (onPlayerHouseExitDuringIntro()) return;
          const exit = getHomeExitPosition();
          s.warpTo('town', exit.x, exit.z, exit.rot);
        }
      } else if (s.location === 'office') {
        const limX = 3.25, limZ = 2.95;
        if (nx >= -limX && nx <= limX) p.x = nx; else p.vx = 0;
        if (nz >= -0.25 && nz <= limZ) p.z = nz; else p.vz = 0;
        if (p.z > 2.78 && Math.abs(p.x) < 1.0 && !p.warping) {
          s.warpTo('town', 42.5, 11.5, Math.PI);
        }
      } else if (s.location === 'nook') {
        const canShop = (tx: number, tz: number) => {
          if (tx < -3.7 || tx > 3.55 || tz < -2.65 || tz > 3.05) return false;
          // Коллизии 3 стеллажей, кассы и ёлки
          const shelves = [
            { x: -0.95, z: -1.9, hw: 2.38, hd: 0.58 },
            { x: -0.9, z: -0.2, hw: 2.24, hd: 0.58 },
            { x: -1.3, z: 1.55, hw: 1.72, hd: 0.58 },
            { x: 3.0, z: 1.05, hw: 0.78, hd: 1.25 },
            { x: 3.05, z: -1.65, hw: 0.75, hd: 0.75 },
          ];
          for (const sh of shelves) {
            if (Math.abs(tx - sh.x) < sh.hw && Math.abs(tz - sh.z) < sh.hd) return false;
          }
          if (Math.hypot(tx - runtime.nook.x, tz - runtime.nook.z) < 0.62) return false;
          return true;
        };
        if (canShop(nx, p.z)) p.x = nx; else p.vx = 0;
        if (canShop(p.x, nz)) p.z = nz; else p.vz = 0;
        // Выход из Nook 'n' Go на коврике Welcome!
        if (p.z > 2.75 && Math.abs(p.x - 0.6) < 0.95 && !p.warping) {
          s.say(['Спасибо за визит! Заходите ещё, всегда рад вас видеть!'], 'Том Нук', '#a8e820', {
            onEnd: () => s.warpTo('town', 66.5, 30.5, 0),
          });
        }
      }

      if (t >= p.skidUntil && (targetVx !== 0 || targetVz !== 0)) {
        const desiredRot = Math.atan2(targetVx, targetVz);
        const diff = angleDiff(p.rot, desiredRot);
        p.turnBank += (Math.max(-1, Math.min(1, diff * 1.4)) - p.turnBank) * (1 - Math.exp(-dt * 10));
        p.rot = lerpAngle(p.rot, desiredRot, Math.min(1, dt * 16));
      } else {
        p.turnBank *= Math.exp(-dt * 10);
      }

      g.phase += dt * (running ? 16.5 : 12.2) * Math.min(1.15, curSpeed / WALK);
      g.stepAcc += curSpeed * dt;
      if (g.stepAcc > (running ? 1.22 : 0.98) && t >= p.skidUntil) {
        g.stepAcc = 0;
        const onStone = s.location !== 'town' || tileAtWorld(p.x, p.z) === T.PLAZA || tileAtWorld(p.x, p.z) === T.BRIDGE;
        audio.play(onStone ? 'step_stone' : 'step');
      }
      if (running && t >= p.skidUntil && s.location === 'town') {
        g.dustAcc += dt;
        if (g.dustAcc > 0.13) {
          g.dustAcc = 0;
          const bx = p.vx / curSpeed, bz = p.vz / curSpeed;
          spawnDust(
            p.x - bx * 0.25 + (Math.random() - 0.5) * 0.2,
            p.y + 0.11,
            p.z - bz * 0.25 + (Math.random() - 0.5) * 0.2,
            -bx * 0.35 + (Math.random() - 0.5) * 0.22,
            -bz * 0.35 + (Math.random() - 0.5) * 0.22,
            0.4,
          );
        }
      }
    } else {
      p.turnBank *= Math.exp(-dt * 10);
    }

    p.y = s.location === 'town' ? groundHeightAt(p.x, p.z) : 0;
    p.speed = curSpeed;
    p.moving = moving;
    p.running = running;

    // Бег через цветок: 30% шанс затоптать (AC:CF «Running across flowers gives a chance of destruction»)
    if (running && s.location === 'town' && t > g.cooldown) {
      const fl = flowerAtTile(Math.floor(p.x), Math.floor(p.z));
      if (fl && trampleCheck(fl)) {
        audio.play('pull');
        s.showToast('Вы затоптали цветок!');
        g.cooldown = t + 0.4;
      }
    }

    if (s.phase === 'start') {
      const targetRot = p.previewYaw + Math.sin(t * 0.85) * 0.2;
      p.rot = lerpAngle(p.rot, targetRot, Math.min(1, dt * 10));
      p.y = 0;
    }

    // --- Взаимодействия (улица / дом / Nook 'n' Go)
    let prompt = '';
    if (!uiBlocked && !busy && !inTransition) {
      if (fsh.state !== 'idle') {
        prompt = fsh.state === 'bite' ? 'E — ПОДСЕКАЙ!' : 'E — Вытянуть удочку';
        if (input.consumePress('KeyE') || input.consumePress('Space') || input.consumePress('Enter') || input.consumePress('KeyQ')) {
          handleFishingReel(t, s, g);
        }
      } else if (s.location === 'town') {
        const res = evalTownInteract(p, s);
        prompt = res.prompt;
        if (t > g.cooldown) {
          const pressedA = input.consumePress('KeyE') || input.consumePress('Space') || input.consumePress('Enter');
          const pressedB = input.consumePress('KeyQ') || input.consumePress('KeyF');
          if (pressedA) res.doA(t, g);
          else if (pressedB) res.doB(t, g);
        } else input.clearPressed();
      } else if (s.location === 'home') {
        const res = evalHomeInteract(p, s);
        prompt = res.prompt;
        if (t > g.cooldown) {
          const pressedA = input.consumePress('KeyE') || input.consumePress('Space') || input.consumePress('Enter');
          const pressedB = input.consumePress('KeyQ') || input.consumePress('KeyF');
          if (pressedA) res.doA(t, g);
          else if (pressedB) res.doB(t, g);
        } else input.clearPressed();
      } else if (s.location === 'nook') {
        const res = evalNookInteract(p, s);
        prompt = res.prompt;
        if (t > g.cooldown) {
          const pressedA = input.consumePress('KeyE') || input.consumePress('Space') || input.consumePress('Enter');
          if (pressedA) res.doA(t, g);
          else input.clearPressed();
        } else input.clearPressed();
      }
    } else {
      input.clearPressed();
    }

    if (prompt !== g.lastPrompt) { g.lastPrompt = prompt; s.setPrompt(prompt); }

    // --- Моргание и эмоции
    if (t >= g.nextBlink) { g.blinkStart = t; g.nextBlink = t + 2.8 + Math.random() * 3.0; }
    const be = t - g.blinkStart;
    let blinkTex: 'open' | 'half' | 'closed' | 'happy' = 'open';
    if (t < g.happyUntil) blinkTex = 'happy';
    else if (be >= 0 && be < 0.045) blinkTex = 'half';
    else if (be >= 0.045 && be < 0.13) blinkTex = 'closed';
    else if (be >= 0.13 && be < 0.175) blinkTex = 'half';

    const emoteObj = p.emote && t - p.emoteT < 1.35 ? { kind: p.emote, age: t - p.emoteT } : null;
    if (p.emote && !emoteObj) p.emote = null;

    if (rig) {
      rig.group.position.x = p.x;
      rig.group.position.z = p.z;
      rig.group.rotation.y = p.rot;
      animatePlayerRig(rig, {
        phase: g.phase,
        moving,
        running,
        speedRatio: Math.min(1, curSpeed / WALK),
        skidding: t < p.skidUntil,
        turnBank: p.turnBank,
        baseY: p.y,
        holdingTool: s.location === 'town' ? s.equippedTool : null,
        fishingState: fsh.state,
        action: g.action,
        // Реплику произносит собеседник (животное/Ровер/Пелли), а не игрок.
        // Поэтому диалог не должен запускать talk-анимацию и движение рта игрока.
        talking: false,
        happyT: t < g.happyUntil && g.happyStart > 0 && t - g.happyStart < 1.25 ? t - g.happyStart : -1,
        emote: emoteObj,
        t,
        blinkTex,
        mouthOpen: (g.action?.type === 'eat' && Math.sin(t * 16) > 0) || fsh.state === 'bite',
      });
    }

    // Синхронизируем 3D-инструмент прямо с анимированной костью правой руки (Rhand)!
    if (toolGroup.current && rig) {
      rig.toolAnchor.getWorldPosition(_p);
      toolGroup.current.position.copy(_p);
      toolGroup.current.rotation.order = 'YXZ';
      toolGroup.current.rotation.y = p.rot;
      let tiltX = 0;
      if (g.action?.type === 'dig') {
        const u = Math.min(1, (t - g.action.start) / g.action.duration);
        tiltX = u < 0.3 ? -0.9 * (u / 0.3) : u < 0.65 ? 0.65 : -0.45 * Math.sin(((u - 0.65) / 0.35) * Math.PI);
      } else if (g.action?.type === 'swing') {
        const u = Math.min(1, (t - g.action.start) / g.action.duration);
        tiltX = u < 0.3 ? -1.1 * (u / 0.3) : 1.05 * Math.sin(((u - 0.3) / 0.7) * Math.PI);
      } else if (fsh.state === 'bite') {
        tiltX = Math.sin(t * 42) * 0.15 + 0.25;
      } else if (fsh.state === 'reeling') {
        tiltX = -0.85;
      }
      toolGroup.current.rotation.x = tiltX;
    }

    // Поплавок рыбалки
    if (bobberRef.current) {
      const vis = fsh.state !== 'idle' && s.location === 'town';
      bobberRef.current.visible = vis;
      if (vis) {
        const dip = fsh.state === 'bite' ? -0.18 + Math.sin(t * 36) * 0.04 : Math.sin(t * 3.5) * 0.025;
        bobberRef.current.position.set(fsh.bobX, fsh.bobY + dip, fsh.bobZ);
      }
    }

    // Восклицательный знак «!» при поклёвке
    if (emoteSprite.current) {
      const show = fsh.state === 'bite' && s.location === 'town';
      emoteSprite.current.visible = show;
      if (show) {
        emoteSprite.current.position.set(p.x, p.y + 1.92 + Math.sin(t * 20) * 0.06, p.z);
      }
    }

    // Облачка пыли при беге и заносах
    if (dustMesh.current) {
      for (let i = dusts.current.length - 1; i >= 0; i--) {
        const d = dusts.current[i];
        d.age += dt;
        if (d.age >= d.max) { dusts.current.splice(i, 1); continue; }
        d.x += d.vx * dt; d.z += d.vz * dt; d.y += dt * 0.42;
      }
      for (let i = 0; i < MAX_DUST; i++) {
        const d = dusts.current[i];
        if (d) {
          const u = d.age / d.max;
          const sc = (0.45 + Math.sin(u * Math.PI) * 0.9) * (1 - u * 0.3);
          _m.compose(_p.set(d.x, d.y, d.z), _q, _s.set(sc, sc * 0.72, sc));
        } else {
          _m.compose(_p.set(0, -50, 0), _q, _s.setScalar(0.0001));
        }
        dustMesh.current.setMatrixAt(i, _m);
      }
      dustMesh.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <>
      {rig && <primitive object={rig.group} />}
      {equippedTool && location === 'town' && (
        <group ref={toolGroup}>
          <HandheldTool tool={equippedTool} />
        </group>
      )}
      {/* Поплавок при рыбалке */}
      <group ref={bobberRef} visible={false}>
        <mesh position={[0, 0.05, 0]} material={M('#e42838')}><sphereGeometry args={[0.09, 10, 8]} /></mesh>
        <mesh position={[0, -0.02, 0]} material={M('#ffffff')}><sphereGeometry args={[0.088, 10, 8]} /></mesh>
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.01, 0]}>
          <ringGeometry args={[0.14, 0.24, 16]} />
          <meshBasicMaterial color="#e8f6ff" transparent opacity={0.75} side={THREE.DoubleSide} />
        </mesh>
      </group>
      <sprite ref={emoteSprite} scale={[0.62, 0.62, 1]} visible={false}>
        <spriteMaterial map={biteTex} transparent depthTest={false} />
      </sprite>
      <instancedMesh ref={dustMesh} args={[dustGeo, dustMat, MAX_DUST]} frustumCulled={false} />
    </>
  );
}

function villagerAt(x: number, z: number): boolean {
  for (const v of runtime.villagers.values()) if (Math.hypot(v.x - x, v.z - z) < 0.62) return true;
  return false;
}

function handleFishingReel(t: number, s: ReturnType<typeof useGame.getState>, g: { cooldown: number; happyStart: number; happyUntil: number }) {
  const fsh = runtime.fishing;
  if (fsh.state === 'bite') {
    fsh.state = 'reeling';
    fsh.timer = t + 0.55;
    g.cooldown = t + 0.7;
    const pool = fsh.isPond ? (['fish_crawfish', 'fish_goldfish', 'fish_carp'] as const) : FISH_IDS;
    const fish = pool[Math.floor(Math.random() * pool.length)];
    const isNew = s.recordFish(fish);
    s.addStat('caught');
    audio.play('catch');
    g.happyStart = t;
    g.happyUntil = t + 1.3;
    if (s.addItem(fish, 1) === 0) {
      const extra = isNew ? ' (Новая запись в энциклопедии рыб!)' : '';
      s.say([`Ура! Вы поймали: ${ITEMS[fish].name}!${extra}`], undefined, undefined, { systemYellow: true });
      s.showToast(`Поймана рыба: ${ITEMS[fish].name}!`, fish);
    } else {
      s.say([`Вы поймали «${ITEMS[fish].name}», но карманы полны — пришлось отпустить!`], undefined, undefined, { systemYellow: true });
    }
    s.save();
  } else {
    fsh.state = 'idle';
    g.cooldown = t + 0.35;
    audio.play('splash');
  }
}

/** Игрок в колонне клеток перед дверью (door..door+2 к югу от неё) и смотрит в сторону дома (на север) */
function atDoorOf(h: { doorX: number; doorZ: number }, p: { x: number; z: number; rot: number }, fx: number, fz: number) {
  const dz = Math.cos(p.rot);
  const inColumn = fx === h.doorX && fz >= h.doorZ && fz <= h.doorZ + 2;
  return inColumn && dz < -0.35;
}

function evalTownInteract(p: { x: number; z: number; rot: number }, s: ReturnType<typeof useGame.getState>) {
  const dx = Math.sin(p.rot), dz = Math.cos(p.rot);
  const fx = Math.floor(p.x + dx * 0.92), fz = Math.floor(p.z + dz * 0.92);

  // Жители
  let bestV: string | null = null, bdV = 1.75;
  for (const v of runtime.villagers.values()) {
    const vx = v.x - p.x, vz = v.z - p.z, d = Math.hypot(vx, vz);
    if (d < bdV && (vx * dx + vz * dz) / Math.max(d, 0.01) > 0.25) { bestV = v.id; bdV = d; }
  }

  // Предметы и сорняки (кнопка B / Q)
  let bestItem: (typeof groundItems[number]) | null = null, bdI = 1.15;
  for (const it of groundItems) {
    if (it.picked || !it.rest) continue;
    const ix = it.x - p.x, iz = it.z - p.z, d = Math.hypot(ix, iz);
    if (d < bdI && (d < 0.62 || (ix * dx + iz * dz) / Math.max(d, 0.01) > 0.1)) { bestItem = it; bdI = d; }
  }
  const weed = weedAt.get(key(fx, fz)) ?? weedAt.get(key(Math.floor(p.x), Math.floor(p.z)));
  const holeFront = holeAt.get(key(fx, fz)) ?? holeAt.get(key(Math.floor(p.x + dx * 1.25), Math.floor(p.z + dz * 1.25)));
  // Дверь дома: берём клетку прямо перед игроком ИЛИ на шаг дальше (захват 2 клеток — как в AC:CF)
  const h = houseAt.get(key(fx, fz)) ?? houseAt.get(key(Math.floor(p.x + dx * 1.9), Math.floor(p.z + dz * 1.9)));
  const tr = treeAt.get(key(fx, fz)) ?? treeAt.get(key(Math.floor(p.x + dx * 1.4), Math.floor(p.z + dz * 1.4)));
  const water = s.equippedTool === 'rod' ? findWaterInFront(p.x, p.z, p.rot) : null;

  const isBoard = Math.abs(p.x - (BOARD.gx + 0.5)) < 1.35 && Math.abs(p.z - (BOARD.gz + 0.5)) < 1.35 && (fx === BOARD.gx && fz === BOARD.gz || Math.hypot(p.x - BOARD.gx - 0.5, p.z - BOARD.gz - 0.5) < 1.25);
  const isMail = (fx === MAILBOX.gx && fz === MAILBOX.gz) || Math.hypot(p.x - (MAILBOX.gx + 0.5), p.z - (MAILBOX.gz + 0.5)) < 1.05;
  const isHomeGyroid = fx === HOME_GYROID.gx && fz === HOME_GYROID.gz;

  let prompt = '';
  let doA = (_t: number, _g: { cooldown: number; action: Action | null; happyStart: number; happyUntil: number }) => {};
  let doB = (_t: number, _g: { cooldown: number; action: Action | null; happyStart: number; happyUntil: number }) => {};

  if (bestV) {
    const defName = runtime.villagers.has(bestV) ? 'Поговорить' : 'Поговорить';
    prompt = `E — ${defName}`;
    doA = (t, g) => {
      const v = runtime.villagers.get(bestV!);
      if (v) p.rot = Math.atan2(v.x - p.x, v.z - p.z);
      s.talkTo(bestV as VillagerId);
      g.cooldown = t + 0.55;
    };
  } else if (h && atDoorOf(h, p, fx, fz) && h.id === 'home') {
    prompt = s.introStage === 'walk_to_house' ? 'E — Осмотреть новый дом' : 'E — Войти в дом';
    doA = (t, g) => {
      g.cooldown = t + 0.8;
      if (onPlayerHouseEnterDuringIntro()) return;
      s.warpTo('home', 0, 2.25, Math.PI);
    };
  } else if (h && atDoorOf(h, p, fx, fz) && h.id === 'office') {
    prompt = s.introStage === 'walk_to_office' ? 'E — Войти в мэрию (Пелли ждёт вас!)' : 'E — Войти в мэрию';
    doA = (t, g) => {
      g.cooldown = t + 0.8;
      if (s.introStage === 'walk_to_office') {
        s.warpTo('office', 0, 2.1, Math.PI, () => onOfficeEnterDuringIntro());
        return;
      }
      s.warpTo('office', 0, 2.1, Math.PI, () => {
        useGame.getState().say([
          `Пелли: «Добро пожаловать в мэрию городка ${s.townName}! Здесь решаются все городские дела.`,
          'Если хотите изменить мелодию колокольчиков или узнать статус города — вы знаете, где нас найти!»',
        ], 'Pelly', '#c8e56a');
      });
    };
  } else if (h && atDoorOf(h, p, fx, fz) && h.id === 'nook') {
    prompt = "E — Войти в Nook 'n' Go";
    doA = (t, g) => {
      g.cooldown = t + 0.8;
      s.warpTo('nook', 0.6, 2.2, Math.PI, () => {
        useGame.getState().say([`Добро пожаловать, ${useGame.getState().playerName}! Заходите, осматривайтесь!`], 'Том Нук', '#a8e820');
      });
    };
  } else if (isMail) {
    const cnt = s.mailbox.filter(Boolean).length;
    prompt = cnt > 0 ? `E — Почта (${cnt})` : 'E — Почтовый ящик';
    doA = (t, g) => {
      audio.play('mail');
      s.openInventory('mail', 'pockets');
      g.cooldown = t + 0.4;
    };
  } else if (isBoard) {
    prompt = 'E — Доска объявлений';
    doA = (t, g) => {
      audio.play('board');
      s.setBoardOpen(true);
      g.cooldown = t + 0.4;
    };
  } else if (isHomeGyroid) {
    prompt = 'E — Сохранить игру';
    doA = (t, g) => {
      s.save();
      audio.play('gyroid');
      s.say([`Гироид: «Всё сохранено! Городок «${s.townName}» в надёжных руках!»`], 'Гироид', '#d8a26a');
      g.cooldown = t + 0.5;
    };
  } else if (h && atDoorOf(h, p, fx, fz)) {
    prompt = `E — ${h.owner}`;
    doA = (t, g) => {
      const lines: Record<string, string[]> = {
        police: ['Офицер Коппер: «Сегодня в городе всё спокойно. Ни одного происшествия!»'],
        station: ['Портер: «Поезд в пути! Приходите позже, если захотите отправиться в путешествие.»'],
        vacant: ['Свободный дом. Сегодня здесь никто не живёт.'],
      };
      s.say(lines[h.id] ?? [`${h.owner} сейчас гуляет по городу. Дверь заперта.`], h.owner);
      g.cooldown = t + 0.45;
    };
  } else if (fx === WELL.gx && fz === WELL.gz) {
    prompt = 'E — Колодец желаний';
    doA = (t, g) => {
      s.say([`Вы бросили монетку в колодец и пожелали процветания городу «${s.townName}»!`], 'Колодец желаний');
      g.cooldown = t + 0.5;
    };
  } else if (fx === DUMP_SIGN.gx && fz === DUMP_SIGN.gz) {
    prompt = 'E — Свалка';
    doA = (t, g) => {
      s.say(['Свалка: здесь иногда появляются бесплатные вещи — подбирайте клавишей Q!'], 'Свалка');
      g.cooldown = t + 0.45;
    };
  } else if (fx === DUMP_CAN.gx && fz === DUMP_CAN.gz) {
    prompt = 'E — Банка';
    doA = (t, g) => {
      s.say(['Старая жестяная банка у дома Бака. Внутри пусто.'], 'Банка');
      g.cooldown = t + 0.45;
    };
  } else if (tr && s.equippedTool !== 'axe') {
    prompt = 'E — Потрясти дерево';
    doA = (t, g) => {
      p.rot = Math.atan2(tr.gx + 0.5 - p.x, tr.gz + 0.5 - p.z);
      g.action = { type: 'shake', start: t, duration: 0.95 };
      g.cooldown = t + 1.0;
      emit('tree:shake', { id: tr.id, t });
      audio.play('shake');
      s.addStat('shaken');
    };
  } else if (water && s.equippedTool === 'rod') {
    prompt = 'E — Закинуть удочку';
    doA = (t, g) => {
      const fsh = runtime.fishing;
      fsh.state = 'casting';
      fsh.bobX = water.x;
      fsh.bobY = -0.44;
      fsh.bobZ = water.z;
      fsh.isPond = water.isPond;
      fsh.timer = t + 0.35;
      fsh.biteAt = t + 1.8 + Math.random() * 2.6;
      audio.play('swing');
      g.cooldown = t + 0.4;
    };
  } else if (s.equippedTool === 'watering_can') {
    // Лейка (как в AC:CF): поливает клетку перед игроком или ту, на которой он стоит.
    // В AC:CF поливается клетка под игроком; «watering the space between two flowers counts as watering both».
    const tx = flowerAtTile(fx, fz) ? fx : Math.floor(p.x);
    const tz = flowerAtTile(fx, fz) ? fz : Math.floor(p.z);
    const fl = flowerAtTile(tx, tz);
    if (fl) {
      const name = `${FLOWER_COLOR_RU[fl.color]} ${FLOWER_SPECIES_RU[fl.species].toLowerCase()}`.replace('красный анютины глазки', 'красные анютины глазки').replace('белый анютины глазки', 'белые анютины глазки').replace('жёлтый анютины глазки', 'жёлтые анютины глазки');
      prompt = fl.wilted ? `E — Полить увядший цветок (${name})` : `E — Полить цветок (${name})`;
      doA = (t, g) => {
        const wasWilted = fl.wilted;
        waterFlowerAt(tx, tz);
        g.action = { type: 'dig', start: t, duration: 0.56 };
        g.cooldown = t + 0.62;
        audio.play('splash');
        emit('flower:water', { gx: tx, gz: tz, t });
        if (wasWilted) { s.showToast('Цветок ожил! Продолжайте поливать, чтобы он не увядел'); g.happyStart = t + 0.3; g.happyUntil = t + 1.4; }
        else s.showToast('Цветок полит — завтра не увянет, и выше шанс гибрида');
        s.addStat('watered');
      };
    } else {
      prompt = 'E — Полить (встаньте рядом с цветком)';
      doA = (t, g) => {
        g.action = { type: 'dig', start: t, duration: 0.56 };
        g.cooldown = t + 0.62;
        audio.play('splash');
        emit('flower:water', { gx: tx, gz: tz, t });
        s.showToast('Здесь нет цветов — поливать нечего');
      };
    }
  } else if (s.equippedTool === 'shovel' && (holeFront || canDigAt(fx, fz))) {
    if (holeFront?.kind === 'buried') prompt = 'E — Откопать клад!';
    else if (holeFront?.kind === 'empty') prompt = 'E — Засыпать яму (или Tab → закопать фрукт)';
    else prompt = 'E — Выкопать яму';
    doA = (t, g) => {
      const tx = holeFront ? holeFront.gx : fx;
      const tz = holeFront ? holeFront.gz : fz;
      p.rot = Math.atan2(tx + 0.5 - p.x, tz + 0.5 - p.z);
      g.action = { type: 'dig', start: t, duration: 0.56 };
      g.cooldown = t + 0.62;
      const fl = flowerAtTile(tx, tz);
      if (fl) {
        removeFlower(fl.id);
        s.showToast('Цветок выкопан и уничтожен лопатой');
      }
      const res = digAt(tx, tz);
      if (res.status === 'dug') {
        audio.play('dig');
        emit('hole:dig', { gx: tx, gz: tz, t });
        s.addStat('dug');
      } else if (res.status === 'filled') {
        audio.play('bury');
        emit('hole:fill', { gx: tx, gz: tz, t });
      } else if (res.status === 'unearthed' && res.item) {
        audio.play('catch');
        emit('hole:dig', { gx: tx, gz: tz, t });
        s.addStat('dug');
        g.happyStart = t + 0.3;
        g.happyUntil = t + 1.4;
        if (s.addItem(res.item, 1, res.value) === 0) {
          s.showToast(`Найдено под землёй: ${itemName(res.item, res.value)}!`, res.item);
        } else {
          spawnGroundItem(res.item, tx + 0.5, tz + 0.5, { value: res.value ?? 0, rest: true });
          s.showToast('Находка на земле (карманы полны)', res.item);
        }
      } else {
        audio.play('error');
      }
    };
  } else if (s.equippedTool === 'net' || s.equippedTool === 'axe') {
    prompt = s.equippedTool === 'net' ? 'E — Взмахнуть сачком' : 'E — Взмахнуть топором';
    doA = (t, g) => {
      g.action = { type: 'swing', start: t, duration: 0.45 };
      g.cooldown = t + 0.52;
      audio.play('swing');
      if (s.equippedTool === 'net' && Math.random() < 0.35) {
        const bug = BUG_IDS[Math.floor(Math.random() * BUG_IDS.length)];
        const isNew = s.recordBug(bug);
        s.addStat('caught');
        if (s.addItem(bug, 1) === 0) {
          audio.play('catch');
          s.showToast(`Поймано: ${ITEMS[bug].name}${isNew ? ' (новое!)' : ''}`, bug);
          g.happyStart = t + 0.25; g.happyUntil = t + 1.25;
        }
      }
    };
  }

  // Действие B / Q: поднять предмет, сорвать сорняк или засыпать пустую яму ногой!
  if (bestItem) {
    if (!prompt) prompt = `Q — Поднять: ${itemName(bestItem.kind, bestItem.value)}`;
    doB = (t, g) => {
      if (!s.hasSpace(bestItem!.kind)) { s.say(['У вас нет места в карманах!']); audio.play('error'); g.cooldown = t + 0.45; return; }
      p.rot = Math.atan2(bestItem!.x - p.x, bestItem!.z - p.z);
      bestItem!.picked = true; bestItem!.pickT = t; bestItem!.pickFrom = { x: bestItem!.x, y: bestItem!.y, z: bestItem!.z };
      emit('item:pickup', { id: bestItem!.id, t });
      g.action = { type: 'pickup', start: t, duration: 0.44 };
      g.cooldown = t + 0.48;
      g.happyUntil = t + 0.48;
      s.addStat('picked');
    };
  } else if (weed && !weed.removed) {
    if (!prompt) prompt = 'Q — Сорвать сорняки';
    doB = (t, g) => {
      if (!s.hasSpace('weed')) { s.say(['У вас нет места в карманах!']); audio.play('error'); g.cooldown = t + 0.45; return; }
      g.action = { type: 'pull', start: t, duration: 0.64 };
      g.cooldown = t + 0.68;
      emit('weed:pull', { id: weed.id, t });
      audio.play('pull');
      s.addStat('weeds');
    };
  } else if (holeFront?.kind === 'empty') {
    doB = (t, g) => {
      fillHole(holeFront.gx, holeFront.gz);
      emit('hole:fill', { gx: holeFront.gx, gz: holeFront.gz, t });
      audio.play('bury');
      g.cooldown = t + 0.35;
    };
  }

  return { prompt, doA, doB };
}

function evalHomeInteract(p: { x: number; z: number; rot: number }, s: ReturnType<typeof useGame.getState>) {
  let near: (typeof s.homeFurniture[number]) | null = null, bd = 1.25;
  for (const f of s.homeFurniture) {
    const d = Math.hypot(f.x - p.x, f.z - p.z);
    if (d < bd) { near = f; bd = d; }
  }
  let prompt = '';
  let doA = (_t: number, _g: { cooldown: number; action: Action | null }) => {};
  let doB = (_t: number, _g: { cooldown: number; action: Action | null }) => {};

  if (near) {
    const def = ITEMS[near.id];
    if (near.id === 'radio') {
      prompt = 'E — Магнитофон (музыка) · Q — Убрать';
      doA = (t, g) => {
        g.cooldown = t + 0.45;
        const labels: Record<string, string> = {
          off: 'выключен', waltz: 'Уютный вальс', imperial: 'Имперский мотив (K.K.)', bossa: 'Ночная босса-нова',
        };
        s.say([`Сейчас играет: ${labels[s.homeRadio]}. Что включить?`], undefined, undefined, {
          systemYellow: true,
          choice: {
            at: 0,
            options: ['Имперский мотив (K.K.)', 'Уютный вальс', 'Ночная босса-нова', 'Выключить'],
            resolve: (i) => {
              const tracks = ['imperial', 'waltz', 'bossa', 'off'] as const;
              useGame.getState().setHomeRadio(tracks[i]);
              return [];
            },
          },
        });
      };
    } else if (near.id.startsWith('gyroid') || near.id === 'lamp' || near.id === 'tv') {
      prompt = `E — ${near.active ? 'Выключить' : 'Включить'} (${def.name}) · Q — Убрать`;
      doA = (t, g) => { s.toggleFurnitureActive(near!.uid); g.cooldown = t + 0.35; };
    } else {
      prompt = `Q — Убрать в карман (${def.name})`;
    }
    doB = (t, g) => {
      if (s.pickupFurniture(near!.uid)) {
        g.action = { type: 'pickup', start: t, duration: 0.4 };
        g.cooldown = t + 0.45;
      }
    };
  } else if (p.z > 2.2 && Math.abs(p.x) < 1.1) {
    prompt = 'E — Выйти на улицу';
    doA = (t, g) => {
      g.cooldown = t + 0.8;
      if (onPlayerHouseExitDuringIntro()) return;
      const exit = getHomeExitPosition();
      s.warpTo('town', exit.x, exit.z, exit.rot);
    };
  }
  return { prompt, doA, doB };
}

function evalNookInteract(p: { x: number; z: number; rot: number }, s: ReturnType<typeof useGame.getState>) {
  // Проверяем ближайший товар на полке
  let nearShop: (typeof s.shopItems[number]) | null = null, bdS = 1.2;
  for (const sh of s.shopItems) {
    if (sh.sold) continue;
    const d = Math.hypot(sh.x - p.x, sh.z - p.z);
    if (d < bdS) { nearShop = sh; bdS = d; }
  }
  const distNook = Math.hypot(runtime.nook.x - p.x, runtime.nook.z - p.z);

  let prompt = '';
  let doA = (_t: number, _g: { cooldown: number }) => {};

  if (nearShop) {
    const def = ITEMS[nearShop.itemId];
    prompt = `E — ${def.name} (${nearShop.price.toLocaleString('ru-RU')} колок.)`;
    doA = (t, g) => {
      g.cooldown = t + 0.5;
      const sh = nearShop!;
      // Живая примерка обоев или пола прямо в магазине — как в видео v3_s02.jpg!
      if (isWall(sh.itemId)) s.setShopPreview(sh.itemId as WallId, null);
      else if (isFloor(sh.itemId)) s.setShopPreview(null, sh.itemId as FloorId);
      const previewNote = (isWall(sh.itemId) || isFloor(sh.itemId))
        ? ' Вот, я примерил прямо в магазине — посмотрите, как здорово смотрится!'
        : '';
      s.say(
        [
          `Это «${def.name}»! ${def.desc}${previewNote}`,
          `Всего ${sh.price.toLocaleString('ru-RU')} колокольчиков! Секрет моей щедрости? Никому не скажу! Берёте?`,
        ],
        'Том Нук',
        '#a8e820',
        {
          choice: {
            at: 1,
            options: ['Я куплю это!', 'В другой раз...'],
            resolve: (pick) => {
              const stNow = useGame.getState();
              if (pick === 0) {
                if (stNow.bells < sh.price) {
                  audio.play('error');
                  return ['Ой-ой, боюсь, у вас не хватает колокольчиков, да-да!'];
                }
                if (!stNow.hasSpace(sh.itemId)) {
                  audio.play('error');
                  return ['Похоже, ваши карманы полны! Освободите слот или продайте мне что-нибудь.'];
                }
                stNow.buyShopItem(sh.slotId);
                return ['Огромное спасибо за покупку! Уверен, вещь прослужит вам долго, да-да!'];
              }
              return ['Нет?.. Ну что ж, ничего страшного! Осматривайтесь дальше!'];
            },
          },
          onEnd: () => useGame.getState().setShopPreview(null, null),
        },
      );
    };
  } else if (distNook < 1.85) {
    prompt = 'E — Поговорить с Томом Нуком (продать)';
    doA = (t, g) => {
      g.cooldown = t + 0.5;
      p.rot = Math.atan2(runtime.nook.x - p.x, runtime.nook.z - p.z);
      s.talkToNook();
    };
  } else if (p.z > 2.2 && Math.abs(p.x - 0.6) < 1.1) {
    prompt = 'E — Выйти в город';
    doA = (t, g) => {
      g.cooldown = t + 0.8;
      s.warpTo('town', 66.5, 30.5, 0);
    };
  }
  return { prompt, doA };
}
