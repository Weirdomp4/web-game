/* Интерактивная доска объявлений NOTICE — точная копия hi_board.jpg из второго видео!
   Листание записей, переход к первой/последней и написание собственного объявления! */
import { useEffect, useState } from 'react';
import { useGame } from '../game/store';
import { audio } from '../game/audio';

export default function BulletinBoard() {
  const open = useGame((s) => s.boardOpen);
  const entries = useGame((s) => s.boardEntries);
  const [idx, setIdx] = useState(0);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (open) {
      setIdx(Math.max(0, entries.length - 1));
      setWriting(false);
      setDraft('');
    }
  }, [open, entries.length]);

  useEffect(() => {
    if (!open || writing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        setIdx((i) => { const n = Math.max(0, i - 1); if (n !== i) audio.play('board'); return n; });
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        setIdx((i) => { const n = Math.min(entries.length - 1, i + 1); if (n !== i) audio.play('board'); return n; });
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault(); audio.play('board'); setIdx(entries.length - 1);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault(); audio.play('board'); setIdx(0);
      } else if (e.code === 'KeyE' || e.code === 'Enter') {
        e.preventDefault(); audio.play('ui_open'); setWriting(true);
      } else if (e.code === 'Escape' || e.code === 'KeyQ') {
        e.preventDefault(); audio.play('ui_close'); useGame.getState().setBoardOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, writing, entries.length]);

  if (!open) return null;
  const g = useGame.getState();
  const cur = entries[idx];

  const post = () => {
    if (!draft.trim()) return;
    g.addBoardEntry(draft);
    setWriting(false);
    setDraft('');
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/38 anim-fade px-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !writing) { g.setBoardOpen(false); audio.play('ui_close'); } }}
    >
      <div className="relative w-[620px] max-w-[96vw] anim-pop">
        {/* Полосатая деревянная овальная рама (как в hi_board.jpg!) */}
        <div className="board-frame px-7 sm:px-10 pt-8 pb-11 relative">
          {/* Красная канцелярская кнопка сверху */}
          <div className="absolute top-2 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
            <svg width="48" height="48" viewBox="0 0 48 48" className="drop-shadow-md">
              <line x1="20" y1="30" x2="12" y2="39" stroke="#7d8490" strokeWidth="3.5" strokeLinecap="round" />
              <ellipse cx="26" cy="22" rx="11" ry="9" fill="#c81e24" stroke="#5e0d10" strokeWidth="2" transform="rotate(-32 26 22)" />
              <ellipse cx="30" cy="17" rx="8" ry="6" fill="#ff3c44" stroke="#8a1218" strokeWidth="1.8" transform="rotate(-32 30 17)" />
              <ellipse cx="29" cy="15" rx="3" ry="1.8" fill="#ffb8bc" transform="rotate(-32 29 15)" />
            </svg>
          </div>

          {/* Белый листок бумаги */}
          <div className="bg-[#fffef8] rounded-sm shadow-[0_8px_20px_rgba(30,14,4,0.45)] border-2 border-[#e0dac4] px-7 py-6 min-h-[270px] flex flex-col relative">
            {/* Свёрнутый уголок слева сверху */}
            <div className="absolute top-0 left-0 w-7 h-7 bg-gradient-to-br from-[#e2dcc8] to-[#fffef8] border-r border-b border-[#cbc4ae]" />

            {writing ? (
              <div className="flex flex-col flex-1 gap-3 pt-2">
                <div className="flex justify-between text-[15px] font-black text-[#1d2ea8]">
                  <span>Новое объявление</span>
                  <span>от: {g.playerName}</span>
                </div>
                <textarea
                  autoFocus
                  value={draft}
                  maxLength={180}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Напишите новость для жителей города..."
                  className="flex-1 min-h-[145px] resize-none rounded-xl border-[2.5px] border-[#b8c4e8] bg-[#f8faff] p-3 text-[18px] font-extrabold text-[#2a1810] outline-none focus:border-[#2a62d8]"
                />
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-bold text-[#786858]">{draft.length}/180</span>
                  <div className="flex gap-2">
                    <button className="btn btn-secondary !py-1.5 !px-4 !text-[14px]" onClick={() => setWriting(false)}>Отмена</button>
                    <button className="btn btn-green !py-1.5 !px-5 !text-[14px]" disabled={!draft.trim()} onClick={post}>Прикрепить</button>
                  </div>
                </div>
              </div>
            ) : cur ? (
              <>
                <div className="flex items-center justify-between text-[15px] font-black text-[#1c2ba8] pl-3 pb-3 border-b border-dashed border-[#e2dcc8]">
                  <span>запись {idx + 1} / {entries.length}</span>
                  <span>{cur.date}</span>
                </div>
                <div className="flex-1 pt-4 text-[21px] font-black text-[#2a140c] leading-[1.42] whitespace-pre-line">
                  {cur.text}
                </div>
                <div className="pt-3 text-right text-[18px] font-black text-[#4a2618]">
                  — {cur.author}
                </div>
              </>
            ) : null}
          </div>

          {/* Нижние кнопки в стиле GameCube (hi_board.jpg: стрелки листания, последняя/первая, зелёная Write, красная Quit) */}
          {!writing && (
            <div className="absolute inset-x-6 -bottom-3 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <button
                  className="btn btn-secondary !py-1 !px-3 !text-[12px]"
                  disabled={idx >= entries.length - 1}
                  onClick={() => { audio.play('board'); setIdx(entries.length - 1); }}
                >
                  ▲ последняя
                </button>
                <button
                  className="btn btn-secondary !py-1 !px-3 !text-[12px]"
                  disabled={idx <= 0}
                  onClick={() => { audio.play('board'); setIdx(0); }}
                >
                  ▼ первая
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  className="w-10 h-10 rounded-full bg-[#fffdf4] border-[3px] border-[#5c1c10] shadow font-black text-[18px] text-[#d84888] cursor-pointer disabled:opacity-35"
                  disabled={idx <= 0}
                  onClick={() => { audio.play('board'); setIdx((i) => Math.max(0, i - 1)); }}
                  aria-label="Предыдущая"
                >
                  ◄
                </button>
                <button
                  className="w-10 h-10 rounded-full bg-[#fffdf4] border-[3px] border-[#5c1c10] shadow font-black text-[18px] text-[#d84888] cursor-pointer disabled:opacity-35"
                  disabled={idx >= entries.length - 1}
                  onClick={() => { audio.play('board'); setIdx((i) => Math.min(entries.length - 1, i + 1)); }}
                  aria-label="Следующая"
                >
                  ►
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button className="btn btn-green !py-1.5 !px-4 !text-[14px]" onClick={() => { audio.play('ui_open'); setWriting(true); }}>
                  Написать
                </button>
                <button className="btn btn-red !py-1.5 !px-4 !text-[14px]" onClick={() => { audio.play('ui_close'); g.setBoardOpen(false); }}>
                  Выйти
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
