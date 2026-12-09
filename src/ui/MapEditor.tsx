import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as THREE from 'three';
import { MAP } from '../assets/map/mapmeta';
import {
  buildMapObject, createGrassMaskAtlas, disposeStretchedGeometries, loadMapAssets,
  stretchAroundAxisX, tileStretchFactor,
} from '../three/mapModels';
import { requestMapThumbnail, retainMapThumbnails } from '../three/mapThumbnails';

interface PlacedTile { id: string }
interface EditorSnapshot {
  placements: Record<string, PlacedTile>;
  sectors: number;
  levels: number;
}
interface EditorHistory {
  past: EditorSnapshot[];
  present: EditorSnapshot;
  status: string;
}
const TERRAIN = MAP.models.filter((model) => model.name.startsWith('grd_'));
const SCALE = 0.025;
const CELL_LENGTH = 512 * SCALE;
const INITIAL_SECTORS = 7;
const MAX_HISTORY = 100;

function pushSnapshot(state: EditorHistory, present: EditorSnapshot, status: string): EditorHistory {
  return { past: [...state.past.slice(-(MAX_HISTORY - 1)), state.present], present, status };
}

/** Разбирает JSON в формате «Экспорт JSON». Неизвестные тайлы и клетки вне сетки пропускаются. */
function parseLayout(data: unknown): { snapshot: EditorSnapshot; skipped: number } {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('файл должен содержать объект JSON');
  const layout = data as { version?: unknown; sectors?: unknown; levels?: unknown; placements?: unknown };
  if (layout.version !== 1) throw new Error('неподдерживаемая версия формата');
  const { sectors, levels, placements: source } = layout;
  if (typeof sectors !== 'number' || !Number.isInteger(sectors) || sectors < 4 || sectors > 32) throw new Error('некорректное число тайлов по окружности');
  if (typeof levels !== 'number' || !Number.isInteger(levels) || levels < 1 || levels > 16) throw new Error('некорректное число тайлов в ряд');
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new Error('отсутствует список placements');
  const validIds = new Set(TERRAIN.map((model) => model.id));
  const placements: Record<string, PlacedTile> = {};
  let skipped = 0;
  for (const [key, value] of Object.entries(source as Record<string, unknown>)) {
    const match = /^(\d+):(\d+)$/.exec(key);
    const id = value && typeof value === 'object' ? (value as { id?: unknown }).id : undefined;
    if (!match || typeof id !== 'string' || !validIds.has(id)) { skipped++; continue; }
    const sector = Number(match[1]), level = Number(match[2]);
    if (sector >= sectors || level >= levels) { skipped++; continue; }
    placements[`${sector}:${level}`] = { id };
  }
  return { snapshot: { placements, sectors, levels }, skipped };
}
const labels = (id: string) => MAP.models.find((model) => model.id === id)?.name ?? id;

/**
 * Миниатюра тайла: настоящий WebGL-рендер тех же мешей и материалов, что и в 3D-виде
 * (src/three/mapThumbnails.ts). Рисуется один раз, когда карточка попадает в область
 * прокрутки палитры.
 */
function ModelThumbnail({ id, ready }: { id: string; ready: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setVisible(true); observer.disconnect(); } }, { rootMargin: '100px' });
    observer.observe(canvas); return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !ready || !visible) return;
    return requestMapThumbnail(id, canvas);
  }, [id, ready, visible]);
  return <canvas ref={ref} className="block h-[76px] w-full rounded-lg border border-white/10 bg-[#1a3038]" aria-label={`Вид сверху: ${labels(id)}`} />;
}

