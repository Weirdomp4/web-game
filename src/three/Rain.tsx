/* Дождь: наклонённые капли вокруг игрока + расходящиеся круги на земле.
   Рисуется только в городе и только когда погода === 'rain'. */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { runtime } from '../game/runtime';

const DROP_COUNT = 1000;
const SPAN_X = 46;
const SPAN_Z = 40;
const HEIGHT = 23;
const WIND = 2.4; // лёгкий снос капель по X
const RIPPLE_COUNT = 34;

function makeStreakTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, 'rgba(205,222,255,0)');
  grad.addColorStop(0.45, 'rgba(214,228,255,0.9)');
  grad.addColorStop(1, 'rgba(205,222,255,0)');
  g.fillStyle = grad;
  g.fillRect(6, 0, 4, 64);
  return new THREE.CanvasTexture(c);
}

function makeRippleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d')!;
  g.strokeStyle = 'rgba(226,238,255,0.95)';
  g.lineWidth = 5;
  g.beginPath();
  g.arc(32, 32, 23, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = 'rgba(226,238,255,0.4)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(32, 32, 14, 0, Math.PI * 2);
  g.stroke();
  return new THREE.CanvasTexture(c);
}

function RainDrops() {
  const ref = useRef<THREE.Points>(null);
  const tex = useMemo(makeStreakTexture, []);
  const data = useMemo(() => {
    const pos = new Float32Array(DROP_COUNT * 3);
    const speeds = new Float32Array(DROP_COUNT);
    const px = runtime.player.x, pz = runtime.player.z;
    for (let i = 0; i < DROP_COUNT; i++) {
      pos[i * 3] = px + (Math.random() - 0.5) * SPAN_X;
      pos[i * 3 + 1] = Math.random() * HEIGHT;
      pos[i * 3 + 2] = pz + (Math.random() - 0.5) * SPAN_Z;
      speeds[i] = 16 + Math.random() * 8;
    }
    return { pos, speeds };
  }, []);

  useFrame((_, rawDt) => {
    const pts = ref.current;
    if (!pts) return;
    const dt = Math.min(rawDt, 0.05);
    const px = runtime.player.x, pz = runtime.player.z;
    const attr = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < DROP_COUNT; i++) {
      const j = i * 3;
      arr[j + 1] -= data.speeds[i] * dt;
      arr[j] -= WIND * dt;
      // Капля упала или отстала от игрока — возвращаем в «тучу» над ним
      if (arr[j + 1] < 0 || Math.abs(arr[j] - px) > SPAN_X * 0.62 || Math.abs(arr[j + 2] - pz) > SPAN_Z * 0.62) {
        arr[j] = px + (Math.random() - 0.5) * SPAN_X;
        arr[j + 1] = HEIGHT - Math.random() * 3;
        arr[j + 2] = pz + (Math.random() - 0.5) * SPAN_Z;
      }
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={ref} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[data.pos, 3]} />
      </bufferGeometry>
      <pointsMaterial
        map={tex}
        size={0.42}
        transparent
        opacity={0.55}
        depthWrite={false}
        color="#d6e4ff"
        sizeAttenuation
      />
    </points>
  );
}

function RainRipples() {
  const tex = useMemo(makeRippleTexture, []);
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const seeds = useMemo(() => Array.from({ length: RIPPLE_COUNT }, () => ({
    phase: Math.random(),
    speed: 0.85 + Math.random() * 0.75,
    dx: (Math.random() - 0.5) * 38,
    dz: (Math.random() - 0.5) * 32,
  })), []);

  useFrame((state) => {
    const px = runtime.player.x, pz = runtime.player.z;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < RIPPLE_COUNT; i++) {
      const m = refs.current[i];
      if (!m) continue;
      const seed = seeds[i];
      const u = (t * seed.speed + seed.phase) % 1;
      m.position.set(px + seed.dx, 0.045, pz + seed.dz);
      const sc = 0.22 + u * 1.05;
      m.scale.set(sc, sc, 1);
      (m.material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.38;
    }
  });

  return (
    <>
      {seeds.map((_, i) => (
        <mesh key={i} ref={(el) => { refs.current[i] = el; }} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={tex} transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}
    </>
  );
}

export default function Rain() {
  const weather = useGame((s) => s.weather);
  if (weather !== 'rain') return null;
  return (
    <group>
      <RainDrops />
      <RainRipples />
    </group>
  );
}
