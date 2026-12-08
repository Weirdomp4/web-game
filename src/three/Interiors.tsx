/* 3D-интерьеры из видео:
   1) Ваш дом (hi_house.jpg): комната 6×6 в тёмной пустоте, окна со световыми лучами,
      переключатель света (Z), поворот камеры (C), сменные обои и пол, магнитофон, торт, ТВ и танцующие гироиды!
   2) Магазин Nook 'n' Go (hi_nook.jpg): зелёный клетчатый пол, полки с 3D-товарами,
      примерка обоев/полов прямо на стенах/полу, рождественская ёлка, касса и Том Нук, который следует за игроком! */
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { TX, MAT } from '../game/assets';
import { runtime, lerpAngle } from '../game/runtime';
import { M } from './Characters';
import { GroundItemMesh } from './GroundItems';
import type { FurnId, PlacedFurniture } from '../game/types';

/** 3D-модель мебели для дома и витрин Nook 'n' Go */
function FurnitureModel({ id, active = true }: { id: FurnId; active?: boolean }) {
  const gyRef = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Mesh>(null);
  const armR = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (!gyRef.current) return;
    if (active) {
      const t = clock.elapsedTime;
      const offset = id === 'gyroid_blue' ? 1.5 : id === 'gyroid_green' ? 3.1 : 0;
      const b = Math.abs(Math.sin(t * 6.2 + offset));
      gyRef.current.position.y = b * 0.14;
      gyRef.current.scale.set(1 + (1 - b) * 0.08, 0.92 + b * 0.14, 1 + (1 - b) * 0.08);
      gyRef.current.rotation.z = Math.sin(t * 3.1 + offset) * 0.1;
      if (armL.current && armR.current) {
        armL.current.rotation.z = 0.55 + Math.sin(t * 6.2 + offset) * 0.75;
        armR.current.rotation.z = -0.55 - Math.sin(t * 6.2 + offset) * 0.75;
      }
    } else {
      gyRef.current.position.y = 0;
      gyRef.current.scale.set(1, 1, 1);
      gyRef.current.rotation.z = 0;
    }
  });

  switch (id) {
    case 'gyroid':
    case 'gyroid_blue':
    case 'gyroid_green': {
      const body = id === 'gyroid_blue' ? '#2c7ad8' : id === 'gyroid_green' ? '#4fa440' : '#d8ba34';
      const hat = id === 'gyroid_blue' ? '#1c4f9c' : id === 'gyroid_green' ? '#8c4c28' : '#7a5c22';
      const stripe = id === 'gyroid_blue' ? '#7cd2ff' : id === 'gyroid_green' ? '#b8f06a' : '#fff08a';
      return (
        <group ref={gyRef}>
          <mesh position={[0, 0.44, 0]} material={M(body)}><cylinderGeometry args={[0.22, 0.27, 0.88, 10]} /></mesh>
          <mesh position={[0, 0.22, 0]} material={M(stripe)}><cylinderGeometry args={[0.255, 0.265, 0.12, 10]} /></mesh>
          <mesh position={[0, 0.92, 0]} material={M(hat)}><coneGeometry args={[0.26, 0.26, 10]} /></mesh>
          {[-0.085, 0.085].map((x) => (
            <mesh key={x} position={[x, 0.64, 0.21]} material={M('#1a1414')}><sphereGeometry args={[0.045, 7, 7]} /></mesh>
          ))}
          <mesh position={[0, 0.46, 0.215]} scale={[0.9, 1.5, 0.6]} material={M('#1a1414')}><sphereGeometry args={[0.055, 7, 7]} /></mesh>
          <mesh ref={armL} position={[-0.27, 0.52, 0]} rotation={[0, 0, 0.6]} material={M(body)}>
            <capsuleGeometry args={[0.06, 0.22, 4, 6]} />
          </mesh>
          <mesh ref={armR} position={[0.27, 0.52, 0]} rotation={[0, 0, -0.6]} material={M(body)}>
            <capsuleGeometry args={[0.06, 0.22, 4, 6]} />
          </mesh>
        </group>
      );
    }
    case 'chair':
      return (
        <group>
          <mesh position={[0, 0.36, 0]} material={M('#be864c')}><boxGeometry args={[0.62, 0.09, 0.62]} /></mesh>
          <mesh position={[0, 0.72, -0.26]} material={M('#be864c')}><boxGeometry args={[0.62, 0.66, 0.09]} /></mesh>
          {[[-0.24, -0.24], [0.24, -0.24], [-0.24, 0.24], [0.24, 0.24]].map(([x, z], i) => (
            <mesh key={i} position={[x, 0.18, z]} material={M('#8e5c30')}><cylinderGeometry args={[0.04, 0.04, 0.36, 6]} /></mesh>
          ))}
        </group>
      );
    case 'table':
      return (
        <group>
          <mesh position={[0, 0.44, 0]} material={M('#c8925a')}><boxGeometry args={[0.92, 0.09, 0.68]} /></mesh>
          {[[-0.38, -0.26], [0.38, -0.26], [-0.38, 0.26], [0.38, 0.26]].map(([x, z], i) => (
            <mesh key={i} position={[x, 0.22, z]} material={M('#98663a')}><cylinderGeometry args={[0.045, 0.045, 0.44, 6]} /></mesh>
          ))}
          {/* Дневник на столике (как в hi_house.jpg!) */}
          <mesh position={[0, 0.51, 0]} rotation={[0, 0.2, 0]} material={M('#4f9cc8')}><boxGeometry args={[0.38, 0.06, 0.3]} /></mesh>
          <mesh position={[0.14, 0.55, 0.05]} rotation={[0, 0.6, Math.PI / 2]} material={M('#d83a3a')}><cylinderGeometry args={[0.018, 0.018, 0.24, 6]} /></mesh>
        </group>
      );
    case 'lamp':
      return (
        <group>
          <mesh position={[0, 0.04, 0]} material={M('#5a4636')}><cylinderGeometry args={[0.24, 0.26, 0.08, 10]} /></mesh>
          <mesh position={[0, 0.66, 0]} material={M('#7c6048')}><cylinderGeometry args={[0.035, 0.035, 1.24, 8]} /></mesh>
          <mesh position={[0, 1.32, 0]}>
            <coneGeometry args={[0.32, 0.42, 10]} />
            <meshLambertMaterial color="#f6e29c" emissive="#ffd468" emissiveIntensity={active ? 0.65 : 0.05} />
          </mesh>
        </group>
      );
    case 'cake':
      return (
        <group>
          {/* зелёная подставка */}
          <mesh position={[0, 0.28, 0]} material={M('#52b448')}><cylinderGeometry args={[0.42, 0.14, 0.1, 10]} /></mesh>
          <mesh position={[0, 0.14, 0]} material={M('#3e8e38')}><cylinderGeometry args={[0.09, 0.18, 0.28, 8]} /></mesh>
          {/* торт */}
          <mesh position={[0, 0.5, 0]} material={M('#fff7f2')}><boxGeometry args={[0.68, 0.36, 0.56]} /></mesh>
          <mesh position={[0, 0.5, 0]} material={M('#f2789a')}><boxGeometry args={[0.7, 0.08, 0.58]} /></mesh>
          {/* свечи с огоньками */}
          {[[-0.2, -0.14], [0, -0.14], [0.2, -0.14], [-0.2, 0.14], [0, 0.14], [0.2, 0.14]].map(([x, z], i) => (
            <group key={i} position={[x, 0.76, z]}>
              <mesh material={M(i % 2 === 0 ? '#e63a4a' : '#3a7ce6')}><cylinderGeometry args={[0.022, 0.022, 0.18, 6]} /></mesh>
              <mesh position={[0, 0.12, 0]}><sphereGeometry args={[0.032, 6, 6]} /><meshBasicMaterial color="#ffe45a" /></mesh>
            </group>
          ))}
        </group>
      );
    case 'radio':
      return (
        <group>
          <mesh position={[0, 0.18, 0]} material={M('#9a724a')}><boxGeometry args={[0.88, 0.36, 0.48]} /></mesh>
          {/* бумбокс-магнитофон (как в hi_house.jpg!) */}
          <mesh position={[0, 0.54, 0]} material={M('#4d6ea8')}><boxGeometry args={[0.78, 0.38, 0.32]} /></mesh>
          <mesh position={[-0.24, 0.53, 0.17]} rotation={[Math.PI / 2, 0, 0]} material={M('#222a3a')}><cylinderGeometry args={[0.11, 0.11, 0.03, 12]} /></mesh>
          <mesh position={[0.24, 0.53, 0.17]} rotation={[Math.PI / 2, 0, 0]} material={M('#222a3a')}><cylinderGeometry args={[0.11, 0.11, 0.03, 12]} /></mesh>
          <mesh position={[0, 0.52, 0.17]} material={M('#d6e0f0')}><boxGeometry args={[0.2, 0.14, 0.02]} /></mesh>
          {/* антенна */}
          <mesh position={[0.28, 0.92, -0.08]} rotation={[0, 0, -0.35]} material={M('#d8dce4')}><cylinderGeometry args={[0.012, 0.012, 0.52, 6]} /></mesh>
        </group>
      );
    case 'tv':
      return (
        <group>
          {[[-0.28, -0.18], [0.28, -0.18], [-0.28, 0.18], [0.28, 0.18]].map(([x, z], i) => (
            <mesh key={i} position={[x, 0.14, z]} material={M('#5a321e')}><cylinderGeometry args={[0.035, 0.025, 0.28, 6]} /></mesh>
          ))}
          <mesh position={[0, 0.58, 0]} material={M('#b83c32')}><boxGeometry args={[0.84, 0.64, 0.52]} /></mesh>
          <mesh position={[-0.08, 0.6, 0.27]}>
            <planeGeometry args={[0.56, 0.42]} />
            <meshLambertMaterial color={active ? '#a8d8e8' : '#3a4248'} emissive={active ? '#4688a8' : '#000'} emissiveIntensity={active ? 0.5 : 0} />
          </mesh>
          <mesh position={[0.31, 0.68, 0.27]} material={M('#e4d29a')}><sphereGeometry args={[0.04, 6, 6]} /></mesh>
          <mesh position={[0.31, 0.54, 0.27]} material={M('#e4d29a')}><sphereGeometry args={[0.04, 6, 6]} /></mesh>
        </group>
      );
    case 'aloe':
      return (
        <group>
          <mesh position={[0, 0.18, 0]} material={M('#b5523a')}><cylinderGeometry args={[0.22, 0.16, 0.36, 10]} /></mesh>
          <mesh position={[0, 0.36, 0]} material={M('#4a3828')}><cylinderGeometry args={[0.2, 0.2, 0.04, 10]} /></mesh>
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const a = (i / 6) * Math.PI * 2;
            return (
              <mesh key={i} position={[Math.cos(a) * 0.1, 0.56, Math.sin(a) * 0.1]} rotation={[Math.sin(a) * 0.55, -a, -Math.cos(a) * 0.55]} material={M(i % 2 ? '#4ca854' : '#3a8c44')}>
                <coneGeometry args={[0.07, 0.48, 5]} />
              </mesh>
            );
          })}
        </group>
      );
    default:
      return null;
  }
}

