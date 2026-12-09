import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import collisionUrl from '../assets/map/townCol.bin?url';

type CollisionKind = 'floor' | 'wall';
type SourceCollision = { root: THREE.Group; floor: THREE.Mesh[]; wall: THREE.Mesh[] };
export type CityWallTriangle = { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3 };
export type CityCollisionSet = {
  group: THREE.Group;
  floor: THREE.Mesh[];
  wall: THREE.Mesh[];
  wallTriangles: CityWallTriangle[];
  overlay: THREE.Group;
};

let sourcePromise: Promise<SourceCollision> | null = null;

async function loadSource(): Promise<SourceCollision> {
  if (!sourcePromise) {
    sourcePromise = (async () => {
      const response = await fetch(collisionUrl);
      if (!response.ok) throw new Error(`townCol.fbx load failed (${response.status})`);
      const buffer = await response.arrayBuffer();
      const root = new FBXLoader().parse(buffer, '');
      root.updateMatrixWorld(true);
      const floor: THREE.Mesh[] = [];
      const wall: THREE.Mesh[] = [];
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        if (object.name === 'FloorCol') floor.push(object);
        else if (object.name === 'WallCol') wall.push(object);
      });
      if (!floor.length || !wall.length) throw new Error('townCol.fbx must contain FloorCol and WallCol meshes');
      return { root, floor, wall };
    })().catch((error: unknown) => {
      sourcePromise = null;
      throw error;
    });
  }
  return sourcePromise;
}

