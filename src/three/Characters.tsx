import type { RefObject } from 'react';
import * as THREE from 'three';
import { TX } from '../game/assets';
import type { Species } from '../game/types';

export interface Rig {
  root: RefObject<THREE.Group | null>;
  body: RefObject<THREE.Group | null>;
  head: RefObject<THREE.Group | null>;
  armL: RefObject<THREE.Group | null>;
  armR: RefObject<THREE.Group | null>;
  legL: RefObject<THREE.Group | null>;
  legR: RefObject<THREE.Group | null>;
}
export interface Look {
  skin: string; shirt: THREE.Material; pants: string; shoes: string; armColor?: string;
  species?: Species; body?: string; accent?: string; belly?: string; helmet?: boolean; scale: number;
}

const matCache = new Map<string, THREE.MeshLambertMaterial>();
export const M = (c: string) => {
  let m = matCache.get(c);
  if (!m) { m = new THREE.MeshLambertMaterial({ color: c }); matCache.set(c, m); }
  return m;
};
const GEO = {
  head: new THREE.SphereGeometry(0.45, 18, 14),
  body: new THREE.CapsuleGeometry(0.3, 0.3, 4, 12),
  limb: new THREE.CapsuleGeometry(0.09, 0.24, 4, 8),
  leg: new THREE.CapsuleGeometry(0.1, 0.22, 4, 8),
  hand: new THREE.SphereGeometry(0.1, 8, 8),
  shoe: new THREE.SphereGeometry(0.12, 10, 8),
  eye: new THREE.SphereGeometry(0.065, 8, 8),
  dot: new THREE.SphereGeometry(0.028, 6, 6),
  cheek: new THREE.SphereGeometry(0.075, 8, 8),
  horn: new THREE.ConeGeometry(0.075, 0.3, 8),
  ear: new THREE.ConeGeometry(0.1, 0.3, 6),
  cap: new THREE.SphereGeometry(0.47, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
  band: new THREE.TorusGeometry(0.44, 0.045, 6, 20),
  small: new THREE.SphereGeometry(0.06, 8, 8),
  patch: new THREE.SphereGeometry(0.34, 12, 10),
  snout: new THREE.SphereGeometry(0.2, 12, 10),
  box: new THREE.BoxGeometry(1, 1, 1),
  mane: new THREE.SphereGeometry(0.22, 8, 8),
};
export const SHIRT = new THREE.MeshLambertMaterial({ map: TX.shirt });

function Eyes({ wide = false }: { wide?: boolean }) {
  return (
    <>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh geometry={GEO.eye} material={M('#1a1a22')} position={[s * 0.17, 0.06, 0.4]} scale={[0.75, wide ? 1.5 : 1.25, 0.5]} />
          <mesh geometry={GEO.dot} material={M('#ffffff')} position={[s * 0.15, 0.1, 0.44]} />
        </group>
      ))}
    </>
  );
}
function Cheeks({ color = '#f5a0c0', big = false }: { color?: string; big?: boolean }) {
  return (
    <>
      {[-1, 1].map((s) => (
        <mesh key={s} geometry={GEO.cheek} material={M(color)} position={[s * 0.31, -0.1, 0.34]} scale={[big ? 1.4 : 1, 0.7, 0.35]} />
      ))}
    </>
  );
}