function PlacedItem({ f }: { f: PlacedFurniture }) {
  return (
    <group position={[f.x, 0, f.z]} rotation={[0, f.rot, 0]}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.015, 0]} material={MAT.shadow}>
        <circleGeometry args={[0.42, 12]} />
      </mesh>
      <FurnitureModel id={f.id} active={f.active} />
    </group>
  );
}

/** 1) Интерьер дома игрока (6×6, как в hi_house.jpg) */
export function HouseInterior() {
  const lights = useGame((s) => s.homeLights);
  const wallId = useGame((s) => s.homeWall);
  const floorId = useGame((s) => s.homeFloor);
  const furniture = useGame((s) => s.homeFurniture);

  const wallTex = TX.walls[wallId];
  const floorTex = TX.floors[floorId];
  const S = 6.2;
  const H = 3.1;

  return (
    <group>
      {/* Освещение комнаты (Z — вкл/выкл!) */}
      <ambientLight intensity={lights ? 0.95 : 0.26} color={lights ? '#fff5e6' : '#6c7aa8'} />
      <directionalLight position={[1.5, 6, 3.5]} intensity={lights ? 1.35 : 0.32} color={lights ? '#fff2d8' : '#a8c0ff'} />
      {!lights && <pointLight position={[2.6, 1.5, 0.2]} intensity={1.8} distance={7} color="#d6e2ff" />}

      {/* Пол */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]}>
        <planeGeometry args={[S, S]} />
        <meshLambertMaterial map={floorTex} />
      </mesh>

      {/* Входная ступенька с юга (выход в город!) */}
      <mesh position={[0, 0.04, S / 2 + 0.42]} material={MAT.plank}>
        <boxGeometry args={[1.65, 0.14, 0.85]} />
      </mesh>
      <mesh position={[0, 0.02, S / 2 - 0.35]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[1.45, 0.65]} />
        <meshLambertMaterial map={TX.welcomeMat} />
      </mesh>

      {/* Северная, западная и восточная стены */}
      <mesh position={[0, H / 2, -S / 2]}>
        <planeGeometry args={[S, H]} />
        <meshLambertMaterial map={wallTex} />
      </mesh>
      <mesh position={[-S / 2, H / 2, 0]} rotation-y={Math.PI / 2}>
        <planeGeometry args={[S, H]} />
        <meshLambertMaterial map={wallTex} />
      </mesh>
      <mesh position={[S / 2, H / 2, 0]} rotation-y={-Math.PI / 2}>
        <planeGeometry args={[S, H]} />
        <meshLambertMaterial map={wallTex} />
      </mesh>

      {/* Плинтусы */}
      <mesh position={[0, 0.08, -S / 2 + 0.03]} material={M('#4a3524')}><boxGeometry args={[S, 0.16, 0.06]} /></mesh>
      <mesh position={[-S / 2 + 0.03, 0.08, 0]} material={M('#4a3524')}><boxGeometry args={[0.06, 0.16, S]} /></mesh>
      <mesh position={[S / 2 - 0.03, 0.08, 0]} material={M('#4a3524')}><boxGeometry args={[0.06, 0.16, S]} /></mesh>

      {/* Окна слева и справа + тёплые полупрозрачные лучи света из окна (как в hi_house.jpg!) */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * (S / 2 - 0.04), 1.62, 0.15]} rotation-y={side > 0 ? -Math.PI / 2 : Math.PI / 2}>
          <mesh material={M('#3d3228')}><boxGeometry args={[1.45, 1.32, 0.06]} /></mesh>
          <mesh position={[0, 0, 0.04]}><planeGeometry args={[1.26, 1.12]} /><meshBasicMaterial color={lights ? '#eef6ff' : '#c6d6ff'} /></mesh>
          <mesh position={[0, 0, 0.05]} material={M('#3d3228')}><boxGeometry args={[0.08, 1.14, 0.02]} /></mesh>
          <mesh position={[0, 0, 0.05]} material={M('#3d3228')}><boxGeometry args={[1.28, 0.08, 0.02]} /></mesh>
        </group>
      ))}
      {/* Световой луч от правого окна */}
      <mesh position={[1.95, 0.92, 0.35]} rotation={[0.15, 0, 0.62]}>
        <planeGeometry args={[2.1, 2.5]} />
        <meshBasicMaterial color="#fff8e0" transparent opacity={lights ? 0.16 : 0.22} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[1.45, 0.012, 0.35]}>
        <planeGeometry args={[1.65, 1.3]} />
        <meshBasicMaterial color="#fff8e0" transparent opacity={lights ? 0.18 : 0.26} depthWrite={false} />
      </mesh>

      {/* Мебель игрока */}
      {furniture.map((f) => <PlacedItem key={f.uid} f={f} />)}
    </group>
  );
}