type Cell = { key: string; sector: number; level: number; angle: number; span: number; x: number; tile: PlacedTile | null };
function findCellKey(object: THREE.Object3D | null): string | undefined {
  let current = object;
  while (current) {
    const key = current.userData.cellKey;
    if (typeof key === 'string') return key;
    current = current.parent;
  }
  return undefined;
}
function TerrainPiece({ cell, sectors, levels, grassMaskAtlas }: { cell: Cell; sectors: number; levels: number; grassMaskAtlas: THREE.Texture | null }) {
  const tileId = cell.tile?.id ?? null;
  const object = useMemo(() => {
    if (!tileId) return null;
    const projection = grassMaskAtlas ? { atlas: grassMaskAtlas, cell: [cell.level, cell.sector] as [number, number], grid: [levels, sectors] as [number, number] } : undefined;
    const group = buildMapObject(tileId, true, projection); if (!group) return null;
    group.userData.cellKey = cell.key;
    // Исходные тайлы созданы под сектор 50°. Растягиваем каждый вдоль окружности
    // до шага сетки (360°/N), чтобы соседние тайлы смыкались без щелей.
    stretchAroundAxisX(group, tileStretchFactor(sectors));
    // Preserve authored model dimensions; only apply the shared scene unit conversion.
    group.scale.setScalar(SCALE);
    group.position.set(cell.x, 0, 0);
    group.rotation.x = cell.angle;
    // Тайл неподвижен внутри барабана: локальную матрицу считаем один раз.
    group.updateMatrixWorld(true);
    group.traverse((object) => { object.matrixAutoUpdate = false; });
    return group;
  }, [cell.key, cell.x, cell.angle, cell.level, cell.sector, tileId, sectors, levels, grassMaskAtlas]);
  useEffect(() => () => { if (object) disposeStretchedGeometries(object); }, [object]);
  return object ? <primitive object={object} /> : null;
}

