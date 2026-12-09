import * as THREE from 'three';
import { buildMapObject } from './mapModels';

/**
 * Миниатюры тайлов ландшафта для палитры редактора.
 *
 * Тайл рисуется настоящим WebGL теми же мешами и материалами, что и в 3D-виде
 * редактора (buildMapObject(id, true)): повторение текстур и режимы wrap из MDL0,
 * alpha-test, прозрачная вода, цвета вершин и скрытые слои травы совпадают один в один.
 * На всю палитру используется один скрытый WebGL-контекст; кадры готовятся по очереди
 * с бюджетом времени, чтобы прокрутка палитры не подтормаживала.
 */

/** Номинальная клетка тайла в единицах модели: 512 вдоль оси и 50° по окружности. */
const CELL_LENGTH = 512;
const CELL_ANGLE = THREE.MathUtils.degToRad(50);
/**
 * Радиус основной земли барабана в единицах модели (16,75 / 0,025). Тайл разворачивается
 * с цилиндра в плоскость по этому радиусу — один масштаб для всех миниатюр.
 */
const UNROLL_RADIUS = 670;
const FRAME_MARGIN = 1.03;
const FRAME_BUDGET_MS = 10;

interface Framing {
  /** Центр тайла вдоль оси X. */
  cx: number;
  /** Средний угол тайла вокруг оси X — центр миниатюры по вертикали. */
  thetaMid: number;
  halfWidth: number;
  halfHeight: number;
  rMax: number;
}

interface Job {
  id: string;
  canvas: HTMLCanvasElement;
  cancelled: boolean;
}

let renderer: THREE.WebGLRenderer | null = null;
let rendererFailed = false;
let scene: THREE.Scene | null = null;
let camera: THREE.OrthographicCamera | null = null;
let users = 0;
let frameRequested = false;
const queue: Job[] = [];
const framingCache = new Map<string, Framing>();
const rendererSize = new THREE.Vector2();

function ensureRenderer(): boolean {
  if (renderer) return true;
  if (rendererFailed) return false;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: document.createElement('canvas'),
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'low-power',
    });
  } catch (error) {
    rendererFailed = true;
    renderer = null;
    console.warn('Миниатюры тайлов недоступны: не удалось создать WebGL-контекст', error);
    return false;
  }
  // Цветовой конвейер как у 3D-вида редактора (r3f по умолчанию: sRGB + ACES).
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);

  scene = new THREE.Scene();
  // Те же источники и силы, что в сцене редактора; солнце светит сверху тайла
  // и чуть сбоку, чтобы обрывы и террасы читались объёмно.
  scene.add(new THREE.AmbientLight(0xffffff, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(0.45, 1, -0.55);
  scene.add(sun);

  // Камера над тайлом смотрит вдоль −Y. Ось X барабана идёт по экрану вправо, а рост
  // угла по окружности — вниз, как было в прежних миниатюрах.
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.up.set(0, 0, -1);
  return true;
}

/** Охват тайла в цилиндрических координатах (единицы модели, до масштаба сцены). */
function computeFraming(object: THREE.Object3D): Framing {
  let xMin = 0, xMax = CELL_LENGTH;
  let thetaMin = 0, thetaMax = CELL_ANGLE;
  let rMax = 0;
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const position = mesh.geometry.getAttribute('position');
    if (!position) return;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
      const radius = Math.hypot(y, z);
      if (radius > rMax) rMax = radius;
      if (radius < 1e-6) continue;
      const theta = Math.atan2(z, y);
      if (theta < thetaMin) thetaMin = theta;
      if (theta > thetaMax) thetaMax = theta;
    }
  });
  return {
    cx: (xMin + xMax) / 2,
    thetaMid: (thetaMin + thetaMax) / 2,
    halfWidth: (xMax - xMin) / 2,
    halfHeight: UNROLL_RADIUS * (thetaMax - thetaMin) / 2,
    rMax: Math.max(1, rMax),
  };
}

/**
 * Разворачивает видимые меши тайла с цилиндра в плоскость: (x, угол, радиус) →
 * (x, радиус, UNROLL_RADIUS·угол). Террасы на разных радиусах стыкуются без ступенек,
 * и тайл виден ровным прямоугольником клетки. Нормали поворачиваются вместе с
 * поверхностью, чтобы освещение не менялось. Возвращает клоны для освобождения.
 */
