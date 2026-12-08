import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { input } from '../game/input';
import { runtime } from '../game/runtime';
import { DRUM_CENTER_Y, DRUM_RADIUS, DRUM_TOP_Y, resetDrum, updateDrum } from '../game/drum';
import { useGame } from '../game/store';
import { animatePlayerRig, createPlayerRig, preloadPlayerAssets, type AcPlayerRig } from './acPlayerModels';
import { buildMapObject, loadMapAssets } from './mapModels';

const CITY_MODEL = '240';
const CITY_SCALE = 0.025;
const CAMERA_UP = 5.2;
const CAMERA_BACK = 10.5;
const PLAYER_CLEARANCE = 0.035;
const PLAYER_RADIUS = 0.32;
const GRAVITY = 12;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const AXIS = new THREE.Vector3(1, 0, 0);
// Exclude structures that can produce false upward-facing support hits. The
// town has many distinct floor/step materials, so an allow-list would leave
// gaps and drop the player through otherwise walkable ground.
const NON_WALKABLE_CITY_SURFACE = /shadow|tun_yane|tun_sokumen|busstop|roof|arch/i;
const MAX_WALKABLE_STEP_UP = 0.9;
const MAX_STAIR_STEP_UP = 1.4;
const MAX_WALKABLE_STEP_DOWN = 1.4;
const PLAYER_COLLISION_HEIGHT = 1.25;
// Axial ranges of the two side stair runs in the city asset, after its fixed
// scale and 180-degree Y orientation are applied.
const SIDE_STAIR_X_RANGES: ReadonlyArray<readonly [number, number]> = [
  [-16.1, -14.1], [-24.9, -22.4],
];
const isWalkableCitySurface = (name: string) => !NON_WALKABLE_CITY_SURFACE.test(name);
const WALKABLE_COLLISION_MATERIAL = new THREE.MeshBasicMaterial({
  color: '#32e875', wireframe: true, transparent: true, opacity: 0.9, depthWrite: false,
});
const WALL_COLLISION_MATERIAL = new THREE.MeshBasicMaterial({
  color: '#ff4d5f', wireframe: true, transparent: true, opacity: 0.9, depthWrite: false,
});

function buildCollisionOverlay(model: THREE.Group) {
  const overlay = new THREE.Group();
  overlay.name = 'city collision debug overlay';
  overlay.visible = false;
  for (const child of model.children) {
    if (!(child instanceof THREE.Mesh)) continue;
    const wire = new THREE.Mesh(
      child.geometry,
      isWalkableCitySurface(child.name) ? WALKABLE_COLLISION_MATERIAL : WALL_COLLISION_MATERIAL,
    );
    wire.name = `collision:${child.name}`;
    wire.position.copy(child.position);
    wire.quaternion.copy(child.quaternion);
    wire.scale.copy(child.scale);
    wire.renderOrder = 10;
    wire.frustumCulled = child.frustumCulled;
    overlay.add(wire);
  }
  model.add(overlay);
  return overlay;
}

type City = {
  group: THREE.Group;
  collisionOverlay: THREE.Group;
  rig: AcPlayerRig;
  minX: number;
  maxX: number;
  spawnX: number;
  spawnRadius: number;
  spawnAngle: number;
  maxRadius: number;
};

