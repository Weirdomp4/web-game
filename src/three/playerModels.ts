/* Загрузчик оригинальных COLLADA-моделей игрока (BOY.dae / GIRL.dae).
   В экспорте .dae скелет развёрнут на 90° относительно меша, поэтому суставы не совпадают с костями:
   мы переносим кости точно в суставы меша и заново перепривязываем скин (rebind), после чего
   все вращения идут вокруг настоящих суставов — как в оригинальной игре. */
import * as THREE from 'three';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import type { BoyHairStyle, BoyHeadVariant, Gender, HairColorId, ShirtPatternId, ToolId } from '../game/types';
import { TX } from '../game/assets';
import { createBoyHeadInstance, makeCleanBoyEyeTexture, type BoyHeadInstance } from './boyHeads';

import boyDae from '../assets/player/boy/BOY.dae?raw';
import boyA0 from '../assets/player/boy/A0B97507E0C86A37.png';
import boyCA from '../assets/player/boy/CA56358851BA1325.png';
import boyD3 from '../assets/player/boy/D3E569F089B31D49.png';
import boyEA from '../assets/player/boy/EA0B90196DAF0EEC.png';
import boyED from '../assets/player/boy/ED66A22C724F2FDB.png';
import boy50 from '../assets/player/boy/501AF75FF49D471D.png';
import boyHat from '../assets/player/boy/51E26764E08C6B35_hat.png';
import boyShirt from '../assets/player/boy/51E26764E08C6B35_shirt.png';
import boy6D from '../assets/player/boy/6DBBB215FF28508B.png';
import boy5E from '../assets/player/boy/5EECEE05B24D6759.png';
import boyEye1 from '../assets/player/boy/eye1.png';
import boyEye2 from '../assets/player/boy/eye2.png';
import boyEye3 from '../assets/player/boy/eye3.png';
import boyEyeHappy from '../assets/player/boy/eye_happy.png';
import boyMouth1 from '../assets/player/boy/mouth1.png';
import boyMouthOpen from '../assets/player/boy/mouth_open.png';

import girlDae from '../assets/player/girl/GIRL.dae?raw';
import girlF1 from '../assets/player/girl/F16C5BF4FB83D4A1.png';
import girlFA from '../assets/player/girl/FAF98A120919F366.png';
import girlShirt from '../assets/player/girl/70601F3A0C36D438_shirt.png';
import girlSleeves from '../assets/player/girl/70601F3A0C36D438_sleeves.png';
import girl30 from '../assets/player/girl/30EEC8B295494ED5.png';
import girl58 from '../assets/player/girl/582751D70CD8DF96.png';
import girl49 from '../assets/player/girl/49E164E21825A23C.png';
import girl6A from '../assets/player/girl/6A8F80FF4C59444B.png';
import girl2A from '../assets/player/girl/2AACD94C0442FEA4.png';
import girlEye1 from '../assets/player/girl/eye1.png';
import girlEye2 from '../assets/player/girl/eye2.png';
import girlEye3 from '../assets/player/girl/eye3.png';
import girlEyeHappy from '../assets/player/girl/eye_happy.png';
import girlMouth1 from '../assets/player/girl/mouth1.png';
import girlMouthOpen from '../assets/player/girl/mouth_open.png';

export const PORTRAIT_TEXTURES = {
  boy: { eye: boyEye1, mouth: boyMouth1, shirt: boyShirt, hat: boyHat },
  girl: { eye: girlEye1, mouth: girlMouth1, shirt: girlShirt, hair: girl58 },
};

const BOY_TEX_MAP: Record<string, string> = {
  'A0B97507E0C86A37.png': boyA0,
  'CA56358851BA1325.png': boyCA,
  'D3E569F089B31D49.png': boyD3,
  'EA0B90196DAF0EEC.png': boyEA,
  'ED66A22C724F2FDB.png': boyED,
  '501AF75FF49D471D.png': boy50,
  '51E26764E08C6B35(hat).png': boyHat,
  '51E26764E08C6B35(shirt).png': boyShirt,
  '1A485AE8D41A832C.png': boyEye1,
  '6DBBB215FF28508B.png': boy6D,
  '5EECEE05B24D6759.png': boy5E,
};

const GIRL_TEX_MAP: Record<string, string> = {
  'F16C5BF4FB83D4A1.png': girlF1,
  'F9CD8BED9532AF68.png': girlEye1,
  'FAF98A120919F366.png': girlFA,
  '70601F3A0C36D438(shirt).png': girlShirt,
  '70601F3A0C36D438(sleeves).png': girlSleeves,
  '30EEC8B295494ED5.png': girl30,
  '582751D70CD8DF96.png': girl58,
  '49E164E21825A23C.png': girl49,
  '6A8F80FF4C59444B.png': girl6A,
  '2AACD94C0442FEA4.png': girl2A,
};

