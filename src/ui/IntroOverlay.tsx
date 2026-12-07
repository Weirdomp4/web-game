/* UI-обёртка вступления: неподвижный салон с Ровером → прибытие автобуса →
   высадка → прощание → отъезд и камера → мэрия → выбор дома → осмотр → Том Нук. */
import { useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { audio } from '../game/audio';
import { input } from '../game/input';
import { BusInteriorScene, HousePickMap } from './Intro';
import BusArrivalScene, { type BusCutsceneStage } from './BusArrival';
import {
  startRoverTalk, startRoverFarewell, startCameraTutorial, afterBusExit,
} from '../game/intro';
import { assignPlayerHouse, PLAYER_HOUSE_IDS, getPlayerHouse, acreOf, acreLabel } from '../game/world';
import RoverSetup from './RoverSetup';
import type { FloorId, WallId } from '../game/types';

function BusScene() {
  return (
    <div className="absolute inset-0 z-30">
      <Canvas dpr={[1, 1.75]} camera={{ fov: 58, near: 0.03, far: 20, position: [-0.2, 1.5, 0.3] }} gl={{ antialias: true, toneMapping: THREE.NoToneMapping }} onCreated={({ camera, scene }) => {
        camera.lookAt(-1.8, 1.15, 0);
        if (window.location.hash.includes('debug')) (window as unknown as { __acBus?: unknown }).__acBus = { camera, scene };
      }}>
        <color attach="background" args={['#151522']} />
        <hemisphereLight args={['#ffe9c8', '#3a2a1a', 1.0]} />
        <directionalLight position={[1.5, 3, 2]} intensity={0.75} color="#ffe2b8" />
        <BusInteriorScene />
      </Canvas>
    </div>
  );
}

function ObjectiveBanner() {
  const stage = useGame((s) => s.introStage);
  if (stage !== 'walk_to_office' && stage !== 'walk_to_house') return null;
  const home = getPlayerHouse();
  const a = acreOf(home.gx, home.gz);
  const text = stage === 'walk_to_office'
    ? 'Дойдите до мэрии на северной площади'
    : `Осмотрите выбранный дом · акр ${acreLabel(a.ac, a.ar)}`;
  return (
    <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 pointer-events-none anim-pop select-none">
      <div className="rounded-full bg-[#fdf6dc] border-[3px] border-[#fff9e6] shadow-[0_0_0_3px_#74b0ec,0_6px_14px_rgba(20,24,52,.35)] px-5 py-1 font-black text-[14px] text-bark whitespace-nowrap">
        {stage === 'walk_to_office' ? '🏛️' : '🏠'} {text}
      </div>
    </div>
  );
}

const HOUSE_DECOR: Record<string, { wall: WallId; floor: FloorId }> = {
  rooney: { wall: 'wall_library', floor: 'floor_tatami' },
  marina: { wall: 'wall_concrete', floor: 'floor_stone' },
  frita: { wall: 'wall_brick', floor: 'floor_citrus' },
  hazel: { wall: 'wall_library', floor: 'floor_citrus' },
};

const EXTERIOR_CUTSCENE = new Set<BusCutsceneStage>([
  'bus_arrive', 'bus_open', 'bus_exit', 'rover_farewell', 'bus_close', 'bus_departure',
]);

export default function IntroOverlay() {
  const phase = useGame((s) => s.phase);
  const stage = useGame((s) => s.introStage);
  const [showSetup, setShowSetup] = useState(false);
  const [setupStarted, setSetupStarted] = useState(false);
  const [departureDone, setDepartureDone] = useState(false);
  const [tutorialDone, setTutorialDone] = useState(false);
  const farewellStarted = useRef(false);
  const tutorialStarted = useRef(false);

  useEffect(() => {
    input.setCapture(() => {
      const s = useGame.getState();
      return s.phase === 'playing' || (s.phase === 'intro' && ['walk_to_office', 'walk_to_house', 'house_preview'].includes(s.introStage));
    });
  }, []);

  useEffect(() => {
    if (phase === 'start' || stage === 'title') {
      setShowSetup(false);
      setSetupStarted(false);
      setDepartureDone(false);
      setTutorialDone(false);
      farewellStarted.current = false;
      tutorialStarted.current = false;
    }
  }, [phase, stage]);

  useEffect(() => {
    if (phase !== 'intro') return;
    if (stage === 'rover_talk' && !setupStarted) {
      setSetupStarted(true);
      startRoverTalk(() => setShowSetup(true));
    }
    if (stage === 'rover_farewell' && !farewellStarted.current) {
      farewellStarted.current = true;
      startRoverFarewell(() => useGame.getState().setIntroStage('bus_close'));
    }
    if (stage === 'bus_departure' && !tutorialStarted.current) {
      tutorialStarted.current = true;
      setDepartureDone(false);
      setTutorialDone(false);
      startCameraTutorial(() => setTutorialDone(true));
    }
  }, [phase, stage, setupStarted]);

  useEffect(() => {
    if (stage === 'bus_departure' && departureDone && tutorialDone) afterBusExit();
  }, [stage, departureDone, tutorialDone]);

  const finishAppearance = (name: string, town: string) => {
    const g = useGame.getState();
    g.setNames(name, town);
    setShowSetup(false);
    audio.play('door');
    g.setIntroStage('bus_arrive');
  };

  const chooseHouse = (index: number) => {
    const houseId = PLAYER_HOUSE_IDS[index];
    if (!houseId) return;
    const g = useGame.getState();
    assignPlayerHouse(houseId);
    const decor = HOUSE_DECOR[houseId];
    useGame.setState({ introHouseIdx: index, homeHouseId: houseId, ...decor });
    g.setIntroStage('office_talk');
    audio.play('ui_close');
    g.say([
      `An excellent choice! Your new house is in acre ${acreLabel(acreOf(getPlayerHouse().gx, getPlayerHouse().gz).ac, acreOf(getPlayerHouse().gx, getPlayerHouse().gz).ar)}.`,
      'Go on and take a look inside! Tom Nook will be waiting outside when you come back out.',
    ], 'Pelly', '#c8e56a', {
      onEnd: () => g.warpTo('town', 42.5, 11.5, Math.PI, () => g.setIntroStage('walk_to_house')),
    });
  };

  const onCutsceneComplete = (done: BusCutsceneStage) => {
    const g = useGame.getState();
    if (done === 'bus_arrive') g.setIntroStage('bus_open');
    else if (done === 'bus_open') g.setIntroStage('bus_exit');
    else if (done === 'bus_exit') g.setIntroStage('rover_farewell');
    else if (done === 'bus_close') g.setIntroStage('bus_departure');
    else if (done === 'bus_departure') setDepartureDone(true);
  };

  if (phase !== 'intro') return null;
  const exterior = EXTERIOR_CUTSCENE.has(stage as BusCutsceneStage);

  return (
    <>
      {stage === 'rover_talk' && <BusScene />}
      {exterior && (
        <div className="absolute inset-0 z-30 anim-fade">
          <BusArrivalScene stage={stage as BusCutsceneStage} onStageComplete={onCutsceneComplete} />
        </div>
      )}
      {stage === 'rover_talk' && showSetup && <RoverSetup onComplete={finishAppearance} />}
      {stage === 'pick_house' && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/55 anim-fade px-3">
          <div className="text-center">
            <div className="ac-map-rover-line">Pelly: «Which house would you like? Choose carefully—this location will be yours!»</div>
            <HousePickMap onPick={chooseHouse} />
          </div>
        </div>
      )}
      <ObjectiveBanner />
    </>
  );
}
