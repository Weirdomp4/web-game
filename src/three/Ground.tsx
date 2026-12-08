import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { TOWN_W, TOWN_H, tiles, T, key, BRIDGE_ROWS, riverSpanAt } from '../game/world';
import { MAT, TX } from '../game/assets';

export const WATER_Y = -0.46;
const CLIFF_D = 1.05;
const BOUNDARY_D = 1.45;

function pushQuad(
  pos: number[], uv: number[],
  a: number[], b: number[], c: number[], d: number[],
  uva: number[], uvb: number[], uvc: number[], uvd: number[],
) {
  pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  uv.push(...uva, ...uvb, ...uvc, ...uva, ...uvc, ...uvd);
}

function makeGeo(d: { pos: number[]; uv: number[] }) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv, 2));
  geo.computeVertexNormals();
  return geo;
}

function buildLand() {
  const g = { pos: [] as number[], uv: [] as number[] };
  const p = { pos: [] as number[], uv: [] as number[] };
  const h = { pos: [] as number[], uv: [] as number[] };
  const c = { pos: [] as number[], uv: [] as number[] };
  // Масштаб оригинальной 32×32 текстуры травы — треугольники как на кадрах видео (~1.35 клетки на тайл)
  const su = 1 / 1.35, sv = 1 / 1.35;
  const pu = 1 / TOWN_W, pv = 1 / TOWN_H;

  for (let gz = 0; gz < TOWN_H; gz++) for (let gx = 0; gx < TOWN_W; gx++) {
    const t = tiles[key(gx, gz)];
    if (t === T.GRASS) {
      const A = [gx, 0, gz], B = [gx, 0, gz + 1], C = [gx + 1, 0, gz + 1], D = [gx + 1, 0, gz];
      pushQuad(g.pos, g.uv, A, B, C, D, [gx * su, gz * sv], [gx * su, (gz + 1) * sv], [(gx + 1) * su, (gz + 1) * sv], [(gx + 1) * su, gz * sv]);
      const y = 0.011;
      pushQuad(p.pos, p.uv, [A[0], y, A[2]], [B[0], y, B[2]], [C[0], y, C[2]], [D[0], y, D[2]], [gx * pu, gz * pv], [gx * pu, (gz + 1) * pv], [(gx + 1) * pu, (gz + 1) * pv], [(gx + 1) * pu, gz * pv]);
    } else if (t === T.PLAZA) {
      const y = 0.018;
      const hu = 0.58;
      pushQuad(h.pos, h.uv, [gx, y, gz], [gx, y, gz + 1], [gx + 1, y, gz + 1], [gx + 1, y, gz], [gx * hu, gz * hu], [gx * hu, (gz + 1) * hu], [(gx + 1) * hu, (gz + 1) * hu], [(gx + 1) * hu, gz * hu]);
    } else if (t === T.WATER || t === T.BRIDGE) {
      const n = (x: number, z: number) => (x < 0 || z < 0 || x >= TOWN_W || z >= TOWN_H ? T.GRASS : tiles[key(x, z)]);
      const isWet = (v: number) => v === T.WATER || v === T.BRIDGE;
      const vTop = 1, vBot = 0;
      if (!isWet(n(gx + 1, gz))) pushQuad(c.pos, c.uv, [gx + 1, 0, gz], [gx + 1, -CLIFF_D, gz], [gx + 1, -CLIFF_D, gz + 1], [gx + 1, 0, gz + 1], [gz, vTop], [gz, vBot], [gz + 1, vBot], [gz + 1, vTop]);
      if (!isWet(n(gx - 1, gz))) pushQuad(c.pos, c.uv, [gx, 0, gz + 1], [gx, -CLIFF_D, gz + 1], [gx, -CLIFF_D, gz], [gx, 0, gz], [gz + 1, vTop], [gz + 1, vBot], [gz, vBot], [gz, vTop]);
      if (!isWet(n(gx, gz + 1))) pushQuad(c.pos, c.uv, [gx + 1, 0, gz + 1], [gx + 1, -CLIFF_D, gz + 1], [gx, -CLIFF_D, gz + 1], [gx, 0, gz + 1], [gx + 1, vTop], [gx + 1, vBot], [gx, vBot], [gx, vTop]);
      if (!isWet(n(gx, gz - 1))) pushQuad(c.pos, c.uv, [gx, 0, gz], [gx, -CLIFF_D, gz], [gx + 1, -CLIFF_D, gz], [gx + 1, 0, gz], [gx, vTop], [gx, vBot], [gx + 1, vBot], [gx + 1, vTop]);
    }
  }
  return { ground: makeGeo(g), patch: makeGeo(p), plaza: makeGeo(h), cliff: makeGeo(c) };
}