function SpeciesHead({ species, body, accent, belly }: { species: Species; body: string; accent: string; belly: string }) {
  switch (species) {
    case 'cow':
      return (
        <>
          <mesh geometry={GEO.patch} material={M(belly)} position={[0, -0.06, 0.28]} scale={[0.85, 0.75, 0.5]} />
          <mesh geometry={GEO.snout} material={M(accent)} position={[0, -0.22, 0.42]} scale={[1.1, 0.7, 0.7]} />
          {[-1, 1].map((s) => <mesh key={s} geometry={GEO.dot} material={M('#8a4a6a')} position={[s * 0.07, -0.22, 0.56]} scale={[1.3, 1.3, 1]} />)}
          {[-1, 1].map((s) => <mesh key={`h${s}`} geometry={GEO.horn} material={M('#d0d4e0')} position={[s * 0.34, 0.34, 0.05]} rotation={[0, 0, -s * 0.75]} scale={[1.1, 1, 1.1]} />)}
          {[-1, 1].map((s) => <mesh key={`e${s}`} geometry={GEO.eye} material={M(body)} position={[s * 0.46, 0.0, 0]} scale={[1.6, 0.8, 0.6]} />)}
          <Eyes /><Cheeks />
        </>
      );
    case 'horse':
      return (
        <>
          <mesh geometry={GEO.snout} material={M(belly)} position={[0, -0.2, 0.36]} scale={[1.2, 0.9, 1.2]} />
          {[-1, 1].map((s) => <mesh key={s} geometry={GEO.dot} material={M('#4a3a3a')} position={[s * 0.08, -0.26, 0.6]} />)}
          {[0, 1, 2].map((i) => <mesh key={i} geometry={GEO.mane} material={M(accent)} position={[0, 0.32 - i * 0.14, -0.12 - i * 0.16]} scale={[0.8, 0.8, 1]} />)}
          {[-1, 1].map((s) => <mesh key={`e${s}`} geometry={GEO.ear} material={M(body)} position={[s * 0.26, 0.42, 0]} rotation={[0, 0, -s * 0.25]} />)}
          <Eyes /><Cheeks color="#e8a0a0" />
        </>
      );
    case 'frog':
      return (
        <>
          {[-1, 1].map((s) => (
            <group key={s}>
              <mesh geometry={GEO.patch} material={M('#ffffff')} position={[s * 0.25, 0.3, 0.2]} scale={[0.5, 0.5, 0.5]} />
              <mesh geometry={GEO.eye} material={M('#1a1a22')} position={[s * 0.25, 0.33, 0.36]} scale={[1.2, 1.2, 0.6]} />
            </group>
          ))}
          <mesh geometry={GEO.eye} material={M('#5a2a4a')} position={[0, -0.14, 0.42]} scale={[3.2, 0.35, 1.2]} />
          <Cheeks big />
        </>
      );
    case 'cat':
      return (
        <>
          {[-1, 1].map((s) => (
            <group key={s} position={[s * 0.28, 0.4, 0]} rotation={[0, 0, -s * 0.2]}>
              <mesh geometry={GEO.ear} material={M(body)} />
              <mesh geometry={GEO.ear} material={M(accent)} position={[0, -0.02, 0.04]} scale={[0.55, 0.6, 0.6]} />
            </group>
          ))}
          <mesh geometry={GEO.small} material={M('#f08aa8')} position={[0, -0.05, 0.45]} scale={[0.8, 0.6, 0.6]} />
          {[-1, 1].map((s) => [0.12, -0.05].map((dy) => <mesh key={`w${s}${dy}`} geometry={GEO.box} material={M('#ffffff')} position={[s * 0.38, -0.1 + dy, 0.36]} rotation={[0, s * 0.5, s * dy * 2]} scale={[0.3, 0.015, 0.015]} />))}
          <Eyes /><Cheeks />
        </>
      );
    case 'lion':
      return (
        <>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => { const a = Math.PI * 0.25 + (i / 6) * Math.PI * 1.5; return <mesh key={i} geometry={GEO.mane} material={M(accent)} position={[Math.cos(a) * 0.4, Math.sin(a) * 0.4, -0.12]} />; })}
          {[-1, 1].map((s) => <mesh key={`e${s}`} geometry={GEO.eye} material={M(body)} position={[s * 0.3, 0.4, 0.08]} scale={[1.5, 1.5, 0.8]} />)}
          <mesh geometry={GEO.snout} material={M(belly)} position={[0, -0.16, 0.38]} scale={[1.1, 0.75, 0.7]} />
          <mesh geometry={GEO.small} material={M('#6a3a2a')} position={[0, -0.08, 0.52]} scale={[0.8, 0.6, 0.6]} />
          <Eyes /><Cheeks color="#f0b070" />
        </>
      );
    default:
      return null;
  }
}

export function CharacterModel({ look, refs }: { look: Look; refs: Rig }) {
  const fur = look.body ?? look.skin;
  const armMat = look.armColor ? M(look.armColor) : look.shirt;
  const handMat = M(look.species ? fur : look.skin);
  const legMat = look.species ? M(fur) : M(look.pants);
  return (
    <group ref={refs.root as RefObject<THREE.Group>} scale={look.scale}>
      <group ref={refs.body as RefObject<THREE.Group>} position={[0, 0.42, 0]}>
        <mesh geometry={GEO.body} material={look.shirt} position={[0, 0.3, 0]} />
        <group ref={refs.armL as RefObject<THREE.Group>} position={[-0.34, 0.52, 0]}>
          <mesh geometry={GEO.limb} material={armMat} position={[0, -0.16, 0]} />
          <mesh geometry={GEO.hand} material={handMat} position={[0, -0.36, 0]} />
        </group>
        <group ref={refs.armR as RefObject<THREE.Group>} position={[0.34, 0.52, 0]}>
          <mesh geometry={GEO.limb} material={armMat} position={[0, -0.16, 0]} />
          <mesh geometry={GEO.hand} material={handMat} position={[0, -0.36, 0]} />
        </group>
        <group ref={refs.head as RefObject<THREE.Group>} position={[0, 0.98, 0]}>
          <mesh geometry={GEO.head} material={M(look.species ? fur : look.skin)} />
          {look.species && <SpeciesHead species={look.species} body={look.body ?? look.skin} accent={look.accent ?? '#f0a0c0'} belly={look.belly ?? '#ffffff'} />}
          {!look.species && (
            <>
              <mesh geometry={GEO.small} material={M('#f08030')} position={[0, -0.05, 0.45]} scale={[0.8, 0.7, 0.6]} />
              <mesh geometry={GEO.eye} material={M('#5a2a2a')} position={[0, -0.18, 0.43]} scale={[2.2, 0.3, 1]} />
              <Cheeks color="#f8b0a8" />
              {look.helmet && (
                <>
                  <mesh geometry={GEO.cap} material={M('#8a5a3a')} position={[0, 0.04, 0]} />
                  <mesh geometry={GEO.band} material={M('#f3e6c8')} position={[0, 0.1, 0]} rotation={[Math.PI / 2, 0, 0]} />
                  {[-1, 1].map((s) => <mesh key={s} geometry={GEO.horn} material={M('#a8b0c8')} position={[s * 0.42, 0.22, 0]} rotation={[0, 0, -s * 1.0]} scale={[1.3, 1.1, 1.3]} />)}
                </>
              )}
            </>
          )}
          {look.species !== 'frog' && <Eyes />}
        </group>
      </group>
      <group ref={refs.legL as RefObject<THREE.Group>} position={[-0.14, 0.42, 0]}>
        <mesh geometry={GEO.leg} material={legMat} position={[0, -0.19, 0]} />
        <mesh geometry={GEO.shoe} material={M(look.shoes)} position={[0, -0.36, 0.03]} scale={[1, 0.7, 1.3]} />
      </group>
      <group ref={refs.legR as RefObject<THREE.Group>} position={[0.14, 0.42, 0]}>
        <mesh geometry={GEO.leg} material={legMat} position={[0, -0.19, 0]} />
        <mesh geometry={GEO.shoe} material={M(look.shoes)} position={[0, -0.36, 0.03]} scale={[1, 0.7, 1.3]} />
      </group>
      <mesh geometry={SHADOW_GEO} material={SHADOW_MAT} rotation-x={-Math.PI / 2} position={[0, 0.03, 0.05]} />
    </group>
  );
}
const SHADOW_GEO = new THREE.CircleGeometry(0.42, 14);
const SHADOW_MAT = new THREE.MeshBasicMaterial({ color: 0x12101f, transparent: true, opacity: 0.3, depthWrite: false });

