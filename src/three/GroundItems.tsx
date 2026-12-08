import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { groundItems, removeGroundItem, canStand, baseYOf } from '../game/world';
import { runtime, now } from '../game/runtime';
import { on } from '../game/events';
import { useGame } from '../game/store';
import { ITEMS, itemName, isFurn, isWall, isFloor } from '../game/items';
import { audio } from '../game/audio';
import { M } from './Characters';
import { FG_ITEM_SCALE, fgMaterial, fgReady, itemMergedGeometry, loadFgAssets } from './fgModels';
import type { GroundItem, ItemId } from '../game/types';

const GEO = {
  sphere: new THREE.SphereGeometry(1, 12, 10),
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
  cone: new THREE.ConeGeometry(1, 1, 10),
  shadow: new THREE.CircleGeometry(0.3, 12),
};
const FRUIT_R: Record<string, number> = { cherry: 0.12, apple: 0.19, peach: 0.19, pear: 0.19, orange: 0.19 };
const SHADOW_MAT = new THREE.MeshBasicMaterial({ color: 0x12101f, transparent: true, opacity: 0.28, depthWrite: false });

/** Оригинальные модели предметов на земле из fgItem.brres (Animal Crossing: City Folk) */
const FG_ITEM_MODEL: Partial<Record<ItemId, string>> = {
  cherry: 'fg_cherry', apple: 'fg_apple', peach: 'fg_peach', pear: 'fg_pear', orange: 'fg_orange',
  bells: 'fg_moneybag', coin: 'fg_coin', present: 'fg_present', stationery: 'fg_paper', sapling: 'fg_seedling',
  shovel: 'fg_scoop', axe: 'fg_axe', rod: 'fg_pole', net: 'fg_net', umbrella: 'fg_umbrella', watering_can: 'fg_jyoro',
};
function fgModelFor(kind: ItemId): string | null {
  if (FG_ITEM_MODEL[kind]) return FG_ITEM_MODEL[kind]!;
  if (isFurn(kind)) return 'fg_leaf';     // фирменный зелёный лист мебели на улице
  if (isWall(kind)) return 'fg_wall';     // рулон обоев
  if (isFloor(kind)) return 'fg_carpet';  // рулон ковра
  return null;
}

/** Оригинальная модель предмета из fgItem.brres (кэшированная без мутации буферов; стоит поверх тени на y ≈ 0.03) */
function FgItemMesh({ model, kind }: { model: string; kind: ItemId }) {
  const [ready, setReady] = useState(fgReady());
  useEffect(() => { if (!ready) loadFgAssets().then(() => setReady(true)).catch(() => {}); }, [ready]);
  const geo = useMemo(() => (ready ? itemMergedGeometry(model, FG_ITEM_SCALE) : null), [ready, model]);
  const mat = useMemo(() => (ready ? fgMaterial(true, 0.45) : null), [ready]);
  if (!geo || !mat) return null;
  return <mesh geometry={geo} material={mat} position={[0, -baseYOf(kind) + 0.03, 0]} frustumCulled={false} />;
}

