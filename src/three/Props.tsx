/* Здания и объекты города из оригинальных NW4R-архивов Animal Crossing: City Folk
   (fieldEurEngStrBrresS.arc): дома жителей (TN_obj_house0..4 + варианты текстур tex_house/tex_roof),
   ваш дом (obj_myhome0), мэрия (obj_office), Nook 'n' Go (obj_nk), остановка с автобусом
   (obj_busstop0 + obj_bus), доска объявлений (obj_bbs), почта (obj_post), фонтан (obj_fountain),
   банка на свалке (fg_can из fgItem.brres).
   + белые заборчики и гироид у входа в дом. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  houses, fences, picketFences, MAILBOX, HOME_GYROID,
  BOARD, WELL, DUMP_CAN, DUMP_SIGN, POST, type HouseData,
} from '../game/world';
import { MAT } from '../game/assets';
import { useGame } from '../game/store';
import {
  STR_SCALE, buildStrObject, disposeStrObject, loadStrAssets, strReady, HOUSE_MODELS, HOUSE_VARIANTS, type StrVariant,
} from './strModels';
import { AnimatedBus, BUS_STOP_SCALE } from './Bus';
import { BUS_ARRIVAL, BUS_STOP } from '../game/layout';
import { FG_ITEM_SCALE, fgMaterial, fgReady, itemMergedGeometry } from './fgModels';

const lam = (o: THREE.MeshLambertMaterialParameters) => new THREE.MeshLambertMaterial(o);
const picketMat = lam({ color: '#dfe3ec' });
const gyroidMat = lam({ color: '#b8764a' });

/** Какая str-модель за какой дом/объект */
const HOUSE_STR: Record<string, { model: string; variant: number; scale?: number }> = {
  home: { model: 'obj_myhome0', variant: -1 },
  nook: { model: 'obj_nk', variant: -1 },
  office: { model: 'obj_office', variant: -1 },
  station: { model: 'obj_busstop0', variant: -1 },
  stella: { model: 'TN_obj_house0', variant: 0 },
  police: { model: 'TN_obj_house1', variant: 1 },
  puddles: { model: 'TN_obj_house2', variant: 2 },
  buck: { model: 'TN_obj_house3', variant: 3 },
  esport: { model: 'TN_obj_house4', variant: 4 },
  bud: { model: 'TN_obj_house0', variant: 5 },
  rooney: { model: 'TN_obj_house0', variant: 0 },
  marina: { model: 'TN_obj_house1', variant: 1 },
  frita: { model: 'TN_obj_house2', variant: 2 },
  hazel: { model: 'TN_obj_house3', variant: 3 },
  vacant: { model: 'TN_obj_house4', variant: 4 },
};
// Габариты подгоняются по visBbox оригинальных моделей, а не произвольными множителями.
const VILLAGER_HOUSE_SCALE = 3 / 130.24;
const HOME_SCALE = 3 / 96;
const NOOK_SCALE = 6 / 216.24;
const OFFICE_SCALE = 8 / 240;

/** Одна оригинальная str-модель. Геометрии — из иммутабельного кэша (без мутаций при ремоунтах!). */
function StrProp({ name, variant = -1, scale, position, rotationY = 0, forceOpaque = false }: {
  name: string; variant?: number; scale?: number; position: [number, number, number]; rotationY?: number; forceOpaque?: boolean;
}) {
  const [ready, setReady] = useState(strReady());
  useEffect(() => { if (!ready) loadStrAssets().then(() => setReady(true)).catch(console.error); }, [ready]);
  const v: StrVariant = useMemo(() => {
    const o: StrVariant = { scale: scale ?? STR_SCALE, forceOpaque };
    if (variant >= 0) { o.wall = HOUSE_VARIANTS[variant % HOUSE_VARIANTS.length].wall; o.roof = HOUSE_VARIANTS[variant % HOUSE_VARIANTS.length].roof; }
    return o;
  }, [variant, scale, forceOpaque]);
  const obj = useMemo(() => (ready ? buildStrObject(name, v) : null), [ready, name, v]);
  useEffect(() => () => { if (obj) disposeStrObject(obj); }, [obj]);
  if (!obj) return null;
  return <primitive object={obj} position={position} rotation={[0, rotationY, 0]} />;
}

/** Здание-дом из оригинальной модели BRRES (дверь всегда на южной стороне +Z — к камере) */
function StrBuilding({ h }: { h: HouseData }) {
  const cfg = HOUSE_STR[h.id];
  if (!cfg) return null;
  const cx = h.gx + h.w / 2;
  const cz = h.gz + h.h / 2;
  const isVillager = h.id in HOUSE_STR && !['home', 'nook', 'office', 'station'].includes(h.id);
  const sc = cfg.scale ?? (h.id === 'home' ? HOME_SCALE : h.id === 'nook' ? NOOK_SCALE : h.id === 'office' ? OFFICE_SCALE : isVillager ? VILLAGER_HOUSE_SCALE : STR_SCALE);
  const model = isVillager ? HOUSE_MODELS[cfg.variant % HOUSE_MODELS.length] : cfg.model;
  return (
    <group>
      <StrProp name={model} variant={cfg.variant} scale={sc} position={[cx, 0, cz]} />
      {/* ступенька у двери */}
      <mesh position={[h.doorX + 0.5, 0.04, h.gz + h.h + 0.35]} material={lam({ color: '#9a9a9a' })}>
        <boxGeometry args={[1.1, 0.08, 0.7]} />
      </mesh>
    </group>
  );
}