export interface AnimState { phase: number; moving: boolean; running: boolean; action: { type: string; start: number; duration: number } | null; t: number; talking?: boolean }

export function animateRig(r: Rig, s: AnimState) {
  const g = (o: RefObject<THREE.Group | null>) => o.current;
  const body = g(r.body), head = g(r.head), aL = g(r.armL), aR = g(r.armR), lL = g(r.legL), lR = g(r.legR), root = g(r.root);
  if (!body || !head || !aL || !aR || !lL || !lR || !root) return;
  let swing = s.moving ? Math.sin(s.phase) * (s.running ? 0.95 : 0.75) : 0;
  let bob = s.moving ? Math.abs(Math.sin(s.phase)) * 0.06 : 0;
  let bodyRx = 0, bodyRz = 0, aLx = -swing * 0.8, aRx = swing * 0.8, aLz = 0.08, aRz = -0.08, headRx = 0, headRz = 0, y = 0;
  if (!s.moving) { body.scale.y = 1 + Math.sin(s.t * 2.2) * 0.012; } else body.scale.y = 1;
  if (s.action) {
    const u = (s.t - s.action.start) / s.action.duration;
    switch (s.action.type) {
      case 'shake':
        aLx = aRx = -1.55 + Math.sin(s.t * 22) * 0.3; aLz = 0.35; aRz = -0.35; bodyRz = Math.sin(s.t * 22) * 0.09; bodyRx = -0.08; swing = 0; bob = 0; break;
      case 'pull': {
        const bend = u < 0.25 ? u / 0.25 : u < 0.65 ? 1 : Math.max(0, 1 - (u - 0.65) / 0.3);
        bodyRx = bend * 0.85; aLx = aRx = -bend * 1.4; swing = 0; bob = 0;
        y = u > 0.65 && u < 0.9 ? Math.sin(((u - 0.65) / 0.25) * Math.PI) * 0.14 : 0;
        break;
      }
      case 'pickup': { const k = Math.sin(Math.min(1, u) * Math.PI); bodyRx = k * 0.5; aRx = -k * 1.1; swing = 0; bob = 0; break; }
      case 'eat': aRx = -2.3 + Math.sin(s.t * 14) * 0.15; aRz = -0.5; headRx = Math.sin(s.t * 14) * 0.07; swing = 0; bob = 0; break;
      case 'talk': headRx = Math.sin(s.t * 9) * 0.07; bodyRz = Math.sin(s.t * 3) * 0.03; break;
      case 'happy': y = Math.abs(Math.sin(s.t * 10)) * 0.18; headRz = Math.sin(s.t * 10) * 0.15; aLz = 0.6; aRz = -0.6; aLx = aRx = -0.4; break;
      default: break;
    }
  }
  if (s.talking) { headRx = Math.sin(s.t * 9) * 0.07; }
  body.position.y = 0.42 + bob;
  body.rotation.set(bodyRx, 0, bodyRz);
  head.rotation.set(headRx, 0, headRz);
  aL.rotation.set(aLx, 0, aLz); aR.rotation.set(aRx, 0, aRz);
  lL.rotation.x = swing; lR.rotation.x = -swing;
  root.position.y = y;
}
