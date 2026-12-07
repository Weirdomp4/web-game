/* Экран написания письма: выбор бумаги, текст, отправка. В духе почтового окошка AC:GC. */
import { useEffect, useState } from 'react';
import { useGame } from '../game/store';
import { audio } from '../game/audio';
import type { Letter } from '../game/types';

const PAPERS: { id: Letter['paper']; label: string; swatch: string; border: string }[] = [
  { id: 'cream', label: 'Крем', swatch: '#fffbec', border: '#e2c680' },
  { id: 'sky', label: 'Небо', swatch: '#ebf6ff', border: '#78b4e8' },
  { id: 'rose', label: 'Роза', swatch: '#fff0f5', border: '#e88ca8' },
  { id: 'leaf', label: 'Лист', swatch: '#eefbe8', border: '#7ec26c' },
];

const PAPER_TEXT: Record<Letter['paper'], string> = {
  cream: 'text-[#422a18]',
  sky: 'text-[#1c3252]',
  rose: 'text-[#4c1e30]',
  leaf: 'text-[#1e3e1c]',
};

export default function LetterWriter() {
  const wl = useGame((s) => s.writingLetter);
  const player = useGame((s) => s.playerName);
  const [text, setText] = useState('');
  const [paper, setPaper] = useState<Letter['paper']>('cream');

  useEffect(() => {
    if (wl) {
      setText('');
      setPaper(wl.paper);
    }
  }, [wl]);

  if (!wl) return null;
  const g = useGame.getState();
  const canSend = text.trim().length > 0;
  const paperBg = PAPERS.find((p) => p.id === paper) ?? PAPERS[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 anim-fade px-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) { g.closeLetterWriter(); audio.play('ui_close'); } }}
    >
      <div
        className="w-[520px] max-w-[95vw] rounded-[24px] border-[5px] shadow-[0_20px_48px_rgba(0,0,0,0.5)] px-7 py-5 anim-pop transition-colors duration-300"
        style={{ background: paperBg.swatch, borderColor: paperBg.border }}
      >
        <div className="flex items-center justify-between border-b-2 border-dashed border-black/15 pb-2 mb-3">
          <span className={`text-[19px] font-black ${PAPER_TEXT[paper]}`}>
            Кому: {wl.toName}
            <svg className="inline-block ml-2 -mt-1" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.6">
              <rect x="2" y="4" width="20" height="16" rx="3" />
              <path d="m2 7 10 7 10-7" />
            </svg>
          </span>
          <span className={`text-[12px] font-extrabold opacity-65 ${PAPER_TEXT[paper]}`}>от: {player}</span>
        </div>

        <textarea
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 240))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && canSend) g.sendLetter(text);
            if (e.key === 'Escape') { g.closeLetterWriter(); audio.play('ui_close'); }
            e.stopPropagation();
          }}
          placeholder="Дорогой сосед! Пишите что угодно — ответ придёт по почте…"
          className={`w-full h-[150px] resize-none bg-transparent outline-none text-[16px] font-extrabold leading-[1.55] placeholder:opacity-40 ${PAPER_TEXT[paper]}`}
        />

        <div className="flex items-center justify-between mt-1 mb-3">
          <div className="flex items-center gap-1.5">
            <span className={`text-[11px] font-black opacity-55 mr-1 ${PAPER_TEXT[paper]}`}>Бумага:</span>
            {PAPERS.map((p) => (
              <button
                key={p.id}
                type="button"
                title={p.label}
                onClick={() => { setPaper(p.id); audio.play('ui_move'); }}
                className={`w-7 h-7 rounded-full border-[3px] cursor-pointer transition-transform hover:scale-110 active:scale-95 ${paper === p.id ? 'scale-110 ring-2 ring-black/25' : 'opacity-75'}`}
                style={{ background: p.swatch, borderColor: p.border }}
              />
            ))}
          </div>
          <span className={`text-[11px] font-black tabular-nums opacity-55 ${PAPER_TEXT[paper]}`}>{text.length}/240</span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className={`text-[11.5px] font-bold opacity-50 ${PAPER_TEXT[paper]}`}>Ctrl+Enter — отправить</span>
          <div className="flex gap-2">
            <button
              className="btn btn-secondary !py-1.5 !px-5 !text-[14px]"
              onClick={() => { g.closeLetterWriter(); audio.play('ui_close'); }}
            >
              Отмена
            </button>
            <button
              className={`btn btn-primary !py-1.5 !px-5 !text-[14px] ${canSend ? '' : 'opacity-40 pointer-events-none'}`}
              onClick={() => g.sendLetter(text)}
            >
              Отправить
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
