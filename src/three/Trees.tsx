/* Деревья из оригинальных BRRES-моделей Animal Crossing: City Folk (fgObjSeason*.brres):
   - fg_treeA_4 — взрослый дуб / фруктовое дерево; fg_treeB_4 — ель (cedar)
   - Деревья — billboards: всегда повёрнуты лицом к камере (у моделей нет задней части, как и на Wii)
   - В покое весь лес рисуется одним InstancedMesh на вид (2 draw call), поворот обновляется при движении камеры
   - При тряске дерево подменяется скелетным ригом fg_tree*_4_t (только крона, y >= 16 юнитов) +
     отдельным статичным стволом-пнем fg_tree*_4_b (0..16 юнитов) — поэтому низ дерева не пропадает.
     Родные CHR0-клипы: shakeS — пустое дерево, shakeM — с плодами
   - Плоды — оригинальные модели fg_cherry / fg_apple / fg_peach / fg_pear / fg_orange (fgItem.brres)
   - Сезонная листва FG_SEASON + падающие осенние листики */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { trees, treeAt, spawnGroundItem, canStand, isBlocked, inTown } from '../game/world';
import { MAT } from '../game/assets';
import { on } from '../game/events';
import { now } from '../game/runtime';
import { useGame } from '../game/store';
import { FURNITURE } from '../game/items';
import type { TreeData } from '../game/types';
import {
  FG_ITEM_SCALE, FG_TREE_SCALE, applyFgAnim, buildFgObject, envMergedGeometry, fgMaterial, fgReady,
  itemMergedGeometry, loadFgAssets, type FgRig,
} from './fgModels';

/** Шанс выпадения монеты (100 колок.) при тряске каждого неплодового дерева — как в AC:CF,
    монеты выпадают заметно чаще, чем целые мешочки (мешочек — одноразовый «скрытый» клад дерева). */
const COIN_DROP_CHANCE = 0.2;

/** Сезонная палитра листвы City Folk (0-8 зелень, 9-12 золотая осень, 13-16 багрянец, 17-18 бурая, 19-21 снег).
    Город игры нарисован в осенних тонах → золотая осень, как в референсных кадрах AC:GC. */
export const FG_SEASON = 10;

// Плоды в кроне дуба (локальные юниты модели): слева, справа и сверху — как 3 плода в AC
const FRUIT_LOCAL = [
  new THREE.Vector3(-22, 46, 20),
  new THREE.Vector3(22, 46, 20),
  new THREE.Vector3(0, 60, 15),
];
// При тряске плод следует за листовой костью кроны (j_leaf1 слева, j_leaf2 справа, j_leaf0 сверху)
const FRUIT_BONE: { bone: string; off: THREE.Vector3 }[] = [
  { bone: 'j_leaf1', off: new THREE.Vector3(-2, 6, 6) },
  { bone: 'j_leaf2', off: new THREE.Vector3(2, 6, 6) },
  { bone: 'j_leaf0', off: new THREE.Vector3(0, -4, 11) },
];
const DROP_OFFSETS: [number, number][] = [[-1.08, 0.25], [1.08, 0.25], [0.0, 1.18]];
const FRUIT_MODEL: Record<string, string> = {
  cherry: 'fg_cherry', apple: 'fg_apple', peach: 'fg_peach', pear: 'fg_pear', orange: 'fg_orange',
};
const STATIC_MODEL = { oak: 'fg_treeA_4', cedar: 'fg_treeB_4' } as const;
const RIG_MODEL = { oak: 'fg_treeA_4_t', cedar: 'fg_treeB_4_t' } as const;
/** Ствол (нижняя часть 0..16 юнитов) — отдельная модель в City Folk, в скелетном риге только крона */
const STUMP_MODEL = { oak: 'fg_treeA_4_b', cedar: 'fg_treeB_4_b' } as const;

interface Shake { t: number; dropped: number; done: boolean; clip: string; dur: number; rig: FgRig }
interface FallingLeaf { x: number; y: number; z: number; vx: number; vy: number; vz: number; rot: number; vr: number; life: number; maxLife: number; color: string }
interface Rec { tree: TreeData; kind: 'oak' | 'cedar'; ti: number; fi: number[]; fruit: string }