/** Оригинальная остановка увеличена до реального габарита и стоит южнее автобуса.
 *  Платформа проходима; parked bus показывается только на заглавном экране. */
function BusStop() {
  const phase = useGame((s) => s.phase);
  return (
    <group>
      <StrProp name="obj_busstop0" variant={-1} scale={BUS_STOP_SCALE} position={[BUS_STOP.x, 0, BUS_STOP.z]} />
      {phase === 'start' && (
        <group position={[BUS_ARRIVAL.x, 0, BUS_ARRIVAL.z]}><AnimatedBus /></group>
      )}
    </group>
  );
}

function Fence({ gx, gz, alongZ }: { gx: number; gz: number; alongZ: boolean }) {
  return (
    <group position={[gx + 0.5, 0, gz + 0.5]} rotation={[0, alongZ ? Math.PI / 2 : 0, 0]}>
      {[-0.45, 0.45].map((x) => (
        <mesh key={x} position={[x, 0.4, 0]} material={MAT.plank}><boxGeometry args={[0.14, 0.82, 0.14]} /></mesh>
      ))}
      {[0.3, 0.6].map((y) => (
        <mesh key={y} position={[0, y, 0]} material={MAT.plank}><boxGeometry args={[1, 0.07, 0.06]} /></mesh>
      ))}
    </group>
  );
}

function PicketFence({ gx, gz }: { gx: number; gz: number }) {
  return (
    <group position={[gx + 0.5, 0, gz + 0.5]} rotation={[0, Math.PI / 2, 0]}>
      {[-0.36, -0.12, 0.12, 0.36].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 0.34, 0]} material={picketMat}><boxGeometry args={[0.14, 0.68, 0.08]} /></mesh>
          <mesh position={[0, 0.74, 0]} rotation={[0, Math.PI / 4, 0]} material={picketMat}><coneGeometry args={[0.1, 0.16, 4]} /></mesh>
        </group>
      ))}
      <mesh position={[0, 0.24, 0]} material={picketMat}><boxGeometry args={[0.96, 0.08, 0.06]} /></mesh>
      <mesh position={[0, 0.52, 0]} material={picketMat}><boxGeometry args={[0.96, 0.08, 0.06]} /></mesh>
    </group>
  );
}

/** Красный почтовый ящик из obj_post.brres + прыгающий конверт, когда есть непрочитанная почта */
function MailboxProp() {
  const unread = useGame((s) => s.mailbox.some((m) => m !== null));
  const badge = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (badge.current && unread) {
      badge.current.position.y = 1.05 + Math.sin(clock.elapsedTime * 5.2) * 0.08;
      badge.current.rotation.z = Math.sin(clock.elapsedTime * 4.0) * 0.16;
    }
  });
  return (
    <group position={[MAILBOX.gx + 0.5, 0, MAILBOX.gz + 0.5]}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.025, 0.04]} material={MAT.shadow}>
        <circleGeometry args={[0.42, 12]} />
      </mesh>
      <StrProp name="obj_post" variant={-1} position={[0, 0, 0]} scale={STR_SCALE * 1.25} />
      {unread && (
        <group ref={badge} position={[0, 1.05, 0]}>
          <mesh material={lam({ color: '#fff8ec', emissive: '#5a4a2a', emissiveIntensity: 0.45 })}>
            <boxGeometry args={[0.38, 0.26, 0.05]} />
          </mesh>
          <mesh position={[0, 0.02, 0.032]} material={lam({ color: '#d42c2c' })}>
            <sphereGeometry args={[0.055, 8, 8]} />
          </mesh>
        </group>
      )}
    </group>
  );
}

/** Почта — отдельно стоящий ящик obj_post.brres слева от площади (как на карте Forest) */
function PostProp() {
  return (
    <group position={[POST.gx + 0.5, 0, POST.gz + 0.5]}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.025, 0]} material={MAT.shadow}>
        <circleGeometry args={[0.4, 12]} />
      </mesh>
      <StrProp name="obj_post" variant={-1} position={[0, 0, 0]} scale={STR_SCALE * 1.25} />
    </group>
  );
}

/** Доска объявлений из obj_bbs.brres (оригинальная модель AC:CF) */
function BulletinBoard() {
  return (
    <group position={[BOARD.gx + 0.5, 0, BOARD.gz + 0.5]}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.025, 0.1]} material={MAT.shadow}>
        <circleGeometry args={[1.0, 14]} />
      </mesh>
      <StrProp name="obj_bbs" variant={-1} position={[0, 0, 0]} scale={STR_SCALE * 1.25} />
    </group>
  );
}

