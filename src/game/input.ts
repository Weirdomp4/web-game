/* Клавиатура: удержание + «нажато в этом кадре» (потребляется при чтении). */
const down = new Set<string>();
const pressed = new Set<string>();
const PREVENT = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
let attached = false;
let captureMode = () => false;

export const input = {
  attach() {
    if (attached) return;
    attached = true;
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', () => { down.clear(); pressed.clear(); });
  },
  setCapture(fn: () => boolean) { captureMode = fn; },
  isDown(code: string) { return down.has(code); },
  wasPressed(code: string) { return pressed.has(code); },
  consumePress(code: string) {
    if (pressed.has(code)) { pressed.delete(code); return true; }
    return false;
  },
  press(code: string) { down.add(code); pressed.add(code); },
  release(code: string) { down.delete(code); },
  clearPressed() { pressed.clear(); },
  /** Снимок клавиатуры для контроллеров вроде барабана. */
  snapshot() { return { down: new Set(down), pressed: new Set(pressed) }; },
  axis(): { x: number; y: number } {
    let x = 0, y = 0;
    if (down.has('KeyW') || down.has('ArrowUp')) y -= 1;
    if (down.has('KeyS') || down.has('ArrowDown')) y += 1;
    if (down.has('KeyA') || down.has('ArrowLeft')) x -= 1;
    if (down.has('KeyD') || down.has('ArrowRight')) x += 1;
    return { x, y };
  },
};

function onKeyDown(e: KeyboardEvent) {
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (PREVENT.has(e.code) && captureMode()) e.preventDefault();
  if (e.repeat) return;
  down.add(e.code);
  pressed.add(e.code);
}

function onKeyUp(e: KeyboardEvent) {
  down.delete(e.code);
}