function unrollTile(object: THREE.Object3D, framing: Framing): THREE.BufferGeometry[] {
  const clones: THREE.BufferGeometry[] = [];
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    const geometry = mesh.geometry.clone();
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const normal = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const radius = Math.hypot(y, z);
      const theta = radius > 1e-6 ? Math.atan2(z, y) : framing.thetaMid;
      position.setXYZ(i, x - framing.cx, radius, UNROLL_RADIUS * (theta - framing.thetaMid));
      if (normal) {
        // Радиальное направление вершины становится +Y, касательное — +Z.
        const c = Math.cos(theta), s = Math.sin(theta);
        const ny = normal.getY(i), nz = normal.getZ(i);
        normal.setY(i, ny * c + nz * s);
        normal.setZ(i, nz * c - ny * s);
      }
    }
    position.needsUpdate = true;
    if (normal) normal.needsUpdate = true;
    geometry.computeBoundingSphere();
    mesh.geometry = geometry;
    clones.push(geometry);
  });
  return clones;
}

function drawThumbnail(job: Job): void {
  if (!ensureRenderer() || !renderer || !scene || !camera) return;
  const object = buildMapObject(job.id, true);
  if (!object) return;
  let framing = framingCache.get(job.id);
  if (!framing) {
    framing = computeFraming(object);
    framingCache.set(job.id, framing);
  }

  // Тайл разворачивается в плоскость с центром в начале координат и смотрит вверх (+Y).
  const clones = unrollTile(object, framing);
  const holder = new THREE.Group();
  holder.add(object);
  scene.add(holder);

  // Рисуем в реальном размере холста на экране: иначе браузер растягивает картинку.
  const canvas = job.canvas;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.max(1, Math.round((canvas.clientWidth || 120) * dpr));
  const height = Math.max(1, Math.round((canvas.clientHeight || 88) * dpr));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  renderer.getSize(rendererSize);
  if (rendererSize.x !== width || rendererSize.y !== height) renderer.setSize(width, height, false);

  const aspect = width / height;
  let halfWidth = framing.halfWidth * FRAME_MARGIN;
  let halfHeight = framing.halfHeight * FRAME_MARGIN;
  if (halfWidth / halfHeight > aspect) halfHeight = halfWidth / aspect;
  else halfWidth = halfHeight * aspect;
  const distance = framing.rMax + 64;
  camera.left = -halfWidth;
  camera.right = halfWidth;
  camera.top = halfHeight;
  camera.bottom = -halfHeight;
  camera.near = 1;
  camera.far = distance + framing.rMax;
  camera.position.set(0, distance, 0);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();

  try {
    renderer.render(scene, camera);
    const context = canvas.getContext('2d');
    if (context) {
      context.clearRect(0, 0, width, height);
      context.drawImage(renderer.domElement, 0, 0, width, height);
    }
  } finally {
    holder.remove(object);
    scene.remove(holder);
    for (const geometry of clones) geometry.dispose();
  }
}

function pump(): void {
  frameRequested = false;
  const started = performance.now();
  while (queue.length && performance.now() - started < FRAME_BUDGET_MS) {
    const job = queue.shift()!;
    if (job.cancelled || !job.canvas.isConnected) continue;
    try {
      drawThumbnail(job);
    } catch (error) {
      console.warn(`Не удалось нарисовать миниатюру тайла ${job.id}`, error);
    }
  }
  if (queue.length) schedule();
}

function schedule(): void {
  if (frameRequested) return;
  frameRequested = true;
  requestAnimationFrame(pump);
}

/** Ставит миниатюру тайла в очередь отрисовки. Возвращает функцию отмены. */
export function requestMapThumbnail(id: string, canvas: HTMLCanvasElement): () => void {
  const job: Job = { id, canvas, cancelled: false };
  queue.push(job);
  schedule();
  return () => {
    job.cancelled = true;
  };
}

/**
 * Удерживает общий WebGL-контекст миниатюр, пока открыт редактор.
 * Возвращает функцию освобождения: последний пользователь освобождает контекст.
 */
export function retainMapThumbnails(): () => void {
  users++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    users = Math.max(0, users - 1);
    if (users > 0) return;
    queue.length = 0;
    if (renderer) {
      renderer.dispose();
      renderer.forceContextLoss();
    }
    renderer = null;
    scene = null;
    camera = null;
  };
}
