/* Визуальные сцены вступления Animal Crossing: City Folk.
   Здесь только 3D-модели и карта; последовательность реплик живёт в game/intro.ts и RoverSetup.tsx. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { audio } from '../game/audio';
import { useGame } from '../game/store';
import { M } from '../three/Characters';
import { BusInteriorModel } from '../three/Bus';
import { houses, PLAYER_HOUSE_IDS, TOWN_W, TOWN_H, tiles, T, key } from '../game/world';

/* ---------------- Заглавный экран ---------------- */
export function TitleLogo({ scale = 1 }: { scale?: number }) {
  return (
    <div className="ac-title-logo" style={{ transform: `scale(${scale})` }} aria-label="Animal Crossing: City Folk">
      <div className="ac-title-chain ac-title-chain-left" />
      <div className="ac-title-chain ac-title-chain-right" />
      <div className="ac-title-clock"><span className="ac-title-clock-hand" /></div>
      <div className="ac-title-welcome">Welcome to</div>
      <div className="ac-title-animal">Animal</div>
      <div className="ac-title-crossing">Crossing<sup>™</sup></div>
      <div className="ac-title-plaque"><span>CITY FOLK</span></div>
    </div>
  );
}

/* ---------------- Салон автобуса ---------------- */
export function BusInteriorScene() {
  return (
    <group>
      <BusInteriorModel />
      <ambientLight intensity={1.8} color="#fff0d2" />
      <hemisphereLight args={['#fff3d8', '#6b5748', 1.25]} />
      <pointLight position={[-0.8, 1.9, 0]} intensity={2.2} distance={6} color="#ffe1a3" />
      <pointLight position={[2.4, 1.7, 0]} intensity={0.7} distance={5} color="#c8dcff" />
    </group>
  );
}

/* ---------------- Карта города ---------------- */
const MAP_W = 420, MAP_H = 440;
const MAP_PAD = 30;

export function HousePickMap({ onPick, onOk, mode = 'pick', townName: townOverride }: {
  onPick?: (houseIndex: number) => void;
  onOk?: () => void;
  mode?: 'preview' | 'pick';
  townName?: string;
}) {
  const savedTownName = useGame((s) => s.townName);
  const townName = townOverride ?? savedTownName;
  const [sel, setSel] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const candidates = useMemo(() => houses.filter((h) => (PLAYER_HOUSE_IDS as readonly string[]).includes(h.id)), []);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = MAP_W * dpr; cv.height = MAP_H * dpr;
    const c = cv.getContext('2d')!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, MAP_W, MAP_H);
    const X = (tile: number) => MAP_PAD + (tile / TOWN_W) * (MAP_W - MAP_PAD * 2);
    const Y = (tile: number) => MAP_PAD + (tile / TOWN_H) * (MAP_H - MAP_PAD * 2);
    const cw = (MAP_W - MAP_PAD * 2) / 5, ch = (MAP_H - MAP_PAD * 2) / 6;
    for (let ar = 0; ar < 6; ar++) for (let ac = 0; ac < 5; ac++) {
      c.fillStyle = (ac + ar) % 2 ? '#91cf67' : '#86c65d';
      c.fillRect(MAP_PAD + ac * cw, MAP_PAD + ar * ch, cw, ch);
    }
    c.strokeStyle = 'rgba(57,112,45,.28)'; c.lineWidth = 1;
    for (let i = 0; i <= 5; i++) { c.beginPath(); c.moveTo(MAP_PAD + i * cw, MAP_PAD); c.lineTo(MAP_PAD + i * cw, MAP_H - MAP_PAD); c.stroke(); }
    for (let i = 0; i <= 6; i++) { c.beginPath(); c.moveTo(MAP_PAD, MAP_PAD + i * ch); c.lineTo(MAP_W - MAP_PAD, MAP_PAD + i * ch); c.stroke(); }
    const cell = (MAP_W - MAP_PAD * 2) / TOWN_W;
    for (let gz = 0; gz < TOWN_H; gz++) for (let gx = 0; gx < TOWN_W; gx++) {
      const t = tiles[key(gx, gz)];
      if (t === T.WATER) { c.fillStyle = '#4f8ee8'; c.fillRect(X(gx), Y(gz), cell + 0.4, cell + 0.4); }
      else if (t === T.BRIDGE) { c.fillStyle = '#b98755'; c.fillRect(X(gx), Y(gz), cell + 0.4, cell + 0.4); }
      else if (t === T.PLAZA) { c.fillStyle = '#b8cce3'; c.fillRect(X(gx), Y(gz), cell + 0.4, cell + 0.4); }
    }
    // дорожки и площадь
    c.fillStyle = '#d7c79b'; c.fillRect(X(38), Y(9), (18 / TOWN_W) * (MAP_W - MAP_PAD * 2), (2 / TOWN_H) * (MAP_H - MAP_PAD * 2));
    // здания
    for (const h of houses) {
      const x = X(h.gx), y = Y(h.gz), w = Math.max(8, (h.w / TOWN_W) * (MAP_W - MAP_PAD * 2)), hh = Math.max(7, (h.h / TOWN_H) * (MAP_H - MAP_PAD * 2));
      const idx = candidates.indexOf(h);
      c.fillStyle = idx >= 0 ? '#f7f1dc' : h.roof;
      c.strokeStyle = idx >= 0 ? '#4b78a8' : '#5a4634'; c.lineWidth = idx >= 0 ? 2 : 1.2;
      c.beginPath(); c.roundRect(x, y, w, hh, 2); c.fill(); c.stroke();
      c.fillStyle = idx >= 0 ? h.roof : 'rgba(255,255,255,.55)';
      c.fillRect(x + 1, y + 1, Math.max(2, w - 2), Math.min(4, hh * 0.35));
      if (idx >= 0) {
        c.strokeStyle = idx === sel && mode === 'pick' ? '#f04f86' : '#d77ba2';
        c.lineWidth = idx === sel && mode === 'pick' ? 4 : 2;
        c.beginPath(); c.arc(x + w / 2, y + hh / 2, Math.max(10, w * 0.72), 0, Math.PI * 2); c.stroke();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(x + w / 2, y + hh / 2, 7, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#d83f76'; c.font = '900 10px Nunito, Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(idx + 1), x + w / 2, y + hh / 2 + 0.5);
      }
    }
    // подписи важных мест
    c.font = '800 10px Nunito, Arial'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#254b77';
    const office = houses.find((h) => h.id === 'office');
    const nook = houses.find((h) => h.id === 'nook');
    const station = houses.find((h) => h.id === 'station');
    if (office) c.fillText('TOWN HALL', X(office.gx + office.w / 2), Y(office.gz) - 8);
    if (nook) c.fillText("NOOK 'n' GO", X(nook.gx + nook.w / 2), Y(nook.gz) - 8);
    if (station) c.fillText('BUS STOP', X(station.gx + station.w / 2), Y(station.gz) - 8);
    // координаты акров
    c.fillStyle = '#39754a'; c.font = '900 11px Nunito, Arial';
    for (let i = 0; i < 5; i++) c.fillText(String(i + 1), MAP_PAD + cw * (i + 0.5), 15);
    for (let i = 0; i < 6; i++) c.fillText('ABCDEF'[i], 14, MAP_PAD + ch * (i + 0.5));
  }, [sel, candidates, mode]);

  return (
    <div className="ac-map-window">
      <div className="ac-map-heading">
        <span className="ac-map-town">{townName || 'Your Town'}</span>
        <span className="ac-map-subtitle">Town Map</span>
      </div>
      <canvas
        ref={canvasRef}
        style={{ width: MAP_W, height: MAP_H }}
        className="ac-map-canvas"
        onClick={(e) => {
          if (mode !== 'pick') return;
          const r = e.currentTarget.getBoundingClientRect();
          const px = (e.clientX - r.left) * (MAP_W / r.width), py = (e.clientY - r.top) * (MAP_H / r.height);
          candidates.forEach((h, i) => {
            const x = MAP_PAD + (h.gx / TOWN_W) * (MAP_W - MAP_PAD * 2);
            const y = MAP_PAD + (h.gz / TOWN_H) * (MAP_H - MAP_PAD * 2);
            const w = Math.max(8, (h.w / TOWN_W) * (MAP_W - MAP_PAD * 2));
            const hh = Math.max(7, (h.h / TOWN_H) * (MAP_H - MAP_PAD * 2));
            if (px >= x - 14 && px <= x + w + 14 && py >= y - 14 && py <= y + hh + 14) { setSel(i); audio.play('ui_move'); }
          });
        }}
      />
      <div className="ac-map-legend"><span><i className="ac-map-dot" />Свободный дом</span><span><i className="ac-map-water" />Вода</span><span><i className="ac-map-bridge" />Мост</span></div>
      {mode === 'pick' && <div className="ac-map-selection">Выберите дом: <b>{candidates[sel]?.owner ?? '—'}</b></div>}
      <button type="button" className="btn btn-primary ac-map-ok" onClick={() => { audio.play('choice'); if (mode === 'pick') onPick?.(sel); else onOk?.(); }}>OK!</button>
    </div>
  );
}

