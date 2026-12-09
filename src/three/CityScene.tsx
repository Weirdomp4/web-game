import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { input } from '../game/input';
import { runtime } from '../game/runtime';
import { DRUM_CENTER_Y, DRUM_RADIUS, DRUM_STRAFE_SPEED, DRUM_TOP_Y, resetDrum, updateDrum } from '../game/drum';
import { useGame } from '../game/store';
import { animatePlayerRig, createPlayerRig, preloadPlayerAssets, type AcPlayerRig } from './acPlayerModels';
import { buildMapObject, loadMapAssets } from './mapModels';
import { applyFgAnim, buildFgObject, FG_TREE_SCALE, loadFgAssets, envMergedGeometry, fgMaterial, type FgRig } from './fgModels';
import testLayoutJson from '../assets/map/landscape-cylinder.json';
import { buildCityCollisions, capsuleIntersectsCityWalls, type CityCollisionSet } from './cityCollisions';
import {
  buildTestMapWorld, TEST_MAP_LEVELS, TEST_MAP_SECTORS, TEST_MAP_TILE_COUNT,
  type TestMapWorld,
} from './testMapModels';
import type { TerrainSupport } from './testMapSupport';

const CITY_MODEL = '240';
// Тот же масштаб, что у модели персонажа (MODEL_SCALE = 0.041 в acPlayerModels):
// город и персонаж — одна система единиц NW4R, поэтому при 0.041 город имеет
// оригинальный размер относительно игрока (по скриншоту эталона текстура мостовой
// крупнее в ~1.6 раза: 0.025 × 1.6 ≈ 0.041).
const CITY_SCALE = 0.041;
// One stable reference radius for the authored city, never sampled from the
// player's current floor/step. Matches circumferential speed to axial speed.
// Опорный радиус 16 был при масштабе 0.025 — масштабируем вместе с городом,
// чтобы окружная скорость барабана оставалась равна скорости шага.
const CITY_REFERENCE_RADIUS = 16 * (CITY_SCALE / 0.025);
const CITY_ROTATION_SPEED = DRUM_STRAFE_SPEED / CITY_REFERENCE_RADIUS;
const CAMERA_UP = 5.2;
const CAMERA_BACK = 10.5;
const PLAYER_CLEARANCE = 0.035;
const PLAYER_RADIUS = 0.32;
const GRAVITY = 12;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const AXIS = new THREE.Vector3(1, 0, 0);
const MAX_WALKABLE_STEP_UP = 1.4;
const MAX_WALKABLE_STEP_DOWN = 1.4;
// Те же лимиты для города: все расстояния выросли пропорционально CITY_SCALE,
// иначе ступени лестниц стали бы непроходимым обрывом.
const CITY_MAX_STEP_UP = MAX_WALKABLE_STEP_UP * (CITY_SCALE / 0.025);
const CITY_MAX_STEP_DOWN = MAX_WALKABLE_STEP_DOWN * (CITY_SCALE / 0.025);
const PLAYER_COLLISION_HEIGHT = 1.25;
const _natureInstanceWorld = new THREE.Matrix4();
const _naturePlayerPoint = new THREE.Vector3();
const _natureInteractPoint = new THREE.Vector3();
const _natureHiddenMatrix = new THREE.Matrix4().makeScale(0.0001, 0.0001, 0.0001);
const _naturePosition = new THREE.Vector3();
const _natureQuaternion = new THREE.Quaternion();
const _natureScale = new THREE.Vector3();
const _naturePreviousPlayer = new THREE.Vector3();
const _natureObstacleNormal = new THREE.Vector3();
const _natureObstacleDelta = new THREE.Vector3();

type City = {
  group: THREE.Group;
  collisions: CityCollisionSet;
  rig: AcPlayerRig;
  minX: number;
  maxX: number;
  spawnX: number;
  spawnRadius: number;
  spawnAngle: number;
  maxRadius: number;
  /** Опора на тайлах тестовой карты. У города её нет: он использует FloorCol/WallCol. */
  terrain?: TerrainSupport;
};

