import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useGame } from '../game/store';
import { input } from '../game/input';
import {
  MODEL_CATALOG,
  MODEL_COUNTS,
  type ModelCategory,
  type ModelEntry,
} from '../game/modelCatalog';
import { buildFgItem, buildFgObject, FG_ITEM_SCALE, FG_SCALE, FG_TREE_SCALE, loadFgAssets } from '../three/fgModels';
import {
  applyStrHouseAppearance,
  buildStrObject,
  buildStrRig,
  DEFAULT_PLAYER_HOUSE_ROOF,
  disposeStrObject,
  loadStrAssets,
  strModel,
  STR_SCALE,
} from '../three/strModels';
import { animatePlayerRig, createPlayerRig, preloadPlayerAssets, type AcPlayerRig } from '../three/acPlayerModels';
import {
  buildStrCollisionObject,
  loadStrCollision,
  type StrCollisionData,
} from '../three/strCollision';
import { buildMapObject, loadMapAssets } from '../three/mapModels';
import { MapEditor } from './MapEditor';

interface LoadedModel {
  object: THREE.Object3D;
  playerRig?: AcPlayerRig;
  dispose?: () => void;
}

const PLAYER_HOUSE_ROOF_COLORS = [
  { value: '#b85c3b', label: 'Терракота' },
  { value: '#c94f4f', label: 'Красный' },
  { value: '#e08a3c', label: 'Оранжевый' },
  { value: '#d8b84e', label: 'Жёлтый' },
  { value: '#6f9e58', label: 'Зелёный' },
  { value: '#3f8f83', label: 'Бирюзовый' },
  { value: '#4f79b8', label: 'Синий' },
  { value: '#7a5da8', label: 'Фиолетовый' },
  { value: '#c46f9a', label: 'Розовый' },
  { value: '#6b5145', label: 'Коричневый' },
  { value: '#4b5258', label: 'Графит' },
];

async function loadModel(entry: ModelEntry): Promise<LoadedModel> {
  if (entry.source === 'player') {
    await preloadPlayerAssets();
    const state = useGame.getState();
    const rig = await createPlayerRig(state.gender, {
      style: state.boyHair,
      variant: state.boyHeadVariant,
      color: state.boyHairColor,
      face: state.faceStyle,
      skin: state.skinTone,
      shoe: state.shoeStyle,
    });
    rig.setPattern(state.shirtPattern);
    animatePlayerRig(rig, {
      phase: 0, moving: false, running: false, speedRatio: 0, skidding: false,
      turnBank: 0, baseY: 0, holdingTool: null, fishingState: 'idle', action: null,
      talking: false, happyT: -1, emote: null, t: 0, blinkTex: 'open', mouthOpen: false,
    });
    return { object: rig.group, playerRig: rig, dispose: () => rig.dispose() };
  }

  if (entry.source === 'str') {
    await loadStrAssets();
    const meta = strModel(entry.name);
    if (meta?.joints) {
      const rig = buildStrRig(entry.name, { scale: STR_SCALE });
      if (rig) return { object: rig.group, dispose: () => rig.dispose() };
    }
    const object = buildStrObject(entry.name, { scale: STR_SCALE });
    if (object) return { object, dispose: () => disposeStrObject(object) };
  }

  if (entry.source === 'map') {
    await loadMapAssets();
    const object = buildMapObject(entry.name);
    if (object) return { object };
  }

  if (entry.source === 'env') {
    await loadFgAssets();
    const scale = entry.name.startsWith('fg_tree') ? FG_TREE_SCALE : FG_SCALE;
    const rig = buildFgObject(entry.name, 0, true);
    if (rig) {
      rig.group.scale.setScalar(scale);
      return { object: rig.group, dispose: () => rig.dispose() };
    }
  }

  if (entry.source === 'item') {
    await loadFgAssets();
    const rig = buildFgItem(entry.name, true);
    if (rig) {
      rig.group.scale.setScalar(FG_ITEM_SCALE);
      return { object: rig.group, dispose: () => rig.dispose() };
    }
  }

  throw new Error(`Не удалось собрать модель ${entry.name}`);
}