/** Фонтан на площади из obj_fountain.brres (бывший «колодец желаний») */
function FountainProp() {
  return (
    <group position={[WELL.gx + 0.5, 0, WELL.gz + 0.5]}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.02, 0]} material={MAT.shadow}>
        <circleGeometry args={[2.9, 24]} />
      </mesh>
      <StrProp name="obj_fountain" variant={-1} position={[0, 0, 0]} scale={STR_SCALE * 0.78} forceOpaque />
    </group>
  );
}

/** Декоративный гироид у входа в дом (как в v2_s01.jpg!) */
function HomeGyroidProp() {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.z = Math.sin(clock.elapsedTime * 2.2) * 0.04;
  });
  return (
    <group ref={ref} position={[HOME_GYROID.gx + 0.5, 0, HOME_GYROID.gz + 0.5]}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.025, 0.02]} material={MAT.shadow}>
        <circleGeometry args={[0.34, 12]} />
      </mesh>
      <mesh position={[0, 0.42, 0]} material={gyroidMat}><cylinderGeometry args={[0.22, 0.28, 0.84, 10]} /></mesh>
      <mesh position={[0, 0.88, 0]} material={lam({ color: '#9e5d34' })}><coneGeometry args={[0.26, 0.26, 10]} /></mesh>
      {[-0.09, 0.09].map((x) => (
        <mesh key={x} position={[x, 0.6, 0.21]} material={MAT.dark}><sphereGeometry args={[0.045, 7, 7]} /></mesh>
      ))}
      <mesh position={[0, 0.46, 0.22]} scale={[0.9, 1.35, 0.7]} material={MAT.dark}><sphereGeometry args={[0.055, 7, 7]} /></mesh>
      {[-0.29, 0.29].map((x) => (
        <mesh key={x} position={[x, 0.46, 0.02]} rotation={[0, 0, x < 0 ? 0.45 : -0.45]} material={gyroidMat}>
          <capsuleGeometry args={[0.065, 0.18, 4, 6]} />
        </mesh>
      ))}
    </group>
  );
}

/** Жестяная банка на свалке — оригинальная модель fg_can из fgItem.brres */
function DumpCan() {
  const [fgOk, setFgOk] = useState(fgReady());
  useEffect(() => { if (!fgOk) import('./fgModels').then((m) => m.loadFgAssets()).then(() => setFgOk(true)).catch(() => {}); }, [fgOk]);
  const geo = useMemo(() => (fgOk ? itemMergedGeometry('fg_can', FG_ITEM_SCALE * 1.4) : null), [fgOk]);
  const mat = useMemo(() => (fgOk ? fgMaterial(false, 0.5) : null), [fgOk]);
  return (
    <group position={[DUMP_CAN.gx + 0.5, 0, DUMP_CAN.gz + 0.5]}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.02, 0]} material={MAT.shadow}>
        <circleGeometry args={[0.5, 12]} />
      </mesh>
      {geo && mat && <mesh geometry={geo} material={mat} position={[0, 0.02, 0]} frustumCulled={false} />}
    </group>
  );
}

export default function Props() {
  useGame((s) => s.worldVersion);
  const fenceSet = new Set(fences.map((f) => f.gx + f.gz * 1000));
  const busStation = houses.find((h) => h.id === 'station');
  return (
    <group>
      {houses.filter((h) => h.id !== 'station').map((h) => <StrBuilding key={h.id} h={h} />)}
      {busStation && <BusStop />}
      {fences.map((f) => (
        <Fence
          key={`${f.gx}-${f.gz}`}
          gx={f.gx}
          gz={f.gz}
          alongZ={fenceSet.has(f.gx + (f.gz - 1) * 1000) || fenceSet.has(f.gx + (f.gz + 1) * 1000)}
        />
      ))}
      {picketFences.map((p) => <PicketFence key={`pk-${p.gx}-${p.gz}`} gx={p.gx} gz={p.gz} />)}

      <MailboxProp />
      <HomeGyroidProp />
      <BulletinBoard />
      <PostProp />
      <FountainProp />
      <DumpCan />

      {/* знак свалки */}
      <group position={[DUMP_SIGN.gx + 0.5, 0, DUMP_SIGN.gz + 0.5]}>
        <mesh position={[0, 0.6, 0]} material={MAT.plank}><boxGeometry args={[0.12, 1.2, 0.12]} /></mesh>
        <mesh position={[0, 1.25, 0]} material={MAT.plank}><boxGeometry args={[1.3, 0.6, 0.08]} /></mesh>
        <mesh position={[0, 1.25, 0.05]}>
          <planeGeometry args={[1.2, 0.45]} />
          <meshLambertMaterial color="#d8c890" />
        </mesh>
      </group>
    </group>
  );
}