type SupportSample = { radius: number; wet?: boolean };

function CityWorld({ onExit, showCollision, testMap }: { onExit: () => void; showCollision: boolean; testMap: boolean }) {
  const { camera, scene } = useThree();
  const [city, setCity] = useState<City | null>(null);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const supportRadius = useRef(DRUM_RADIUS);
  const supportInitialized = useRef(false);
  const supportGrace = useRef(0);
  const fallSpeed = useRef(0);
  /** Персонаж стоит в воде тестовой карты: она держит его и не даёт шагнуть в пустоту. */
  const wading = useRef(false);
  const playerPosition = useRef(new THREE.Vector3(0, DRUM_TOP_Y, 0));

  useEffect(() => {
    let cancelled = false;
    let rig: AcPlayerRig | null = null;
    let disposableTestWorld: TestMapWorld | null = null;
    void (async () => {
      const testMaskIds = testMap
        ? [...new Set(Object.values(testLayoutJson.placements).map(({ id }) => Number(id.slice(0, 3))))]
        : undefined;
      await Promise.all([
        loadMapAssets(testMaskIds),
        ...(testMap ? [loadFgAssets()] : []),
      ]);
      if (cancelled) return;
      if (testMap) {
        // Лимиты шага масштабируются вместе с картой (как у города).
        const world = buildTestMapWorld({ stepUp: CITY_MAX_STEP_UP, stepDown: CITY_MAX_STEP_DOWN });
        disposableTestWorld = world;
        await preloadPlayerAssets();
        const state = useGame.getState();
        rig = await createPlayerRig(state.gender, {
          style: state.boyHair, variant: state.boyHeadVariant, color: state.boyHairColor,
          face: state.faceStyle, skin: state.skinTone, shoe: state.shoeStyle,
        });
        rig.setPattern(state.shirtPattern);
        if (cancelled) { rig.dispose(); return; }
        resetDrum();
        runtime.drum.playerX = world.spawnX;
        runtime.player.x = world.spawnX;
        supportRadius.current = world.spawnRadius;
        supportInitialized.current = true;
        fallSpeed.current = 0;
        supportGrace.current = 0;
        playerPosition.current.set(world.spawnX, DRUM_CENTER_Y + world.spawnRadius + PLAYER_CLEARANCE, 0);
        setCity({
          group: world.group,
          collisions: world.collisions,
          rig,
          minX: world.minX,
          maxX: world.maxX,
          spawnX: world.spawnX,
          spawnRadius: world.spawnRadius,
          spawnAngle: world.spawnAngle,
          maxRadius: world.maxRadius,
          terrain: world.support,
        });
        return;
      }
      const model = buildMapObject(CITY_MODEL);
      if (!model) throw new Error('Не найдена городская модель townNW_0');

      // Keep the authored BRRES origin as the axle. City Folk's town mesh is
      // already a segment around this horizontal X axis, so no recentering.
      model.scale.setScalar(CITY_SCALE);
      // The asset itself is authored facing backward. Keep this fixed 180°
      // orientation correction on the model; only the parent axle group spins.
      model.rotation.y = Math.PI;
      model.updateMatrixWorld(true);
      const collisions = await buildCityCollisions(model);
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
      group.add(model, collisions.group, collisions.overlay);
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
      // The city-road scan lands on the carriageway. Move the start toward the
      // sidewalk (forward around the X drum axle): locate the first FloorCol
      // surface at least 0.8 units farther from the axle, then step 10 degrees
      // beyond its wall-side seam so the player starts behind the road barrier.
      const roadTheta = -spawnAngle;
      const sidewalk: { theta: number; radius: number } | null = (() => {
        for (let offset = 3; offset <= 80; offset += 2) {
          const theta = roadTheta + THREE.MathUtils.degToRad(offset);
          const direction = new THREE.Vector3(0, Math.cos(theta), Math.sin(theta));
          initialRay.set(new THREE.Vector3(spawnX, DRUM_CENTER_Y, 0), direction);
          initialRay.near = 0.001;
          initialRay.far = maxRadius;
          const hit = initialRay.intersectObjects(collisions.floor, true).find((entry) => {
            if (!entry.face) return false;
            const normal = entry.face.normal.clone().transformDirection(entry.object.matrixWorld);
            const radius = entry.point.distanceTo(new THREE.Vector3(spawnX, DRUM_CENTER_Y, 0));
            return Math.abs(normal.dot(direction)) > 0.05 && radius >= spawnRadius + 0.8;
          });
          if (hit) return { theta, radius: hit.point.distanceTo(new THREE.Vector3(spawnX, DRUM_CENTER_Y, 0)) };
        }
        return null;
      })();
      if (sidewalk) {
        const targetTheta = sidewalk.theta + THREE.MathUtils.degToRad(10);
        const direction = new THREE.Vector3(0, Math.cos(targetTheta), Math.sin(targetTheta));
        const axisPoint = new THREE.Vector3(spawnX, DRUM_CENTER_Y, 0);
        initialRay.set(axisPoint, direction);
        initialRay.near = 0.001;
        initialRay.far = maxRadius;
        const targetFloor = initialRay.intersectObjects(collisions.floor, true).find((hit) => {
          if (!hit.face) return false;
          const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
          const radius = hit.point.distanceTo(axisPoint);
          return Math.abs(normal.dot(direction)) > 0.05 && Math.abs(radius - sidewalk.radius) < 0.35;
        });
        spawnAngle = -targetTheta;
        spawnRadius = targetFloor ? targetFloor.point.distanceTo(axisPoint) : sidewalk.radius;
      }
      group.rotation.x = spawnAngle;
      group.updateMatrixWorld(true);
      // Локальные матрицы модели города и коллизий неподвижны: каждый кадр
      // поворачивается только ось group. Не пересчитываем их в matrixAutoUpdate.
      group.traverse((object) => { if (object !== group) object.matrixAutoUpdate = false; });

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
      setCity({ group, collisions, rig, minX, maxX, spawnX, spawnRadius, spawnAngle, maxRadius: Math.max(DRUM_RADIUS, maxRadius) });
    })().catch((error: unknown) => console.error(testMap ? 'Test map failed to load' : 'City scene failed to load', error));
    return () => {
      cancelled = true;
      rig?.dispose();
      disposableTestWorld?.dispose();
      setCity(null);
    };
  }, [testMap]);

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
      const nature = city.group.getObjectByName('grid-placed trees and stones');
      const instances = nature?.userData.natureInstances as { rig?: FgRig; stump?: THREE.Mesh }[] | undefined;
      instances?.forEach((item) => {
        if (item.rig) { item.rig.dispose(); item.rig = undefined; }
        if (item.stump && nature) { nature.remove(item.stump); item.stump = undefined; }
      });
      delete (window as unknown as { __acCity?: unknown }).__acCity;
    };
  }, [city, scene]);

  useEffect(() => {
    if (!city) return;
    city.collisions.overlay.visible = showCollision;
  }, [city, showCollision]);

  useEffect(() => {
    if (!city) return;
    resetDrum();
    runtime.drum.playerX = city.spawnX;
    runtime.player.x = city.spawnX;
    supportRadius.current = city.spawnRadius;
    supportInitialized.current = true;
    wading.current = false;
    playerPosition.current.set(runtime.drum.playerX, DRUM_CENTER_Y + city.spawnRadius + PLAYER_CLEARANCE, 0);
    camera.up.copy(WORLD_UP);
    camera.position.set(runtime.drum.playerX, playerPosition.current.y + CAMERA_UP, -CAMERA_BACK);
    camera.lookAt(runtime.drum.playerX, playerPosition.current.y, 0);
  }, [city, camera]);

  const findSupport = (x: number): SupportSample | null => {
    if (!city) return null;
    // Персонаж всегда стоит в верхней точке барабана: в системе карты это угол,
    // обратный текущему повороту группы.
    if (city.terrain) return city.terrain.at(x, -city.group.rotation.x, supportRadius.current);
    const axisPoint = new THREE.Vector3(x, DRUM_CENTER_Y, 0);
    raycaster.set(axisPoint, WORLD_UP);
    raycaster.near = 0.001;
    raycaster.far = city.maxRadius;
    const hits = raycaster.intersectObjects(city.collisions.floor, true);
    let best: { point: THREE.Vector3; radius: number } | null = null;
    let closestDelta = Infinity;
    for (const hit of hits) {
      if (!hit.face) continue;
      const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      if (Math.abs(normal.dot(WORLD_UP)) <= 0.05) continue;
      const radius = hit.point.distanceTo(axisPoint);
      const signedDelta = radius - supportRadius.current;
      if (signedDelta > CITY_MAX_STEP_UP || signedDelta < -CITY_MAX_STEP_DOWN) continue;
      const delta = Math.abs(signedDelta);
      if (delta < closestDelta) {
        best = { point: hit.point, radius };
        closestDelta = delta;
      }
    }
    return best;
  };

  const capsuleHitsCityWall = (x: number, groundRadius: number) => {
    if (!city) return false;
    city.collisions.group.updateWorldMatrix(true, false);
    const footY = DRUM_CENTER_Y + groundRadius + PLAYER_CLEARANCE;
    const capsuleStart = new THREE.Vector3(x, footY + PLAYER_RADIUS, 0);
    const capsuleEnd = new THREE.Vector3(
      x,
      footY + PLAYER_COLLISION_HEIGHT - PLAYER_RADIUS,
      0,
    );
    return capsuleIntersectsCityWalls(
      city.collisions.wallTriangles,
      city.collisions.group.matrixWorld,
      capsuleStart,
      capsuleEnd,
      PLAYER_RADIUS,
    );
  };

  useFrame(({ clock }, frameDelta) => {
    if (!city) return;
    const dt = Math.min(frameDelta, 0.05);
    const keys = input.snapshot();
    if (!useGame.getState().paused && input.consumePress('Escape')) onExit();
    const resetRequested = keys.pressed.has('KeyR');

    city.group.rotation.x = city.spawnAngle + runtime.drum.angle;
    city.group.updateMatrixWorld(true);
    const currentSupport = findSupport(runtime.drum.playerX);
    const previousPlayerX = runtime.drum.playerX;
    const previousAngle = runtime.drum.angle;
    const previousPlayerRot = runtime.drum.playerRot;
    const cityKeys = {
      ...keys,
      down: new Set(keys.down),
      pressed: new Set(keys.pressed),
    };
    // Камера этой сцены стоит со стороны −Z и смотрит вдоль +Z — напротив камеры
    // обычного барабана. Поэтому ввод контроллера зеркалится по обеим осям и для
    // города, и для тестовой карты: «вперёд» должно катить поверхность к камере,
    // а «вправо» — вести к −X. Направление взгляда берётся из настоящих клавиш.
    const forward = keys.down.has('KeyW') || keys.down.has('ArrowUp');
    const backward = keys.down.has('KeyS') || keys.down.has('ArrowDown');
    const left = keys.down.has('KeyA') || keys.down.has('ArrowLeft');
    const right = keys.down.has('KeyD') || keys.down.has('ArrowRight');
    for (const code of ['KeyW', 'ArrowUp', 'KeyS', 'ArrowDown', 'KeyA', 'ArrowLeft', 'KeyD', 'ArrowRight']) cityKeys.down.delete(code);
    if (forward) { cityKeys.down.add('KeyS'); cityKeys.down.add('ArrowDown'); }
    if (backward) { cityKeys.down.add('KeyW'); cityKeys.down.add('ArrowUp'); }
    if (left) { cityKeys.down.add('KeyD'); cityKeys.down.add('ArrowRight'); }
    if (right) { cityKeys.down.add('KeyA'); cityKeys.down.add('ArrowLeft'); }
    const previousNatureRadius = supportRadius.current;
    _naturePreviousPlayer.copy(playerPosition.current);
    updateDrum(dt, !useGame.getState().paused, cityKeys, {
      minPlayerX: city.minX,
      maxPlayerX: city.maxX,
      angularSpeed: CITY_ROTATION_SPEED,
    });
    if (resetRequested) {
      runtime.drum.playerX = city.spawnX;
      runtime.player.x = city.spawnX;
      supportRadius.current = city.spawnRadius;
      supportInitialized.current = true;
      supportGrace.current = 0;
      fallSpeed.current = 0;
      wading.current = false;
      city.group.rotation.x = city.spawnAngle;
      city.group.updateMatrixWorld(true);
      playerPosition.current.set(city.spawnX, DRUM_CENTER_Y + city.spawnRadius + PLAYER_CLEARANCE, 0);
      city.rig.group.position.copy(playerPosition.current);
      camera.up.copy(WORLD_UP);
      camera.position.set(city.spawnX, playerPosition.current.y + CAMERA_UP, -CAMERA_BACK);
      camera.lookAt(city.spawnX, playerPosition.current.y, 0);
      keys.pressed.clear();
      return;
    }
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

    const requestedX = runtime.drum.playerX;
    const requestedAngle = runtime.drum.angle;
    const requestedDelta = Math.atan2(
      Math.sin(requestedAngle - previousAngle),
      Math.cos(requestedAngle - previousAngle),
    );
    const requestedXDelta = requestedX - previousPlayerX;
    runtime.drum.playerX = previousPlayerX;
    runtime.player.x = previousPlayerX;
    runtime.drum.angle = previousAngle;
    city.group.rotation.x = city.spawnAngle + previousAngle;
    city.group.updateMatrixWorld(true);

    let acceptedX = previousPlayerX;
    let acceptedAngle = previousAngle;
    let support = currentSupport;
    let axialBlocked = false;
    let angularBlocked = false;
    // Можно ли войти в точку. С опорой — всегда. Без опоры город даёт короткий
    // допуск на швы между мешами. На тестовой карте швы закрывает сама опора,
    // поэтому допуск действует только на уступах, с которых есть куда спрыгнуть:
    // обрыв выше шага и край карты не пускают, а из воды в пустоту шагнуть нельзя.
    // Иначе персонаж входил в точку без опоры и проваливался сквозь карту.
    let wet = wading.current;
    const canEnter = (candidateSupport: SupportSample | null, x: number) => {
      if (candidateSupport) return true;
      if (supportGrace.current <= 0 || wet) return false;
      return city.terrain ? city.terrain.isDrop(x, -city.group.rotation.x, supportRadius.current) : true;
    };

    // Move along the axle with a capsule sweep. Every tested position uses the
    // same authored WallCol triangles as circumferential movement.
    const axialSteps = Math.max(1, Math.ceil(Math.abs(requestedXDelta) / 0.05));
    for (let step = 1; step <= axialSteps && Math.abs(requestedXDelta) > 1e-8; step++) {
      const candidateX = previousPlayerX + requestedXDelta * (step / axialSteps);
      runtime.drum.playerX = candidateX;
      runtime.player.x = candidateX;
      const candidateSupport = findSupport(candidateX);
      const supportRadiusAtStep = candidateSupport?.radius ?? supportRadius.current;
      if (!canEnter(candidateSupport, candidateX) || capsuleHitsCityWall(candidateX, supportRadiusAtStep)) {
        axialBlocked = true;
        break;
      }
      acceptedX = candidateX;
      if (candidateSupport) {
        support = candidateSupport;
        wet = Boolean(candidateSupport.wet);
      }
    }

    runtime.drum.playerX = acceptedX;
    runtime.player.x = acceptedX;
    const angularSteps = Math.max(1, Math.ceil(
      Math.abs(requestedDelta) * city.maxRadius / 0.05,
    ));
    for (let step = 1; step <= angularSteps && Math.abs(requestedDelta) > 1e-8; step++) {
      const candidateAngle = previousAngle + requestedDelta * (step / angularSteps);
      runtime.drum.angle = candidateAngle;
      city.group.rotation.x = city.spawnAngle + candidateAngle;
      city.group.updateMatrixWorld(true);
      const candidateSupport = findSupport(acceptedX);
      const supportRadiusAtStep = candidateSupport?.radius ?? supportRadius.current;
      if (!canEnter(candidateSupport, acceptedX) || capsuleHitsCityWall(acceptedX, supportRadiusAtStep)) {
        angularBlocked = true;
        break;
      }
      acceptedAngle = candidateAngle;
      if (candidateSupport) {
        support = candidateSupport;
        wet = Boolean(candidateSupport.wet);
      }
    }

    if (axialBlocked) {
      runtime.drum.playerX = acceptedX;
      runtime.player.x = acceptedX;
    }
    if (angularBlocked) {
      // The first overlapping capsule sample is rejected. Keeping the last
      // free sample makes reversing away from the wall immediately possible.
      runtime.drum.angularVelocity = 0;
    }
    runtime.drum.angle = acceptedAngle;
    city.group.rotation.x = city.spawnAngle + acceptedAngle;
    city.group.updateMatrixWorld(true);
    support = findSupport(acceptedX) ?? support ?? currentSupport;
    const acceptedXDelta = acceptedX - previousPlayerX;
    const acceptedAngularDelta = Math.atan2(
      Math.sin(acceptedAngle - previousAngle),
      Math.cos(acceptedAngle - previousAngle),
    );
    const requestedDistance = Math.hypot(requestedXDelta, requestedDelta * 16);
    const acceptedDistance = Math.hypot(acceptedXDelta, acceptedAngularDelta * 16);
    const motionProgress = requestedDistance > 1e-8
      ? Math.min(1, acceptedDistance / requestedDistance)
      : 0;
    const actuallyMoving = acceptedDistance > 1e-5;
    runtime.drum.moving = actuallyMoving;
    runtime.drum.speedRatio *= motionProgress;
    runtime.drum.running = runtime.drum.running && actuallyMoving;
    runtime.player.moving = actuallyMoving;
    runtime.player.running = runtime.drum.running;
    runtime.player.speed = actuallyMoving ? (runtime.drum.running ? 5.15 : 3.15) * motionProgress : 0;

    const axisPoint = new THREE.Vector3(runtime.drum.playerX, DRUM_CENTER_Y, 0);
    // Keep character and camera orientation tied to the drum's fixed radial
    // up axis, never to whichever triangle happens to support the player.
    const up = WORLD_UP;
    if (support) {
      fallSpeed.current = 0;
      supportGrace.current = 0.22;
      wading.current = Boolean(support.wet);
      if (!supportInitialized.current) {
        supportRadius.current = support.radius;
        supportInitialized.current = true;
      } else {
        // Frame-rate independent smoothing avoids visible per-frame stepping
        // when the ray crosses neighboring collision triangles.
        supportRadius.current = THREE.MathUtils.damp(supportRadius.current, support.radius, 8, dt);
      }
      playerPosition.current.copy(axisPoint).addScaledVector(WORLD_UP, supportRadius.current + PLAYER_CLEARANCE);
    } else if (supportGrace.current > 0 || wading.current) {
      // Bridge tiny holes/seams between separately-authored ground meshes.
      // This avoids an immediate drop when a ray momentarily misses at a
      // sidewalk/road/arch boundary; sustained loss of ground still falls.
      // В воде тестовой карты персонаж не тонет: без опоры он остаётся на месте.
      supportGrace.current = Math.max(0, supportGrace.current - dt);
      playerPosition.current.copy(axisPoint).addScaledVector(WORLD_UP, supportRadius.current + PLAYER_CLEARANCE);
    } else {
      // No supporting city triangle: radial gravity pulls the player toward the axle.
      supportInitialized.current = true;
      fallSpeed.current += GRAVITY * dt;
      supportRadius.current = Math.max(0, supportRadius.current - fallSpeed.current * dt);
      playerPosition.current.copy(axisPoint).addScaledVector(WORLD_UP, supportRadius.current);
    }

    if (supportRadius.current < 1) {
      // Страховка: вода, обрывы и края карты больше не роняют персонажа, но если
      // он всё же провалился сквозь карту, возвращаем его на точку входа.
      resetDrum();
      runtime.drum.playerX = city.spawnX;
      runtime.player.x = city.spawnX;
      supportRadius.current = city.spawnRadius;
      supportInitialized.current = true;
      supportGrace.current = 0;
      fallSpeed.current = 0;
      wading.current = false;
      city.group.rotation.x = city.spawnAngle;
      city.group.updateMatrixWorld(true);
      playerPosition.current.set(city.spawnX, DRUM_CENTER_Y + city.spawnRadius + PLAYER_CLEARANCE, 0);
    }

    if (city.terrain) {
      const nature = city.group.getObjectByName('grid-placed trees and stones');
      const instances = nature?.userData.natureInstances as {
        mesh: THREE.InstancedMesh; index: number; base: THREE.Matrix4; kind: 'tree' | 'stone'; actionTime: number;
        rig?: FgRig; stump?: THREE.Mesh; clip?: string;
      }[] | undefined;
      // Rocks and trunks block the player's path, matching the old world grid.
      if (nature && instances?.length) {
        city.group.updateMatrixWorld(true);
        let blocked = false;
        for (const item of instances) {
          item.mesh.updateWorldMatrix(true, false);
          _natureInstanceWorld.multiplyMatrices(item.mesh.matrixWorld, item.base);
          _natureInteractPoint.setFromMatrixPosition(_natureInstanceWorld);
          _natureObstacleNormal.set(0, _natureInteractPoint.y - DRUM_CENTER_Y, _natureInteractPoint.z).normalize();
          _natureObstacleDelta.copy(playerPosition.current).sub(_natureInteractPoint);
          _natureObstacleDelta.addScaledVector(_natureObstacleNormal, -_natureObstacleDelta.dot(_natureObstacleNormal));
          const candidateDistance = _natureObstacleDelta.length();
          _natureObstacleDelta.copy(_naturePreviousPlayer).sub(_natureInteractPoint);
          _natureObstacleDelta.addScaledVector(_natureObstacleNormal, -_natureObstacleDelta.dot(_natureObstacleNormal));
          const previousDistance = _natureObstacleDelta.length();
          const limit = item.kind === 'tree' ? 0.82 : 0.9;
          if (candidateDistance < limit && candidateDistance < previousDistance - 1e-4) {
            blocked = true; break;
          }
        }
        if (blocked) {
          runtime.drum.playerX = previousPlayerX;
          runtime.drum.angle = previousAngle;
          runtime.player.x = previousPlayerX;
          supportRadius.current = previousNatureRadius;
          playerPosition.current.copy(_naturePreviousPlayer);
          city.group.rotation.x = city.spawnAngle + previousAngle;
          city.group.updateMatrixWorld(true);
        }
      }
    }

    if (city.terrain) {
      const nature = city.group.getObjectByName('grid-placed trees and stones');
      const instances = nature?.userData.natureInstances as {
        mesh: THREE.InstancedMesh; index: number; base: THREE.Matrix4; kind: 'tree' | 'stone'; actionTime: number;
        rig?: FgRig; stump?: THREE.Mesh; clip?: string;
      }[] | undefined;
      if (nature && instances?.length) {
        _naturePlayerPoint.copy(playerPosition.current);
        if (!useGame.getState().paused && input.consumePress('KeyE')) {
          let nearest: (typeof instances)[number] | null = null;
          let nearestDistance = 2.2;
          for (const item of instances) {
            item.mesh.updateWorldMatrix(true, false);
            _natureInstanceWorld.multiplyMatrices(item.mesh.matrixWorld, item.base);
            _natureInteractPoint.setFromMatrixPosition(_natureInstanceWorld);
            const distance = _naturePlayerPoint.distanceTo(_natureInteractPoint);
            if (item.kind === 'tree' && distance < nearestDistance) { nearestDistance = distance; nearest = item; }
          }
          if (nearest) {
            nearest.mesh.getMatrixAt(nearest.index, _natureInstanceWorld);
            nearest.base.copy(_natureInstanceWorld);
            const modelName = nearest.mesh.name === 'fg_treeB_4' ? 'fg_treeB_4_t' : 'fg_treeA_4_t';
            const rig = buildFgObject(modelName, 10);
            if (rig && nature) {
              nearest.base.decompose(_naturePosition, _natureQuaternion, _natureScale);
              rig.group.position.copy(_naturePosition);
              rig.group.quaternion.copy(_natureQuaternion);
              rig.group.scale.copy(_natureScale).multiplyScalar(FG_TREE_SCALE);
              nature.add(rig.group);
              nearest.rig = rig;
              nearest.clip = `${rig.name}_shakeS`;
              const stumpName = nearest.mesh.name === 'fg_treeB_4' ? 'fg_treeB_4_b' : 'fg_treeA_4_b';
              const stumpGeometry = envMergedGeometry(stumpName, 10, FG_TREE_SCALE);
              if (stumpGeometry) {
                const stump = new THREE.Mesh(stumpGeometry, fgMaterial(false, 0.5));
                stump.matrixAutoUpdate = false;
                stump.matrix.copy(nearest.base);
                stump.frustumCulled = false;
                nature.add(stump);
                nearest.stump = stump;
              }
              nearest.mesh.setMatrixAt(nearest.index, _natureHiddenMatrix);
              nearest.mesh.instanceMatrix.needsUpdate = true;
              nearest.actionTime = 0;
            }
          }
        }
        for (const item of instances) {
          if (item.actionTime < 0) continue;
          item.actionTime += dt;
          const duration = 22 / 30;
          if (item.rig && item.clip) applyFgAnim(item.rig, item.clip, Math.min(1, item.actionTime / duration));
          if (item.actionTime >= duration) {
            item.mesh.setMatrixAt(item.index, item.base);
            item.mesh.instanceMatrix.needsUpdate = true;
            if (item.rig) {
              nature.remove(item.rig.group);
              item.rig.dispose();
              item.rig = undefined;
            }
            if (item.stump) { nature.remove(item.stump); item.stump = undefined; }
            item.actionTime = -1;
          }
        }
      }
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

export default function CityScene({ onExit, testMap = false }: { onExit: () => void; testMap?: boolean }) {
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
      <CityWorld onExit={onExit} showCollision={showCollision} testMap={testMap} />
    </Canvas>
    <div className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between p-4">
      <div className="rounded-2xl border border-white/20 bg-[#16262acc] px-4 py-3 text-white shadow-lg backdrop-blur">
        <div className="text-sm font-black">{testMap ? 'Тестовая карта' : 'Прогулка по городу'}</div>
        {testMap && <div className="mt-1 text-[11px] font-bold text-sky-200">landscape-cylinder.json · {TEST_MAP_TILE_COUNT} тайлов · сетка {TEST_MAP_SECTORS}×{TEST_MAP_LEVELS}</div>}
        <div className="mt-1 text-[11px] text-white/70">WASD — ходьба · Shift — бег · {testMap ? 'E — потрясти дерево · ' : ''}R — в начало · Esc — выход</div>
        <label className="pointer-events-auto mt-2 flex cursor-pointer items-center gap-2 text-xs text-white/90">
          <input
            type="checkbox"
            checked={showCollision}
            onChange={(event) => setShowCollision(event.target.checked)}
            className="accent-emerald-400"
          />
          Показать коллизии
          <span className="text-emerald-300">● пол</span>
          {testMap
            ? <span className="text-sky-300">● вода</span>
            : <span className="text-rose-300">● стены</span>}
        </label>
      </div>
      <button className="pointer-events-auto rounded-xl border border-white/20 bg-[#16262acc] px-4 py-3 text-sm font-black text-white" onClick={onExit}>В барабан</button>
    </div>
  </>;
}
