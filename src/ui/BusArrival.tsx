/* Первое прибытие автобуса: оригинальные CHR0-клипы, настоящий игрок,
 *  автоматический выход на платформу, прощание с Ровером и отъезд. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { IntroStage } from '../game/types';
import { useGame } from '../game/store';
import { lerpAngle } from '../game/runtime';
import { groundHeightAt } from '../game/world';
import { BUS_ARRIVAL, BUS_DOOR, BUS_EXIT, BUS_SCALE } from '../game/layout';
import { applyStrAnim, buildStrRig, loadStrAssets, strReady, type StrRig } from '../three/strModels';
import { animatePlayerRig, createPlayerRig, preloadPlayerAssets, type AcPlayerRig } from '../three/acPlayerModels';
import Ground from '../three/Ground';
import Trees from '../three/Trees';
import Nature from '../three/Nature';
import Props from '../three/Props';

export type BusCutsceneStage = Extract<IntroStage,
  'bus_arrive' | 'bus_open' | 'bus_exit' | 'rover_farewell' | 'bus_close' | 'bus_departure'>;

const CLIP: Partial<Record<BusCutsceneStage, string>> = {
  bus_arrive: 'obj_bus_arrive',
  bus_open: 'obj_bus_open',
  bus_exit: 'obj_bus_plyout',
  bus_close: 'obj_bus_close',
  bus_departure: 'obj_bus_departure',
};
const DURATION: Partial<Record<BusCutsceneStage, number>> = {
  bus_arrive: 5.4,
  bus_open: 2.5,
  bus_exit: 3.4,
  bus_close: 2.7,
  bus_departure: 5.8,
};

// Та же ориентация, что у игровой камеры в Scene.tsx: yaw = 0, pitch = 40°.
// В катсцене меняем только позицию камеры, но не её поворот.
const GAMEPLAY_PITCH = (40 * Math.PI) / 180;
const GAMEPLAY_YAW = 0;

function CutscenePlayer({ stage, playerRef, doorWorld, stageProgress }: {
  stage: BusCutsceneStage;
  playerRef: MutableRefObject<AcPlayerRig | null>;
  doorWorld: MutableRefObject<THREE.Vector3>;
  stageProgress: MutableRefObject<number>;
}) {
  const gender = useGame((s) => s.gender);
  const boyHair = useGame((s) => s.boyHair);
  const variant = useGame((s) => s.boyHeadVariant);
  const color = useGame((s) => s.boyHairColor);
  const face = useGame((s) => s.faceStyle);
  const skin = useGame((s) => s.skinTone);
  const shoe = useGame((s) => s.shoeStyle);
  const shirt = useGame((s) => s.shirtPattern);
  const [rig, setRig] = useState<AcPlayerRig | null>(null);
  const camera = useThree((s) => s.camera);
  const animState = useRef<{
    stage: BusCutsceneStage | null;
    at: number;
    rot: number;
    x: number;
    z: number;
  }>({ stage: null, at: 0, rot: 0, x: BUS_DOOR.x, z: BUS_DOOR.z });

  useEffect(() => {
    let cancelled = false;
    let created: AcPlayerRig | null = null;
    void preloadPlayerAssets();
    void createPlayerRig(gender, { style: boyHair, variant, color, face, skin, shoe }).then((r) => {
      if (cancelled) { r.dispose(); return; }
      created = r;
      r.setPattern(shirt);
      // Сразу ставим idle: между загрузкой модели и первым кадром сцены
      // персонаж не должен мелькать в bind/T-pose.
      r.group.position.set(BUS_EXIT.x, 0, BUS_EXIT.z);
      r.group.rotation.y = 0;
      animatePlayerRig(r, {
        phase: 0, moving: false, running: false, speedRatio: 0, skidding: false,
        turnBank: 0, baseY: groundHeightAt(BUS_EXIT.x, BUS_EXIT.z), holdingTool: null,
        fishingState: 'idle', action: null, talking: false, happyT: -1, emote: null,
        t: 0, blinkTex: 'open', mouthOpen: false,
      });
      r.group.visible = false;
      playerRef.current = r;
      setRig(r);
    });
    return () => {
      cancelled = true;
      created?.dispose();
      playerRef.current = null;
      setRig(null);
    };
    // Внешность фиксируется Ровером до начала cutscene.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gender]);

  useFrame(({ clock }) => {
    if (!rig) return;
    const t = clock.elapsedTime;
    const visible = stage === 'bus_exit' || stage === 'rover_farewell' || stage === 'bus_departure';
    rig.group.visible = visible;
    if (!visible) return;

    // Таймер персонажа должен использовать то же время, что и R3F clock.
    // Ранее здесь смешивались clock.elapsedTime и performance.now(), из-за чего
    // прогресс поворота становился огромным отрицательным числом.
    if (animState.current.stage !== stage) {
      animState.current = {
        stage,
        at: t,
        rot: rig.group.rotation.y,
        x: stage === 'bus_exit' ? doorWorld.current.x : BUS_EXIT.x,
        z: stage === 'bus_exit' ? doorWorld.current.z : BUS_EXIT.z,
      };
      if (stage === 'bus_exit') rig.group.position.set(doorWorld.current.x, 0, doorWorld.current.z);
    }

    let moving = false;
    let speedRatio = 0;
    if (stage === 'bus_exit') {
      const u = Math.max(0, Math.min(1, stageProgress.current));
      const e = u * u * (3 - 2 * u);
      rig.group.position.set(
        animState.current.x + (BUS_EXIT.x - animState.current.x) * e,
        0,
        animState.current.z + (BUS_EXIT.z - animState.current.z) * e,
      );
      rig.group.rotation.y = 0;
      moving = u < 1;
      speedRatio = moving ? 0.72 : 0;
    } else {
      rig.group.position.set(BUS_EXIT.x, 0, BUS_EXIT.z);
      const target = stage === 'rover_farewell'
        ? Math.PI
        : Math.atan2(camera.position.x - BUS_EXIT.x, camera.position.z - BUS_EXIT.z);
      const u = Math.max(0, Math.min(1, (t - animState.current.at) / 0.7));
      rig.group.rotation.y = lerpAngle(animState.current.rot, target, u * u * (3 - 2 * u));
    }

    animatePlayerRig(rig, {
      phase: t * 8.2,
      moving,
      running: false,
      speedRatio,
      skidding: false,
      turnBank: 0,
      baseY: groundHeightAt(rig.group.position.x, rig.group.position.z),
      holdingTool: null,
      fishingState: 'idle',
      action: null,
      talking: stage === 'rover_farewell',
      happyT: -1,
      emote: null,
      t,
      blinkTex: t % 4.2 > 4.02 ? 'closed' : 'open',
      mouthOpen: false,
    });
  });

  return rig ? <primitive object={rig.group} /> : null;
}

function BusArrivalContent({ stage, onStageComplete }: {
  stage: BusCutsceneStage;
  onStageComplete: (stage: BusCutsceneStage) => void;
}) {
  const { camera, size, scene } = useThree();
  const [busRig, setBusRig] = useState<StrRig | null>(null);
  const playerRef = useRef<AcPlayerRig | null>(null);
  const stageStart = useRef(-1);
  const lastStage = useRef<BusCutsceneStage | null>(null);
  const completed = useRef(false);
  const cameraSnap = useRef(true);
  const stageProgress = useRef(0);
  const doorWorld = useRef(new THREE.Vector3(BUS_DOOR.x, 0, BUS_DOOR.z));
  const camPos = useMemo(() => new THREE.Vector3(), []);

  useLayoutEffect(() => {
    camera.rotation.order = 'YXZ';
    camera.rotation.set(-GAMEPLAY_PITCH, GAMEPLAY_YAW, 0);
  }, [camera]);

  useEffect(() => {
    let live = true;
    if (!strReady()) loadStrAssets().then(() => { if (live) setBusRig(buildStrRig('obj_bus', { scale: BUS_SCALE })); }).catch(console.error);
    else setBusRig(buildStrRig('obj_bus', { scale: BUS_SCALE }));
    return () => { live = false; busRig?.skeleton.dispose(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    stageStart.current = -1;
    completed.current = false;
    cameraSnap.current = true;
  }, [stage]);

  useEffect(() => {
    if (!window.location.hash.includes('debug')) return;
    (window as unknown as { __acArrival?: unknown }).__acArrival = { camera, scene, busRig, playerRef, doorWorld, stageProgress };
    return () => { delete (window as unknown as { __acArrival?: unknown }).__acArrival; };
  }, [camera, scene, busRig]);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    // Сбрасываем таймер синхронно в первом кадре новой стадии. Если ждать
    // useEffect, один кадр может увидеть u=1 от предыдущего клипа и
    // мгновенно перескочить через всю оставшуюся сцену.
    if (lastStage.current !== stage) {
      lastStage.current = stage;
      stageStart.current = -1;
      completed.current = false;
      cameraSnap.current = true;
    }
    if (stageStart.current < 0) {
      if (stage === 'bus_exit' && !playerRef.current) return;
      if (CLIP[stage] && !busRig) return;
      stageStart.current = clock.elapsedTime;
    }
    const elapsed = clock.elapsedTime - stageStart.current;
    const duration = DURATION[stage];
    const u = duration ? Math.max(0, Math.min(1, elapsed / duration)) : 0;
    stageProgress.current = u;
    const clip = CLIP[stage];
    if (busRig && clip) {
      applyStrAnim(busRig, clip, u);
      busRig.group.updateMatrixWorld(true);
      const doorIdx = busRig.boneNames.indexOf('j_door0');
      if (doorIdx >= 0) busRig.bones[doorIdx].getWorldPosition(doorWorld.current);
    }

    if (duration && u >= 1 && !completed.current) {
      completed.current = true;
      onStageComplete(stage);
    }

    // Ориентация фиксирована как в обычной игре. Во время сцены двигается
    // только позиция камеры; высота подобрана так, чтобы деревья не закрывали автобус.
    if (stage === 'bus_arrive') {
      const busX = BUS_ARRIVAL.x - 11.0 * (1 - u);
      camPos.set(busX + 3.0, 6.4, 11.5);
    } else if (stage === 'bus_departure') {
      camPos.set(BUS_ARRIVAL.x + 1.5, 6.4, 12.5);
    } else {
      camPos.set(BUS_ARRIVAL.x + 1.0, 6.4, 11.5);
    }
    if (cameraSnap.current) {
      camera.position.copy(camPos);
      cameraSnap.current = false;
    } else {
      const k = 1 - Math.exp(-dt * 4.5);
      camera.position.lerp(camPos, k);
    }
    if (size.width / Math.max(1, size.height) < 1) {
      camera.position.add(new THREE.Vector3(0, 1.0, 2.2));
    }
  }, -1);

  return (
    <>
      <color attach="background" args={['#9ed8f5']} />
      <fog attach="fog" args={['#b9e2f2', 28, 85]} />
      <hemisphereLight args={['#e8f6ff', '#6f8a55', 1.7]} />
      <directionalLight position={[8, 16, 10]} intensity={1.7} color="#fff4d8" />
      <Ground />
      <Trees />
      <Nature />
      <Props />
      {busRig && <primitive object={busRig.group} position={[BUS_ARRIVAL.x, 0, BUS_ARRIVAL.z]} />}
      <CutscenePlayer stage={stage} playerRef={playerRef} doorWorld={doorWorld} stageProgress={stageProgress} />
    </>
  );
}

export default function BusArrivalScene({ stage, onStageComplete }: {
  stage: BusCutsceneStage;
  onStageComplete: (stage: BusCutsceneStage) => void;
}) {
  return (
    <Canvas
      dpr={[1, 1.6]}
      camera={{ fov: 38, near: 0.1, far: 140, position: [17, 4, 12] }}
      gl={{ antialias: true, toneMapping: THREE.NoToneMapping }}
    >
      <BusArrivalContent stage={stage} onStageComplete={onStageComplete} />
    </Canvas>
  );
}