function bakeSourceTransforms(source: THREE.Mesh): THREE.BufferGeometry {
  // Keep the FBXLoader's authored node transforms, including its axis and
  // unit conversion. Do not fit or recenter the collision geometry.
  const geometry = source.geometry.clone().applyMatrix4(source.matrixWorld);
  geometry.deleteAttribute('normal');
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function collectWallTriangles(meshes: THREE.Mesh[]): CityWallTriangle[] {
  const triangles: CityWallTriangle[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (const mesh of meshes) {
    const position = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.index;
    const faceCount = index ? index.count / 3 : position.count / 3;
    for (let face = 0; face < faceCount; face++) {
      const ia = index ? index.getX(face * 3) : face * 3;
      const ib = index ? index.getX(face * 3 + 1) : face * 3 + 1;
      const ic = index ? index.getX(face * 3 + 2) : face * 3 + 2;
      triangles.push({
        a: a.fromBufferAttribute(position, ia).clone(),
        b: b.fromBufferAttribute(position, ib).clone(),
        c: c.fromBufferAttribute(position, ic).clone(),
      });
    }
  }
  return triangles;
}

function segmentSegmentDistanceSq(p1: THREE.Vector3, q1: THREE.Vector3, p2: THREE.Vector3, q2: THREE.Vector3) {
  const d1 = new THREE.Vector3().subVectors(q1, p1);
  const d2 = new THREE.Vector3().subVectors(q2, p2);
  const r = new THREE.Vector3().subVectors(p1, p2);
  const a = d1.dot(d1);
  const e = d2.dot(d2);
  const f = d2.dot(r);
  let s = 0;
  let t = 0;
  if (a <= 1e-12 && e <= 1e-12) return p1.distanceToSquared(p2);
  if (a <= 1e-12) {
    t = THREE.MathUtils.clamp(f / e, 0, 1);
  } else {
    const c = d1.dot(r);
    if (e <= 1e-12) {
      s = THREE.MathUtils.clamp(-c / a, 0, 1);
    } else {
      const b = d1.dot(d2);
      const denominator = a * e - b * b;
      if (denominator !== 0) s = THREE.MathUtils.clamp((b * f - c * e) / denominator, 0, 1);
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = THREE.MathUtils.clamp(-c / a, 0, 1); }
      else if (t > 1) { t = 1; s = THREE.MathUtils.clamp((b - c) / a, 0, 1); }
    }
  }
  const closest1 = p1.clone().addScaledVector(d1, s);
  const closest2 = p2.clone().addScaledVector(d2, t);
  return closest1.distanceToSquared(closest2);
}

const capsuleRay = new THREE.Ray();
const capsuleHit = new THREE.Vector3();
const triangleClosest = new THREE.Vector3();
const triangle = new THREE.Triangle();
function segmentTouchesTriangle(
  start: THREE.Vector3,
  end: THREE.Vector3,
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  radiusSq: number,
) {
  triangle.set(a, b, c);
  const segment = new THREE.Vector3().subVectors(end, start);
  const segmentLength = segment.length();
  if (segmentLength > 1e-9) {
    capsuleRay.set(start, segment.multiplyScalar(1 / segmentLength));
    const crossing = capsuleRay.intersectTriangle(a, b, c, false, capsuleHit);
    if (crossing && crossing.distanceToSquared(start) <= segmentLength * segmentLength) return true;
  }
  triangle.closestPointToPoint(start, triangleClosest);
  if (triangleClosest.distanceToSquared(start) <= radiusSq) return true;
  triangle.closestPointToPoint(end, triangleClosest);
  if (triangleClosest.distanceToSquared(end) <= radiusSq) return true;
  return segmentSegmentDistanceSq(start, end, a, b) <= radiusSq
    || segmentSegmentDistanceSq(start, end, b, c) <= radiusSq
    || segmentSegmentDistanceSq(start, end, c, a) <= radiusSq;
}

export function capsuleIntersectsCityWalls(
  triangles: CityWallTriangle[],
  collisionWorldMatrix: THREE.Matrix4,
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number,
): boolean {
  const radiusSq = radius * radius;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (const face of triangles) {
    a.copy(face.a).applyMatrix4(collisionWorldMatrix);
    b.copy(face.b).applyMatrix4(collisionWorldMatrix);
    c.copy(face.c).applyMatrix4(collisionWorldMatrix);
    if (segmentTouchesTriangle(start, end, a, b, c, radiusSq)) return true;
  }
  return false;
}

export async function buildCityCollisions(cityModel: THREE.Group): Promise<CityCollisionSet> {
  const source = await loadSource();
  cityModel.updateMatrixWorld(true);
  const group = new THREE.Group();
  group.name = 'townCol collision geometry';
  group.position.copy(cityModel.position);
  // FBXLoader converts the file's Z-up axis to Three Y-up. The imported
  // collision's long direction is then its Y axis; map it onto the city's
  // negative X axle. Overlay-to-map point matching showed the collision is
  // one quarter-turn behind along that axle, so advance it by +90 degrees.
  // Keep the user's north/east correction and leave the city model untouched.
  group.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI * 1.5)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2));
  group.scale.copy(cityModel.scale);
  const floor: THREE.Mesh[] = [];
  const wall: THREE.Mesh[] = [];
  const floorMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const wallMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const addMeshes = (sources: THREE.Mesh[], kind: CollisionKind, target: THREE.Mesh[]) => {
    for (const sourceMesh of sources) {
      const geometry = bakeSourceTransforms(sourceMesh);
      const mesh = new THREE.Mesh(geometry, kind === 'floor' ? floorMaterial : wallMaterial);
      mesh.name = kind === 'floor' ? 'FloorCol' : 'WallCol';
      mesh.userData.cityCollisionKind = kind;
      mesh.frustumCulled = false;
      group.add(mesh);
      target.push(mesh);
    }
  };
  addMeshes(source.floor, 'floor', floor);
  addMeshes(source.wall, 'wall', wall);
  const wallTriangles = collectWallTriangles(wall);

  const overlay = new THREE.Group();
  overlay.name = 'townCol collision debug overlay';
  overlay.position.copy(group.position);
  overlay.quaternion.copy(group.quaternion);
  overlay.scale.copy(group.scale);
  overlay.visible = false;
  const floorWire = new THREE.MeshBasicMaterial({ color: '#32e875', wireframe: true, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
  const wallWire = new THREE.MeshBasicMaterial({ color: '#ff4d5f', wireframe: true, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
  for (const sourceMesh of [...floor, ...wall]) {
    const clone = new THREE.Mesh(sourceMesh.geometry, sourceMesh.userData.cityCollisionKind === 'floor' ? floorWire : wallWire);
    clone.name = `collision:${sourceMesh.name}`;
    clone.renderOrder = 10;
    clone.frustumCulled = false;
    overlay.add(clone);
  }
  return { group, floor, wall, wallTriangles, overlay };
}
