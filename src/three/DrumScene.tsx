/* Новый прототип карты.
 *  Старый город и его файлы сохранены, но здесь намеренно рендерится только
 *  персонаж на горизонтальном барабане. Ось барабана — X. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { runtime } from '../game/runtime';
import { input } from '../game/input';
import { DRUM_CENTER_Y, DRUM_LENGTH, DRUM_RADIUS, DRUM_TOP_Y, resetDrum, updateDrum } from '../game/drum';
import { animatePlayerRig, createPlayerRig, preloadPlayerAssets, type AcPlayerRig } from './acPlayerModels';

const GAMEPLAY_PITCH = (24 * Math.PI) / 180;
// Камера задаётся относительно ног персонажа, а не центра барабана.
// По горизонтали смещения нет: персонаж всегда строго по центру кадра.
const CAMERA_OFFSET_FROM_PLAYER: [number, number, number] = [0, 5.2, 10.5];

function makeDrumTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dce8cf';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Секции по окружности: хорошо видно любое вращение барабана.
  const sectors = 16;
  const sw = canvas.width / sectors;
  for (let i = 0; i < sectors; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#dce8cf' : '#d2e1c3';
    ctx.fillRect(i * sw, 0, sw, canvas.height);
  }

  // Сетка-карта будущего мира.
  ctx.strokeStyle = 'rgba(61, 82, 70, 0.20)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= canvas.width; x += 64) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
  }
  for (let y = 0; y <= canvas.height; y += 64) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
  }

  // Две контрастные метки для чтения угла без HUD.
  ctx.fillStyle = '#ef9b4a';
  ctx.fillRect(0, 0, 34, canvas.height);
  ctx.fillStyle = '#5b9bd5';
  ctx.fillRect(canvas.width / 2 - 17, 0, 34, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function DrumWorld() {
  const { camera, scene, size } = useThree();
  const gender = useGame((s) => s.gender);
  const boyHair = useGame((s) => s.boyHair);
  const variant = useGame((s) => s.boyHeadVariant);
  const color = useGame((s) => s.boyHairColor);
  const face = useGame((s) => s.faceStyle);
  const skin = useGame((s) => s.skinTone);
  const shoe = useGame((s) => s.shoeStyle);
  const shirt = useGame((s) => s.shirtPattern);

  const [rig, setRig] = useState<AcPlayerRig | null>(null);
  const drumRef = useRef<THREE.Group>(null);
  const playerRef = useRef<AcPlayerRig | null>(null);
  const shadowRef = useRef<THREE.Mesh>(null);

  const texture = useMemo(makeDrumTexture, []);
  const geometry = useMemo(() => {
    const g = new THREE.CylinderGeometry(DRUM_RADIUS, DRUM_RADIUS, DRUM_LENGTH, 64, 1, false);
    g.rotateZ(Math.PI / 2); // исходная ось Y становится осью X
    return g;
  }, []);
  const materials = useMemo(() => ({
    side: new THREE.MeshStandardMaterial({ map: texture, roughness: 0.92, metalness: 0.0 }),
    cap: new THREE.MeshStandardMaterial({ color: '#52665a', roughness: 0.82 }),
    rim: new THREE.MeshStandardMaterial({ color: '#35423e', roughness: 0.7, metalness: 0.15 }),
  }), [texture]);

  useEffect(() => () => {
    texture.dispose();
    geometry.dispose();
    materials.side.dispose();
    materials.cap.dispose();
    materials.rim.dispose();
  }, [texture, geometry, materials]);

  useEffect(() => {
    let cancelled = false;
    let created: AcPlayerRig | null = null;
    void preloadPlayerAssets();
    void createPlayerRig(gender, { style: boyHair, variant, color, face, skin, shoe }).then((r) => {
      if (cancelled) { r.dispose(); return; }
      created = r;
      r.setPattern(shirt);
      r.group.position.set(0, DRUM_TOP_Y, 0);
      r.group.rotation.y = runtime.drum.playerRot;
      animatePlayerRig(r, {
        phase: 0, moving: false, running: false, speedRatio: 0, skidding: false,
        turnBank: 0, baseY: DRUM_TOP_Y, holdingTool: null, fishingState: 'idle',
        action: null, talking: false, happyT: -1, emote: null, t: 0,
        blinkTex: 'open', mouthOpen: false,
      });
      playerRef.current = r;
      setRig(r);
    });
    return () => {
      cancelled = true;
      created?.dispose();
      playerRef.current = null;
      setRig(null);
    };
    // Внешность для прототипа фиксируется при запуске.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gender]);

  useLayoutEffect(() => {
    camera.rotation.order = 'YXZ';
    camera.rotation.set(-GAMEPLAY_PITCH, 0, 0);
    camera.position.set(
      CAMERA_OFFSET_FROM_PLAYER[0],
      DRUM_TOP_Y + CAMERA_OFFSET_FROM_PLAYER[1],
      CAMERA_OFFSET_FROM_PLAYER[2],
    );
    runtime.camera.pitch = GAMEPLAY_PITCH;
    runtime.camera.yaw = 0;
    runtime.camera.snap = false;
    resetDrum();
  }, [camera]);

  useEffect(() => {
    if (!window.location.hash.includes('debug')) return;
    (window as unknown as { __acDrum?: unknown }).__acDrum = {
      runtime, input, camera, scene, drumRef, playerRef,
      constants: { radius: DRUM_RADIUS, length: DRUM_LENGTH, topY: DRUM_TOP_Y },
    };
    return () => { delete (window as unknown as { __acDrum?: unknown }).__acDrum; };
  }, [camera, scene, rig]);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    updateDrum(dt, !useGame.getState().paused);

    if (drumRef.current) drumRef.current.rotation.x = runtime.drum.angle;

    if (rig) {
      rig.group.position.set(runtime.drum.playerX, DRUM_TOP_Y, 0);
      rig.group.rotation.y = runtime.drum.playerRot;
      const t = clock.elapsedTime;
      animatePlayerRig(rig, {
        phase: runtime.drum.phase,
        moving: runtime.drum.moving,
        running: runtime.drum.running,
        speedRatio: runtime.drum.speedRatio,
        skidding: false,
        turnBank: 0,
        baseY: DRUM_TOP_Y,
        holdingTool: null,
        fishingState: 'idle',
        action: null,
        talking: false,
        happyT: -1,
        emote: null,
        t,
        blinkTex: t % 4.2 > 4.02 ? 'closed' : 'open',
        mouthOpen: false,
      });
    }

    if (shadowRef.current) {
      shadowRef.current.position.x = runtime.drum.playerX;
      shadowRef.current.visible = !!rig;
    }

    // Как и в обычной игре: поворот камеры фиксирован, меняется только позиция.
    const portrait = size.width / Math.max(1, size.height) < 1;
    const targetY = DRUM_TOP_Y + CAMERA_OFFSET_FROM_PLAYER[1] + (portrait ? 1.2 : 0);
    const targetZ = CAMERA_OFFSET_FROM_PLAYER[2] + (portrait ? 2.2 : 0);
    const k = 1 - Math.exp(-dt * 6);
    // X копируется точно, без смещения и сглаживания — персонаж строго по центру.
    camera.position.x = runtime.drum.playerX;
    camera.position.y += (targetY - camera.position.y) * k;
    camera.position.z += (targetZ - camera.position.z) * k;
  }, -1);

  return (
    <>
      <color attach="background" args={['#bfe3f2']} />
      <fog attach="fog" args={['#bfe3f2', 28, 70]} />
      <hemisphereLight args={['#eaf7ff', '#60745d', 1.7]} />
      <directionalLight
        position={[5, 11, 7]}
        intensity={2.1}
        color="#fff4dc"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
      />

      <group ref={drumRef} position={[0, DRUM_CENTER_Y, 0]}>
        <mesh geometry={geometry} material={[materials.side, materials.cap, materials.cap]} castShadow receiveShadow />
        <mesh rotation={[0, 0, Math.PI / 2]} material={materials.rim} castShadow>
          <cylinderGeometry args={[0.18, 0.18, DRUM_LENGTH + 0.55, 24]} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh
            key={side}
            position={[side * (DRUM_LENGTH / 2 + 0.02), 0, 0]}
            rotation={[0, Math.PI / 2, 0]}
            material={materials.rim}
            castShadow
          >
            <torusGeometry args={[DRUM_RADIUS + 0.015, 0.045, 8, 64]} />
          </mesh>
        ))}
      </group>

      <mesh ref={shadowRef} position={[0, DRUM_TOP_Y + 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.34, 32]} />
        <meshBasicMaterial color="#20352c" transparent opacity={0.2} depthWrite={false} />
      </mesh>

      {rig && <primitive object={rig.group} />}
    </>
  );
}

export default function DrumScene() {
  return (
    <Canvas
      dpr={[1, 1.75]}
      shadows
      camera={{ fov: 45, near: 0.1, far: 120, position: [0, DRUM_TOP_Y + 5.2, 10.5] }}
      gl={{ antialias: true, toneMapping: THREE.NoToneMapping, powerPreference: 'high-performance' }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <DrumWorld />
    </Canvas>
  );
}