function makeTex(url: string): THREE.Texture {
  const t = new THREE.TextureLoader().load(url);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export interface PlayerRig {
  group: THREE.Group;
  modelRoot: THREE.Object3D;
  bones: Record<string, THREE.Object3D>;
  baseQuat: Record<string, THREE.Quaternion>;
  legRest: THREE.Quaternion;
  armRest: { a: THREE.Quaternion; b: THREE.Quaternion };
  armSide: { a: number; b: number };
  flexAxis: THREE.Vector3; // локальная ось кости: +угол = движение вперёд (+Z рига)
  abdAxis: THREE.Vector3;  // локальная ось кости: +угол = движение вбок (+X рига)
  eyeMat: THREE.MeshLambertMaterial | null;
  mouthMat: THREE.MeshLambertMaterial | null;
  clothesMats: { mat: THREE.MeshLambertMaterial; orig: THREE.Texture | null }[];
  shadow: THREE.Mesh;
  eyes: { open: THREE.Texture; half: THREE.Texture; closed: THREE.Texture; happy: THREE.Texture };
  mouths: { normal: THREE.Texture; open: THREE.Texture };
  boyHead: BoyHeadInstance | null;
  /** Якорь на макушке для будущих головных уборов (в системе координат головы .psk) */
  hatAnchor: THREE.Group | null;
  setBoyHead: (style: BoyHairStyle, variant: BoyHeadVariant, color: HairColorId) => void;
  setPattern: (p: ShirtPatternId) => void;
  dispose: () => void;
}

export interface PlayerAnimInput {
  phase: number;
  moving: boolean;
  running: boolean;
  speedRatio: number; // 0..1 плавное затухание амплитуды при разгоне/торможении
  skidding: boolean;
  turnBank: number;
  baseY: number;
  holdingTool: ToolId | null;
  fishingState: 'idle' | 'casting' | 'waiting' | 'bite' | 'reeling';
  action: { type: 'shake' | 'pull' | 'pickup' | 'eat' | 'dig' | 'bury' | 'swing' | 'unwrap'; start: number; duration: number } | null;
  talking: boolean;
  happyT: number;
  emote: { kind: 'happy' | 'shock' | 'think' | 'wave'; age: number } | null;
  t: number;
  blinkTex: 'open' | 'half' | 'closed' | 'happy';
  mouthOpen: boolean;
}

const TARGET_HEIGHT_BOY = 1.44;
const TARGET_HEIGHT_GIRL = 1.54;
const ARM_OUT = 0.28; // руки вдоль тела, ~16° от вертикали (покой в AC:GC)
const AX_X = new THREE.Vector3(1, 0, 0);
const AX_Y = new THREE.Vector3(0, 1, 0);
const AX_Z = new THREE.Vector3(0, 0, 1);

export interface BoyHeadInit {
  style: BoyHairStyle;
  variant: BoyHeadVariant;
  color: HairColorId;
}

export function createPlayerRig(
  gender: Gender,
  boyHeadInit: BoyHeadInit = { style: 'boy00', variant: 'a', color: 'brown' },
): PlayerRig {
  const texMap = gender === 'boy' ? BOY_TEX_MAP : GIRL_TEX_MAP;
  const rawDae = gender === 'boy' ? boyDae : girlDae;

  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (url.startsWith('data:')) return url;
    const base = decodeURIComponent(url.split('/').pop() || url);
    return texMap[base] ?? url;
  });

  const loader = new ColladaLoader(manager);
  const parsed = loader.parse(rawDae, '');
  if (!parsed) throw new Error(`Не удалось разобрать модель ${gender}`);
  const daeScene = parsed.scene;

  const createdTextures: THREE.Texture[] = [];
  const createdMaterials: THREE.Material[] = [];
  // Для мальчика убираем 1-пиксельную коричневую полоску от старой рогатой шапки сверху текстуры глаз
  const eyes = gender === 'boy'
    ? {
        open: makeCleanBoyEyeTexture(boyEye1),
        half: makeCleanBoyEyeTexture(boyEye2),
        closed: makeCleanBoyEyeTexture(boyEye3),
        happy: makeCleanBoyEyeTexture(boyEyeHappy),
      }
    : { open: makeTex(girlEye1), half: makeTex(girlEye2), closed: makeTex(girlEye3), happy: makeTex(girlEyeHappy) };
  const mouths = gender === 'boy'
    ? { normal: makeTex(boyMouth1), open: makeTex(boyMouthOpen) }
    : { normal: makeTex(girlMouth1), open: makeTex(girlMouthOpen) };
  createdTextures.push(eyes.open, eyes.half, eyes.closed, eyes.happy, mouths.normal, mouths.open);

  let eyeMat: THREE.MeshLambertMaterial | null = null;
  let mouthMat: THREE.MeshLambertMaterial | null = null;
  const clothesMats: { mat: THREE.MeshLambertMaterial; orig: THREE.Texture | null }[] = [];
  const bones: Record<string, THREE.Object3D> = {};
  const baseQuat: Record<string, THREE.Quaternion> = {};

  const convertMat = (m: THREE.Material): THREE.MeshLambertMaterial => {
    const src = m as THREE.MeshPhongMaterial;
    const name = (src.name || '').trim().toLowerCase();
    const isEye = name === 'face1' || name === 'face 1';
    const isMouth = name === 'face2' || name === 'face 2';
    const isClothes = name === 'clothes' || name === 'sleeve' || name === 'sleeves';
    let map: THREE.Texture | null = src.map ?? null;
    if (isEye) map = eyes.open;
    else if (isMouth) map = mouths.normal;
    else if (map) {
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = THREE.RepeatWrapping;
      map.wrapT = THREE.RepeatWrapping;
      map.generateMipmaps = false;
      map.minFilter = THREE.LinearFilter;
      map.magFilter = THREE.LinearFilter;
      map.needsUpdate = true;
    }
    const double = name === 'skirt' || name === 'sleeves' || name === 'sleeve' || name === 'hair';
    const lam = new THREE.MeshLambertMaterial({
      name: src.name,
      map,
      color: new THREE.Color('#f4f0f8'),
      emissive: new THREE.Color('#221c28'),
      side: double ? THREE.DoubleSide : THREE.FrontSide,
    });
    createdMaterials.push(lam);
    if (isEye) eyeMat = lam;
    if (isMouth) mouthMat = lam;
    if (isClothes) clothesMats.push({ mat: lam, orig: map });
    return lam;
  };

  daeScene.traverse((obj) => {
    if (obj.name && obj.name.startsWith('bone')) {
      bones[obj.name] = obj;
      baseQuat[obj.name] = obj.quaternion.clone();
    }
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.frustumCulled = false;
      if (Array.isArray(mesh.material)) mesh.material = mesh.material.map(convertMat);
      else if (mesh.material) mesh.material = convertMat(mesh.material);
    }
  });

  // Нормализуем масштаб корня (bone00 scale 0.01 ↔ 100x в IBM), чтобы длины костей совпадали с мешем
  const rootArm = bones.bone00;
  if (rootArm && Math.abs(rootArm.scale.x - 0.01) < 0.005) {
    rootArm.scale.set(1, 1, 1);
    rootArm.position.multiplyScalar(100);
    daeScene.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        const sm = obj as THREE.SkinnedMesh;
        for (const inv of sm.skeleton.boneInverses) {
          const e = inv.elements;
          if (Math.hypot(e[0], e[1], e[2]) > 50) {
            const f = 0.01;
            e[0] *= f; e[1] *= f; e[2] *= f;
            e[4] *= f; e[5] *= f; e[6] *= f;
            e[8] *= f; e[9] *= f; e[10] *= f;
          }
        }
      }
    });
  }

  const group = new THREE.Group();
  const scaleGroup = new THREE.Group();
  const orientGroup = new THREE.Group();
  orientGroup.add(daeScene);
  scaleGroup.add(orientGroup);
  group.add(scaleGroup);
  group.updateMatrixWorld(true);

  // Ориентация по костям: вверх = макушка − таз, «вперёд» = ось носа.
  // После перепривязки скина меш оказывается лицом к +Z без дополнительного доворота,
  // а разброс бёдер/плеч скелета совпадает с осью «влево-вправо» меша.
  if (bones.bone01 && bones.bone25 && bones.bone21 && bones.bone22) {
    const pPelvis = bones.bone01.getWorldPosition(new THREE.Vector3());
    const pTop = bones.bone25.getWorldPosition(new THREE.Vector3());
    const pHead = bones.bone21.getWorldPosition(new THREE.Vector3());
    const pNose = bones.bone22.getWorldPosition(new THREE.Vector3());
    const up = pTop.sub(pPelvis).normalize();
    const rawFwd = pNose.sub(pHead);
    const fwd = rawFwd.addScaledVector(up, -rawFwd.dot(up)).normalize();
    const right = new THREE.Vector3().crossVectors(up, fwd).normalize();
    const basis = new THREE.Matrix4().makeBasis(right, up, fwd);
    orientGroup.quaternion.setFromRotationMatrix(basis.transpose());
  }
  group.updateMatrixWorld(true);

  // Численно определяем локальные оси кости конечности: какая ось качает вперёд-назад, какая — вбок
  const probeAxis = (boneName: string, childName: string, axis: THREE.Vector3) => {
    const b = bones[boneName], c = bones[childName];
    if (!b || !c) return null;
    const q0 = b.quaternion.clone();
    const c0 = c.getWorldPosition(new THREE.Vector3());
    b.quaternion.copy(q0).multiply(new THREE.Quaternion().setFromAxisAngle(axis, 0.3));
    group.updateMatrixWorld(true);
    const c1 = c.getWorldPosition(new THREE.Vector3());
    b.quaternion.copy(q0);
    group.updateMatrixWorld(true);
    return c1.sub(c0);
  };
  let flexAxis = AX_Z.clone();
  let abdAxis = AX_X.clone();
  {
    const cands = [AX_X, AX_Y, AX_Z].map((ax) => ({ ax, d: probeAxis('bone03', 'bone05', ax) }));
    const mag = (c: { d: THREE.Vector3 | null }, k: 'x' | 'z') => (c.d ? Math.abs(c.d[k]) : 0);
    const flexC = cands.reduce((a, b) => (mag(b, 'z') > mag(a, 'z') ? b : a));
    const abdC = cands.filter((c) => c !== flexC).reduce((a, b) => (mag(b, 'x') > mag(a, 'x') ? b : a));
    if (flexC.d && abdC.d) {
      flexAxis = flexC.d.z < 0 ? flexC.ax.clone().negate() : flexC.ax.clone();
      abdAxis = abdC.d.x < 0 ? abdC.ax.clone().negate() : abdC.ax.clone();
    }
  }

  // Первая перепривязка: rest-рендер становится равным Mm·v (без поворота из IBM) — по нему считаем суставы
  const rebindAll = () => {
    group.updateMatrixWorld(true);
    daeScene.traverse((o) => {
      if (!(o as THREE.SkinnedMesh).isSkinnedMesh) return;
      const sm = o as THREE.SkinnedMesh;
      sm.bind(sm.skeleton);
    });
  };
  rebindAll();

  // ---- Суставы по мешу (rest-поза): бокс вершин каждой конечности по доминирующей кости ----
  const limbSets: Record<string, string[]> = {
    legA: ['bone03', 'bone04', 'bone05'], legB: ['bone07', 'bone08', 'bone09'],
    armA: ['bone15', 'bone16'], armB: ['bone18', 'bone19'], torso: ['bone01', 'bone13'],
  };
  const boneSet = new Map<string, string>();
  for (const [key, list] of Object.entries(limbSets)) for (const b of list) boneSet.set(b, key);
  const boxes: Record<string, THREE.Box3> = {};
  for (const k of Object.keys(limbSets)) boxes[k] = new THREE.Box3();
  daeScene.traverse((o) => {
    if (!(o as THREE.SkinnedMesh).isSkinnedMesh) return;
    const sm = o as THREE.SkinnedMesh;
    sm.skeleton.update();
    const si = sm.geometry.attributes.skinIndex as THREE.BufferAttribute | undefined;
    const pos = sm.geometry.attributes.position;
    if (!si) return;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const bn = sm.skeleton.bones[si.getX(i)]?.name;
      const key = bn ? boneSet.get(bn) : undefined;
      if (!key) continue;
      v.fromBufferAttribute(pos, i);
      sm.applyBoneTransform(i, v);
      v.applyMatrix4(sm.matrixWorld);
      boxes[key].expandByPoint(v);
    }
  });
  const C = (k: string) => boxes[k].getCenter(new THREE.Vector3());
  const legAC = C('legA'), legBC = C('legB'), armAC = C('armA'), armBC = C('armB'), torsoC = C('torso');

  // Высоты суставов — из иерархии костей (согласованы с мешем), вбок/вперёд — из меша
  const yOf = (n: string) => (bones[n] ? bones[n].getWorldPosition(new THREE.Vector3()).y : 0);
  const Y: Record<string, number> = {};
  for (const n of ['bone01', 'bone03', 'bone04', 'bone05', 'bone07', 'bone08', 'bone09', 'bone13', 'bone15', 'bone16', 'bone18', 'bone19', 'bone21']) Y[n] = yOf(n);

  const place = (name: string, x: number, y: number, z: number) => {
    const b = bones[name];
    if (!b || !b.parent) return;
    b.position.set(x, y, z);
    b.parent.worldToLocal(b.position);
    group.updateMatrixWorld(true);
  };
  const cz = torsoC.z;
  place('bone01', torsoC.x, Y.bone01, cz);
  place('bone02', legAC.x, Y.bone03, legAC.z); place('bone03', legAC.x, Y.bone03, legAC.z);
  place('bone04', legAC.x, Y.bone04, legAC.z); place('bone05', legAC.x, Y.bone05, legAC.z);
  place('bone06', legBC.x, Y.bone07, legBC.z); place('bone07', legBC.x, Y.bone07, legBC.z);
  place('bone08', legBC.x, Y.bone08, legBC.z); place('bone09', legBC.x, Y.bone09, legBC.z);
  place('bone13', torsoC.x, Y.bone13, cz);
  place('bone14', armAC.x, Y.bone15, armAC.z); place('bone15', armAC.x, Y.bone15, armAC.z); place('bone16', armAC.x, Y.bone16, armAC.z);
  place('bone17', armBC.x, Y.bone18, armBC.z); place('bone18', armBC.x, Y.bone18, armBC.z); place('bone19', armBC.x, Y.bone19, armBC.z);
  place('bone21', torsoC.x, Y.bone21, cz);
  group.updateMatrixWorld(true);

  // Вторая перепривязка: кости в суставах → точки вращения правильные
  rebindAll();

  // Стоячая поза: ноги — переворот на 180° вокруг оси «вперёд» (вниз через стороны, носки вперёд),
  // руки — отведение наружу почти до вертикали (рук вдоль тела)
  const legRest = new THREE.Quaternion().setFromAxisAngle(abdAxis, Math.PI);
  const shoulderX = (n: string) => (bones[n] ? bones[n].getWorldPosition(new THREE.Vector3()).x : 0);
  const cx0 = bones.bone01 ? bones.bone01.getWorldPosition(new THREE.Vector3()).x : 0;
  const armSide = { a: shoulderX('bone15') - cx0 >= 0 ? 1 : -1, b: shoulderX('bone18') - cx0 >= 0 ? 1 : -1 };
  const armOutQ = (sign: number) => new THREE.Quaternion().setFromAxisAngle(abdAxis, sign * (Math.PI - ARM_OUT));
  const armRest = { a: armOutQ(armSide.a), b: armOutQ(armSide.b) };

  const setRest = () => {
    for (const k in bones) if (baseQuat[k]) bones[k].quaternion.copy(baseQuat[k]);
    if (bones.bone03) bones.bone03.quaternion.multiply(legRest);
    if (bones.bone07) bones.bone07.quaternion.multiply(legRest);
    if (bones.bone15) bones.bone15.quaternion.multiply(armRest.a);
    if (bones.bone18) bones.bone18.quaternion.multiply(armRest.b);
    group.updateMatrixWorld(true);
  };
  setRest();
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  daeScene.traverse((o) => {
    if (!(o as THREE.SkinnedMesh).isSkinnedMesh) return;
    const sm = o as THREE.SkinnedMesh;
    sm.skeleton.update();
    const pos = sm.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      sm.applyBoneTransform(i, v);
      v.applyMatrix4(sm.matrixWorld);
      box.expandByPoint(v);
    }
  });
  if (box.isEmpty()) box.setFromObject(orientGroup);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const targetH = gender === 'girl' ? TARGET_HEIGHT_GIRL : TARGET_HEIGHT_BOY;
  const sc = targetH / Math.max(0.01, size.y);
  scaleGroup.scale.setScalar(sc);
  scaleGroup.position.set(-center.x * sc, -box.min.y * sc, -center.z * sc);
  for (const k in bones) if (baseQuat[k]) bones[k].quaternion.copy(baseQuat[k]);
  group.updateMatrixWorld(true);

  // ---- Замена старой головы мальчика (рогатая шапка в mesh18) на новую .psk-голову с причёской ----
  let boyHead: BoyHeadInstance | null = null;
  let hatAnchor: THREE.Group | null = null;
  if (gender === 'boy' && bones.bone21) {
    // Измеряем точное положение и ширину старой головы (head/Face1/Face2/Hat без рогов) в координатах group
    const oldHeadBox = new THREE.Box3();
    const OLD_HEAD_MATS = new Set(['horn', 'head', 'hat', 'face1', 'face2']);
    daeScene.traverse((o) => {
      if (!(o as THREE.SkinnedMesh).isSkinnedMesh) return;
      const sm = o as THREE.SkinnedMesh;
      // Только mesh18 (тело+голова); mesh15 и mesh19 — это кисти рук, их материал тоже называется 'head'!
      if (!sm.name.startsWith('mesh18')) return;
      const g = sm.geometry;
      const matArr = Array.isArray(sm.material) ? sm.material : [sm.material];
      const pos = g.attributes.position;
      sm.skeleton.update();
      const keptGroups: typeof g.groups = [];
      for (const gr of g.groups) {
        const mn = ((matArr[gr.materialIndex ?? 0]?.name) || '').trim().toLowerCase();
        if (OLD_HEAD_MATS.has(mn)) {
          if (mn === 'head' || mn === 'face1' || mn === 'face2') {
            const end = gr.start + gr.count;
            for (let i = gr.start; i < end; i++) {
              const vi = g.index ? g.index.getX(i) : i;
              v.fromBufferAttribute(pos, vi);
              sm.applyBoneTransform(vi, v);
              v.applyMatrix4(sm.matrixWorld);
              oldHeadBox.expandByPoint(v);
            }
          }
          // Не включаем группу старой головы — удаляем её чисто из отрисовки!
        } else {
          keptGroups.push(gr);
        }
      }
      g.clearGroups();
      for (const gr of keptGroups) g.addGroup(gr.start, gr.count, gr.materialIndex);
    });

    const oldSize = new THREE.Vector3();
    const oldCenter = new THREE.Vector3();
    if (!oldHeadBox.isEmpty()) {
      oldHeadBox.getSize(oldSize);
      oldHeadBox.getCenter(oldCenter);
    } else {
      oldSize.set(0.828, 0.72, 0.84);
      oldCenter.set(0, 0.96, 0.01);
      oldHeadBox.min.set(-0.41, 0.62, -0.4);
    }

    // В PSK ширина черепа без ушей = ~20.8, подбородок на y = 0, лицо направлено вдоль +Z.
    // Подбираем масштаб 1-в-1 по ширине старой головы Animal Crossing и сажаем подбородок чуть ниже верха воротника.
    const headScale = oldSize.x / 20.8;
    const chinY = oldHeadBox.min.y - 0.032;
    const headZ = oldCenter.z - 0.015;

    const headAnchor = new THREE.Group();
    headAnchor.name = 'boy_head_anchor';
    headAnchor.position.set(oldCenter.x, chinY, headZ);
    headAnchor.scale.setScalar(headScale);
    group.add(headAnchor);
    group.updateMatrixWorld(true);
    // Прикрепляем к кости шеи/головы bone21 с сохранением точной мировой позиции, масштаба и ориентации (+Y вверх, +Z вперёд)
    bones.bone21.attach(headAnchor);

    boyHead = createBoyHeadInstance(
      boyHeadInit.style,
      boyHeadInit.variant,
      boyHeadInit.color,
      eyes.open,
      mouths.normal,
    );
    headAnchor.add(boyHead.group);

    // Слот на макушке для будущих головных уборов (когда надет головной убор, причёска переключается на вариант 'b')
    hatAnchor = new THREE.Group();
    hatAnchor.name = 'boy_hat_anchor';
    hatAnchor.position.set(0, 14.2, -0.2);
    headAnchor.add(hatAnchor);

    // Перенаправляем анимацию моргания и рта на материалы новой .psk-головы!
    eyeMat = boyHead.eyeMat;
    mouthMat = boyHead.mouthMat;
  }

  const shadowGeo = new THREE.CircleGeometry(0.4, 16);
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x12101f, transparent: true, opacity: 0.36, depthWrite: false });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.028, 0.04);
  group.add(shadow);
  createdMaterials.push(shadowMat);

  return {
    group, modelRoot: daeScene, bones, baseQuat, legRest, armRest, armSide, flexAxis, abdAxis,
    eyeMat, mouthMat, clothesMats, shadow, eyes, mouths, boyHead, hatAnchor,
    setBoyHead: (style, variant, color) => {
      if (!boyHead) return;
      boyHead.setStyle(style, variant);
      boyHead.setColor(color);
    },
    setPattern: (p: ShirtPatternId) => {
      const pat = p === 'default' ? null : TX.patterns[p];
      for (const entry of clothesMats) {
        entry.mat.map = pat ?? entry.orig;
        entry.mat.needsUpdate = true;
      }
    },
    dispose: () => {
      boyHead?.dispose();
      shadowGeo.dispose();
      createdTextures.forEach((t) => t.dispose());
      createdMaterials.forEach((m) => m.dispose());
    },
  };
}