/** 3D-модель Тома Нука (в сине-бело-оранжевом полосатом фартуке Nook 'n' Go, как в hi_nook.jpg!) */
function TomNookModel() {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const legL = useRef<THREE.Mesh>(null);
  const legR = useRef<THREE.Mesh>(null);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const n = runtime.nook;
    const p = runtime.player;
    const s = useGame.getState();

    // Том Нук вежливо следует за игроком по магазину, держа дистанцию ~1.55 клетки!
    const dx = p.x - n.x, dz = p.z - n.z;
    const dist = Math.hypot(dx, dz);
    if (!s.dialogue && !s.inventoryOpen && dist > 1.75) {
      const sp = Math.min(2.15, (dist - 1.5) * 1.4);
      const nx = Math.max(-3.1, Math.min(3.1, n.x + (dx / dist) * sp * dt));
      const nz = Math.max(-2.1, Math.min(2.2, n.z + (dz / dist) * sp * dt));
      // Обходит центральную зону полок
      n.x = nx; n.z = nz;
      n.moving = true;
      n.phase += dt * 10;
    } else {
      n.moving = false;
    }
    n.rot = lerpAngle(n.rot, Math.atan2(dx, dz), Math.min(1, dt * 8));

    if (root.current) {
      root.current.position.set(n.x, 0, n.z);
      root.current.rotation.y = n.rot;
    }
    const sw = n.moving ? Math.sin(n.phase) * 0.6 : 0;
    if (body.current) body.current.position.y = 0.34 + (n.moving ? Math.abs(Math.sin(n.phase)) * 0.05 : 0);
    if (armL.current) armL.current.rotation.x = -sw * 0.7;
    if (armR.current) armR.current.rotation.x = sw * 0.7;
    if (legL.current) legL.current.rotation.x = sw;
    if (legR.current) legR.current.rotation.x = -sw;
  });

  const fur = M('#7c4c26');
  const darkFur = M('#452712');
  return (
    <group ref={root} position={[1.4, 0, 1.1]} scale={0.9}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.02, 0]} material={MAT.shadow}><circleGeometry args={[0.42, 12]} /></mesh>
      <group ref={body} position={[0, 0.34, 0]}>
        {/* туловище в полосатом фартуке Nook 'n' Go */}
        <mesh position={[0, 0.32, 0]}>
          <capsuleGeometry args={[0.31, 0.3, 4, 12]} />
          <meshLambertMaterial map={TX.patterns.nook} />
        </mesh>
        {/* полосатый хвост енота */}
        <mesh position={[0, 0.16, -0.34]} rotation={[-0.7, 0, 0]} material={fur}><capsuleGeometry args={[0.09, 0.22, 4, 8]} /></mesh>
        <group ref={armL} position={[-0.34, 0.48, 0]}>
          <mesh position={[0, -0.14, 0]} material={fur}><capsuleGeometry args={[0.085, 0.2, 4, 8]} /></mesh>
        </group>
        <group ref={armR} position={[0.34, 0.48, 0]}>
          <mesh position={[0, -0.14, 0]} material={fur}><capsuleGeometry args={[0.085, 0.2, 4, 8]} /></mesh>
        </group>
        {/* голова енота */}
        <group position={[0, 0.96, 0]}>
          <mesh material={fur}><sphereGeometry args={[0.43, 16, 12]} /></mesh>
          {/* тёмная маска вокруг глаз */}
          <mesh position={[0, 0.04, 0.32]} scale={[1.15, 0.56, 0.45]} material={darkFur}><sphereGeometry args={[0.3, 12, 8]} /></mesh>
          {/* остренькая мордочка */}
          <mesh position={[0, -0.1, 0.44]} rotation={[Math.PI / 2, 0, 0]} material={fur}><coneGeometry args={[0.18, 0.28, 10]} /></mesh>
          <mesh position={[0, -0.09, 0.58]} material={darkFur}><sphereGeometry args={[0.055, 8, 8]} /></mesh>
          {/* глаза */}
          {[-0.15, 0.15].map((x) => (
            <group key={x} position={[x, 0.06, 0.39]}>
              <mesh material={M('#ffffff')} scale={[1, 1.15, 0.4]}><sphereGeometry args={[0.075, 8, 8]} /></mesh>
              <mesh position={[0, -0.01, 0.025]} material={M('#222a5a')} scale={[0.7, 0.85, 0.4]}><sphereGeometry args={[0.06, 8, 8]} /></mesh>
            </group>
          ))}
          {/* уши */}
          {[-0.29, 0.29].map((x) => (
            <mesh key={x} position={[x, 0.36, 0]} scale={[1, 1, 0.55]} material={fur}><sphereGeometry args={[0.12, 8, 8]} /></mesh>
          ))}
          {/* шапочка продавца */}
          <mesh position={[0, 0.44, 0.04]} material={M('#f6f4ee')}><boxGeometry args={[0.26, 0.16, 0.2]} /></mesh>
          <mesh position={[0, 0.45, 0.145]} material={M('#2f6fd0')}><boxGeometry args={[0.24, 0.06, 0.02]} /></mesh>
        </group>
      </group>
      <mesh ref={legL} position={[-0.14, 0.18, 0]} material={darkFur}><capsuleGeometry args={[0.09, 0.18, 4, 8]} /></mesh>
      <mesh ref={legR} position={[0.14, 0.18, 0]} material={darkFur}><capsuleGeometry args={[0.09, 0.18, 4, 8]} /></mesh>
    </group>
  );
}