/**
 * Арочный каменный мост из оригинального атласа bridge.png (64×64 RGBA):
 * - py 0..21 (v: 0.67..1.0) — плиты проезжего настила (симметрично отражаем левую и правую половины)
 * - py 21..33 (v: 0.48..0.67) — каменный бордюр-парапет по краям
 * - py 21..64 (v: 0.0..0.67) — арочная стенка с настоящим alpha-вырезом над водой (зеркалим в центре!)
 */
function buildStoneBridgeGeo(len: number, width: number) {
  const d = { pos: [] as number[], uv: [] as number[] };
  const halfL = len / 2;
  const halfW = width / 2;
  const segs = 12;
  const archH = (u: number) => Math.sin(u * Math.PI) * 0.24;

  // 1. Выпуклый каменный настил (2 полосы по ширине для богатой кладки)
  const deckRows = [
    { z0: -halfW + 0.14, z1: 0, v0: 0.68, v1: 0.99 },
    { z0: 0, z1: halfW - 0.14, v0: 0.99, v1: 0.68 },
  ];
  for (const row of deckRows) {
    for (let i = 0; i < segs; i++) {
      const u0 = i / segs, u1 = (i + 1) / segs;
      const x0 = -halfL + u0 * len, x1 = -halfL + u1 * len;
      const y0 = 0.03 + archH(u0), y1 = 0.03 + archH(u1);
      // Симметричная развёртка u: 0 -> 1 к центру, 1 -> 0 к правому берегу
      const tu0 = u0 <= 0.5 ? u0 * 2 : (1 - u0) * 2;
      const tu1 = u1 <= 0.5 ? u1 * 2 : (1 - u1) * 2;
      pushQuad(
        d.pos, d.uv,
        [x0, y0, row.z0], [x0, y0, row.z1], [x1, y1, row.z1], [x1, y1, row.z0],
        [tu0, row.v0], [tu0, row.v1], [tu1, row.v1], [tu1, row.v0],
      );
    }
  }

  // 2. Низкие каменные бордюры сверху (северный и южный край настила — как в sheet_05.jpg)
  for (const side of [-1, 1]) {
    const za = side < 0 ? -halfW : halfW - 0.2;
    const zb = side < 0 ? -halfW + 0.2 : halfW;
    for (let i = 0; i < segs; i++) {
      const u0 = i / segs, u1 = (i + 1) / segs;
      const x0 = -halfL + u0 * len, x1 = -halfL + u1 * len;
      const y0 = 0.12 + archH(u0), y1 = 0.12 + archH(u1);
      const tu0 = u0 <= 0.5 ? u0 * 2 : (1 - u0) * 2;
      const tu1 = u1 <= 0.5 ? u1 * 2 : (1 - u1) * 2;
      // Верх бордюра
      pushQuad(
        d.pos, d.uv,
        [x0, y0, za], [x0, y0, zb], [x1, y1, zb], [x1, y1, za],
        [tu0, 0.54], [tu0, 0.66], [tu1, 0.66], [tu1, 0.54],
      );
      // Внутренняя стенка бордюра
      const zi = side < 0 ? zb : za;
      const yd0 = 0.03 + archH(u0), yd1 = 0.03 + archH(u1);
      pushQuad(
        d.pos, d.uv,
        [x0, y0, zi], [x0, yd0, zi], [x1, yd1, zi], [x1, y1, zi],
        [tu0, 0.65], [tu0, 0.45], [tu1, 0.45], [tu1, 0.65],
      );
    }
  }

  // 3. Передняя (южная) и задняя (северная) арочные каменные стенки из нижней части bridge.png (с вырезом арки!)
  const botY = WATER_Y - 0.06;
  for (const side of [-1, 1]) {
    const z = side * halfW;
    const halfSegs = segs / 2;
    for (let i = 0; i < halfSegs; i++) {
      // Левая половина (u: 0 -> 0.5, texU: 0 -> 1)
      const u0 = i / segs, u1 = (i + 1) / segs;
      const x0 = -halfL + u0 * len, x1 = -halfL + u1 * len;
      const yt0 = 0.12 + archH(u0), yt1 = 0.12 + archH(u1);
      const tu0 = u0 * 2, tu1 = u1 * 2;
      pushQuad(
        d.pos, d.uv,
        [x0, yt0, z], [x0, botY, z], [x1, botY, z], [x1, yt1, z],
        [tu0, 0.65], [tu0, 0.01], [tu1, 0.01], [tu1, 0.65],
      );
      // Правая зеркальная половина (u: 0.5 -> 1.0, texU: 1 -> 0)
      const ru0 = 0.5 + i / segs, ru1 = 0.5 + (i + 1) / segs;
      const rx0 = -halfL + ru0 * len, rx1 = -halfL + ru1 * len;
      const ryt0 = 0.12 + archH(ru0), ryt1 = 0.12 + archH(ru1);
      const rtu0 = (1 - ru0) * 2, rtu1 = (1 - ru1) * 2;
      pushQuad(
        d.pos, d.uv,
        [rx0, ryt0, z], [rx0, botY, z], [rx1, botY, z], [rx1, ryt1, z],
        [rtu0, 0.65], [rtu0, 0.01], [rtu1, 0.01], [rtu1, 0.65],
      );
    }
  }

  return makeGeo(d);
}