const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();

/** Корпус/голова/колено: flex > 0 — вперёд (+Z), abd > 0 — вбок (+X) */
function setBone(rig: PlayerRig, name: string, abd: number, twist: number, flex: number) {
  const b = rig.bones[name], base = rig.baseQuat[name];
  if (!b || !base) return;
  _q1.setFromAxisAngle(rig.flexAxis, flex);
  _q2.setFromAxisAngle(rig.abdAxis, abd);
  _q1.multiply(_q2);
  if (twist) _q1.multiply(new THREE.Quaternion().setFromAxisAngle(AX_Y, twist));
  b.quaternion.copy(base).multiply(_q1);
}
/** Конечность: base · Q(flex: мах вперёд/назад) · Q(abd: отведение) · rest */
function setLimb(rig: PlayerRig, name: string, rest: THREE.Quaternion, flex: number, abd: number) {
  const b = rig.bones[name], base = rig.baseQuat[name];
  if (!b || !base) return;
  _q1.setFromAxisAngle(rig.flexAxis, flex);
  _q2.setFromAxisAngle(rig.abdAxis, abd);
  _q1.multiply(_q2).multiply(rest);
  b.quaternion.copy(base).multiply(_q1);
}
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Анимации в духе оригинала (Animal Crossing GC):
 *  - ходьба: короткие шаги, ноги ±29°, колени сгибаются на выносе, руки качаются в противофазе, лёгкое покачивание
 *  - бег: шире шаг, колени сильнее, руки согнуты и «работают», корпус наклонён вперёд, пыль из-под ног
 *  - тряска дерева: обе руки на ствол, корпус быстро качается влево-вправо
 *  - сорняки: наклон → рывок → отклонение назад с подпрыгиванием
 *  - подбор: быстрый поклон; еда: рука ко рту, жевание; радость: руки вверх и прыжки
 */
