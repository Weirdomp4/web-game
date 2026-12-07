/* Природа из оригинальных BRRES-моделей Animal Crossing: City Folk (fgObjSeason*.brres):
   - сорняки  → fg_grassA / fg_grassB / fg_grassC (3 варианта, как 3 спрайта weed.png раньше)
   - цветы    → настоящие flw_* City Folk по геймплейным правилам: один цветок на клетку СЕТКИ,
                 4 вида × 8 цветов (3 базовых + 5 гибридов), увядшие варианты (_x) и рост стебель → бутон → цветок
   - камни    → fg_stoneA..E (5 оригинальных форм)
   - кусты    → fg_treeA_1 (молодое деревце-кустик 1-й стадии роста)
   - саженцы  → fg_treeA_0 (оригинальный росток)
   + выкопанные ямы, звёздочки кладов и комья земли от лопаты */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { weeds, flowers, rocks, bushes, holes, saplings, promoteSapling, spawnGroundItem } from '../game/world';
import { MAT } from '../game/assets';
import { on, emit } from '../game/events';
import { now, runtime } from '../game/runtime';
import { audio } from '../game/audio';
import { useGame } from '../game/store';
import { FG_SCALE, envMergedGeometry, fgMaterial, fgReady, loadFgAssets } from './fgModels';
import { FLOWER_SPECIES, flowerColorsOf, flowerModelName } from '../game/flowers';
import { FG_SEASON } from './Trees';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _idQ = new THREE.Quaternion();

/** Масштаб цветов: в AC:CF пышный куст цветка занимает почти всю клетку (~0.92 м в ширину). */
const FLOWER_SCALE = FG_SCALE * 1.28;
const WEED_SCALE = FG_SCALE * 1.2;
const STONE_SCALE = FG_SCALE * 1.08;
const BUSH_SCALE = FG_SCALE * 1.0;

/** Все реальные имена BRRES-моделей цветов (rd/wt/ye/or/pi/vi/bk/gl/ry/bl + увядшие _x) */
const FLOWER_MODELS: string[] = Array.from(
  new Set(
    FLOWER_SPECIES.flatMap((species) =>
      flowerColorsOf(species).flatMap((color) => {
        const stub = { id: 0, gx: 0, gz: 0, species, color, stage: 'bloom' as const, wilted: false, watered: false, plantedDay: 0, hybridGen: 0 };
        return [flowerModelName(stub, false), flowerModelName(stub, true)];
      }),
    ),
  ),
);

const WEED_MODELS = ['fg_grassA', 'fg_grassB', 'fg_grassC'];
const STONE_MODELS = ['fg_stoneA', 'fg_stoneB', 'fg_stoneC', 'fg_stoneD', 'fg_stoneE'];

interface DirtClod { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; max: number }
interface WaterDrop { x: number; y: number; z: number; vy: number; age: number }
const MAX_DIRT = 40;
const MAX_DROPS = 48;

/** Группы инстансов: модель → список индексов в исходном массиве */
function bucketize<T>(items: T[], pick: (it: T, i: number) => string) {
  const b = new Map<string, number[]>();
  const loc = new Map<number, { model: string; idx: number }>();
  items.forEach((it, i) => {
    const model = pick(it, i);
    let arr = b.get(model);
    if (!arr) { arr = []; b.set(model, arr); }
    loc.set(i, { model, idx: arr.length });
    arr.push(i);
  });
  return { b, loc };
}