/* ---------------- Том Нук встречает игрока у дома ---------------- */
export function NookGreetingModel({ position }: { position: [number, number, number] }) {
  const tail = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { if (tail.current) tail.current.rotation.z = Math.sin(clock.elapsedTime * 2.4) * 0.16; });
  return (
    <group position={position} rotation={[0, Math.PI, 0]}>
      <mesh position={[0, 0.5, 0]} material={M('#6f523c')}><capsuleGeometry args={[0.25, 0.3, 4, 10]} /></mesh>
      <mesh position={[0, 0.95, 0]} material={M('#8a6a50')}><sphereGeometry args={[0.34, 16, 12]} /></mesh>
      <mesh position={[0, 0.91, 0.25]} material={M('#c7b59a')} scale={[1.1, 0.72, 0.6]}><sphereGeometry args={[0.2, 12, 10]} /></mesh>
      <mesh position={[0, 0.86, 0.41]} material={M('#2a2422')}><sphereGeometry args={[0.055, 8, 8]} /></mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 0.15, 1.01, 0.285]} material={M('#292525')} scale={[1.35, 0.72, 0.45]}><sphereGeometry args={[0.09, 10, 8]} /></mesh>
          <mesh position={[side * 0.15, 1.02, 0.325]} material={M('#f5f0df')}><sphereGeometry args={[0.027, 8, 8]} /></mesh>
          <mesh position={[side * 0.29, 1.19, 0]} material={M('#6f523c')}><coneGeometry args={[0.1, 0.22, 6]} /></mesh>
        </group>
      ))}
      <group ref={tail} position={[0.28, 0.42, -0.18]} rotation={[0, 0, -0.9]}>
        <mesh position={[0, 0.22, 0]} material={M('#8a6a50')}><capsuleGeometry args={[0.09, 0.38, 4, 8]} /></mesh>
        {[0.08, 0.22, 0.36].map((y) => <mesh key={y} position={[0, y, 0]} material={M('#4c3c32')}><cylinderGeometry args={[0.094, 0.094, 0.07, 8]} /></mesh>)}
      </group>
    </group>
  );
}
