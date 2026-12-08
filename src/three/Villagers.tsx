import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { VILLAGERS } from '../game/villagers';
import { runtime, now, lerpAngle } from '../game/runtime';
import { canStand } from '../game/world';
import { on } from '../game/events';
import { useGame } from '../game/store';
import { CharacterModel, M, type Rig, type Look } from './Characters';

function emoteTex(text: string, color: string) {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#ffffff'; c.beginPath(); c.arc(32, 32, 27, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#5a4a6a'; c.lineWidth = 4; c.stroke();
  c.fillStyle = color; c.font = '900 34px Nunito, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(text, 32, 34);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function VillagerModel({ id, look, textures }: { id: string; look: Look; textures: Record<'greet' | 'happy' | 'think', THREE.Texture> }) {
  const refs: Rig = {
    root: useRef<THREE.Group>(null), body: useRef<THREE.Group>(null), head: useRef<THREE.Group>(null),
    armL: useRef<THREE.Group>(null), armR: useRef<THREE.Group>(null), legL: useRef<THREE.Group>(null), legR: useRef<THREE.Group>(null),
  };
  const sprites = useRef<Record<string, THREE.Sprite | null>>({ greet: null, happy: null, think: null });
  useFrame(() => {
    const v = runtime.villagers.get(id);
    const root = refs.root.current;
    if (!v || !root) return;
    root.position.x = v.x; root.position.z = v.z; root.rotation.y = v.rot;
    const body = refs.body.current, head = refs.head.current, aL = refs.armL.current, aR = refs.armR.current, lL = refs.legL.current, lR = refs.legR.current;
    if (!body || !head || !aL || !aR || !lL || !lR) return;
    const t = now();
    const swing = v.moving ? Math.sin(v.phase) * 0.7 : 0;
    const bob = v.moving ? Math.abs(Math.sin(v.phase)) * 0.05 : 0;
    let bodyRx = 0, bodyRz = 0, aLx = -swing * 0.7, aRx = swing * 0.7, headRx = 0, y = 0;
    body.scale.y = v.moving ? 1 : 1 + Math.sin(t * 2 + v.x) * 0.012;
    if (v.state === 'talk') { headRx = Math.sin(t * 9) * 0.08; bodyRz = Math.sin(t * 3) * 0.03; }
    aL.rotation.z = 0.08; aR.rotation.z = -0.08;
    if (v.emote === 'happy') { y = Math.abs(Math.sin(t * 10)) * 0.15; headRx = Math.sin(t * 10) * 0.12; aLx = aRx = -0.5; aL.rotation.z = 0.6; aR.rotation.z = -0.6; }
    body.position.y = 0.42 + bob; body.rotation.set(bodyRx, 0, bodyRz); head.rotation.set(headRx, 0, 0);
    aL.rotation.x = aLx; aR.rotation.x = aRx; lL.rotation.x = swing; lR.rotation.x = -swing; root.position.y = y;
    for (const k of ['greet', 'happy', 'think'] as const) {
      const sp = sprites.current[k];
      if (!sp) continue;
      const show = v.emote === k && t - v.emoteT < 1.4;
      sp.visible = show;
      if (show) { const kk = Math.min(1, (t - v.emoteT) * 6); sp.scale.set(0.62 * kk, 0.62 * kk, 1); sp.position.set(0, 1.95 + Math.sin(t * 6) * 0.05, 0); }
    }
  });
  return (
    <>
      <CharacterModel look={look} refs={refs} />
      {(['greet', 'happy', 'think'] as const).map((k) => (
        <sprite key={k} ref={(el) => { sprites.current[k] = el; }} position={[0, 1.95, 0]} scale={[0.62, 0.62, 1]} visible={false}>
          <spriteMaterial map={textures[k]} transparent depthTest={false} />
        </sprite>
      ))}
    </>
  );
}