function CityWorld({ onExit, showCollision }: { onExit: () => void; showCollision: boolean }) {
  const { camera, scene } = useThree();
  const [city, setCity] = useState<City | null>(null);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const supportRadius = useRef(DRUM_RADIUS);
  const supportInitialized = useRef(false);
  const supportGrace = useRef(0);
  const fallSpeed = useRef(0);
  const smoothedUp = useRef(new THREE.Vector3(0, 1, 0));
  const playerPosition = useRef(new THREE.Vector3(0, DRUM_TOP_Y, 0));

  useEffect(() => {
    let cancelled = false;
    let rig: AcPlayerRig | null = null;
    void (async () => {
      await loadMapAssets();
      const model = buildMapObject(CITY_MODEL);
      if (!model) throw new Error('Не найдена городская модель townNW_0');

      // Keep the authored BRRES origin as the axle. City Folk's town mesh is
      // already a segment around this horizontal X axis, so no recentering.
      model.scale.setScalar(CITY_SCALE);
      // The asset itself is authored facing backward. Keep this fixed 180°
      // orientation correction on the model; only the parent axle group spins.
      model.rotation.y = Math.PI;
      model.updateMatrixWorld(true);
      const collisionOverlay = buildCollisionOverlay(model);
      const bounds = new THREE.Box3().setFromObject(model);
      const maxRadius = Math.max(
        ...[
          [bounds.min.y, bounds.min.z], [bounds.min.y, bounds.max.z],
          [bounds.max.y, bounds.min.z], [bounds.max.y, bounds.max.z],
        ].map(([y, z]) => Math.hypot(y, z)),
      );
      const group = new THREE.Group();
      group.name = 'townNW_0 axle';
      group.position.set(0, DRUM_CENTER_Y, 0);
      group.add(model);
      group.updateMatrixWorld(true);

      const minX = bounds.min.x + PLAYER_RADIUS;
      const maxX = bounds.max.x - PLAYER_RADIUS;
      const midX = (minX + maxX) * 0.5;
      const initialRay = new THREE.Raycaster();
      let spawnX = midX;
      let spawnRadius = DRUM_RADIUS;
      let spawnAngle = 0;
      let bestRoadScore = -1;
      let bestRoadDistance = Infinity;
      const xSamples = 18;
      const angleSamples = 96;
      for (let angleIndex = 0; angleIndex < angleSamples; angleIndex++) {
        const theta = (angleIndex / angleSamples) * Math.PI * 2 - Math.PI;
        const direction = new THREE.Vector3(0, Math.cos(theta), Math.sin(theta));
        let roadCount = 0;
        let centralRoad: { x: number; radius: number; distance: number } | null = null;
        for (let xIndex = 0; xIndex < xSamples; xIndex++) {
          const x = minX + ((maxX - minX) * xIndex) / (xSamples - 1);
          const axisPoint = new THREE.Vector3(x, DRUM_CENTER_Y, 0);
          initialRay.set(axisPoint, direction);
          initialRay.far = Math.max(DRUM_RADIUS, maxRadius);
          const road = initialRay.intersectObjects(group.children, true).find((hit) => {
            if (!hit.face || !hit.object.name.toLowerCase().includes('road')) return false;
            const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
            return normal.dot(direction) > 0.3;
          });
          if (!road) continue;
          roadCount++;
          const distance = Math.abs(x - midX);
          if (!centralRoad || distance < centralRoad.distance) {
            centralRoad = { x, radius: road.point.distanceTo(axisPoint), distance };
          }
        }
        if (centralRoad && (roadCount > bestRoadScore || (roadCount === bestRoadScore && centralRoad.distance < bestRoadDistance))) {
          bestRoadScore = roadCount;
          bestRoadDistance = centralRoad.distance;
          spawnX = centralRoad.x;
          spawnRadius = centralRoad.radius;
          // Rotate the model-authored roadway onto the top contact point.
          spawnAngle = -theta;
        }
      }
      group.rotation.x = spawnAngle;
      group.updateMatrixWorld(true);

      await preloadPlayerAssets();
      const state = useGame.getState();
      rig = await createPlayerRig(state.gender, {
        style: state.boyHair, variant: state.boyHeadVariant, color: state.boyHairColor,
        face: state.faceStyle, skin: state.skinTone, shoe: state.shoeStyle,
      });
      rig.setPattern(state.shirtPattern);
      if (cancelled) { rig.dispose(); return; }
      resetDrum();
      runtime.drum.playerX = spawnX;
      runtime.player.x = spawnX;
      supportRadius.current = spawnRadius;
      supportInitialized.current = true;
      playerPosition.current.set(spawnX, DRUM_CENTER_Y + spawnRadius + PLAYER_CLEARANCE, 0);
      setCity({ group, collisionOverlay, rig, minX, maxX, spawnX, spawnRadius, spawnAngle, maxRadius: Math.max(DRUM_RADIUS, maxRadius) });
    })().catch((error: unknown) => console.error('City scene failed to load', error));
    return () => {
      cancelled = true;
      rig?.dispose();
      setCity(null);
    };
  }, []);

  useEffect(() => {
    if (!city) return;
    scene.add(city.group);
    if (window.location.hash.includes('debug')) {
      (window as unknown as { __acCity?: unknown }).__acCity = {
        get angle() { return city.group.rotation.x; },
        get anchor() { return city.group.position.toArray(); },
        get playerX() { return runtime.drum.playerX; },
        get radius() { return supportRadius.current; },
        get playerY() { return playerPosition.current.y; },
        get axialBounds() { return [city.minX, city.maxX]; },
      };
    }
    return () => {
      scene.remove(city.group);
      delete (window as unknown as { __acCity?: unknown }).__acCity;
    };
  }, [city, scene]);

  useEffect(() => {
    if (!city) return;
    city.collisionOverlay.visible = showCollision;
  }, [city, showCollision]);

  useEffect(() => {
    if (!city) return;
    resetDrum();
    runtime.drum.playerX = city.spawnX;
    runtime.player.x = city.spawnX;
    supportRadius.current = city.spawnRadius;
    supportInitialized.current = true;
    playerPosition.current.set(runtime.drum.playerX, DRUM_CENTER_Y + city.spawnRadius + PLAYER_CLEARANCE, 0);
    camera.up.copy(WORLD_UP);
    camera.position.set(runtime.drum.playerX, playerPosition.current.y + CAMERA_UP, -CAMERA_BACK);
    camera.lookAt(runtime.drum.playerX, playerPosition.current.y, 0);
  }, [city, camera]);

  const findSupport = (x: number) => {
    const axisPoint = new THREE.Vector3(x, DRUM_CENTER_Y, 0);
    raycaster.set(axisPoint, WORLD_UP);
    raycaster.near = 0.001;
    raycaster.far = city?.maxRadius ?? 100;
    const hits = raycaster.intersectObjects(city?.group.children ?? [], true);
    type SupportHit = { point: THREE.Vector3; normal: THREE.Vector3; radius: number; stairTread: boolean };
    let support: SupportHit | null = null;
    let stairTread: SupportHit | null = null;
    let closestRadiusDelta = Infinity;
    let closestStairDelta = Infinity;
    for (const hit of hits) {
      if (!hit.face) continue;
      const treadFaces = hit.object.userData.cityStairTreadFaces as Set<number> | undefined;
      const isStairTread = treadFaces?.has(hit.faceIndex ?? -1) ?? false;
      const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      const normalY = normal.dot(WORLD_UP);
      const radius = hit.point.distanceTo(axisPoint);
      // The stair treads in mesh0 are deliberately sloped relative to the
      // drum axis; at the current drum angle their world-up component is lower
      // than ordinary floors, so give those known tread triangles a gentler
      // support-normal threshold.
      if (normalY <= (isStairTread ? 0.05 : 0.35)) continue;
      if (!isWalkableCitySurface(hit.object.name)) continue;
      // A ray can see an arch roof or upper landing while the player is still
      // below it. Never promote that hit to ground in one step; stairs remain
      // traversable because each successive tread is below this threshold.
      if (radius - supportRadius.current > (isStairTread ? MAX_STAIR_STEP_UP : MAX_WALKABLE_STEP_UP)) continue;
      const signedDelta = radius - supportRadius.current;
      const delta = Math.abs(signedDelta);
      const candidate: SupportHit = {
        point: hit.point,
        normal,
        radius,
        stairTread: isStairTread,
      };
      // Prefer a specific mesh0 stair tread over the parallel lower road
      // surface; non-stair triangles from that mesh retain normal wall collision.
      if (candidate.stairTread && delta <= MAX_STAIR_STEP_UP) {
        if (delta < closestStairDelta) {
          stairTread = candidate;
          closestStairDelta = delta;
        }
      } else if (delta < closestRadiusDelta) {
        support = candidate;
        closestRadiusDelta = delta;
      }
    }
    const selectedSupport = stairTread ?? support;
    return selectedSupport;
  };

  const intersectsCityWall = (x: number, groundRadius: number, allowWalkableRiser: boolean) => {
    if (!city) return false;
    // Probe the full vertical body volume along the radial axis. Any actual
    // surface between the feet and head blocks movement, independent of its
    // material or triangle normal; floors themselves are below the lower bound.
    for (const offsetX of [-PLAYER_RADIUS, 0, PLAYER_RADIUS]) {
      const axisPoint = new THREE.Vector3(x + offsetX, DRUM_CENTER_Y, 0);
      raycaster.set(axisPoint, WORLD_UP);
      raycaster.near = 0.001;
      raycaster.far = city.maxRadius;
      const hits = raycaster.intersectObjects(city.group.children, true);
      for (const hit of hits) {
        if (!hit.face || /shadow/i.test(hit.object.name)) continue;
        const stairCollisionFaces = hit.object.userData.cityStairCollisionFaces as Set<number> | undefined;
        if (allowWalkableRiser && stairCollisionFaces?.has(hit.faceIndex ?? -1)) continue;
        const faceNormal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
        const stairLane = SIDE_STAIR_X_RANGES.some(([minX, maxX]) => x >= minX && x <= maxX);
        // At the side-stair lanes, horizontal landings/ceilings are not side
        // walls; counting their underside as a wall blocks the first tread.
        if (stairLane && Math.abs(faceNormal.dot(WORLD_UP)) > 0.72) continue;
        // The flower-bed lip (`m_kadan`) overlaps the side stair run in the
        // source collision mesh. Its upward-sloped cap is not a vertical barrier.
        if (stairLane && /kadan/i.test(hit.object.name) && faceNormal.dot(WORLD_UP) > 0.25) continue;
        const radius = hit.point.distanceTo(axisPoint);
        if (radius >= groundRadius + 0.08 && radius <= groundRadius + PLAYER_COLLISION_HEIGHT) return true;
      }
    }
    return false;
  };

  useFrame(({ clock }, frameDelta) => {
    if (!city) return;
    const dt = Math.min(frameDelta, 0.05);
    const keys = input.snapshot();
    if (input.consumePress('Escape')) onExit();

    city.group.rotation.x = city.spawnAngle + runtime.drum.angle;
    city.group.updateMatrixWorld(true);
    const currentSupport = findSupport(runtime.drum.playerX);
    const previousPlayerX = runtime.drum.playerX;
    const previousAngle = runtime.drum.angle;
    const previousPlayerRot = runtime.drum.playerRot;
    // The town asset's authored forward axis is opposite the standard drum
    // convention. Reverse only its forward/backward input; keep facing derived
    // from the user's actual input so turn/heading controls remain intuitive.
    const cityKeys = {
      ...keys,
      down: new Set(keys.down),
      pressed: new Set(keys.pressed),
    };
    const forward = keys.down.has('KeyW') || keys.down.has('ArrowUp');
    const backward = keys.down.has('KeyS') || keys.down.has('ArrowDown');
    const left = keys.down.has('KeyA') || keys.down.has('ArrowLeft');
    const right = keys.down.has('KeyD') || keys.down.has('ArrowRight');
    for (const code of ['KeyW', 'ArrowUp', 'KeyS', 'ArrowDown', 'KeyA', 'ArrowLeft', 'KeyD', 'ArrowRight']) cityKeys.down.delete(code);
    if (forward) { cityKeys.down.add('KeyS'); cityKeys.down.add('ArrowDown'); }
    if (backward) { cityKeys.down.add('KeyW'); cityKeys.down.add('ArrowUp'); }
    if (left) { cityKeys.down.add('KeyD'); cityKeys.down.add('ArrowRight'); }
    if (right) { cityKeys.down.add('KeyA'); cityKeys.down.add('ArrowLeft'); }
    updateDrum(dt, true, cityKeys, {
      minPlayerX: city.minX,
      maxPlayerX: city.maxX,
      rotationRadius: city.spawnRadius,
    });
    const inputX = Number(keys.down.has('KeyD') || keys.down.has('ArrowRight'))
      - Number(keys.down.has('KeyA') || keys.down.has('ArrowLeft'));
    const inputY = Number(keys.down.has('KeyS') || keys.down.has('ArrowDown'))
      - Number(keys.down.has('KeyW') || keys.down.has('ArrowUp'));
    if (inputX || inputY) {
      const facingTarget = Math.atan2(inputX, inputY);
      const angleDelta = Math.atan2(Math.sin(facingTarget - previousPlayerRot), Math.cos(facingTarget - previousPlayerRot));
      runtime.drum.playerRot = previousPlayerRot + angleDelta * (1 - Math.exp(-dt * 14));
      runtime.player.rot = runtime.drum.playerRot;
    }

    city.group.rotation.x = city.spawnAngle + runtime.drum.angle;
    city.group.updateMatrixWorld(true);
    let support = findSupport(runtime.drum.playerX);
    const supportHeightDelta = support ? support.radius - supportRadius.current : 0;
    const traversingStep = Boolean(
      support
      && support.stairTread
      && supportHeightDelta <= MAX_STAIR_STEP_UP
      && supportHeightDelta >= -MAX_WALKABLE_STEP_DOWN,
    );
    const archWallCollision = support && (forward || backward) && !traversingStep
      // Permit only the specifically tagged stair risers; ordinary walls remain solid.
      ? intersectsCityWall(runtime.drum.playerX, support.radius, true)
      : false;
    if ((!support || archWallCollision) && (forward || backward)) {
      // Do not rotate the city out from under a grounded player into a model
      // hole or through an arch/tunnel side wall. Treat the contact as a solid
      // boundary; otherwise the player can pass through structure or fall.
      runtime.drum.angle = previousAngle;
      runtime.drum.angularVelocity = 0;
      city.group.rotation.x = city.spawnAngle + previousAngle;
      city.group.updateMatrixWorld(true);
      support = findSupport(runtime.drum.playerX);
      runtime.drum.moving = false;
      runtime.drum.speedRatio = 0;
      runtime.player.moving = false;
      runtime.player.speed = 0;
    }
    const deltaX = runtime.drum.playerX - previousPlayerX;
    if (Math.abs(deltaX) > 1e-5) {
      // Sweep the player's height against all model faces; unlike support
      // classification this must include walls that share floor materials.
      // Nearby walkable risers are exempted below, while structural walls
      // remain blocking during stair movement.
      const wallDistance = Math.abs(deltaX) + PLAYER_RADIUS;
      let wall: THREE.Intersection | undefined;
      for (const height of [0.2, 0.75, 1.2]) {
        for (const sideOffset of [-PLAYER_RADIUS, 0, PLAYER_RADIUS]) {
          raycaster.set(
            new THREE.Vector3(previousPlayerX, playerPosition.current.y + height, sideOffset),
            new THREE.Vector3(Math.sign(deltaX), 0, 0),
          );
          raycaster.far = wallDistance;
          wall = raycaster.intersectObjects(city.group.children, true).find((hit) => {
            if (!hit.face || /shadow/i.test(hit.object.name)) return false;
            const stairCollisionFaces = hit.object.userData.cityStairCollisionFaces as Set<number> | undefined;
            if (traversingStep && stairCollisionFaces?.has(hit.faceIndex ?? -1)) return false;
            const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
            return Math.abs(normal.y) < 0.65 && Math.abs(normal.x) > 0.35;
          });
          if (wall) break;
        }
        if (wall) break;
      }
      if (wall && wall.distance < wallDistance) {
        runtime.drum.playerX = previousPlayerX;
        runtime.player.x = previousPlayerX;
        support = currentSupport;
      }
    }

    const axisPoint = new THREE.Vector3(runtime.drum.playerX, DRUM_CENTER_Y, 0);
    let up = WORLD_UP;
    if (support) {
      fallSpeed.current = 0;
      supportGrace.current = 0.22;
      if (!supportInitialized.current) {
        supportRadius.current = support.radius;
        supportInitialized.current = true;
      } else {
        // Frame-rate independent smoothing avoids visible per-frame stepping
        // when the ray crosses neighboring collision triangles.
        supportRadius.current = THREE.MathUtils.damp(supportRadius.current, support.radius, 8, dt);
      }
      // Triangle normals are flat-shaded and can change abruptly at mesh
      // boundaries. Filter the orientation as well as the height; otherwise
      // the player and follow-camera snap their up vector and make the whole
      // town appear to jerk/roll when stepping between adjacent planes.
      smoothedUp.current.lerp(support.normal, 1 - Math.exp(-dt * 3.5)).normalize();
      up = smoothedUp.current;
      playerPosition.current.copy(axisPoint).addScaledVector(WORLD_UP, supportRadius.current + PLAYER_CLEARANCE);
    } else if (supportGrace.current > 0) {
      // Bridge tiny holes/seams between separately-authored ground meshes.
      // This avoids an immediate drop when a ray momentarily misses at a
      // sidewalk/road/arch boundary; sustained loss of ground still falls.
      supportGrace.current = Math.max(0, supportGrace.current - dt);
      up = smoothedUp.current;
      playerPosition.current.copy(axisPoint).addScaledVector(WORLD_UP, supportRadius.current + PLAYER_CLEARANCE);
    } else {
      // No supporting city triangle: radial gravity pulls the player toward the axle.
      supportInitialized.current = true;
      fallSpeed.current += GRAVITY * dt;
      supportRadius.current = Math.max(0, supportRadius.current - fallSpeed.current * dt);
      smoothedUp.current.lerp(WORLD_UP, 1 - Math.exp(-dt * 3.5)).normalize();
      up = smoothedUp.current;
      playerPosition.current.copy(axisPoint).addScaledVector(WORLD_UP, supportRadius.current);
    }

    city.rig.group.position.copy(playerPosition.current);
    const alignUp = new THREE.Quaternion().setFromUnitVectors(WORLD_UP, up);
    const heading = new THREE.Quaternion().setFromAxisAngle(up, runtime.drum.playerRot + Math.PI);
    city.rig.group.quaternion.copy(alignUp).premultiply(heading);
    animatePlayerRig(city.rig, {
      phase: runtime.drum.phase,
      moving: runtime.drum.moving,
      running: runtime.drum.running,
      speedRatio: runtime.drum.speedRatio,
      skidding: false,
      turnBank: 0,
      baseY: playerPosition.current.y,
      holdingTool: null,
      fishingState: 'idle',
      action: null,
      talking: false,
      happyT: -1,
      emote: null,
      t: clock.elapsedTime,
      blinkTex: clock.elapsedTime % 4.2 > 4.02 ? 'closed' : 'open',
      mouthOpen: false,
    });

    const tangent = new THREE.Vector3().crossVectors(up, AXIS).normalize();
    const cameraTarget = playerPosition.current.clone().addScaledVector(up, 0.8);
    camera.up.copy(up);
    camera.position.copy(playerPosition.current)
      .addScaledVector(up, CAMERA_UP)
      .addScaledVector(tangent, CAMERA_BACK);
    camera.lookAt(cameraTarget);
    keys.pressed.clear();
  });

  return city ? <primitive object={city.rig.group} /> : null;
}