/** 3D-модель предмета на земле */
export function GroundItemMesh({ kind }: { kind: ItemId }) {
  const fgModel = fgModelFor(kind);
  if (fgModel) return <FgItemMesh model={fgModel} kind={kind} />;
  if (kind === 'cherry') {
    return (
      <group>
        <mesh geometry={GEO.sphere} material={M('#d81b2c')} position={[-0.1, 0, 0]} scale={[0.12, 0.12, 0.12]} />
        <mesh geometry={GEO.sphere} material={M('#e42838')} position={[0.1, 0, 0.04]} scale={[0.12, 0.12, 0.12]} />
        <mesh geometry={GEO.cyl} material={M('#4d3a24')} position={[-0.04, 0.12, 0.01]} scale={[0.015, 0.22, 0.015]} rotation={[0, 0, -0.42]} />
        <mesh geometry={GEO.cyl} material={M('#4d3a24')} position={[0.04, 0.12, 0.02]} scale={[0.015, 0.22, 0.015]} rotation={[0, 0, 0.4]} />
      </group>
    );
  }
  if (kind === 'apple' || kind === 'peach' || kind === 'pear' || kind === 'orange') {
    const r = FRUIT_R[kind];
    return (
      <group>
        <mesh geometry={GEO.sphere} material={M(ITEMS[kind].color)} scale={kind === 'pear' ? [0.16, 0.21, 0.16] : [r, r * 0.95, r]} position={[0, kind === 'pear' ? 0.02 : 0, 0]} />
        <mesh geometry={GEO.cyl} material={M('#5a3a22')} position={[0, r + 0.04, 0]} scale={[0.015, 0.11, 0.015]} />
        <mesh geometry={GEO.sphere} material={M('#58b448')} position={[0.06, r + 0.05, 0]} scale={[0.07, 0.025, 0.04]} rotation={[0, 0, 0.4]} />
      </group>
    );
  }
  if (kind === 'bells') {
    return (
      <group>
        <mesh geometry={GEO.sphere} material={M('#f2c14e')} scale={[0.2, 0.18, 0.2]} position={[0, -0.02, 0]} />
        <mesh geometry={GEO.cyl} material={M('#8a5a33')} position={[0, 0.16, 0]} scale={[0.07, 0.08, 0.07]} />
        <mesh geometry={GEO.cone} material={M('#f2c14e')} position={[0, 0.24, 0]} scale={[0.11, 0.1, 0.11]} rotation={[Math.PI, 0, 0]} />
      </group>
    );
  }
  if (kind === 'present') {
    return (
      <group>
        <mesh geometry={GEO.box} material={M('#fff6ea')} scale={[0.36, 0.34, 0.36]} />
        <mesh geometry={GEO.box} material={M('#df2838')} scale={[0.38, 0.36, 0.09]} />
        <mesh geometry={GEO.box} material={M('#df2838')} scale={[0.09, 0.36, 0.38]} />
        <mesh geometry={GEO.sphere} material={M('#df2838')} position={[-0.08, 0.21, 0]} scale={[0.08, 0.05, 0.06]} />
        <mesh geometry={GEO.sphere} material={M('#df2838')} position={[0.08, 0.21, 0]} scale={[0.08, 0.05, 0.06]} />
      </group>
    );
  }
  if (kind === 'stationery') {
    return (
      <group>
        <mesh geometry={GEO.box} material={M('#eaf2ff')} scale={[0.42, 0.05, 0.32]} />
        <mesh geometry={GEO.box} material={M('#6aa8e0')} scale={[0.36, 0.02, 0.24]} position={[0, 0.03, 0]} />
        <mesh geometry={GEO.sphere} material={M('#e04a3a')} scale={[0.04, 0.02, 0.04]} position={[0, 0.05, 0]} />
      </group>
    );
  }
  if (kind === 'sapling') {
    return (
      <group>
        <mesh geometry={GEO.box} material={M('#e8dcc4')} position={[0, 0.12, 0]} scale={[0.26, 0.24, 0.26]} />
        <mesh geometry={GEO.cyl} material={M('#6b4c2e')} position={[0, 0.34, 0]} scale={[0.03, 0.28, 0.03]} />
        <mesh geometry={GEO.sphere} material={M('#4fb848')} position={[0, 0.48, 0]} scale={[0.16, 0.1, 0.14]} />
      </group>
    );
  }
  if (kind === 'weed') {
    return (
      <group>
        <mesh geometry={GEO.cone} material={M('#b86a34')} position={[-0.06, 0.14, 0]} scale={[0.04, 0.28, 0.04]} rotation={[0, 0, 0.35]} />
        <mesh geometry={GEO.cone} material={M('#d4903e')} position={[0.06, 0.16, 0]} scale={[0.04, 0.32, 0.04]} rotation={[0, 0, -0.3]} />
      </group>
    );
  }
  if (isWall(kind) || isFloor(kind)) {
    return (
      <group rotation={[0, 0.4, Math.PI / 2]}>
        <mesh geometry={GEO.cyl} material={M(ITEMS[kind].color)} scale={[0.11, 0.56, 0.11]} />
        <mesh geometry={GEO.cyl} material={M('#e8d268')} scale={[0.118, 0.1, 0.118]} />
      </group>
    );
  }
  if (isFurn(kind)) {
    // Фирменный зелёный лист мебели на улице (как в AC:GC!)
    return (
      <group position={[0, 0.12, 0]} rotation={[0.45, 0, 0]}>
        <mesh geometry={GEO.sphere} material={M('#2ab828')} scale={[0.28, 0.05, 0.24]} />
        <mesh geometry={GEO.cyl} material={M('#1c8a1c')} position={[0.18, 0.01, -0.14]} rotation={[0, 0, -0.7]} scale={[0.03, 0.2, 0.03]} />
      </group>
    );
  }
  if (kind === 'shovel') {
    return (
      <group rotation={[0.35, 0.45, 0.7]}>
        <mesh geometry={GEO.cyl} material={M('#8b5a2b')} scale={[0.025, 0.55, 0.025]} />
        <mesh geometry={GEO.cyl} material={M('#c82e2e')} position={[0, -0.28, 0]} rotation={[0, 0, Math.PI / 2]} scale={[0.024, 0.16, 0.024]} />
        <mesh geometry={GEO.cone} material={M('#a4b2c4')} position={[0, 0.34, 0]} scale={[0.13, 0.24, 0.04]} />
      </group>
    );
  }
  if (kind === 'axe') {
    return (
      <group rotation={[0.35, 0.4, 0.75]}>
        <mesh geometry={GEO.cyl} material={M('#8b5a2b')} scale={[0.025, 0.56, 0.025]} />
        <mesh geometry={GEO.box} material={M('#64c8f0')} position={[0.09, 0.2, 0]} scale={[0.2, 0.22, 0.045]} />
      </group>
    );
  }
  if (kind === 'rod') {
    return (
      <group rotation={[0.2, 0.4, 0.85]}>
        <mesh geometry={GEO.cyl} material={M('#3662c8')} scale={[0.018, 0.72, 0.018]} />
        <mesh geometry={GEO.sphere} material={M('#e42838')} position={[0.14, 0.25, 0]} scale={[0.06, 0.06, 0.06]} />
      </group>
    );
  }
  if (kind === 'net') {
    return (
      <group rotation={[0.2, 0.4, 0.8]}>
        <mesh geometry={GEO.cyl} material={M('#8b5a2b')} scale={[0.02, 0.55, 0.02]} />
        <mesh geometry={GEO.cone} material={M('#f2f6fc')} position={[0, 0.38, 0]} scale={[0.16, 0.28, 0.16]} />
      </group>
    );
  }
  if (kind === 'umbrella') {
    return (
      <group rotation={[0.2, 0.3, 0.7]}>
        <mesh geometry={GEO.cyl} material={M('#b82430')} scale={[0.018, 0.6, 0.018]} />
        <mesh geometry={GEO.cone} material={M('#e43648')} position={[0, 0.12, 0]} scale={[0.18, 0.42, 0.18]} />
      </group>
    );
  }
  // Рыба / насекомое
  return (
    <group>
      <mesh geometry={GEO.sphere} material={M(ITEMS[kind].color)} scale={[0.22, 0.12, 0.13]} />
      <mesh geometry={GEO.cone} material={M(ITEMS[kind].color)} position={[0.22, 0, 0]} rotation={[0, 0, Math.PI / 2]} scale={[0.09, 0.14, 0.05]} />
    </group>
  );
}