function checkerPanel(cell: Cell, radius: number) {
  const geometry = new THREE.BufferGeometry();
  const angleStart = cell.angle, angleSpan = cell.span;
  const x0 = cell.x, x1 = x0 + CELL_LENGTH, steps = Math.max(3, Math.ceil(angleSpan / 0.05));
  const positions: number[] = [], indices: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = angleStart + angleSpan * i / steps, y = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
    positions.push(x0, y, z, x1, y, z);
    if (i < steps) { const a = i * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}
function EditorScene({ placements, selected, sectors, levels, radius, spinTarget, cameraDistance, onPlace, onRemove }: {
  placements: Record<string, PlacedTile>; selected: string; sectors: number; levels: number; radius: number;
  spinTarget: RefObject<number>; cameraDistance: number; onPlace: (key: string, id: string) => void; onRemove: (key: string) => void;
}) {
  const barrel = useRef<THREE.Group>(null), tilesGroup = useRef<THREE.Group>(null), checkerGroup = useRef<THREE.Group>(null), coreMesh = useRef<THREE.Mesh>(null);
  const targetMeshes = useRef<(THREE.Mesh | null)[]>([]);
  const axisLimits = useRef<[number, number]>([-100, 100]);
  const currentDistance = useRef(cameraDistance);
  const { camera, gl } = useThree();
  const controls = useMemo(() => new OrbitControls(camera, gl.domElement), [camera, gl]);
  useEffect(() => {
    controls.target.set(0, 0, 0); controls.enableRotate = true; controls.enableDamping = true;
    controls.dampingFactor = 0.08; controls.enablePan = false; controls.enableZoom = false;
    controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    controls.mouseButtons.RIGHT = null;
    controls.update();
    return () => controls.dispose();
  }, [controls]);
  const cells = useMemo<Cell[]>(() => {
    const list: Cell[] = [], span = Math.PI * 2 / sectors;
    for (let level = 0; level < levels; level++) for (let sector = 0; sector < sectors; sector++) {
      list.push({
        key: `${sector}:${level}`, sector, level, angle: sector * span, span,
        x: -levels * CELL_LENGTH / 2 + level * CELL_LENGTH,
        tile: placements[`${sector}:${level}`] ?? null,
      });
    }
    return list;
  }, [placements, sectors, levels]);
  const grassMaskAtlas = useMemo(() => createGrassMaskAtlas(sectors, levels, (sector, level) => placements[`${sector}:${level}`]?.id ?? selected), [placements, selected, sectors, levels]);
  useEffect(() => () => { grassMaskAtlas?.dispose(); }, [grassMaskAtlas]);
  const axisMin = -levels * CELL_LENGTH / 2, axisMax = levels * CELL_LENGTH / 2;
  axisLimits.current = [axisMin, axisMax];
  const coreRadius = radius * 0.504, length = levels * CELL_LENGTH, cylinderSegments = Math.max(64, sectors * 8);
  const targets = useMemo(() => cells.map((cell) => {
    const middle = cell.angle + cell.span / 2;
    return { key: cell.key, span: cell.span, position: [cell.x + CELL_LENGTH / 2, Math.cos(middle) * (radius + 0.025), Math.sin(middle) * (radius + 0.025)] as [number, number, number], rotation: middle - Math.PI / 2 };
  }), [cells, radius, sectors]);
  useEffect(() => {
    const canvas = gl.domElement, raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
    const previousTouchAction = canvas.style.touchAction;
    canvas.style.touchAction = 'none';
    let dragPointer: number | null = null, lastX = 0, priorEnabled = true, priorRotate = true;
    let tapStart: { id: number; x: number; y: number; button: number } | null = null;
    const setRayFromClient = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      pointer.set((clientX - rect.left) / rect.width * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      barrel.current?.updateMatrixWorld(true);
      raycaster.setFromCamera(pointer, camera);
    };
    const pickTargetKey = (clientX: number, clientY: number) => {
      setRayFromClient(clientX, clientY);
      const hit = raycaster.intersectObjects(targetMeshes.current.filter((mesh): mesh is THREE.Mesh => mesh !== null), false)[0];
      return hit?.object.userData.cellKey as string | undefined;
    };
    const pickTileKey = (clientX: number, clientY: number) => {
      setRayFromClient(clientX, clientY);
      const objects: THREE.Object3D[] = [];
      if (tilesGroup.current) objects.push(tilesGroup.current);
      if (checkerGroup.current) objects.push(checkerGroup.current);
      if (coreMesh.current) objects.push(coreMesh.current);
      const hit = raycaster.intersectObjects(objects, true)[0];
      return hit ? findCellKey(hit.object) : undefined;
    };
    const down = (event: PointerEvent) => {
      if (dragPointer !== null) return;
      if (event.button === 2 && event.shiftKey) {
        tapStart = null;
        event.preventDefault(); event.stopImmediatePropagation(); dragPointer = event.pointerId; lastX = event.clientX;
        priorEnabled = controls.enabled; priorRotate = controls.enableRotate; controls.enabled = false; controls.enableRotate = false;
        canvas.setPointerCapture(event.pointerId);
        return;
      }
      if (event.button === 0 || event.button === 2 || event.pointerType === 'touch') {
        tapStart = { id: event.pointerId, x: event.clientX, y: event.clientY, button: event.button };
      }
    };
    const move = (event: PointerEvent) => {
      if (tapStart?.id === event.pointerId && Math.hypot(event.clientX - tapStart.x, event.clientY - tapStart.y) > 12) tapStart = null;
      if (dragPointer !== event.pointerId) return;
      event.preventDefault(); event.stopImmediatePropagation();
      const dx = event.clientX - lastX; lastX = event.clientX;
      const perspective = camera as THREE.PerspectiveCamera;
      const perPixel = 2 * currentDistance.current * Math.tan(THREE.MathUtils.degToRad(perspective.fov / 2)) / Math.max(canvas.clientHeight, 1);
      const next = THREE.MathUtils.clamp(controls.target.x - dx * perPixel, axisLimits.current[0], axisLimits.current[1]);
      const shift = next - controls.target.x; controls.target.x = next; camera.position.x += shift; controls.update();
    };
    const up = (event: PointerEvent) => {
      if (dragPointer === event.pointerId) {
        event.preventDefault(); event.stopImmediatePropagation();
        if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
        dragPointer = null; controls.enabled = priorEnabled; controls.enableRotate = priorRotate;
        return;
      }
      if (!tapStart || tapStart.id !== event.pointerId) return;
      const tap = tapStart; tapStart = null;
      if (event.type === 'pointercancel' || Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 12) return;
      if (event.pointerType !== 'touch' && tap.button === 2) {
        const key = pickTileKey(event.clientX, event.clientY);
        if (key) { event.preventDefault(); onRemove(key); }
        return;
      }
      if (event.pointerType !== 'touch' && tap.button !== 0) return;
      const key = pickTargetKey(event.clientX, event.clientY);
      if (key) { event.preventDefault(); onPlace(key, selected); }
    };
    const allowDrop = (event: DragEvent) => { event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'; };
    const drop = (event: DragEvent) => {
      event.preventDefault(); const id = event.dataTransfer?.getData('application/x-landscape-tile') || event.dataTransfer?.getData('text/plain') || selected;
      const key = pickTargetKey(event.clientX, event.clientY); if (key) onPlace(key, id);
    };
    const context = (event: MouseEvent) => { event.preventDefault(); };
    canvas.addEventListener('pointerdown', down, true); canvas.addEventListener('pointermove', move, true);
    canvas.addEventListener('pointerup', up, true); canvas.addEventListener('pointercancel', up, true);
    canvas.addEventListener('contextmenu', context); canvas.addEventListener('dragover', allowDrop); canvas.addEventListener('drop', drop);
    return () => {
      canvas.style.touchAction = previousTouchAction;
      if (dragPointer !== null) { controls.enabled = priorEnabled; controls.enableRotate = priorRotate; }
      canvas.removeEventListener('pointerdown', down, true); canvas.removeEventListener('pointermove', move, true);
      canvas.removeEventListener('pointerup', up, true); canvas.removeEventListener('pointercancel', up, true);
      canvas.removeEventListener('contextmenu', context); canvas.removeEventListener('dragover', allowDrop); canvas.removeEventListener('drop', drop);
    };
  }, [gl, camera, controls, onPlace, onRemove, selected]);
  useFrame((_, delta) => {
    if (barrel.current) barrel.current.rotation.x += (spinTarget.current - barrel.current.rotation.x) * (1 - Math.exp(-delta * 6));
    controls.update(); currentDistance.current += (cameraDistance - currentDistance.current) * (1 - Math.exp(-delta * 8));
    const offset = camera.position.clone().sub(controls.target);
    if (offset.lengthSq()) camera.position.copy(controls.target).add(offset.normalize().multiplyScalar(currentDistance.current));
    controls.update();
  });
  const ownedChecker = useMemo(() => cells.map((cell) => checkerPanel(cell, coreRadius + 0.025)), [cells, coreRadius, sectors]);
  useEffect(() => () => ownedChecker.forEach((geometry) => geometry.dispose()), [ownedChecker]);
  return <>
    <color attach="background" args={['#b8dce8']} /><ambientLight intensity={1.5} /><directionalLight position={[8, 10, 8]} intensity={2.2} />
    <gridHelper args={[radius * 3.2, 24, '#608090', '#a2bdc7']} position={[0, -radius - 1, 0]} />
    <group ref={barrel}>
      <mesh ref={coreMesh} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[coreRadius, coreRadius, length, cylinderSegments, 1, false]} /><meshBasicMaterial color="#263a44" side={THREE.DoubleSide} /></mesh>
      <group ref={checkerGroup}>
        {cells.map((cell, i) => <mesh key={`checker-${cell.key}`} geometry={ownedChecker[i]} userData={{ cellKey: cell.key }}><meshBasicMaterial color={(cell.sector + cell.level) % 2 ? '#14222a' : '#f2f6f9'} side={THREE.DoubleSide} /></mesh>)}
      </group>
      <group ref={tilesGroup}>
        {cells.map((cell) => <TerrainPiece key={cell.key} cell={cell} sectors={sectors} levels={levels} grassMaskAtlas={grassMaskAtlas} />)}
      </group>
      {targets.map((target, index) => <mesh key={target.key} ref={(node) => { targetMeshes.current[index] = node; }} position={target.position} rotation={[target.rotation, 0, 0]} userData={{ cellKey: target.key }}>
        <planeGeometry args={[CELL_LENGTH, Math.max(0.1, radius * target.span)]} /><meshBasicMaterial color="#ffffff" side={THREE.DoubleSide} transparent opacity={0.035} depthWrite={false} />
      </mesh>)}
    </group>
  </>;
}

export function MapEditor({ onClose }: { onClose: () => void }) {
  const [ready, setReady] = useState(false), [selected, setSelected] = useState(TERRAIN[0]?.id ?? '');
  const [editor, setEditor] = useState<EditorHistory>({
    past: [],
    present: { placements: {}, sectors: INITIAL_SECTORS, levels: 7 },
    status: 'Перетащите миниатюру на клетку цилиндра.',
  });
  const [radius, setRadius] = useState(23.38), [cameraDistance, setCameraDistance] = useState(42);
  const spinTarget = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const { placements, sectors, levels } = editor.present;
  const canUndo = editor.past.length > 0;
  // Общий скрытый WebGL-контекст миниатюр живёт, пока открыт редактор.
  useEffect(() => retainMapThumbnails(), []);
  useEffect(() => {
    let cancelled = false;
    loadMapAssets()
      .then(() => { if (!cancelled) setReady(true); })
      .catch((error) => { if (!cancelled) setEditor((state) => ({ ...state, status: String(error) })); });
    return () => { cancelled = true; };
  }, []);
  const place = useCallback((key: string, id: string) => {
    if (!id) return;
    setEditor((state) => {
      const existing = state.present.placements[key];
      if (existing?.id === id) return state;
      return pushSnapshot(
        state,
        { ...state.present, placements: { ...state.present.placements, [key]: { id } } },
        existing ? 'Тайл заменён.' : 'Тайл поставлен в фиксированную клетку.',
      );
    });
  }, []);
  const remove = useCallback((key: string) => {
    setEditor((state) => {
      if (!state.present.placements[key]) return state;
      const next = { ...state.present.placements };
      delete next[key];
      return pushSnapshot(state, { ...state.present, placements: next }, 'Тайл удалён.');
    });
  }, []);
  const setGrid = useCallback((patch: { sectors?: number; levels?: number }) => {
    setEditor((state) => {
      const next = { ...state.present, ...patch };
      if (next.sectors === state.present.sectors && next.levels === state.present.levels) return state;
      return pushSnapshot(state, next, 'Размер барабана изменён.');
    });
  }, []);
  const undo = useCallback(() => {
    setEditor((state) => {
      if (state.past.length === 0) return state;
      return {
        past: state.past.slice(0, -1),
        present: state.past[state.past.length - 1],
        status: 'Действие отменено.',
      };
    });
  }, []);
  const importLayout = async (file: File) => {
    try {
      const { snapshot, skipped } = parseLayout(JSON.parse(await file.text()));
      const count = Object.keys(snapshot.placements).length;
      setEditor((state) => pushSnapshot(
        state,
        snapshot,
        `Карта импортирована: ${count} тайлов${skipped ? `, пропущено ${skipped}` : ''}.`,
      ));
    } catch (error) {
      const reason = error instanceof SyntaxError ? 'файл не является корректным JSON' : error instanceof Error ? error.message : String(error);
      setEditor((state) => ({ ...state, status: `Импорт не выполнен: ${reason}.` }));
    }
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.code === 'KeyZ') {
        event.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo]);
  const exportLayout = () => {
    const blob = new Blob([JSON.stringify({ version: 1, axis: 'X', anchor: 'model-origin', sectors, levels, placements }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = 'landscape-cylinder.json'; link.click(); URL.revokeObjectURL(url);
  };
  return <div className="fixed inset-0 z-[70] flex flex-col bg-[#101c23] text-white">
    <input
      ref={fileInput}
      type="file"
      accept="application/json,.json"
      className="hidden"
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void importLayout(file);
      }}
    />
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2 sm:flex-nowrap sm:gap-3 sm:px-6 sm:py-3">
      <div className="min-w-0"><div className="text-xs font-black text-[#d9f3ff] sm:text-sm">Редактор ландшафта · барабан</div><div className="mt-1 hidden text-[10px] font-bold text-white/45 sm:block">Ось X · ЛКМ вращает камеру · ПКМ удаляет тайл · Shift + ПКМ перемещает по оси</div></div>
      <div className="flex shrink-0 gap-1.5">
        <button
          type="button"
          onClick={undo}
          disabled={!canUndo}
          title="Отменить последнее действие (Ctrl+Z)"
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2 py-1.5 text-[10px] font-black text-white/90 transition hover:bg-white/[0.14] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white/[0.06] sm:rounded-xl sm:px-3 sm:py-2 sm:text-xs"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
            <path d="M9 14 4 9l5-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Отменить
        </button>
        <button type="button" onClick={() => fileInput.current?.click()} title="Загрузить карту из JSON-файла" className="cursor-pointer rounded-lg bg-[#2d4a78] px-2 py-1.5 text-[10px] font-black transition hover:bg-[#365a90] sm:rounded-xl sm:px-3 sm:py-2 sm:text-xs">Импорт JSON</button>
        <button type="button" onClick={exportLayout} className="cursor-pointer rounded-lg bg-[#286352] px-2 py-1.5 text-[10px] font-black transition hover:bg-[#317863] sm:rounded-xl sm:px-3 sm:py-2 sm:text-xs">Экспорт JSON</button>
        <button type="button" onClick={onClose} className="cursor-pointer rounded-lg border border-white/15 px-2 py-1.5 text-[10px] font-black transition hover:bg-white/[0.08] sm:rounded-xl sm:px-3 sm:py-2 sm:text-xs">Закрыть</button>
      </div>
    </header>
    <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
      <aside className="flex h-[40vh] max-h-[40vh] w-full shrink-0 flex-col overflow-hidden border-b border-white/10 bg-[#14232b] sm:h-auto sm:max-h-none sm:w-[310px] sm:border-b-0 sm:border-r">
        <div className="grid grid-cols-2 gap-2 p-3 text-[10px] font-bold text-white/65">
          <label>Тайлов по окружности <input type="number" min="4" max="32" value={sectors} onChange={(e) => setGrid({ sectors: Math.max(4, Math.min(32, +e.target.value || 4)) })} className="mt-1 w-full rounded bg-black/25 p-2 text-white" /></label>
          <label>Тайлов в ряд <input type="number" min="1" max="16" value={levels} onChange={(e) => setGrid({ levels: Math.max(1, Math.min(16, +e.target.value || 1)) })} className="mt-1 w-full rounded bg-black/25 p-2 text-white" /></label>
          <label>Радиус оболочки <input type="number" min="2" max="80" value={radius} onChange={(e) => setRadius(Math.max(2, +e.target.value || 2))} className="mt-1 w-full rounded bg-black/25 p-2 text-white" /></label>
        </div>
        <div className="px-3 py-1.5 text-[10px] font-bold text-white/50">Выберите тайл, затем нажмите клетку барабана. ПКМ по тайлу — удалить.</div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2"><div className="grid grid-cols-2 gap-2">{TERRAIN.map((model) => <button key={model.id} title={`${labels(model.id)} · ${model.id}`} draggable onDragStart={(event) => { setSelected(model.id); event.dataTransfer.setData('application/x-landscape-tile', model.id); event.dataTransfer.setData('text/plain', model.id); event.dataTransfer.effectAllowed = 'copy'; }} onClick={() => setSelected(model.id)} className={`group cursor-grab rounded-xl border p-1.5 text-left transition active:cursor-grabbing ${selected === model.id ? 'border-[#83c9df]/60 bg-[#83c9df]/10' : 'border-white/5 bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.06]'}`}><ModelThumbnail id={model.id} ready={ready} /><span className={`mt-1 block truncate px-0.5 text-[9px] font-bold ${selected === model.id ? 'text-white/90' : 'text-white/50'}`}>{labels(model.id)}</span></button>)}</div></div>
      </aside>
      <main className="relative min-h-0 min-w-0 flex-1" onWheel={(event) => {
        event.preventDefault();
        if (event.shiftKey) setCameraDistance((value) => Math.max(12, Math.min(120, value * Math.exp(event.deltaY * 0.001))));
        else { const factor = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 600 : 1; spinTarget.current += THREE.MathUtils.clamp(event.deltaY * factor, -120, 120) * 0.0015; }
      }}>
        {ready ? <Canvas camera={{ position: [24, 18, 30], fov: 42 }} gl={{ antialias: true }}><EditorScene placements={placements} selected={selected} sectors={sectors} levels={levels} radius={radius} spinTarget={spinTarget} cameraDistance={cameraDistance} onPlace={place} onRemove={remove} /></Canvas> : <div className="absolute inset-0 grid place-items-center text-sm font-bold text-white/60">Загружаются модели ландшафта…</div>}
        <div className="pointer-events-none absolute left-2 top-2 rounded-lg border border-white/10 bg-[#101c23]/85 px-2 py-1 text-[9px] font-bold leading-4 text-white/75 shadow-lg sm:left-3 sm:top-3 sm:rounded-xl sm:px-3 sm:py-2 sm:text-[11px] sm:leading-5"><span className="sm:hidden">Нажмите клетку для установки · проведите пальцем для вращения</span><span className="hidden sm:block"><div><span className="text-[#a8dfee]">Вращение камеры:</span> ЛКМ + перетаскивание</div><div><span className="text-[#a8dfee]">Удаление тайла:</span> ПКМ по тайлу</div><div><span className="text-[#a8dfee]">Перемещение:</span> Shift + ПКМ</div><div><span className="text-[#a8dfee]">Барабан:</span> колесо · <span className="text-[#a8dfee]">Зум:</span> Shift + колесо</div></span></div>
        <div className="absolute bottom-3 left-3 rounded-xl bg-[#101c23]/80 px-3 py-2 text-[10px] font-bold text-white/60">{editor.status} · размещено: {Object.keys(placements).length}</div>
      </main>
    </div>
  </div>;
}
