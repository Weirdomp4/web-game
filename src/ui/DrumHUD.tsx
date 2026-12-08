import { useEffect, useState } from 'react';
import { runtime } from '../game/runtime';

/** Минимальный HUD только для прототипа барабана. */
export default function DrumHUD() {
  const [info, setInfo] = useState({ angle: 0, speed: 0, x: 0 });

  useEffect(() => {
    const id = window.setInterval(() => {
      setInfo({
        angle: runtime.drum.angle * 180 / Math.PI,
        speed: runtime.drum.angularVelocity,
        x: runtime.drum.playerX,
      });
    }, 16);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div className="absolute left-4 top-4 z-20 pointer-events-none select-none rounded-2xl border border-white/35 bg-[#17252b]/65 px-4 py-3 text-white shadow-xl backdrop-blur-sm">
      <div className="mt-2 flex gap-4 text-[11px] font-extrabold tabular-nums text-white/70">
        <span>угол {info.angle.toFixed(1)}°</span>
        <span>скорость {info.speed.toFixed(2)}</span>
        <span>X {info.x.toFixed(2)}</span>
      </div>
    </div>
  );
}