export default function GroundItems() {
  useGame((s) => s.worldVersion);
  const refs = useRef(new Map<number, { outer: THREE.Group; inner: THREE.Group }>());

  useEffect(() => on('item:pickup', ({ id, t }) => {
    const it = groundItems.find((g) => g.id === id);
    if (it) { it.picked = true; it.pickT = t; it.pickFrom = { x: it.x, y: it.y, z: it.z }; }
  }), []);

  useFrame(({ camera }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = now();
    const p = runtime.player;
    // Все предметы на улице смотрят лицевой стороной строго вниз к камере (как деревья!)
    const camYaw = Math.atan2(camera.matrixWorld.elements[8], camera.matrixWorld.elements[10]);

    for (const it of [...groundItems]) {
      const r = refs.current.get(it.id);
      if (!r) continue;
      if (it.picked && it.pickFrom) {
        const u = Math.min(1, (t - it.pickT) / 0.36);
        const k = u * u;
        it.x = it.pickFrom.x + (p.x - it.pickFrom.x) * k;
        it.z = it.pickFrom.z + (p.z - it.pickFrom.z) * k;
        it.y = it.pickFrom.y + (0.95 - it.pickFrom.y) * k + Math.sin(u * Math.PI) * 0.32;
        r.outer.position.set(it.x, 0, it.z);
        r.inner.position.y = it.y;
        r.inner.rotation.y = camYaw;
        r.inner.scale.setScalar(Math.max(0.01, 1 - u * 0.72));
        if (u >= 1) collect(it);
        continue;
      }
      if (!it.rest) {
        it.vy -= 14.5 * dt;
        it.x += it.vx * dt; it.y += it.vy * dt; it.z += it.vz * dt;
        const base = baseYOf(it.kind);
        if (it.y <= base) {
          it.y = base;
          if (Math.abs(it.vy) > 1.4 && it.bounces < 2) {
            it.vy = -it.vy * 0.38; it.vx *= 0.45; it.vz *= 0.45; it.bounces++;
            audio.play('thud');
          } else {
            it.vy = 0; it.vx = 0; it.vz = 0; it.rest = true;
            if (!canStand(it.x, it.z, 0.05)) { it.x = it.homeX; it.z = it.homeZ; }
          }
        }
        r.outer.position.set(it.x, 0, it.z);
        r.inner.position.y = it.y;
      }
      it.rot = camYaw;
      r.inner.rotation.y = camYaw;
    }
  });

  return (
    <group>
      {groundItems.map((it) => (
        <group
          key={it.id}
          position={[it.x, 0, it.z]}
          ref={(el) => {
            if (el) refs.current.set(it.id, { outer: el, inner: el.children[0] as THREE.Group });
            else refs.current.delete(it.id);
          }}
        >
          <group position={[0, it.y, 0]} rotation={[0, it.rot, 0]}>
            <GroundItemMesh kind={it.kind} />
          </group>
          <mesh geometry={GEO.shadow} material={SHADOW_MAT} rotation-x={-Math.PI / 2} position={[0, 0.026, 0]} />
        </group>
      ))}
    </group>
  );
}

function collect(it: GroundItem) {
  removeGroundItem(it.id);
  const s = useGame.getState();
  const left = s.addItem(it.kind, 1, it.value, it.giftInside, it.giftValue);
  if (left === 0) {
    if (it.kind === 'coin') s.showToast(`Монета (${it.value} колок.) — в карманах`, 'coin');
    else if (it.kind === 'bells') s.showToast(`Мешочек (${it.value} колок.) — в карманах`, 'bells');
    else s.showToast(`Получено: ${itemName(it.kind, it.value)}`, it.kind);
  } else {
    s.say(['У вас нет места в карманах!']);
  }
  audio.play('pickup');
}