export default function CityScene({ onExit }: { onExit: () => void }) {
  const [showCollision, setShowCollision] = useState(false);
  return <>
    <Canvas
      dpr={[1, 1.75]}
      shadows
      camera={{ fov: 45, near: 0.1, far: 160, position: [0, DRUM_TOP_Y + CAMERA_UP, CAMERA_BACK] }}
      gl={{ antialias: true, toneMapping: THREE.NoToneMapping, powerPreference: 'high-performance' }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <color attach="background" args={['#bfe3f2']} />
      <fog attach="fog" args={['#bfe3f2', 28, 110]} />
      <hemisphereLight args={['#eaf7ff', '#60745d', 1.7]} />
      <directionalLight position={[5, 11, 7]} intensity={2.1} color="#fff4dc" castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
      <CityWorld onExit={onExit} showCollision={showCollision} />
    </Canvas>
    <div className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between p-4">
      <div className="rounded-2xl border border-white/20 bg-[#16262acc] px-4 py-3 text-white shadow-lg backdrop-blur">
        <div className="text-sm font-black">Прогулка по городу</div>
        <div className="mt-1 text-[11px] text-white/70">WASD — ходьба · Shift — бег · Esc — выход</div>
        <label className="pointer-events-auto mt-2 flex cursor-pointer items-center gap-2 text-xs text-white/90">
          <input
            type="checkbox"
            checked={showCollision}
            onChange={(event) => setShowCollision(event.target.checked)}
            className="accent-emerald-400"
          />
          Показать коллизии
          <span className="text-emerald-300">● пол</span>
          <span className="text-rose-300">● стены</span>
        </label>
      </div>
      <button className="pointer-events-auto rounded-xl border border-white/20 bg-[#16262acc] px-4 py-3 text-sm font-black text-white" onClick={onExit}>В барабан</button>
    </div>
  </>;
}