export function animatePlayerRig(rig: PlayerRig, s: PlayerAnimInput) {
  if (rig.eyeMat) {
    const target = rig.eyes[s.blinkTex];
    if (rig.eyeMat.map !== target) { rig.eyeMat.map = target; rig.eyeMat.needsUpdate = true; }
  }
  if (rig.mouthMat) {
    const target = s.mouthOpen ? rig.mouths.open : rig.mouths.normal;
    if (rig.mouthMat.map !== target) { rig.mouthMat.map = target; rig.mouthMat.needsUpdate = true; }
  }

  const t = s.t;
  const spd = clamp01(s.speedRatio);
  const run = s.running && spd > 0.45;
  const w = spd > 0.02 ? Math.sin(s.phase) * spd : 0;
  const wc = spd > 0.02 ? Math.cos(s.phase) * spd : 0;

  // Характерная «утиная» бодрая походка и энергичный бег AC:GC из видео!
  const legAmp = run ? 0.88 : 0.54;
  const kneeAmp = run ? 1.02 : 0.52;
  const armAmp = run ? 0.68 : 0.44;

  let legA = w * legAmp;
  let legB = -w * legAmp;
  let kneeA = -kneeAmp * Math.max(0, wc);
  let kneeB = -kneeAmp * Math.max(0, -wc);
  let armA = -w * armAmp;
  let armB = w * armAmp;
  let elbowA = run ? 1.05 + 0.32 * Math.max(0, -w) : 0.18 + 0.14 * Math.max(0, -w);
  let elbowB = run ? 1.05 + 0.32 * Math.max(0, w) : 0.18 + 0.14 * Math.max(0, w);
  let abdA = run ? -0.18 : 0;
  let abdB = run ? -0.18 : 0;
  let torsoPitch = (run ? 0.25 : 0.04) * spd;
  let torsoRoll = w * (run ? 0.075 : 0.045) + s.turnBank * 0.16;
  let headPitch = spd > 0.04 ? (0.045 * Math.sin(s.phase * 2) - (run ? 0.06 : 0)) * spd : Math.sin(t * 2.1) * 0.02;
  let headRoll = spd > 0.04 ? -w * 0.03 + s.turnBank * 0.08 : Math.sin(t * 1.3) * 0.025;
  let rootRoll = s.turnBank * 0.08;
  let bob = spd > 0.02 ? Math.abs(Math.sin(s.phase)) * (run ? 0.075 : 0.042) * spd : Math.sin(t * 2.2) * 0.006;
  let hop = 0;

  if (spd <= 0.02 && !s.action) {
    abdA = Math.sin(t * 2.2) * 0.028;
    abdB = -abdA;
  }

  // Если в руках инструмент — правая рука (armA) держит его чуть вперёд (как в hi_bury.jpg!)
  if (s.holdingTool && !s.action) {
    if (s.holdingTool === 'umbrella') {
      armA = 0.85;
      elbowA = 0.7;
      abdA = -0.1;
    } else {
      armA = 0.58 - w * 0.22;
      elbowA = 0.42;
      abdA = 0.06;
    }
  }

  // 180°-торможение (занос) при резком развороте на бегу — фирменная деталь AC:GC!
  if (s.skidding && !s.action) {
    torsoPitch = -0.26;
    headPitch = 0.16;
    legA = 0.62;
    legB = -0.45;
    kneeA = -0.25;
    kneeB = -0.55;
    armA = -0.45;
    armB = -0.45;
    abdA = -0.65;
    abdB = -0.65;
    bob = -0.04;
  }

  // Поза рыбалки (держим удочку двумя руками, дёргаем при поклёвке!)
  if (s.fishingState !== 'idle' && !s.action) {
    legA = 0.14; legB = -0.14; kneeA = -0.12; kneeB = -0.12;
    if (s.fishingState === 'casting') {
      armA = 1.35; armB = 0.85; torsoPitch = 0.18; elbowA = 0.25;
    } else if (s.fishingState === 'waiting') {
      armA = 0.82 + Math.sin(t * 2.4) * 0.03;
      armB = 0.65;
      abdA = 0.24; abdB = 0.24;
      torsoPitch = 0.08;
    } else if (s.fishingState === 'bite') {
      const j = Math.sin(t * 42) * 0.08;
      armA = 0.92 + j; armB = 0.72 - j;
      torsoPitch = 0.14;
      headPitch = -0.1;
    } else if (s.fishingState === 'reeling') {
      armA = 1.95; armB = 1.65; torsoPitch = -0.28; hop = 0.12;
    }
  }

  if (s.action) {
    const u = clamp01((t - s.action.start) / s.action.duration);
    legA = legB = kneeA = kneeB = armA = armB = 0;
    elbowA = elbowB = 0.08;
    torsoRoll = headPitch = headRoll = rootRoll = 0;
    bob = 0;
    switch (s.action.type) {
      case 'shake': {
        const k = Math.min(1, u * 6);
        const r = Math.sin(t * 52);
        armA = 1.35 * k;
        armB = 1.35 * k;
        abdA = 0.3 * k;
        abdB = 0.3 * k;
        elbowA = 0.25 * k;
        elbowB = 0.25 * k;
        torsoPitch = 0.12 * k;
        torsoRoll = r * 0.12 * k;
        headRoll = -r * 0.08 * k;
        rootRoll = r * 0.045 * k;
        break;
      }
      case 'dig': {
        // Взмах лопатой вверх → удар ногой/втыкание → подброс земли (как в v2_s03.jpg!)
        if (u < 0.28) {
          const k = u / 0.28;
          armA = 1.55 * k; armB = 1.15 * k; elbowA = 0.3 * k; torsoPitch = -0.12 * k;
        } else if (u < 0.6) {
          const k = (u - 0.28) / 0.32;
          armA = 1.55 - 0.55 * k; armB = 1.15 - 0.35 * k;
          torsoPitch = -0.12 + 0.58 * k;
          legA = 0.32 * Math.sin(k * Math.PI); kneeA = -0.45 * Math.sin(k * Math.PI);
        } else {
          const k = (u - 0.6) / 0.4;
          const flick = Math.sin(k * Math.PI);
          armA = 1.0 + 0.9 * flick; armB = 0.8 + 0.5 * flick;
          torsoPitch = 0.46 * (1 - k) - 0.18 * flick;
          hop = 0.06 * flick;
        }
        abdA = 0.22; abdB = 0.22;
        break;
      }
      case 'bury': {
        const k = Math.sin(u * Math.PI);
        torsoPitch = 0.62 * k;
        armA = 1.25 * k; armB = 1.0 * k;
        abdA = 0.28 * k; abdB = 0.28 * k;
        kneeA = kneeB = -0.3 * k;
        break;
      }
      case 'swing': {
        // Взмах сачком / топором
        const k = u < 0.32 ? u / 0.32 : 1 - (u - 0.32) / 0.68;
        armA = u < 0.32 ? 2.2 * k : 0.4 + 1.8 * Math.pow(k, 1.8);
        armB = 0.5 * k;
        torsoPitch = u < 0.32 ? -0.16 * k : 0.38 * Math.sin(((u - 0.32) / 0.68) * Math.PI);
        torsoRoll = -0.16 * Math.sin(u * Math.PI);
        break;
      }
      case 'pull': {
        const bend = u < 0.26 ? u / 0.26 : u < 0.56 ? 1 : Math.max(0, 1 - (u - 0.56) / 0.3);
        const tug = u >= 0.26 && u < 0.56 ? Math.sin((u - 0.26) * 48) * 0.08 : 0;
        const pop = u >= 0.56 && u < 0.9 ? Math.sin(((u - 0.56) / 0.34) * Math.PI) : 0;
        torsoPitch = 0.78 * bend + tug - 0.34 * pop;
        headPitch = -0.25 * bend + 0.22 * pop;
        armA = 1.05 * bend - 0.85 * pop;
        armB = armA;
        abdA = 0.35 * bend;
        abdB = 0.35 * bend;
        elbowA = 0.2 * bend;
        elbowB = elbowA;
        kneeA = kneeB = -0.45 * bend;
        legA = legB = 0.25 * bend;
        hop = 0.16 * pop;
        break;
      }
      case 'pickup': {
        const k = Math.sin(u * Math.PI);
        torsoPitch = 0.55 * k;
        headPitch = 0.15 * k;
        armA = 1.1 * k;
        armB = 0.3 * k;
        abdA = 0.25 * k;
        elbowA = 0.2;
        kneeA = kneeB = -0.2 * k;
        legA = legB = 0.1 * k;
        break;
      }
      case 'eat': {
        const chew = Math.sin(t * 16);
        const k = Math.min(1, u * 5);
        armA = 2.35 * k;
        abdA = -0.35 * k;
        elbowA = 0.9 * k;
        headPitch = chew * 0.08 * k;
        torsoPitch = 0.05;
        break;
      }
      case 'unwrap': {
        const p = Math.sin(u * Math.PI);
        armA = 1.2 * p; armB = 1.2 * p;
        abdA = -0.9 * p; abdB = -0.9 * p;
        hop = 0.18 * p;
        break;
      }
    }
  } else if (s.talking) {
    headPitch = Math.sin(t * 8.5) * 0.035;
    torsoRoll = Math.sin(t * 2.2) * 0.018;
  }

  if (s.emote && !s.action) {
    const u = s.emote.age;
    if (s.emote.kind === 'wave') {
      armA = 2.1; abdA = -0.85 + Math.sin(u * 16) * 0.35; elbowA = 0.45; headRoll = 0.1;
    } else if (s.emote.kind === 'shock') {
      const k = Math.sin(Math.min(1, u * 4) * Math.PI);
      hop = 0.22 * k; armA = 1.1; armB = 1.1; abdA = -1.2; abdB = -1.2; torsoPitch = -0.15;
    } else if (s.emote.kind === 'think') {
      armA = 1.7; elbowA = 1.1; headRoll = 0.16; headPitch = 0.08;
    }
  }

  if (s.happyT >= 0 && !s.action) {
    const k = Math.min(1, s.happyT * 8);
    armA = 0.55 * k;
    armB = 0.55 * k;
    abdA = -2.25 * k;
    abdB = -2.25 * k;
    elbowA = elbowB = 0.3 * k;
    hop = Math.abs(Math.sin(t * 9.5)) * 0.19 * k;
    headRoll = Math.sin(t * 9.5) * 0.11 * k;
    legA = legB = 0;
    kneeA = kneeB = 0;
  }

  const lift = Math.max(0, bob + hop);
  rig.group.position.y = s.baseY + lift;
  // Тень остаётся на земле / мосту даже в прыжке!
  rig.shadow.position.y = 0.028 - lift;
  const sc = Math.max(0.7, 1 - lift * 0.9);
  rig.shadow.scale.set(sc, sc, 1);
  setBone(rig, 'bone01', rootRoll, 0, 0);
  setBone(rig, 'bone13', torsoRoll, 0, torsoPitch);
  setBone(rig, 'bone21', headRoll, 0, headPitch);
  setLimb(rig, 'bone03', rig.legRest, legA, 0);
  setBone(rig, 'bone04', 0, 0, kneeA);
  setLimb(rig, 'bone07', rig.legRest, legB, 0);
  setBone(rig, 'bone08', 0, 0, kneeB);
  setLimb(rig, 'bone15', rig.armRest.a, armA, abdA * rig.armSide.a);
  setBone(rig, 'bone16', 0, 0, elbowA);
  setLimb(rig, 'bone18', rig.armRest.b, armB, abdB * rig.armSide.b);
  setBone(rig, 'bone19', 0, 0, elbowB);
}
