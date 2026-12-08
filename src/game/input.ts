/* Клавиатура: удержание + «нажато в этом кадре» (потребляется при чтении). */
const down = new Set<string>();
const virtualDown = new Set<string>();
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
    window.addEventListener('blur', () => { down.clear(); virtualDown.clear(); pressed.clear(); });
  },
  setCapture(fn: () => boolean) { captureMode = fn; },
  isDown(code: string) { return down.has(code) || virtualDown.has(code); },
  wasPressed(code: string) { return pressed.has(code); },
  consumePress(code: string) {
    if (pressed.has(code)) { pressed.delete(code); return true; }
    return false;
  },
  press(code: string) { down.add(code); pressed.add(code); },
  release(code: string) { down.delete(code); },
  clearPressed() { pressed.clear(); },
  /** Снимок клавиатуры для контроллеров вроде барабана. */
  snapshot() {
    return { down: new Set([...down, ...virtualDown]), pressed: new Set(pressed) };
  },
  setVirtualAxis(x: number, y: number) {
    virtualDown.clear();
    if (y < -0.18) virtualDown.add('KeyW');
    if (y > 0.18) virtualDown.add('KeyS');
    if (x < -0.18) virtualDown.add('KeyA');
    if (x > 0.18) virtualDown.add('KeyD');
  },
  axis(): { x: number; y: number } {
    const active = new Set([...down, ...virtualDown]);
    let x = 0, y = 0;
    if (active.has('KeyW') || active.has('ArrowUp')) y -= 1;
    if (active.has('KeyS') || active.has('ArrowDown')) y += 1;
    if (active.has('KeyA') || active.has('ArrowLeft')) x -= 1;
    if (active.has('KeyD') || active.has('ArrowRight')) x += 1;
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