const MAX_LEAVES = 64;
const LEAF_COLORS = ['#d87a58', '#e6a832', '#b84a4e', '#7e4854', '#e8c454'];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _idQ = new THREE.Quaternion();
const _v = new THREE.Vector3();
const HIDDEN = new THREE.Matrix4().compose(new THREE.Vector3(0, -50, 0), _idQ, new THREE.Vector3(0.0001, 0.0001, 0.0001));

export default function Trees() {
  useGame((s) => s.worldVersion);
  const [ready, setReady] = useState(fgReady());
  useEffect(() => { if (!ready) loadFgAssets().then(() => setReady(true)).catch(console.error); }, [ready]);

  const treeCount = trees.length;
  const rigRoot = useRef<THREE.Group>(null);
  const oakMesh = useRef<THREE.InstancedMesh>(null);
  const cedarMesh = useRef<THREE.InstancedMesh>(null);
  const oakStump = useRef<THREE.InstancedMesh>(null);
  const cedarStump = useRef<THREE.InstancedMesh>(null);
  const shadows = useRef<THREE.InstancedMesh>(null);
  const petalsMesh = useRef<THREE.InstancedMesh>(null);
  const fruitRefs = useRef<Record<string, THREE.InstancedMesh | null>>({});
  const shakes = useRef(new Map<number, Shake>());
  const leaves = useRef<FallingLeaf[]>([]);

  const shadowGeo = useMemo(() => new THREE.CircleGeometry(0.95, 16), []);
  const petalGeo = useMemo(() => new THREE.PlaneGeometry(0.22, 0.14), []);
  const petalMat = useMemo(() => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), []);

  // Статичные геометрии деревьев (берутся из иммутабельного кэша в масштабе мира — вход/выход из дома не меняет размер!)
  const treeGeos = useMemo(() => {
    if (!ready) return null;
    const mk = (name: string) => envMergedGeometry(name, FG_SEASON, FG_TREE_SCALE);
    return {
      oak: mk(STATIC_MODEL.oak), cedar: mk(STATIC_MODEL.cedar),
      oakStump: mk(STUMP_MODEL.oak), cedarStump: mk(STUMP_MODEL.cedar),
    };
  }, [ready]);

  // Плоды на ветках — тот же размер, что и предметы на земле (FG_ITEM_SCALE = масштаб оригинала)
  const fruitGeos = useMemo(() => {
    if (!ready) return null;
    const out: Record<string, THREE.BufferGeometry> = {};
    for (const [fruit, model] of Object.entries(FRUIT_MODEL)) {
      const g = itemMergedGeometry(model, FG_ITEM_SCALE);
      if (g) out[fruit] = g;
    }
    return out;
  }, [ready]);

  const recs = useMemo(() => {
    const list: Rec[] = [];
    let oi = 0, ci = 0;
    const fruitCounters: Record<string, number> = {};
    for (const tree of trees) {
      const kind = tree.kind === 'cedar' ? 'cedar' : 'oak';
      const fruit = tree.fruit ?? 'cherry';
      const r: Rec = { tree, kind, ti: kind === 'cedar' ? ci++ : oi++, fi: [], fruit };
      if (tree.kind === 'fruit') for (let k = 0; k < 3; k++) r.fi.push((fruitCounters[fruit] = (fruitCounters[fruit] ?? 0) + 1) - 1);
      list.push(r);
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [treeCount]);

  const counts = useMemo(() => {
    const c = { oak: 0, cedar: 0, fruit: {} as Record<string, number> };
    for (const r of recs) {
      if (r.kind === 'oak') c.oak++; else c.cedar++;
      if (r.fi.length) c.fruit[r.fruit] = (c.fruit[r.fruit] ?? 0) + r.fi.length;
    }
    return c;
  }, [recs]);
  const byId = useMemo(() => new Map(recs.map((r) => [r.tree.id, r])), [recs]);

  /** Матрица дерева в мире: центр клетки, масштаб из TreeData, поворот лицом к камере (billboard).
      Деревья — плоские спрайт-модели без задней части, поэтому всегда смотрят на камеру, как на Wii.
      Лёгкая вариация: несколько фиксированных ракурсов ±12°, чтобы лес не выглядел копипастой. */
  const camYawRef = useRef(0);
  const lastCamYawRef = useRef(Number.NaN);

  const treeMatrix = (rec: Rec, yaw: number, out: THREE.Matrix4, hide = false) => {
    if (hide) return out.copy(HIDDEN);
    const t = rec.tree;
    _e.set(0, yaw, 0);
    _q.setFromEuler(_e);
    _p.set(t.gx + 0.5, 0, t.gz + 0.5);
    _s.set(t.scale, t.scale, t.scale);
    return out.compose(_p, _q, _s);
  };

  const stumpMatrix = (rec: Rec, yaw: number, out: THREE.Matrix4) => treeMatrix(rec, yaw, out);

  /** Матрица ствола-пня: он виден ТОЛЬКО пока дерево трясётся (в остальное время скрыт внутри полного дерева) */
  const writeStump = (rec: Rec, yaw: number, visible: boolean) => {
    const stump = rec.kind === 'oak' ? oakStump.current : cedarStump.current;
    if (!stump) return;
    if (visible) stump.setMatrixAt(rec.ti, stumpMatrix(rec, yaw, _m));
    else stump.setMatrixAt(rec.ti, HIDDEN);
    stump.instanceMatrix.needsUpdate = true;
  };

  const writeStatic = (rec: Rec, yaw: number, hide = false) => {
    const mesh = rec.kind === 'oak' ? oakMesh.current : cedarMesh.current;
    if (mesh) {
      mesh.setMatrixAt(rec.ti, treeMatrix(rec, yaw, _m, hide));
      mesh.instanceMatrix.needsUpdate = true;
    }
    writeStump(rec, yaw, hide);
  };

  /** Плоды: в покое — по статичным локальным точкам, при тряске — следуют за костями кроны рига; смотрят вниз к камере */
  const writeFruits = (rec: Rec) => {
    const t = rec.tree;
    if (!rec.fi.length) return;
    const mesh = fruitRefs.current[rec.fruit];
    if (!mesh) return;
    const yaw = camYawRef.current;
    const sh = shakes.current.get(t.id);
    _e.set(0, yaw, 0);
    _q.setFromEuler(_e);
    for (let k = 0; k < rec.fi.length; k++) {
      const droppedAlready = sh ? k < sh.dropped : false;
      const vis = t.fruitCount > k && !droppedAlready && !sh?.done;
      if (!vis) { mesh.setMatrixAt(rec.fi[k], HIDDEN); continue; }
      if (sh && sh.rig.bones && sh.rig.boneNames) {
        const fb = FRUIT_BONE[k];
        const bi = sh.rig.boneNames.indexOf(fb.bone);
        if (bi >= 0) _v.copy(fb.off).applyMatrix4(sh.rig.bones[bi].matrixWorld);
        else _v.copy(FRUIT_LOCAL[k]).applyMatrix4(sh.rig.group.matrixWorld);
      } else {
        _v.set(FRUIT_LOCAL[k].x, FRUIT_LOCAL[k].y, FRUIT_LOCAL[k].z).multiplyScalar(FG_TREE_SCALE * t.scale);
        _v.applyEuler(_e);
        _v.x += t.gx + 0.5; _v.z += t.gz + 0.5;
      }
      _m.compose(_v, _q, _s.setScalar(1));
      mesh.setMatrixAt(rec.fi[k], _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  useLayoutEffect(() => {
    if (!ready) return;
    lastCamYawRef.current = Number.NaN;
    const shadowQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    recs.forEach((rec, i) => {
      writeStatic(rec, camYawRef.current, false);
      const t = rec.tree;
      _m.compose(new THREE.Vector3(t.gx + 0.5, 0.024, t.gz + 0.3), shadowQ, new THREE.Vector3(t.scale * 1.05, t.scale * 0.62, 1));
      shadows.current?.setMatrixAt(i, _m);
      writeFruits(rec);
    });
    if (shadows.current) shadows.current.instanceMatrix.needsUpdate = true;
    const col = new THREE.Color();
    for (let i = 0; i < MAX_LEAVES; i++) {
      petalsMesh.current?.setMatrixAt(i, HIDDEN);
      petalsMesh.current?.setColorAt(i, col.set(LEAF_COLORS[i % LEAF_COLORS.length]));
    }
    if (petalsMesh.current) {
      petalsMesh.current.instanceMatrix.needsUpdate = true;
      if (petalsMesh.current.instanceColor) petalsMesh.current.instanceColor.needsUpdate = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, recs]);

  const endShake = (id: number, sh: Shake, rec: Rec) => {
    rigRoot.current?.remove(sh.rig.group);
    sh.rig.dispose();
    shakes.current.delete(id);
    writeStatic(rec, camYawRef.current, false);
    writeFruits(rec);
  };

  useEffect(() => () => {
    for (const sh of shakes.current.values()) sh.rig.dispose();
    shakes.current.clear();
  }, []);

  useEffect(() => on('tree:shake', ({ id, t }) => {
    const rec = byId.get(id);
    if (!treeAt.size || !rec || !rigRoot.current || shakes.current.has(id)) return;
    const tr = rec.tree;
    const rig = buildFgObject(RIG_MODEL[rec.kind], FG_SEASON);
    if (!rig) return;
    // Риг встаёт ровно на место статичного инстанса
    rig.group.position.set(tr.gx + 0.5, 0, tr.gz + 0.5);
    rig.group.rotation.y = camYawRef.current;
    rig.group.scale.set(FG_TREE_SCALE * tr.scale, FG_TREE_SCALE * tr.scale, FG_TREE_SCALE * tr.scale);
    rigRoot.current.add(rig.group);
    // Полное дерево скрыто; вместо него — скелетная крона (риг) + статичный ствол-пень
    writeStatic(rec, camYawRef.current, true);
    // Сила тряски как в оригинале: с плодами — shakeM (44 кадра), иначе shakeS (22 кадра)
    const strong = tr.kind === 'fruit' && tr.fruitCount > 0;
    shakes.current.set(id, { t, dropped: 0, done: false, clip: `${rig.name}_${strong ? 'shakeM' : 'shakeS'}`, dur: strong ? 44 / 30 : 22 / 30, rig });
    for (let i = 0; i < 8; i++) {
      if (leaves.current.length >= MAX_LEAVES) leaves.current.shift();
      const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.5;
      leaves.current.push({
        x: tr.gx + 0.5 + Math.cos(ang) * (0.4 + Math.random() * 0.6),
        y: (2.0 + Math.random() * 0.8) * tr.scale,
        z: tr.gz + 0.5 + Math.sin(ang) * (0.3 + Math.random() * 0.5),
        vx: Math.cos(ang) * (0.5 + Math.random() * 0.6),
        vy: -0.6 - Math.random() * 0.5,
        vz: Math.sin(ang) * (0.35 + Math.random() * 0.45) + 0.25,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 8,
        life: 0,
        maxLife: 1.1 + Math.random() * 0.6,
        color: LEAF_COLORS[Math.floor(Math.random() * LEAF_COLORS.length)],
      });
    }
  }), [byId]);

  const acc = useRef(0);
  const camPos = new THREE.Vector3();
  useFrame(({ camera }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = now();

    // --- Billboard: все деревья поворачиваются лицом к камере (камера в AC:CF всегда смотрит с юга,
    //     но у нас есть плавная камера и 4 ракурса в доме, поэтому считаем реальный yaw камеры)
    camera.getWorldPosition(camPos);
    // Ось взгляда камеры: от камеры к её цели (камера смотрит на игрока/центр акра). Используем rotation камеры:
    const cy = Math.atan2(camera.matrixWorld.elements[8], camera.matrixWorld.elements[10]);
    camYawRef.current = cy;
    if (Math.abs(cy - lastCamYawRef.current) > 0.0005) {
      lastCamYawRef.current = cy;
      for (const rec of recs) {
        const shaking = shakes.current.has(rec.tree.id);
        writeStatic(rec, cy, shaking);
        if (!shaking && rec.fi.length) writeFruits(rec);
      }
    }

    for (const [id, sh] of shakes.current) {
      const rec = byId.get(id);
      if (!rec) { shakes.current.delete(id); continue; }
      const tree = rec.tree;
      const e = t - sh.t;
      const u = Math.min(1, e / sh.dur);
      sh.rig.group.rotation.y = cy;
      applyFgAnim(sh.rig, sh.clip, u);
      sh.rig.group.updateMatrixWorld(true);
      writeFruits(rec);

      if (tree.kind === 'fruit') {
        while (sh.dropped < tree.fruitCount && e >= 0.3 + sh.dropped * 0.14) {
          const k = sh.dropped;
          const lx0 = FRUIT_LOCAL[k].x * FG_TREE_SCALE * tree.scale, lz0 = FRUIT_LOCAL[k].z * FG_TREE_SCALE * tree.scale;
          const px = tree.gx + 0.5 + lx0 * Math.cos(cy) + lz0 * Math.sin(cy);
          const pz = tree.gz + 0.5 - lx0 * Math.sin(cy) + lz0 * Math.cos(cy);
          const [ox, oz] = DROP_OFFSETS[k % DROP_OFFSETS.length];
          let lx = tree.gx + 0.5 + ox;
          let lz = tree.gz + 0.5 + oz;
          if (!canStand(lx, lz, 0.1)) {
            const ang = k * 2.1 + 0.6;
            lx = tree.gx + 0.5 + Math.cos(ang) * 1.15;
            lz = tree.gz + 0.5 + Math.sin(ang) * 1.15;
          }
          const flightT = 0.52;
          spawnGroundItem(tree.fruit ?? 'cherry', lx, lz, {
            x: px, y: FRUIT_LOCAL[k].y * FG_TREE_SCALE * tree.scale, z: pz,
            vx: (lx - px) / flightT, vz: (lz - pz) / flightT, vy: 0.9 + Math.random() * 0.4,
            rest: false, homeX: lx, homeZ: lz,
          });
          sh.dropped++;
          writeFruits(rec);
        }
        if (tree.fruitCount > 0 && sh.dropped >= tree.fruitCount && !sh.done) {
          sh.done = true;
          tree.fruitCount = 0;
          tree.regrowAt = t + 180;
          writeFruits(rec);
          useGame.getState().bumpWorld();
        }
      } else if (!sh.done && e >= 0.42) {
        sh.done = true;
        // Монета 100 колок. — частая находка при тряске неплодовых деревьев (AC:CF)
        if (Math.random() < COIN_DROP_CHANCE) {
          let cx = tree.gx + 0.5 + (Math.random() - 0.5) * 1.5;
          let cz = tree.gz + 0.5 + 0.5 + Math.random() * 0.5;
          if (!canStand(cx, cz, 0.08)) { cx = tree.gx + 0.5; cz = tree.gz + 1.55; }
          spawnGroundItem('coin', cx, cz, {
            value: 100,
            x: tree.gx + 0.5 + (Math.random() - 0.5) * 0.9,
            y: 2.5 + Math.random() * 0.5,
            z: tree.gz + 0.5 + (Math.random() - 0.5) * 0.5,
            vx: (cx - tree.gx - 0.5) * 1.6,
            vz: (cz - tree.gz - 0.55) * 1.6,
            vy: 1.1,
            rest: false,
            homeX: cx, homeZ: cz,
          });
        }
        if (tree.hidden !== 'none' && !tree.hiddenUsed) {
          tree.hiddenUsed = true;
          tree.regrowAt = t + 240;
          const kind = tree.hidden === 'bells' ? 'bells' : FURNITURE[Math.floor(Math.random() * FURNITURE.length)];
          let lx = tree.gx + 0.5 + 1.1, lz = tree.gz + 0.5 + 0.45;
          if (isBlocked(Math.floor(lx), Math.floor(lz))) { lx = tree.gx + 0.5; lz = tree.gz + 1.55; }
          spawnGroundItem(kind, lx, lz, {
            value: 100, x: tree.gx + 0.5, y: 2.2, z: tree.gz + 0.55,
            vx: (lx - tree.gx - 0.5) * 1.6, vz: (lz - tree.gz - 0.55) * 1.6, vy: 1.0,
            rest: false, homeX: lx, homeZ: lz,
          });
        }
      }
      if (u >= 1) endShake(id, sh, rec);
    }

    // Падающие листики
    if (leaves.current.length > 0 && petalsMesh.current) {
      const col = new THREE.Color();
      for (let i = leaves.current.length - 1; i >= 0; i--) {
        const lf = leaves.current[i];
        lf.life += dt;
        if (lf.life >= lf.maxLife || lf.y <= 0.04) { leaves.current.splice(i, 1); continue; }
        lf.x += (lf.vx + Math.sin(lf.life * 7 + i) * 0.45) * dt;
        lf.y += lf.vy * dt;
        lf.z += lf.vz * dt;
        lf.vx *= 1 - dt * 1.6;
        lf.vz *= 1 - dt * 1.6;
        lf.rot += lf.vr * dt;
      }
      for (let i = 0; i < MAX_LEAVES; i++) {
        const lf = leaves.current[i];
        if (lf) {
          const fade = Math.max(0.01, 1 - Math.max(0, lf.life / lf.maxLife - 0.7) / 0.3);
          _e.set(Math.sin(lf.rot) * 0.7, lf.rot * 0.5, lf.rot);
          _q.setFromEuler(_e);
          _m.compose(_p.set(lf.x, lf.y, lf.z), _q, _s.setScalar(fade));
          petalsMesh.current.setMatrixAt(i, _m);
          petalsMesh.current.setColorAt(i, col.set(lf.color));
        } else {
          petalsMesh.current.setMatrixAt(i, HIDDEN);
        }
      }
      petalsMesh.current.instanceMatrix.needsUpdate = true;
      if (petalsMesh.current.instanceColor) petalsMesh.current.instanceColor.needsUpdate = true;
    }

    // Отрастание плодов и повторные находки
    acc.current += dt;
    if (acc.current > 1) {
      acc.current = 0;
      let changed = false;
      for (const rec of recs) {
        const tr = rec.tree;
        if (tr.kind === 'fruit' && tr.fruitCount === 0 && t >= tr.regrowAt) { tr.fruitCount = 3; changed = true; }
        if (tr.kind !== 'fruit' && tr.hiddenUsed && t >= tr.regrowAt) { tr.hiddenUsed = false; changed = true; }
      }
      if (changed) {
        recs.forEach(writeFruits);
        useGame.getState().bumpWorld();
      }
    }
  });

  if (!inTown(0, 0)) return null;
  return (
    <group key={treeCount}>
      <group ref={rigRoot} />
      <instancedMesh ref={shadows} args={[shadowGeo, MAT.shadow, Math.max(1, trees.length)]} frustumCulled={false} />
      {treeGeos?.oak && (
        <instancedMesh ref={oakMesh} args={[treeGeos.oak, fgMaterial(false, 0.5), Math.max(1, counts.oak)]} frustumCulled={false} />
      )}
      {treeGeos?.cedar && (
        <instancedMesh ref={cedarMesh} args={[treeGeos.cedar, fgMaterial(false, 0.5), Math.max(1, counts.cedar)]} frustumCulled={false} />
      )}
      {treeGeos?.oakStump && (
        <instancedMesh ref={oakStump} args={[treeGeos.oakStump, fgMaterial(false, 0.5), Math.max(1, counts.oak)]} frustumCulled={false} />
      )}
      {treeGeos?.cedarStump && (
        <instancedMesh ref={cedarStump} args={[treeGeos.cedarStump, fgMaterial(false, 0.5), Math.max(1, counts.cedar)]} frustumCulled={false} />
      )}
      {fruitGeos && Object.entries(fruitGeos).map(([fruit, g]) => (
        <instancedMesh
          key={fruit}
          ref={(el) => { fruitRefs.current[fruit] = el; }}
          args={[g, fgMaterial(false, 0.5), Math.max(1, counts.fruit[fruit] ?? 0)]}
          frustumCulled={false}
        />
      ))}
      <instancedMesh ref={petalsMesh} args={[petalGeo, petalMat, MAX_LEAVES]} frustumCulled={false} />
    </group>
  );
}
