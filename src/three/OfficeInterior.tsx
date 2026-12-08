/* Интерьер мэрии City Folk: деревянный пол, стойка, Пелли-пеликан и часовая стойка. */
import { useMemo } from 'react';
import * as THREE from 'three';
import { M } from './Characters';

function woodFloorTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const x = c.getContext('2d')!;
  x.fillStyle = '#a97b4d'; x.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 8; row++) {
    const y = row * 64;
    x.fillStyle = row % 2 ? '#b98a58' : '#ae8050'; x.fillRect(0, y, 512, 62);
    x.strokeStyle = '#765235'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, y); x.lineTo(512, y); x.stroke();
    for (let col = 0; col < 4; col++) {
      const px = col * 128 + (row % 2 ? 64 : 0);
      x.strokeStyle = 'rgba(88,55,31,.45)'; x.lineWidth = 2; x.beginPath(); x.moveTo(px, y); x.lineTo(px, y + 62); x.stroke();
    }
    x.strokeStyle = 'rgba(255,225,170,.12)'; x.lineWidth = 1;
    for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(0, y + 10 + i * 9); x.bezierCurveTo(150, y + 5 + i * 9, 350, y + 16 + i * 9, 512, y + 9 + i * 9); x.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); return t;
}

function Pelly() {
  return (
    <group position={[0, 0.45, -1.75]}>
      {/* тело и крылья */}
      <mesh position={[0, 0.52, 0]} material={M('#f3eee0')} scale={[0.9, 1.1, 0.8]}><capsuleGeometry args={[0.28, 0.34, 5, 12]} /></mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[s * 0.3, 0.5, 0]} rotation={[0, 0, s * 0.18]} material={M('#e7e1d2')}><capsuleGeometry args={[0.08, 0.32, 4, 8]} /></mesh>)}
      {/* голова */}
      <mesh position={[0, 1.05, 0.02]} material={M('#f7f2e6')}><sphereGeometry args={[0.31, 18, 14]} /></mesh>
      {/* огромный оранжевый клюв */}
      <mesh position={[0, 0.96, 0.39]} rotation={[Math.PI / 2, 0, 0]} material={M('#e9a13e')} scale={[1, 1, 0.62]}><coneGeometry args={[0.19, 0.58, 5]} /></mesh>
      <mesh position={[0, 0.84, 0.37]} rotation={[Math.PI / 2, 0, 0]} material={M('#f2bd61')} scale={[0.9, 1, 0.35]}><coneGeometry args={[0.16, 0.45, 5]} /></mesh>
      {/* глаза */}
      {[-1, 1].map((s) => <mesh key={s} position={[s * 0.12, 1.12, 0.285]} material={M('#24212a')}><sphereGeometry args={[0.032, 8, 8]} /></mesh>)}
      {/* розовый бант */}
      <mesh position={[0, 0.79, 0.25]} material={M('#dc7f9c')}><sphereGeometry args={[0.055, 8, 8]} /></mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[s * 0.075, 0.8, 0.25]} rotation={[0, 0, s * 0.35]} material={M('#e897b1')}><sphereGeometry args={[0.065, 8, 8]} /></mesh>)}
    </group>
  );
}