export default function Villagers() {
  const textures = useMemo(() => ({
    greet: emoteTex('!', '#e04a3a'),
    happy: emoteTex('\u2665', '#f06aa8'),
    think: emoteTex('\u266A', '#4a8ae0'),
  }), []);
  useMemo(() => {
    runtime.villagers.clear();
    for (const v of VILLAGERS) {
      runtime.villagers.set(v.id, {
        id: v.id, x: v.home.x, z: v.home.z, rot: Math.PI, state: 'idle', timer: 1 + Math.random() * 3, tx: v.home.x, tz: v.home.z,
        moving: false, phase: 0, speed: 1.3 + Math.random() * 0.4, emote: null, emoteT: 0, nod: 0,
      });
    }
  }, []);
  useEffect(() => {
    const off1 = on('talk:start', ({ id }) => {
      const v = runtime.villagers.get(id); if (!v) return;
      const p = runtime.player;
      v.state = 'talk'; v.moving = false; v.rot = Math.atan2(p.x - v.x, p.z - v.z); v.emote = null;
    });
    const off2 = on('talk:end', ({ id, t }) => {
      const v = runtime.villagers.get(id); if (!v) return;
      v.state = 'idle'; v.timer = 2.5 + Math.random() * 2; v.emote = 'happy'; v.emoteT = t;
    });
    const off3 = on('villager:emote', ({ id, kind, t }) => { const v = runtime.villagers.get(id); if (v) { v.emote = kind; v.emoteT = t; } });
    return () => { off1(); off2(); off3(); };
  }, []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = now();
    const s = useGame.getState();
    const p = runtime.player;
    if (s.phase !== 'playing' || s.paused) return;
    for (const v of runtime.villagers.values()) {
      if (v.state === 'talk') { v.moving = false; continue; }
      if (v.emote && t - v.emoteT > 1.4) v.emote = null;
      const def = VILLAGERS.find((d) => d.id === v.id)!;
      if (v.state === 'idle') {
        v.moving = false;
        v.timer -= dt;
        if (v.timer <= 0) {
          const home = def.home;
          for (let i = 0; i < 8; i++) {
            const ang = Math.random() * Math.PI * 2, dist = 1 + Math.random() * def.wander;
            const tx = home.x + Math.cos(ang) * dist, tz = home.z + Math.sin(ang) * dist;
            if (!canStand(tx, tz, 0.3)) continue;
            let ok = true;
            for (let k = 1; k <= 4; k++) { const u = k / 4; if (!canStand(v.x + (tx - v.x) * u, v.z + (tz - v.z) * u, 0.3)) { ok = false; break; } }
            if (!ok) continue;
            v.tx = tx; v.tz = tz; v.state = 'walk'; break;
          }
          v.timer = 2 + Math.random() * 4;
          if (Math.random() < 0.15 && !v.emote) { v.emote = 'think'; v.emoteT = t; }
        }
      } else if (v.state === 'walk') {
        const dx = v.tx - v.x, dz = v.tz - v.z, d = Math.hypot(dx, dz);
        if (d < 0.12) { v.state = 'idle'; v.timer = 2 + Math.random() * 5; v.moving = false; continue; }
        const nx = v.x + (dx / d) * v.speed * dt, nz = v.z + (dz / d) * v.speed * dt;
        if (!canStand(nx, nz, 0.3) || Math.hypot(nx - p.x, nz - p.z) < 0.9) { v.state = 'idle'; v.timer = 1.2; v.moving = false; continue; }
        v.x = nx; v.z = nz;
        v.rot = lerpAngle(v.rot, Math.atan2(dx, dz), Math.min(1, dt * 8));
        v.moving = true; v.phase += dt * 7.5;
      }
    }
  });

  return (
    <group>
      {VILLAGERS.map((v) => (
        <VillagerModel key={v.id} id={v.id} textures={textures} look={{ skin: v.body, shirt: M(v.accent), pants: v.body, shoes: '#5a3a2a', armColor: v.body, species: v.species, body: v.body, accent: v.accent, belly: v.belly, scale: 0.85 }} />
      ))}
    </group>
  );
}