export default function Nature() {
  const worldVersion = useGame((s) => s.worldVersion);
  const [ready, setReady] = useState(fgReady());
  useEffect(() => { if (!ready) loadFgAssets().then(() => setReady(true)).catch(console.error); }, [ready]);

  const holeGeo = useMemo(() => new THREE.PlaneGeometry(0.92, 0.82), []);
  const dirtGeo = useMemo(() => new THREE.DodecahedronGeometry(0.085, 0), []);
  const dirtMat = useMemo(() => new THREE.MeshLambertMaterial({ color: '#7d6840' }), []);
  const dropGeo = useMemo(() => new THREE.SphereGeometry(0.035, 6, 5), []);
  const dropMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#8ec8ff', transparent: true, opacity: 0.85 }), []);

  // Геометрии оригинальных моделей (берутся из иммутабельного кэша — без мутации при смене локации!)
  const geos = useMemo(() => {
    if (!ready) return null;
    const mk = (name: string, scale: number) => envMergedGeometry(name, FG_SEASON, scale);
    const out: Record<string, THREE.BufferGeometry | null> = {};
    for (const n of WEED_MODELS) out[n] = mk(n, WEED_SCALE);
    for (const n of STONE_MODELS) out[n] = mk(n, STONE_SCALE);
    for (const n of FLOWER_MODELS) out[n] = mk(n, FLOWER_SCALE);
    out.bush = mk('fg_treeA_1', BUSH_SCALE);
    out.sapling = mk('fg_treeA_0', FG_SCALE * 1.15);
    out.seed = mk('fg_tane', FG_SCALE * 1.2);
    return out;
  }, [ready]);

  const mat = useMemo(() => (ready ? fgMaterial(true, 0.5) : null), [ready]);

  const weedB = useMemo(() => bucketize(weeds, (w) => WEED_MODELS[w.variant]), [worldVersion]);
  const flowerB = useMemo(() => bucketize(flowers, (f) => flowerModelName(f)), [worldVersion]);
  const rockB = useMemo(() => bucketize(rocks, (r, i) => STONE_MODELS[(i + r.gx) % STONE_MODELS.length]), [worldVersion]);

  const meshRefs = useRef(new Map<string, THREE.InstancedMesh>());
  const setRef = (key: string) => (el: THREE.InstancedMesh | null) => {
    if (el) meshRefs.current.set(key, el); else meshRefs.current.delete(key);
  };
  const bushMesh = useRef<THREE.InstancedMesh>(null);
  const dirtMesh = useRef<THREE.InstancedMesh>(null);
  const dropMesh = useRef<THREE.InstancedMesh>(null);

  const pulls = useRef(new Map<number, number>());
  const dirts = useRef<DirtClod[]>([]);
  const drops = useRef<WaterDrop[]>([]);
  const saplingRefs = useRef(new Map<number, THREE.Mesh>());
  const camYawRef = useRef(0);
  const lastCamYawRef = useRef(Number.NaN);

  const writeWeed = (wi: number, wobble = 0, scaleMul = 1, liftY = 0, yaw = camYawRef.current) => {
    const w = weeds[wi];
    const info = weedB.loc.get(wi);
    if (!info) return;
    const mesh = meshRefs.current.get(`weed:${info.model}`);
    if (!mesh) return;
    const sc = w.removed ? 0.0001 : w.scale * scaleMul;
    _e.set(0, yaw, wobble);
    _q.setFromEuler(_e);
    _p.set(w.x, 0.015 + liftY, w.z);
    _s.set(sc, sc, sc);
    _m.compose(_p, _q, _s);
    mesh.setMatrixAt(info.idx, _m);
  };

  /** Записывает все статичные объекты природы строго лицом вниз к камере (yaw), как деревья */
  const writeAllFacingCamera = (yaw: number) => {
    _e.set(0, yaw, 0);
    _q.setFromEuler(_e);

    weeds.forEach((w, wi) => {
      if (!pulls.current.has(w.id)) writeWeed(wi, 0, 1, 0, yaw);
    });

    flowers.forEach((f, i) => {
      const info = flowerB.loc.get(i);
      const mesh = info && meshRefs.current.get(`flw:${info.model}`);
      if (!info || !mesh) return;
      // Строго по сетке в центре клетки и строго лицом к камере (как на скриншотах AC:CF!)
      _p.set(f.gx + 0.5, 0.015, f.gz + 0.5);
      const grow = f.stage === 'bloom' ? 1 : f.stage === 'bud' ? 0.65 : 0.42;
      _s.set(grow, grow, grow);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(info.idx, _m);
    });

    rocks.forEach((rk, i) => {
      const info = rockB.loc.get(i);
      const mesh = info && meshRefs.current.get(`rock:${info.model}`);
      if (!info || !mesh) return;
      _p.set(rk.gx + 0.5, 0.0, rk.gz + 0.5);
      const sc = 1 + (i % 3) * 0.06;
      _s.set(sc, sc, sc);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(info.idx, _m);
    });

    bushes.forEach((b, i) => {
      const sc = 0.94 + (i % 3) * 0.08;
      _p.set(b.gx + 0.5, 0.0, b.gz + 0.5);
      _s.set(sc, sc, sc);
      _m.compose(_p, _q, _s);
      bushMesh.current?.setMatrixAt(i, _m);
    });

    for (const sm of saplingRefs.current.values()) sm.rotation.y = yaw;

    for (const m of meshRefs.current.values()) m.instanceMatrix.needsUpdate = true;
    if (bushMesh.current) bushMesh.current.instanceMatrix.needsUpdate = true;
  };

  useLayoutEffect(() => {
    if (!ready) return;
    lastCamYawRef.current = Number.NaN;
    writeAllFacingCamera(camYawRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, worldVersion, weedB, flowerB, rockB]);

  const spawnDirtBurst = (gx: number, gz: number, n = 10) => {
    for (let i = 0; i < n; i++) {
      if (dirts.current.length >= MAX_DIRT) dirts.current.shift();
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const sp = 0.9 + Math.random() * 1.4;
      dirts.current.push({
        x: gx + 0.5 + (Math.random() - 0.5) * 0.25,
        y: 0.15,
        z: gz + 0.5 + (Math.random() - 0.5) * 0.25,
        vx: Math.cos(a) * sp,
        vy: 2.3 + Math.random() * 1.6,
        vz: Math.sin(a) * sp,
        age: 0,
        max: 0.48 + Math.random() * 0.2,
      });
    }
  };

  useEffect(() => {
    const o1 = on('weed:pull', ({ id, t }) => { pulls.current.set(id, t); });
    const o2 = on('hole:dig', ({ gx, gz }) => spawnDirtBurst(gx, gz, 11));
    const o3 = on('hole:fill', ({ gx, gz }) => spawnDirtBurst(gx, gz, 7));
    const o4 = on('hole:bury', ({ gx, gz }) => spawnDirtBurst(gx, gz, 9));
    const o5 = on('flower:water', ({ gx, gz }) => {
      // Дождик из лейки над клеткой (как в AC:CF: watering can sprinkles the tile)
      for (let i = 0; i < 18; i++) {
        if (drops.current.length >= MAX_DROPS) drops.current.shift();
        drops.current.push({
          x: gx + 0.5 + (Math.random() - 0.5) * 0.7,
          y: 0.9 + Math.random() * 0.3,
          z: gz + 0.5 + (Math.random() - 0.5) * 0.7,
          vy: -0.6 - Math.random() * 0.6,
          age: -Math.random() * 0.35,
        });
      }
    });
    return () => { o1(); o2(); o3(); o4(); o5(); };
  }, []);

  const regrowAcc = useRef(0);
  useFrame(({ camera }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = now();
    const cy = Math.atan2(camera.matrixWorld.elements[8], camera.matrixWorld.elements[10]);
    camYawRef.current = cy;
    if (ready && Math.abs(cy - lastCamYawRef.current) > 0.0005) {
      lastCamYawRef.current = cy;
      writeAllFacingCamera(cy);
    }
    const touched = new Set<string>();

    for (const [id, start] of pulls.current) {
      const wi = weeds.findIndex((w) => w.id === id);
      if (wi < 0) { pulls.current.delete(id); continue; }
      const e = t - start;
      if (e < 0.34) {
        writeWeed(wi, Math.sin(e * 48) * 0.28, 1 + e * 0.35, 0);
      } else if (e < 0.5) {
        const u = (e - 0.34) / 0.16;
        writeWeed(wi, 0, Math.max(0.001, 1.1 - u * 1.05), u * 0.38);
      } else {
        const w = weeds[wi];
        if (!w.removed) {
          w.removed = true;
          audio.play('pop');
          const it = spawnGroundItem('weed', w.x, w.z);
          emit('item:pickup', { id: it.id, t: now() });
        }
        writeWeed(wi, 0, 0.0001, 0);
        pulls.current.delete(id);
      }
      const info = weedB.loc.get(wi);
      if (info) touched.add(`weed:${info.model}`);
    }
    for (const k of touched) { const m = meshRefs.current.get(k); if (m) m.instanceMatrix.needsUpdate = true; }

    // Комья земли от лопаты
    if (dirtMesh.current) {
      for (let i = dirts.current.length - 1; i >= 0; i--) {
        const d = dirts.current[i];
        d.age += dt;
        if (d.age >= d.max) { dirts.current.splice(i, 1); continue; }
        d.vy -= 12 * dt;
        d.x += d.vx * dt;
        d.y = Math.max(0.04, d.y + d.vy * dt);
        d.z += d.vz * dt;
      }
      for (let i = 0; i < MAX_DIRT; i++) {
        const d = dirts.current[i];
        if (d) {
          const sc = Math.max(0.01, 1 - d.age / d.max);
          _e.set(d.age * 8, d.age * 6, 0); _q.setFromEuler(_e);
          _m.compose(_p.set(d.x, d.y, d.z), _q, _s.setScalar(sc));
        } else {
          _m.compose(_p.set(0, -50, 0), _idQ, _s.setScalar(0.0001));
        }
        dirtMesh.current.setMatrixAt(i, _m);
      }
      dirtMesh.current.instanceMatrix.needsUpdate = true;
    }

    // Капли воды из лейки
    if (dropMesh.current) {
      for (let i = drops.current.length - 1; i >= 0; i--) {
        const d = drops.current[i];
        d.age += dt;
        if (d.age < 0) continue;
        d.y += d.vy * dt;
        if (d.y <= 0.02) { drops.current.splice(i, 1); continue; }
      }
      for (let i = 0; i < MAX_DROPS; i++) {
        const d = drops.current[i];
        if (d && d.age >= 0) _m.compose(_p.set(d.x, d.y, d.z), _idQ, _s.setScalar(1));
        else _m.compose(_p.set(0, -50, 0), _idQ, _s.setScalar(0.0001));
        dropMesh.current.setMatrixAt(i, _m);
      }
      dropMesh.current.instanceMatrix.needsUpdate = true;
    }

    // Отрастание сорняков и рост посаженных саженцев
    regrowAcc.current += dt;
    if (regrowAcc.current > 3) {
      regrowAcc.current = 0;
      const toGrow = saplings.filter((s) => t - s.plantedAt >= 75);
      for (const s of toGrow) {
        promoteSapling(s);
        useGame.getState().showToast('Ваш саженец вырос в настоящее дерево!', s.fruit ?? 'sapling');
      }
      if (Math.random() < 0.25) {
        const p = runtime.player;
        const cands = weeds.map((w, i) => ({ w, i })).filter(({ w }) => w.removed && Math.hypot(w.x - p.x, w.z - p.z) > 8);
        if (cands.length) {
          const { w, i } = cands[Math.floor(Math.random() * cands.length)];
          w.removed = false; writeWeed(i);
          const info = weedB.loc.get(i);
          const m = info && meshRefs.current.get(`weed:${info.model}`);
          if (m) m.instanceMatrix.needsUpdate = true;
        }
      }
    }
  });

  return (
    <group>
      {geos && mat && (
        <>
          {/* Сорняки — оригинальная трава City Folk (3 варианта) */}
          {[...weedB.b.entries()].map(([model, idxs]) => geos[model] && (
            <instancedMesh key={`weed:${model}:${worldVersion}`} ref={setRef(`weed:${model}`)} args={[geos[model]!, mat, Math.max(1, idxs.length)]} frustumCulled={false} />
          ))}
          {/* Цветы — космеи / тюльпаны / анютины глазки / розы */}
          {[...flowerB.b.entries()].map(([model, idxs]) => geos[model] && (
            <instancedMesh key={`flw:${model}:${worldVersion}`} ref={setRef(`flw:${model}`)} args={[geos[model]!, mat, Math.max(1, idxs.length)]} frustumCulled={false} />
          ))}
          {/* Камни — 5 оригинальных форм */}
          {[...rockB.b.entries()].map(([model, idxs]) => geos[model] && (
            <instancedMesh key={`rock:${model}:${worldVersion}`} ref={setRef(`rock:${model}`)} args={[geos[model]!, mat, Math.max(1, idxs.length)]} frustumCulled={false} />
          ))}
          {geos.bush && (
            <instancedMesh key={`bush:${worldVersion}`} ref={bushMesh} args={[geos.bush, mat, Math.max(1, bushes.length)]} frustumCulled={false} />
          )}
          {/* Посаженные саженцы — оригинальный росток fg_treeA_0 по центру клетки, лицом к камере */}
          {geos.sapling && saplings.map((s) => (
            <mesh
              key={s.id}
              ref={(el) => { if (el) saplingRefs.current.set(s.id, el); else saplingRefs.current.delete(s.id); }}
              geometry={geos.sapling!}
              material={mat}
              position={[s.gx + 0.5, 0, s.gz + 0.5]}
            />
          ))}
        </>
      )}
      <instancedMesh ref={dirtMesh} args={[dirtGeo, dirtMat, MAX_DIRT]} frustumCulled={false} />
      <instancedMesh ref={dropMesh} args={[dropGeo, dropMat, MAX_DROPS]} frustumCulled={false} />

      {/* Выкопанные ямы и звёздочки зарытых кладов */}
      {holes.map((h) => (
        <mesh
          key={h.id}
          geometry={holeGeo}
          material={h.kind === 'empty' ? MAT.dugHole : MAT.starHole}
          rotation-x={-Math.PI / 2}
          position={[h.gx + 0.5, 0.04, h.gz + 0.5]}
          renderOrder={6}
        />
      ))}
    </group>
  );
}
