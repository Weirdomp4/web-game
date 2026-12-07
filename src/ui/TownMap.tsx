import { useEffect, useRef, useState } from 'react';
import { useGame } from '../game/store';
import { audio } from '../game/audio';
import { runtime } from '../game/runtime';
import { houses, TOWN_W, TOWN_H, tiles, T, key, WELL, DUMP, POST, acreOf, acreLabel, villagersInAcre, ROWS } from '../game/world';
import { VILLAGERS } from '../game/villagers';

const CS = 54; // пикселей на акр
const ML = 30, MT = 26;
const CW = ML + CS * 5 + 10, CH = MT + CS * 6 + 10;

function drawMap(cv: HTMLCanvasElement, cur: { ac: number; ar: number }) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (cv.width !== CW * dpr) { cv.width = CW * dpr; cv.height = CH * dpr; }
  const c = cv.getContext('2d')!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, CW, CH);
  const X = (tile: number) => ML + (tile / 16) * CS;
  const Y = (tile: number) => MT + (tile / 16) * CS;
  // акры
  for (let ar = 0; ar < 6; ar++) for (let ac = 0; ac < 5; ac++) {
    c.fillStyle = (ac + ar) % 2 ? '#8fd262' : '#86ca5a';
    c.fillRect(ML + ac * CS, MT + ar * CS, CS, CS);
  }
  c.strokeStyle = '#5aa83c'; c.lineWidth = 2;
  for (let i = 0; i <= 5; i++) { c.beginPath(); c.moveTo(ML + i * CS, MT); c.lineTo(ML + i * CS, MT + 6 * CS); c.stroke(); }
  for (let i = 0; i <= 6; i++) { c.beginPath(); c.moveTo(ML, MT + i * CS); c.lineTo(ML + 5 * CS, MT + i * CS); c.stroke(); }
  // Рисуем карту напрямую из тайлов мира: вода (река+море), мосты, площадь — всегда совпадает с игрой!
  const cell = CS / 16;
  for (let gz = 0; gz < TOWN_H; gz++) for (let gx = 0; gx < TOWN_W; gx++) {
    const t = tiles[key(gx, gz)];
    if (t === T.WATER) { c.fillStyle = '#4a7ae0'; c.fillRect(ML + gx * cell, MT + gz * cell, cell + 0.5, cell + 0.5); }
    else if (t === T.BRIDGE) { c.fillStyle = '#b07a45'; c.fillRect(ML + gx * cell, MT + gz * cell, cell + 0.5, cell + 0.5); }
    else if (t === T.PLAZA) { c.fillStyle = '#a9c3e6'; c.fillRect(ML + gx * cell, MT + gz * cell, cell + 0.5, cell + 0.5); }
  }
  // свалка, фонтан, почта
  c.strokeStyle = '#8a5a33'; c.lineWidth = 2; c.strokeRect(X(DUMP.x0), Y(DUMP.z0), ((DUMP.x1 - DUMP.x0 + 1) / 16) * CS, ((DUMP.z1 - DUMP.z0 + 1) / 16) * CS);
  c.fillStyle = '#8a8a9a'; c.beginPath(); c.arc(X(WELL.gx + 0.5), Y(WELL.gz + 0.5), 5, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#d83030'; c.fillRect(X(POST.gx) - 3, Y(POST.gz) - 3, 6, 6);
  // здания
  for (const h of houses) {
    const w = (h.w / 16) * CS, hh = (h.h / 16) * CS;
    c.fillStyle = h.roof; c.strokeStyle = '#4a3222'; c.lineWidth = 1.5;
    c.beginPath(); c.rect(X(h.gx), Y(h.gz), w, hh); c.fill(); c.stroke();
    c.fillStyle = '#fff'; c.fillRect(X(h.doorX) + 1, Y(h.doorZ + 1) - 4, (1 / 16) * CS - 2, 3);
  }
  // жители
  for (const v of VILLAGERS) {
    const r = runtime.villagers.get(v.id); if (!r) continue;
    c.fillStyle = v.body; c.strokeStyle = '#fff'; c.lineWidth = 2;
    c.beginPath(); c.arc(X(r.x), Y(r.z), 4.5, 0, Math.PI * 2); c.fill(); c.stroke();
  }
  // игрок
  const p = runtime.player;
  c.fillStyle = '#e83030'; c.strokeStyle = '#fff'; c.lineWidth = 2.5;
  c.beginPath(); c.arc(X(p.x), Y(p.z), 5.5, 0, Math.PI * 2); c.fill(); c.stroke();
  // курсор акра
  c.strokeStyle = '#e8508a'; c.lineWidth = 4;
  c.strokeRect(ML + cur.ac * CS + 2, MT + cur.ar * CS + 2, CS - 4, CS - 4);
  // подписи
  c.fillStyle = '#2a9ab8'; c.font = '900 16px Nunito, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let i = 0; i < 5; i++) c.fillText(String(i + 1), ML + i * CS + CS / 2, MT - 12);
  for (let i = 0; i < 6; i++) c.fillText(ROWS[i], ML - 14, MT + i * CS + CS / 2);
}