/** 2) Интерьер магазина Nook 'n' Go (как в hi_nook.jpg и v3_s02.jpg!) */
export function NookShopInterior() {
  const shopItems = useGame((s) => s.shopItems);
  const previewWall = useGame((s) => s.shopPreviewWall);
  const previewFloor = useGame((s) => s.shopPreviewFloor);

  const W = 8.4, D = 6.2, H = 3.1;
  const floorTex = previewFloor ? TX.floors[previewFloor] : TX.nookFloor;
  const wallTex = previewWall ? TX.walls[previewWall] : null;

  return (
    <group>
      <ambientLight intensity={1.15} color="#ffffff" />
      <directionalLight position={[1, 8, 4]} intensity={1.2} color="#fff9ee" />

      {/* Пол (зелёная клетка Nook 'n' Go — или живая примерка ковра!) */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]}>
        <planeGeometry args={[W, D]} />
        <meshLambertMaterial map={floorTex} />
      </mesh>

      {/* Коврик Welcome у выхода (шаг на юг -> выход в город!) */}
      <mesh rotation-x={-Math.PI / 2} position={[0.6, 0.018, D / 2 - 0.48]}>
        <planeGeometry args={[1.8, 0.9]} />
        <meshLambertMaterial map={TX.welcomeMat} />
      </mesh>

      {/* Стены (белые с оранжево-синей полосой Nook 'n' Go — или живая примерка обоев!) */}
      <mesh position={[0, H / 2, -D / 2]}>
        <planeGeometry args={[W, H]} />
        {wallTex ? <meshLambertMaterial map={wallTex} /> : <meshLambertMaterial color="#ece8f4" />}
      </mesh>
      <mesh position={[-W / 2, H / 2, 0]} rotation-y={Math.PI / 2}>
        <planeGeometry args={[D, H]} />
        {wallTex ? <meshLambertMaterial map={wallTex} /> : <meshLambertMaterial color="#e6e2ee" />}
      </mesh>
      <mesh position={[W / 2, H / 2, 0]} rotation-y={-Math.PI / 2}>
        <planeGeometry args={[D, H]} />
        {wallTex ? <meshLambertMaterial map={wallTex} /> : <meshLambertMaterial color="#e6e2ee" />}
      </mesh>

      {!wallTex && (
        <>
          <mesh position={[0, 1.9, -D / 2 + 0.03]} material={M('#ee7a22')}><boxGeometry args={[W, 0.14, 0.04]} /></mesh>
          <mesh position={[0, 1.72, -D / 2 + 0.03]} material={M('#2f6fd0')}><boxGeometry args={[W, 0.1, 0.04]} /></mesh>
          <mesh position={[-W / 2 + 0.03, 1.9, 0]} material={M('#ee7a22')}><boxGeometry args={[0.04, 0.14, D]} /></mesh>
          <mesh position={[W / 2 - 0.03, 1.9, 0]} material={M('#ee7a22')}><boxGeometry args={[0.04, 0.14, D]} /></mesh>
        </>
      )}

      {/* Выпуклое круглое зеркало безопасности в углу (как в v3_s02.jpg!) */}
      <group position={[-W / 2 + 0.35, 2.25, -D / 2 + 0.35]} rotation={[0.25, Math.PI / 4, 0]}>
        <mesh material={M('#4a5470')}><cylinderGeometry args={[0.42, 0.42, 0.08, 16]} /></mesh>
        <mesh position={[0, 0.05, 0]} scale={[1, 0.3, 1]} material={M('#b8d8e8')}><sphereGeometry args={[0.36, 12, 8]} /></mesh>
      </group>

      {/* 3 белых стеллажа-полки для товаров */}
      {[
        { x: -0.95, z: -1.9, w: 4.5 },
        { x: -0.9, z: -0.2, w: 4.2 },
        { x: -1.3, z: 1.55, w: 3.2 },
      ].map((sh, i) => (
        <group key={i} position={[sh.x, 0, sh.z]}>
          <mesh position={[0, 0.36, 0]} material={M('#c8cee6')}><boxGeometry args={[sh.w, 0.12, 0.85]} /></mesh>
          <mesh position={[0, 0.43, 0]} material={M('#e4e8f8')}><boxGeometry args={[sh.w - 0.12, 0.04, 0.72]} /></mesh>
          {[-sh.w / 2 + 0.16, 0, sh.w / 2 - 0.16].map((lx, k) => (
            <mesh key={k} position={[lx, 0.18, 0]} material={M('#9ca4c8')}><boxGeometry args={[0.12, 0.36, 0.72]} /></mesh>
          ))}
        </group>
      ))}

      {/* Кассовая стойка справа */}
      <group position={[3.0, 0, 1.05]}>
        <mesh position={[0, 0.44, 0]} material={M('#c6b8c4')}><boxGeometry args={[1.25, 0.88, 2.2]} /></mesh>
        <mesh position={[0, 0.9, 0]} material={M('#e8dce6')}><boxGeometry args={[1.34, 0.08, 2.28]} /></mesh>
        <mesh position={[0, 1.12, 0.2]} material={M('#3d485a')}><boxGeometry args={[0.55, 0.36, 0.45]} /></mesh>
      </group>

      {/* Праздничная декабрьская ёлка с огоньками (как в hi_nook.jpg!) */}
      <group position={[3.05, 0, -1.65]}>
        <mesh position={[0, 0.22, 0]} material={M('#9a342a')}><boxGeometry args={[0.7, 0.44, 0.7]} /></mesh>
        <mesh position={[0, 0.95, 0]} material={M('#1c7a36')}><coneGeometry args={[0.92, 1.1, 10]} /></mesh>
        <mesh position={[0, 1.65, 0]} material={M('#228c3e')}><coneGeometry args={[0.72, 1.0, 10]} /></mesh>
        <mesh position={[0, 2.28, 0]} material={M('#2ca048')}><coneGeometry args={[0.46, 0.85, 10]} /></mesh>
        <mesh position={[0, 2.75, 0]}><octahedronGeometry args={[0.16]} /><meshBasicMaterial color="#ffe44a" /></mesh>
        {[[-0.45, 0.9, 0.45, '#ff4040'], [0.45, 1.0, 0.38, '#ffe040'], [-0.32, 1.6, 0.38, '#40c4ff'], [0.3, 1.7, 0.32, '#ff60b8'], [0, 2.15, 0.26, '#ffe040']].map(([x, y, z, col], i) => (
          <mesh key={i} position={[x as number, y as number, z as number]}><sphereGeometry args={[0.075, 8, 8]} /><meshBasicMaterial color={col as string} /></mesh>
        ))}
      </group>

      {/* Выставленные товары */}
      {shopItems.map((sh) => (
        <group key={sh.slotId} position={[sh.x, sh.y, sh.z]}>
          {sh.sold ? (
            <mesh position={[0, 0.14, 0]} rotation={[-0.2, 0, 0]} material={M('#d66a58')}>
              <boxGeometry args={[0.52, 0.24, 0.06]} />
            </mesh>
          ) : (
            <group scale={sh.category === 'furn' ? 0.56 : 1.05}>
              {sh.category === 'furn' ? (
                <FurnitureModel id={sh.itemId as FurnId} active={false} />
              ) : (
                <group position={[0, 0.16, 0]}>
                  <GroundItemMesh kind={sh.itemId} />
                </group>
              )}
            </group>
          )}
        </group>
      ))}

      {/* Том Нук */}
      <TomNookModel />
    </group>
  );
}