function CollisionDebug({ data }: { data: StrCollisionData }) {
  const collisionGroup = useMemo(() => buildStrCollisionObject(data), [data]);

  useEffect(() => () => {
    (collisionGroup?.userData.dispose as (() => void) | undefined)?.();
  }, [collisionGroup]);

  return collisionGroup ? <primitive object={collisionGroup} /> : null;
}

function ViewerModel({
  loaded,
  resetToken,
  showCollisions,
  collisionData,
}: {
  loaded: LoadedModel;
  resetToken: number;
  showCollisions: boolean;
  collisionData: StrCollisionData | null;
}) {
  const { camera, gl, size } = useThree();
  const wrapper = useRef<THREE.Group>(null);
  const baseDistance = useRef(5);
  const viewDirection = useMemo(() => new THREE.Vector3(0.72, 0.38, 1).normalize(), []);
  const controls = useMemo(() => new OrbitControls(camera, gl.domElement), [camera, gl]);

  const bounds = useMemo(() => {
    const box = new THREE.Box3().setFromObject(loaded.object);
    if (box.isEmpty()) throw new Error('У модели нет видимой геометрии');
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const center = box.getCenter(new THREE.Vector3());
    const modelSize = box.getSize(new THREE.Vector3());
    return { sphere, center, modelSize };
  }, [loaded.object]);

  useEffect(() => {
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.screenSpacePanning = true;
    controls.enableRotate = true;
    controls.enablePan = true;
    controls.enableZoom = true;
    // Blender viewport convention: MMB orbit, Shift+MMB pan, wheel zoom.
    // Left/right drag remain available as pan alternatives.
    controls.mouseButtons = {
      LEFT: null,
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: null,
    };
    const element = gl.domElement;
    element.style.touchAction = 'none';
    element.style.cursor = 'grab';
    element.tabIndex = 0;
    const preventContextMenu = (event: Event) => event.preventDefault();
    let ctrlDollyPointer: number | null = null;
    let ctrlDollyY = 0;
    const onPointerDownCapture = (event: PointerEvent) => {
      element.focus({ preventScroll: true });
      if (event.button !== 1 || !event.ctrlKey) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      ctrlDollyPointer = event.pointerId;
      ctrlDollyY = event.clientY;
      element.setPointerCapture(event.pointerId);
      element.style.cursor = 'ns-resize';
    };
    const onPointerMoveCapture = (event: PointerEvent) => {
      if (ctrlDollyPointer !== event.pointerId) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const delta = event.clientY - ctrlDollyY;
      ctrlDollyY = event.clientY;
      const factor = Math.exp(Math.abs(delta) * 0.01);
      if (delta < 0) controls.dollyIn(factor);
      else if (delta > 0) controls.dollyOut(factor);
    };
    const onPointerUpCapture = (event: PointerEvent) => {
      if (ctrlDollyPointer !== event.pointerId) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      ctrlDollyPointer = null;
      element.style.cursor = 'grab';
      if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const target = controls.target;
      const offset = new THREE.Vector3().subVectors(camera.position, target);
      const distance = offset.length();
      let direction: THREE.Vector3 | null = null;
      if (event.code === 'Numpad1') direction = new THREE.Vector3(0, 0, event.ctrlKey ? -1 : 1);
      else if (event.code === 'Numpad3') direction = new THREE.Vector3(event.ctrlKey ? -1 : 1, 0, 0);
      else if (event.code === 'Numpad7') direction = new THREE.Vector3(0, event.ctrlKey ? -1 : 1, 0);
      if (direction) {
        event.preventDefault();
        camera.position.copy(target).addScaledVector(direction, distance);
        camera.up.set(0, 1, 0);
        if (Math.abs(direction.y) > 0.5) camera.up.set(0, 0, direction.y > 0 ? -1 : 1);
        controls.update();
      } else if (event.code === 'Numpad2' || event.code === 'Numpad4' || event.code === 'Numpad6' || event.code === 'Numpad8') {
        event.preventDefault();
        const step = Math.PI / 12;
        if (event.code === 'Numpad4') controls.rotateLeft(step);
        else if (event.code === 'Numpad6') controls.rotateLeft(-step);
        else if (event.code === 'Numpad2') controls.rotateUp(step);
        else controls.rotateUp(-step);
      } else if (event.code === 'Home') {
        event.preventDefault();
        camera.up.set(0, 1, 0);
        controls.reset();
      }
    };
    element.addEventListener('contextmenu', preventContextMenu);
    element.addEventListener('pointerdown', onPointerDownCapture, true);
    element.addEventListener('pointermove', onPointerMoveCapture, true);
    element.addEventListener('pointerup', onPointerUpCapture, true);
    element.addEventListener('pointercancel', onPointerUpCapture, true);
    element.addEventListener('keydown', onKeyDown);
    return () => {
      element.removeEventListener('contextmenu', preventContextMenu);
      element.removeEventListener('pointerdown', onPointerDownCapture, true);
      element.removeEventListener('pointermove', onPointerMoveCapture, true);
      element.removeEventListener('pointerup', onPointerUpCapture, true);
      element.removeEventListener('pointercancel', onPointerUpCapture, true);
      element.removeEventListener('keydown', onKeyDown);
      controls.dispose();
    };
  }, [controls, gl]);

  useLayoutEffect(() => {
    if (wrapper.current) wrapper.current.position.copy(bounds.center).multiplyScalar(-1);
    const perspective = camera as THREE.PerspectiveCamera;
    const fov = THREE.MathUtils.degToRad(perspective.fov);
    const aspect = Math.max(0.35, size.width / Math.max(1, size.height));
    const fitHeight = bounds.sphere.radius / Math.sin(fov / 2);
    const fitWidth = bounds.sphere.radius / Math.sin(Math.atan(Math.tan(fov / 2) * aspect));
    baseDistance.current = Math.max(fitHeight, fitWidth) * 1.12;
    perspective.near = Math.max(0.001, baseDistance.current / 1000);
    perspective.far = baseDistance.current * 30;
    perspective.position.copy(viewDirection).multiplyScalar(baseDistance.current);
    perspective.updateProjectionMatrix();
    controls.target.set(0, 0, 0);
    controls.minDistance = baseDistance.current * 0.08;
    controls.maxDistance = baseDistance.current * 20;
    controls.update();
    controls.saveState();
  }, [bounds, camera, controls, size.width, size.height, viewDirection]);

  useLayoutEffect(() => {
    camera.up.set(0, 1, 0);
    controls.reset();
  }, [resetToken, loaded.object, controls, camera]);

  useFrame(({ clock }) => {
    controls.update();
    if (loaded.playerRig) {
      const t = clock.elapsedTime;
      animatePlayerRig(loaded.playerRig, {
        phase: 0, moving: false, running: false, speedRatio: 0, skidding: false,
        turnBank: 0, baseY: 0, holdingTool: null, fishingState: 'idle', action: null,
        talking: false, happyT: -1, emote: null, t,
        blinkTex: t % 4.2 > 4.02 ? 'closed' : 'open', mouthOpen: false,
      });
    }
  }, -1);

  return (
    <>
      <color attach="background" args={['#14232c']} />
      <fog attach="fog" args={['#14232c', baseDistance.current * 4, baseDistance.current * 9]} />
      <hemisphereLight args={['#eef8ff', '#465b52', 2.0]} />
      <directionalLight position={[4, 7, 5]} intensity={2.4} color="#fff2d8" />
      <directionalLight position={[-5, 2, -4]} intensity={1.0} color="#b9ddff" />

      <group ref={wrapper}>
        <primitive object={loaded.object} />
        {showCollisions && collisionData && <CollisionDebug data={collisionData} />}
      </group>

      <mesh position={[0, -bounds.modelSize.y / 2 - bounds.sphere.radius * 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[bounds.sphere.radius * 2.4, 64]} />
        <meshStandardMaterial color="#20343c" roughness={1} metalness={0} />
      </mesh>
    </>
  );
}

function CubeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3 3.5 7.5v9L12 21l8.5-4.5v-9L12 3Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="m3.5 7.5 8.5 4.6 8.5-4.6M12 12.1V21" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export default function ModelViewer({
  onEnterCity,
  onExitCity,
  onEnterTestMap,
  onExitTestMap,
  cityMode,
  testMapMode,
}: {
  onEnterCity: () => void;
  onExitCity: () => void;
  onEnterTestMap: () => void;
  onExitTestMap: () => void;
  cityMode: boolean;
  testMapMode: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [mapEditorOpen, setMapEditorOpen] = useState(false);
  const [category, setCategory] = useState<'all' | ModelCategory>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('player:current');
  const [loaded, setLoaded] = useState<LoadedModel | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState(0);
  const [reloadToken, setReloadToken] = useState(0);
  const [roofColor, setRoofColor] = useState(DEFAULT_PLAYER_HOUSE_ROOF);
  const [interiorLight, setInteriorLight] = useState(true);
  const [showCollisions, setShowCollisions] = useState(false);
  const [collisionData, setCollisionData] = useState<StrCollisionData | null>(null);
  const [collisionState, setCollisionState] = useState<'idle' | 'loading' | 'ready' | 'missing' | 'error'>('idle');

  const selected = MODEL_CATALOG.find((m) => m.id === selectedId) ?? MODEL_CATALOG[0];
  const isPlayerHouse = selected.name.startsWith('obj_myhome');
  const hasCollisionData = collisionData?.name === selected.name;
  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('ru');
    return MODEL_CATALOG.filter((model) => {
      if (category !== 'all' && model.category !== category) return false;
      if (!q) return true;
      return model.name.toLocaleLowerCase('ru').includes(q)
        || model.label.toLocaleLowerCase('ru').includes(q);
    });
  }, [category, query]);

  useEffect(() => {
    if (!open) return;
    const wasPaused = useGame.getState().paused;
    useGame.setState({ paused: true });
    input.clearPressed();
    const onKey = (event: KeyboardEvent) => {
      if (event.code === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      useGame.setState({ paused: wasPaused });
      input.clearPressed();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let current: LoadedModel | null = null;
    setLoaded(null);
    setLoadedId(null);
    setLoading(true);
    setError(null);
    loadModel(selected).then((result) => {
      if (cancelled) { result.dispose?.(); return; }
      current = result;
      setLoaded(result);
      setLoadedId(selected.id);
      setLoading(false);
    }).catch((reason: unknown) => {
      if (cancelled) return;
      setError(reason instanceof Error ? reason.message : String(reason));
      setLoading(false);
    });
    return () => {
      cancelled = true;
      current?.dispose?.();
    };
  }, [open, selected, reloadToken]);

  useEffect(() => {
    if (loaded && isPlayerHouse) {
      applyStrHouseAppearance(loaded.object, { roofColor, interiorLight });
    }
  }, [loaded, isPlayerHouse, roofColor, interiorLight]);

  useEffect(() => {
    if (!open || selected.source !== 'str') {
      setCollisionData(null);
      setCollisionState('idle');
      return;
    }
    let cancelled = false;
    setCollisionData(null);
    setCollisionState('loading');
    loadStrCollision(selected.name).then((data) => {
      if (cancelled) return;
      setCollisionData(data);
      setCollisionState(data ? 'ready' : 'missing');
    }).catch(() => {
      if (cancelled) return;
      setCollisionData(null);
      setCollisionState('error');
    });
    return () => { cancelled = true; };
  }, [open, selected.name, selected.source]);

  useEffect(() => {
    if (!open || !window.location.hash.includes('debug')) return;
    (window as unknown as { __acModelViewer?: unknown }).__acModelViewer = {
      get object() { return loaded?.object; },
      get selectedId() { return selected.id; },
      get roofColor() { return roofColor; },
      get interiorLight() { return interiorLight; },
      get collisionsVisible() { return showCollisions && hasCollisionData; },
      get collisionState() { return collisionState; },
      get collisionSource() { return hasCollisionData ? collisionData.source : null; },
      get collisionEntry() { return hasCollisionData ? collisionData.entry : null; },
      get collisionUnitCount() { return hasCollisionData ? collisionData.unitCount : 0; },
      get collisionTriangleCount() { return hasCollisionData ? collisionData.triangleCount : 0; },
      get collisionAttrCounts() { return hasCollisionData ? collisionData.attrCounts : null; },
      get collisionBounds() { return hasCollisionData ? collisionData.bounds : null; },
    };
    return () => { delete (window as unknown as { __acModelViewer?: unknown }).__acModelViewer; };
  }, [open, loaded, selected.id, roofColor, interiorLight, showCollisions, hasCollisionData, collisionData, collisionState]);

  const chooseCategory = (next: 'all' | ModelCategory) => {
    setCategory(next);
    const first = MODEL_CATALOG.find((model) => next === 'all' || model.category === next);
    if (first) setSelectedId(first.id);
  };

  return (
    <>
      {mapEditorOpen && <MapEditor onClose={() => setMapEditorOpen(false)} />}
      {!open && (
        <div className="fixed right-4 top-4 z-50 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex items-center gap-2 rounded-2xl border border-white/25 bg-[#17252b]/80 px-4 py-3 text-[13px] font-black text-white shadow-xl backdrop-blur-sm transition hover:bg-[#223943] active:scale-[0.98]"
            aria-label="Открыть просмотр 3D-моделей"
          >
            <CubeIcon />
            3D-модели
          </button>
          <button
            type="button"
            onClick={cityMode ? onExitCity : onEnterCity}
            className="rounded-2xl border border-emerald-200/30 bg-[#1e493f]/90 px-4 py-3 text-left text-[13px] font-black text-emerald-50 shadow-xl backdrop-blur-sm transition hover:bg-[#286352] active:scale-[0.98]"
          >
            {cityMode ? 'Вернуться к барабану' : 'Прогулка по городу'}
          </button>
          <button
            type="button"
            onClick={testMapMode ? onExitTestMap : onEnterTestMap}
            className="rounded-2xl border border-sky-200/30 bg-[#214b68]/90 px-4 py-3 text-left text-[13px] font-black text-sky-50 shadow-xl backdrop-blur-sm transition hover:bg-[#2b6287] active:scale-[0.98]"
          >
            {testMapMode ? 'Вернуться к барабану' : 'Тестовая карта'}
          </button>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-40 flex flex-col bg-[#101c23]/95 text-white shadow-2xl backdrop-blur-md sm:flex-row">
          <aside className="flex h-[42vh] w-full shrink-0 flex-col border-b border-white/10 bg-[#14232b] sm:h-full sm:w-[330px] sm:border-b-0 sm:border-r">
            <div className="border-b border-white/10 p-4">
              <div className="text-[15px] font-black tracking-wide text-[#d9f3ff]">3D-модели проекта</div>
              <div className="mt-1 text-[11px] font-bold text-white/45">{MODEL_CATALOG.length} моделей · оригинальные ассеты</div>
              <button type="button" onClick={() => setMapEditorOpen(true)} className="mt-3 w-full rounded-xl border border-emerald-200/20 bg-emerald-400/10 px-3 py-2.5 text-left text-[11px] font-black text-emerald-100 transition hover:bg-emerald-400/20">Открыть редактор барабана ландшафта</button>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Поиск по названию..."
                className="mt-3 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-[13px] font-bold text-white outline-none placeholder:text-white/30 focus:border-[#83c9df]/60"
              />
              <div className="mt-3 flex flex-wrap gap-1.5">
                {MODEL_COUNTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => chooseCategory(item.id)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[10px] font-black transition ${
                      category === item.id
                        ? 'border-[#83c9df]/40 bg-[#83c9df]/15 text-[#d9f3ff]'
                        : 'border-white/10 bg-white/5 text-white/50 hover:text-white'
                    }`}
                  >
                    {item.label} <span className="ml-1 opacity-45">{item.count}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {filtered.map((model) => (
                <button
                  key={model.id}
                  type="button"
                  onClick={() => setSelectedId(model.id)}
                  className={`mb-1 w-full rounded-xl border px-3 py-2.5 text-left transition ${
                    model.id === selected.id
                      ? 'border-[#83c9df]/45 bg-[#83c9df]/12'
                      : 'border-transparent hover:border-white/10 hover:bg-white/5'
                  }`}
                >
                  <div className="truncate text-[12px] font-extrabold text-white/90">{model.label}</div>
                  {model.label !== model.name && (
                    <div className="mt-0.5 truncate font-mono text-[10px] font-bold text-white/40">{model.name}</div>
                  )}
                  {model.source !== 'player' && (
                    <div className="mt-1 text-[9px] font-bold uppercase tracking-wide text-white/25">
                      {model.meshes} мешей{model.joints ? ` · ${model.joints} суставов` : ''}
                    </div>
                  )}
                </button>
              ))}
              {filtered.length === 0 && (
                <div className="p-6 text-center text-[12px] font-bold text-white/40">Ничего не найдено</div>
              )}
            </div>
          </aside>

          <main
            className="relative min-h-0 min-w-0 flex-1"
            data-model-id={selected.id}
            data-loaded-model={loadedId ?? ''}
            data-loading={loading ? 'true' : 'false'}
            data-roof-color={isPlayerHouse ? roofColor : undefined}
            data-interior-light={isPlayerHouse ? String(interiorLight) : undefined}
            data-collisions={String(showCollisions)}
          >
            <div className="absolute left-4 right-4 top-4 z-10 flex items-start justify-between gap-3">
              <div className="min-w-0 rounded-2xl border border-white/10 bg-[#101c23]/75 px-4 py-3 backdrop-blur-sm">
                <div className="truncate text-[14px] font-black text-[#d9f3ff]">{selected.label}</div>
                <div className="mt-0.5 truncate font-mono text-[10px] font-bold text-white/45">{selected.name}</div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="shrink-0 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-[12px] font-black text-white/80 transition hover:bg-white/10 hover:text-white"
              >
                Закрыть
              </button>
            </div>

            <div className="absolute inset-0">
              {loaded && !loading && !error && (
                <Canvas
                  dpr={[1, 1.75]}
                  camera={{ fov: 35, near: 0.01, far: 1000, position: [3, 2, 4] }}
                  gl={{ antialias: true, toneMapping: THREE.NoToneMapping, powerPreference: 'high-performance' }}
                >
                  <ViewerModel
                    loaded={loaded}
                    resetToken={resetToken}
                    showCollisions={showCollisions && hasCollisionData}
                    collisionData={hasCollisionData ? collisionData : null}
                  />
                </Canvas>
              )}
            </div>

            {loading && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="rounded-2xl border border-white/10 bg-black/25 px-5 py-4 text-[13px] font-black text-white/70">Загрузка модели…</div>
              </div>
            )}
            {error && (
              <div className="absolute inset-0 flex items-center justify-center p-6">
                <div className="max-w-md rounded-2xl border border-red-300/20 bg-red-950/40 p-5 text-center">
                  <div className="text-[13px] font-black text-red-100">Ошибка загрузки</div>
                  <div className="mt-2 break-words text-[11px] font-bold text-red-100/60">{error}</div>
                  <button
                    type="button"
                    onClick={() => setReloadToken((value) => value + 1)}
                    className="mt-4 rounded-xl bg-white/10 px-4 py-2 text-[12px] font-black text-white hover:bg-white/15"
                  >
                    Повторить
                  </button>
                </div>
              </div>
            )}

            {isPlayerHouse && (
              <div className="absolute bottom-20 left-4 z-10 rounded-2xl border border-white/10 bg-[#101c23]/85 p-3 backdrop-blur-sm">
                <div className="text-[10px] font-black uppercase tracking-wide text-white/45">Цвет крыши</div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {PLAYER_HOUSE_ROOF_COLORS.map((color) => (
                    <button
                      key={color.value}
                      type="button"
                      title={color.label}
                      aria-label={`Цвет крыши: ${color.label}`}
                      onClick={() => setRoofColor(color.value)}
                      className={`h-6 w-6 rounded-full border-2 transition ${
                        roofColor === color.value ? 'border-white scale-110' : 'border-white/15 hover:border-white/50'
                      }`}
                      style={{ backgroundColor: color.value }}
                    />
                  ))}
                  <label className="ml-1 flex h-7 cursor-pointer items-center rounded-lg border border-white/15 bg-white/5 px-2 text-[10px] font-black text-white/65 hover:text-white">
                    Свой
                    <input
                      type="color"
                      value={roofColor}
                      onChange={(event) => setRoofColor(event.target.value)}
                      className="ml-2 h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
                      aria-label="Выбрать свой цвет крыши"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => setInteriorLight((value) => !value)}
                  className={`mt-3 rounded-lg border px-2.5 py-1.5 text-[10px] font-black transition ${
                    interiorLight
                      ? 'border-yellow-200/30 bg-yellow-200/10 text-yellow-100'
                      : 'border-white/10 bg-white/5 text-white/45 hover:text-white'
                  }`}
                >
                  Свет в доме: {interiorLight ? 'включён' : 'выключен'}
                </button>
              </div>
            )}

            <div className="absolute bottom-4 left-4 right-4 z-10 flex flex-wrap items-center gap-2">
              <label className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-[11px] font-black transition ${
                hasCollisionData
                  ? 'cursor-pointer border-white/10 bg-black/25 text-white/65 hover:text-white'
                  : 'cursor-not-allowed border-white/5 bg-black/15 text-white/25'
              }`} title={hasCollisionData ? 'Настоящие треугольники из strCol.arc' : 'Для этой модели нет записи в strCol.arc'}>
                <input
                  type="checkbox"
                  checked={showCollisions && hasCollisionData}
                  disabled={!hasCollisionData}
                  onChange={(event) => setShowCollisions(event.target.checked)}
                  className="h-4 w-4 cursor-pointer accent-[#63e6ff] disabled:cursor-not-allowed"
                />
                Показывать коллизии
                <span className="font-mono text-[9px] opacity-50">strCol.arc</span>
              </label>
              {selected.source === 'str' && !hasCollisionData && collisionState !== 'loading' && (
                <span className="rounded-xl border border-white/5 bg-black/15 px-3 py-2.5 text-[10px] font-bold text-white/30">
                  {collisionState === 'error' ? 'Не удалось прочитать strCol.arc' : 'Нет коллизий для этой модели'}
                </span>
              )}
              <span className="rounded-xl border border-white/10 bg-black/25 px-3.5 py-2.5 text-[10px] font-bold text-white/45">MMB: вращение · Shift+MMB: панорама · Ctrl+MMB: зум · колесо: зум · Num 1/3/7: виды</span>
              <button
                type="button"
                onClick={() => setResetToken((value) => value + 1)}
                className="rounded-xl border border-white/10 bg-black/25 px-3.5 py-2.5 text-[11px] font-black text-white/65 transition hover:text-white"
              >
                Сбросить вид
              </button>
            </div>
          </main>
        </div>
      )}
    </>
  );
}