export default function TownMap() {
  const open = useGame((s) => s.mapOpen);
  const town = useGame((s) => s.townName);
  const worldVersion = useGame((s) => s.worldVersion);
  const [cursor, setCursor] = useState({ ac: 3, ar: 1 });
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => { if (open) { const a = acreOf(runtime.player.x, runtime.player.z); setCursor(a); } }, [open]);
  useEffect(() => { if (ref.current && open) drawMap(ref.current, cursor); }, [open, cursor, worldVersion]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const s = useGame.getState();
      const mv = (dx: number, dy: number) => { setCursor((c) => ({ ac: Math.max(0, Math.min(4, c.ac + dx)), ar: Math.max(0, Math.min(5, c.ar + dy)) })); audio.play('ui_move'); };
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); mv(-1, 0); }
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); mv(1, 0); }
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); mv(0, -1); }
      else if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); mv(0, 1); }
      else if (e.code === 'Escape' || e.code === 'KeyM' || e.code === 'KeyX') { e.preventDefault(); s.setMapOpen(false); audio.play('ui_close'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;
  const g = useGame.getState();
  const residents = villagersInAcre(cursor.ac, cursor.ar);
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/30 anim-fade" onMouseDown={(e) => { if (e.target === e.currentTarget) { g.setMapOpen(false); audio.play('ui_close'); } }}>
      <div className="rounded-[36px] p-2 bg-[#4aa3e8] shadow-[0_0_0_5px_#fff,0_18px_40px_rgba(20,30,60,.45)]">
        <div className="rounded-[30px] bg-[#dff7ff] px-6 pt-4 pb-5 border-[5px] border-[#78b4f0]">
          <div className="text-center teal-text font-black text-[22px] leading-tight">{town}</div>
          <div className="text-center teal-text font-black text-[18px] leading-tight mb-2">Карта города</div>
          <div className="flex items-center gap-4">
            <div className="relative w-[150px] h-[150px] bg-white border-[4px] border-[#78b4f0] flex flex-col items-center justify-center text-center"
              style={{ borderRadius: '48% 52% 46% 54% / 56% 50% 50% 44%' }}>
              <div className="teal-text font-black text-[15px]">Акр</div>
              <div className="text-[#d83030] font-black text-[26px] leading-none">{acreLabel(cursor.ac, cursor.ar)}</div>
              <div className="mt-2 text-[13px] font-black text-bark/80 leading-tight">
                {residents.length ? residents.map((n) => <div key={n}><span className="inline-block w-2.5 h-2.5 rounded-full bg-[#e8508a] mr-1 align-middle" />{n}</div>) : <span className="text-bark/50">здесь никого нет</span>}
              </div>
            </div>
            <canvas ref={ref} style={{ width: CW, height: CH }} className="rounded-xl cursor-pointer"
              onClick={(e) => { const r = (e.target as HTMLCanvasElement).getBoundingClientRect(); const ac = Math.floor((e.clientX - r.left - ML) / CS), ar = Math.floor((e.clientY - r.top - MT) / CS); if (ac >= 0 && ac < 5 && ar >= 0 && ar < 6) { setCursor({ ac, ar }); audio.play('ui_move'); } }} />
          </div>
          <div className="mt-3 text-center text-[12px] font-black text-bark/60">Стрелки — выбор акра · M — закрыть</div>
        </div>
      </div>
    </div>
  );
}

export { TOWN_W, TOWN_H };
