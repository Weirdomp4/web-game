import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { input } from '../game/input';

type Props = { fullscreenTarget: RefObject<HTMLDivElement | null> };

export default function MobileGameControls({ fullscreenTarget }: Props) {
  const stickRef = useRef<HTMLDivElement>(null);
  const activePointer = useRef<number | null>(null);
  const [thumb, setThumb] = useState({ x: 0, y: 0 });
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const sync = () => setIsFullscreen(document.fullscreenElement === fullscreenTarget.current);
    document.addEventListener('fullscreenchange', sync);
    sync();
    return () => document.removeEventListener('fullscreenchange', sync);
  }, [fullscreenTarget]);

  const updateStick = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const max = Math.min(rect.width, rect.height) * 0.34;
    let dx = event.clientX - (rect.left + rect.width / 2);
    let dy = event.clientY - (rect.top + rect.height / 2);
    const distance = Math.hypot(dx, dy);
    if (distance > max) {
      dx = dx / distance * max;
      dy = dy / distance * max;
    }
    const x = dx / max;
    const y = dy / max;
    setThumb({ x, y });
    input.setVirtualAxis(x, y);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    activePointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateStick(event);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (activePointer.current === event.pointerId) updateStick(event);
  };
  const endStick = (event: PointerEvent<HTMLDivElement>) => {
    if (activePointer.current !== event.pointerId) return;
    activePointer.current = null;
    setThumb({ x: 0, y: 0 });
    input.setVirtualAxis(0, 0);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const toggleFullscreen = async () => {
    const target = fullscreenTarget.current ?? document.documentElement;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (target.requestFullscreen) await target.requestFullscreen();
    } catch (error) {
      console.warn('Fullscreen request was denied by the browser', error);
    }
  };

  return <>
    <div
      ref={stickRef}
      className="mobile-game-joystick fixed z-50 select-none touch-none"
      role="application"
      aria-label="Стик управления движением"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endStick}
      onPointerCancel={endStick}
      onLostPointerCapture={endStick}
      style={{ touchAction: 'none' }}
    >
      <div className="absolute inset-0 rounded-full border border-white/40 bg-slate-900/30 shadow-lg backdrop-blur-[2px]" />
      <div className="absolute left-1/2 top-1/2 h-11 w-11 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/70 bg-white/60 shadow-md transition-transform duration-75"
        style={{ transform: `translate(calc(-50% + ${thumb.x * 42}px), calc(-50% + ${thumb.y * 42}px))` }} />
    </div>
    <button
      type="button"
      onClick={() => void toggleFullscreen()}
      aria-label={isFullscreen ? 'Выйти из полноэкранного режима' : 'Полноэкранный режим'}
      title={isFullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран'}
      className="fixed bottom-5 right-5 z-50 flex h-12 w-12 items-center justify-center rounded-xl border border-white/40 bg-slate-900/65 text-2xl font-bold text-white shadow-lg backdrop-blur hover:bg-slate-900/85 active:scale-95"
      style={{ bottom: 'max(1.25rem, env(safe-area-inset-bottom))', right: 'max(1.25rem, env(safe-area-inset-right))' }}
    >
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {isFullscreen
          ? <path d="M8 3v5H3M16 3v5h5M8 21v-5H3m13 5v-5h5" />
          : <path d="M3 9V3h6M21 9V3h-6M3 15v6h6m12-6v6h-6" />}
      </svg>
    </button>
  </>;
}