export default function OfficeInterior() {
  const floor = useMemo(woodFloorTexture, []);
  const wood = M('#6f4a2f'), darkWood = M('#513723'), cream = M('#e6dcc4');
  return (
    <group>
      <ambientLight intensity={1.05} color="#fff4df" />
      <directionalLight position={[2, 6, 4]} intensity={1.25} color="#fff0ce" />
      {/* пол и стены */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]}><planeGeometry args={[8, 7]} /><meshLambertMaterial map={floor} /></mesh>
      <mesh position={[0, 1.7, -3.2]} material={cream}><boxGeometry args={[8, 3.4, 0.16]} /></mesh>
      <mesh position={[-4, 1.7, 0]} material={cream}><boxGeometry args={[0.16, 3.4, 6.4]} /></mesh>
      <mesh position={[4, 1.7, 0]} material={cream}><boxGeometry args={[0.16, 3.4, 6.4]} /></mesh>
      {/* деревянные балки */}
      {[-3.8, -2, 0, 2, 3.8].map((x) => <mesh key={x} position={[x, 1.7, -3.08]} material={wood}><boxGeometry args={[0.16, 3.4, 0.16]} /></mesh>)}
      <mesh position={[0, 2.75, -3.05]} material={wood}><boxGeometry args={[8, 0.2, 0.2]} /></mesh>
      {/* окна */}
      {[-2.7, 2.7].map((x) => (
        <group key={x} position={[x, 1.85, -3.0]}>
          <mesh material={M('#9ed7ef')}><planeGeometry args={[1.35, 1.25]} /></mesh>
          <mesh position={[0, 0, 0.03]} material={darkWood}><boxGeometry args={[0.07, 1.35, 0.06]} /></mesh>
          <mesh position={[0, 0, 0.03]} material={darkWood}><boxGeometry args={[1.45, 0.07, 0.06]} /></mesh>
        </group>
      ))}
      {/* стойка */}
      <mesh position={[0, 0.62, -1.15]} material={wood}><boxGeometry args={[6.3, 1.24, 0.85]} /></mesh>
      <mesh position={[0, 1.27, -1.15]} material={darkWood}><boxGeometry args={[6.55, 0.14, 1.0]} /></mesh>
      {[-2.7, 2.7].map((x) => <mesh key={x} position={[x, 0.62, -0.68]} material={darkWood}><boxGeometry args={[0.16, 1.24, 0.12]} /></mesh>)}
      {/* коврик у входа */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.012, 1.15]}><planeGeometry args={[1.3, 1.0]} /><meshLambertMaterial color="#6e9b65" /></mesh>
      {/* часы на стене */}
      <group position={[0, 2.15, -2.96]}>
        <mesh material={darkWood}><cylinderGeometry args={[0.34, 0.34, 0.08, 24]} /></mesh>
        <mesh position={[0, 0, 0.05]} rotation={[Math.PI / 2, 0, 0]} material={M('#f5efd9')}><circleGeometry args={[0.29, 24]} /></mesh>
        <mesh position={[0, 0.08, 0.065]} material={darkWood}><boxGeometry args={[0.025, 0.18, 0.02]} /></mesh>
        <mesh position={[0.07, 0, 0.066]} rotation={[0, 0, -0.8]} material={darkWood}><boxGeometry args={[0.02, 0.15, 0.02]} /></mesh>
      </group>
      {/* бумаги и терминал на стойке */}
      <mesh position={[-1.55, 1.37, -1.12]} rotation={[-Math.PI / 2, 0, 0.15]} material={M('#f7f2df')}><planeGeometry args={[0.55, 0.38]} /></mesh>
      <mesh position={[1.55, 1.42, -1.2]} material={M('#5b7180')}><boxGeometry args={[0.5, 0.28, 0.12]} /></mesh>
      <mesh position={[1.55, 1.43, -1.12]} material={M('#b9e5ef')}><planeGeometry args={[0.38, 0.18]} /></mesh>
      {/* растение */}
      <group position={[-3.35, 0, -2.35]}>
        <mesh position={[0, 0.25, 0]} material={M('#b66e48')}><cylinderGeometry args={[0.25, 0.19, 0.5, 10]} /></mesh>
        {[0, 1, 2, 3, 4, 5].map((i) => { const a = i / 6 * Math.PI * 2; return <mesh key={i} position={[Math.cos(a) * 0.16, 0.72, Math.sin(a) * 0.16]} rotation={[Math.sin(a) * 0.5, a, Math.cos(a) * 0.5]} material={M(i % 2 ? '#4f9c56' : '#397e49')}><coneGeometry args={[0.1, 0.65, 5]} /></mesh>; })}
      </group>
      <Pelly />
    </group>
  );
}
