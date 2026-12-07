import { input } from './input';
import { lerpAngle, runtime } from './runtime';

/** Геометрия нового прототипа карты: горизонтальный барабан с осью X. */
export const DRUM_RADIUS = 5.4; // 1.8 × 3: диаметр увеличен втрое
export const DRUM_LENGTH = 10;
export const DRUM_CENTER_Y = DRUM_RADIUS;
export const DRUM_TOP_Y = DRUM_CENTER_Y + DRUM_RADIUS;

export const DRUM_ROTATE_SPEED = 1.25;
export const DRUM_STRAFE_SPEED = 2.2;
const ROTATE_SPEED = DRUM_ROTATE_SPEED;
const STRAFE_SPEED = DRUM_STRAFE_SPEED;
const HALF_LENGTH = DRUM_LENGTH * 0.5 - 0.55;

export function resetDrum() {
  runtime.drum.angle = 0;
  runtime.drum.angularVelocity = 0;
  runtime.drum.playerX = 0;
  runtime.drum.playerRot = Math.PI;
  runtime.drum.moving = false;
  runtime.drum.running = false;
  runtime.drum.speedRatio = 0;
  runtime.drum.phase = 0;
  syncLegacyPlayer();
}

export type DrumInput = ReturnType<typeof input.snapshot>;
export interface DrumDimensions {
  minPlayerX?: number;
  maxPlayerX?: number;
  rotationRadius?: number;
}

/** Shared drum controller. City mode can supply its authored axial limits and
 *  local support radius; the standard drum keeps its original dimensions. */
export function updateDrum(
  dt: number,
  enabled = true,
  keys: DrumInput = input.snapshot(),
  dimensions: DrumDimensions = {},
) {
  if (keys.pressed.has('KeyR')) resetDrum();

  let x = 0, y = 0;
  if (keys.down.has('KeyA') || keys.down.has('ArrowLeft')) x -= 1;
  if (keys.down.has('KeyD') || keys.down.has('ArrowRight')) x += 1;
  if (keys.down.has('KeyW') || keys.down.has('ArrowUp')) y -= 1;
  if (keys.down.has('KeyS') || keys.down.has('ArrowDown')) y += 1;
  const axis = { x, y };
  const canMove = enabled && (axis.x !== 0 || axis.y !== 0);
  const running = canMove && (keys.down.has('ShiftLeft') || keys.down.has('ShiftRight'));
  const speedMul = running ? 1.65 : 1;
  // Поверхность движется навстречу направлению ходьбы: вверх — вправо,
  // вниз — влево. Сам угол поэтому меняется со знаком, противоположным вводу.
  // Preserve the intended linear walking speed at every surface radius.
  // The standard drum keeps its historical angular speed; authored city
  // geometry rotates at STRAFE_SPEED / radius so north/south matches axial
  // movement instead of being several times faster on a larger world.
  const targetOmega = enabled
    ? -axis.y * (dimensions.rotationRadius && dimensions.rotationRadius > 0.001
      ? STRAFE_SPEED / dimensions.rotationRadius
      : ROTATE_SPEED) * speedMul
    : 0;

  // Плавный разгон и инерция барабана.
  const cityMode = Boolean(dimensions.rotationRadius);
  const blend = 1 - Math.exp(-dt * (cityMode ? 6 : 9));
  runtime.drum.angularVelocity += (targetOmega - runtime.drum.angularVelocity) * blend;
  if (Math.abs(runtime.drum.angularVelocity) < 0.0005) runtime.drum.angularVelocity = 0;
  runtime.drum.angle = (runtime.drum.angle + runtime.drum.angularVelocity * dt) % (Math.PI * 2);

  if (canMove) {
    const minPlayerX = dimensions.minPlayerX ?? -HALF_LENGTH;
    const maxPlayerX = dimensions.maxPlayerX ?? HALF_LENGTH;
    runtime.drum.playerX = Math.max(
      minPlayerX,
      Math.min(maxPlayerX, runtime.drum.playerX + axis.x * STRAFE_SPEED * speedMul * dt),
    );
    const targetRot = Math.atan2(axis.x, axis.y);
    runtime.drum.playerRot = lerpAngle(runtime.drum.playerRot, targetRot, 1 - Math.exp(-dt * 14));
    const spinProgress = cityMode && Math.abs(axis.y) > 0
      ? Math.min(1, Math.abs(runtime.drum.angularVelocity / targetOmega))
      : 1;
    const gaitProgress = Math.hypot(axis.x, axis.y * spinProgress) / Math.max(1, Math.hypot(axis.x, axis.y));
    runtime.drum.phase += dt * (running ? 16.5 : 12.2) * gaitProgress;
    runtime.drum.speedRatio = canMove ? Math.min(1, Math.hypot(axis.x, axis.y * spinProgress)) : 0;
  }

  runtime.drum.moving = canMove;
  runtime.drum.running = running;
  if (!canMove) runtime.drum.speedRatio = 0;
  syncLegacyPlayer();
  // Этот контроллер — единственный потребитель мгновенных нажатий.
  keys.pressed.clear();
}

function syncLegacyPlayer() {
  // Оставляем совместимость с существующим runtime и будущими системами.
  runtime.player.x = runtime.drum.playerX;
  runtime.player.y = DRUM_TOP_Y;
  runtime.player.z = 0;
  runtime.player.rot = runtime.drum.playerRot;
  runtime.player.vx = 0;
  runtime.player.vz = 0;
  runtime.player.moving = runtime.drum.moving;
  runtime.player.running = runtime.drum.running;
  runtime.player.speed = runtime.drum.moving ? (runtime.drum.running ? 5.15 : 3.15) : 0;
  runtime.camera.cx = runtime.drum.playerX;
  runtime.camera.cy = 1.2;
  runtime.camera.cz = 0;
}