export default function Ground() {
  const land = useMemo(buildLand, []);
  // Мосты поперёк реки в каждом ряду BRIDGE_ROWS (ширина по фактической ширине реки в этом ряду)
  const bridges = useMemo(() => {
    const out: { x: number; z: number; len: number }[] = [];
    for (const z of BRIDGE_ROWS.filter((v) => v % 2 === 0)) {
      const span = riverSpanAt(z);
      if (span) out.push({ x: (span.x0 + span.x1 + 1) / 2, z: z + 1, len: span.x1 - span.x0 + 1 + 0.7 });
    }
    return out;
  }, []);
  const bridgeGeos = useMemo(() => bridges.map((b) => buildStoneBridgeGeo(b.len, 2.08)), [bridges]);

  // Видимые земляные берты по трём сторонам острова: травяная поверхность,
  // наклонный обрыв и вода за ним. Бесконечной плоской травы больше нет.
  const boundary = useMemo(() => {
    const top = { pos: [] as number[], uv: [] as number[] };
    const wall = { pos: [] as number[], uv: [] as number[] };
    const strip = (x0: number, z0: number, x1: number, z1: number, side: 'n' | 's' | 'e' | 'w') => {
      pushQuad(top.pos, top.uv, [x0, 0.38, z0], [x0, 0.38, z1], [x1, 0.38, z1], [x1, 0.38, z0], [x0 / 1.35, z0 / 1.35], [x0 / 1.35, z1 / 1.35], [x1 / 1.35, z1 / 1.35], [x1 / 1.35, z0 / 1.35]);
      const horizontal = side === 'n' || side === 's';
      const length = horizontal ? x1 - x0 : z1 - z0;
      const segs = Math.ceil(length / 2);
      for (let i = 0; i < segs; i++) {
        const u0 = i / segs, u1 = (i + 1) / segs;
        const a = horizontal ? [x0 + length * u0, z0] : [x0, z0 + length * u0];
        const b = horizontal ? [x0 + length * u1, z0] : [x0, z0 + length * u1];
        const aa = horizontal ? [a[0], 0.38, z0] : [x0, 0.38, a[1]];
        const bb = horizontal ? [b[0], 0.38, z0] : [x0, 0.38, b[1]];
        // Верхний край у самой проходимой границы, низ уходит наружу:
        // со стороны города виден наклонный земляной берег, а не невидимая стена.
        const ac = horizontal ? [a[0], -BOUNDARY_D, side === 'n' ? z0 - 4.5 : z0 + 4.5]
          : [side === 'w' ? x0 + 4.5 : x0 - 4.5, -BOUNDARY_D, a[1]];
        const bc = horizontal ? [b[0], -BOUNDARY_D, side === 'n' ? z0 - 4.5 : z0 + 4.5]
          : [side === 'w' ? x0 + 4.5 : x0 - 4.5, -BOUNDARY_D, b[1]];
        pushQuad(wall.pos, wall.uv, aa, bb, bc, ac, [i / segs, 0], [(i + 1) / segs, 0], [(i + 1) / segs, 1], [i / segs, 1]);
      }
    };
    strip(-3, 0.55, TOWN_W + 3, 1.01, 'n');
    strip(0.55, -2, 1.01, TOWN_H + 2, 'w');
    strip(TOWN_W - 1.01, -2, TOWN_W - 0.55, TOWN_H + 2, 'e');
    return { top: makeGeo(top), wall: makeGeo(wall) };
  }, []);

  const sky = useMemo(() => new THREE.Mesh(
    new THREE.SphereGeometry(180, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: { value: new THREE.Color('#79bce8') }, bottom: { value: new THREE.Color('#d9edf0') } },
      vertexShader: 'varying float vH; void main(){ vH = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying float vH; void main(){ gl_FragColor = vec4(mix(bottom, top, smoothstep(-0.08,0.65,vH)),1.0); }',
    }),
  ), []);

  const cliffMat = useMemo(() => { const m = MAT.cliff.clone(); m.side = THREE.DoubleSide; return m; }, []);

  // Двухслойное течение оригинальных бликов воды water.png (как на GameCube!)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    TX.waterA.offset.set(Math.sin(t * 0.35) * 0.12, -t * 0.22);
    TX.waterB.offset.set(Math.cos(t * 0.28) * 0.18 + 0.4, -t * 0.14);
  });

  return (
    <group>
      <primitive object={sky} />
      <mesh rotation-x={-Math.PI / 2} position={[TOWN_W / 2, WATER_Y - 0.05, TOWN_H / 2]} material={MAT.waterBase}><circleGeometry args={[150, 64]} /></mesh>
      <mesh geometry={boundary.top} material={MAT.ground} />
      <mesh geometry={boundary.wall} material={cliffMat} />
      <mesh geometry={land.ground} material={MAT.ground} />
      <mesh geometry={land.plaza} material={MAT.plaza} />
      <mesh geometry={land.cliff} material={cliffMat} />

      {/* 3-слойная вода: глубокий синий фон + 2 слоя оригинальной water.png с переливом */}
      <mesh rotation-x={-Math.PI / 2} position={[TOWN_W / 2, WATER_Y - 0.02, TOWN_H / 2]} material={MAT.waterBase}>
        <planeGeometry args={[TOWN_W * 1.4, TOWN_H * 1.2, 1, 1]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[TOWN_W / 2, WATER_Y, TOWN_H / 2]} material={MAT.waterA}>
        <planeGeometry args={[TOWN_W * 1.4, TOWN_H * 1.2, 1, 1]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[TOWN_W / 2, WATER_Y + 0.015, TOWN_H / 2]} material={MAT.waterB}>
        <planeGeometry args={[TOWN_W * 1.4, TOWN_H * 1.2, 1, 1]} />
      </mesh>

      {/* арочные каменные мосты через реку (по рядам BRIDGE_ROWS) */}
      {bridges.map((b, i) => (
        <mesh key={`${b.x}-${b.z}`} geometry={bridgeGeos[i]} material={MAT.bridge} position={[b.x, 0, b.z]} />
      ))}

    </group>
  );
}
