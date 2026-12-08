/* Точная копия облаковидного окна диалога Animal Crossing (GameCube) из hi_nook.jpg и f56.jpg! */
import { useEffect, useRef, useState } from 'react';
import { useGame } from '../game/store';
import { VILLAGER_MAP } from '../game/villagers';
import { audio } from '../game/audio';
import { input } from '../game/input';

const LINE_MS = 24;

export default function Dialogue() {
  const d = useGame((s) => s.dialogue);
  const playerName = useGame((s) => s.playerName);
  const line = d ? d.lines[d.index] ?? '' : '';
  const index = d?.index ?? 0;
  const [shown, setShown] = useState(0);
  const [done, setDone] = useState(false);
  const [cursor, setCursor] = useState(0);
  const timer = useRef<number | null>(null);

  const chars = Array.from(line);
  useEffect(() => {
    setShown(0); setDone(false); setCursor(0);
    if (!line) return;
    let i = 0;
    const voice = d?.speaker === 'nook'
      ? 245
      : d?.speaker === 'rover' ? 300
      : d?.speaker === 'pelly' ? 520
      : d?.speaker ? VILLAGER_MAP.get(d.speaker as Parameters<typeof VILLAGER_MAP.get>[0])?.voice : undefined;
    timer.current = window.setInterval(() => {
      i++;
      const ch = chars[i - 1] ?? '';
      if (i % 2 === 0 && /\S/.test(ch) && !/[,!.?…—:;«»]/.test(ch) && voice) audio.voice(voice);
      setShown(i);
      if (i >= chars.length && timer.current) {
        window.clearInterval(timer.current);
        timer.current = null;
        setDone(true);
      }
    }, LINE_MS);
    return () => { if (timer.current) { window.clearInterval(timer.current); timer.current = null; } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line, index]);

  const choiceActive = !!(d && d.choice && !d.choice.resolved && d.index === d.choice.at && done);

  const finish = () => {
    if (timer.current) { window.clearInterval(timer.current); timer.current = null; }
    setShown(chars.length); setDone(true);
  };

  useEffect(() => {
    if (!d) return;
    const onKey = (e: KeyboardEvent) => {
      const s = useGame.getState();
      if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        input.release(e.code);
        if (!done) { finish(); return; }
        if (choiceActive) { audio.play('choice'); s.pickOption(cursor); return; }
        audio.play('ui_move');
        s.advanceDialogue();
      } else if ((e.code === 'ArrowUp' || e.code === 'KeyW') && choiceActive && d.choice) {
        e.preventDefault(); audio.play('ui_move');
        setCursor((c) => (c + d.choice!.options.length - 1) % d.choice!.options.length);
      } else if ((e.code === 'ArrowDown' || e.code === 'KeyS') && choiceActive && d.choice) {
        e.preventDefault(); audio.play('ui_move');
        setCursor((c) => (c + 1) % d.choice!.options.length);
      } else if ((e.code === 'Escape' || e.code === 'KeyQ') && !choiceActive) {
        e.preventDefault(); input.release(e.code);
        if (!done) { finish(); return; }
        s.advanceDialogue();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, done, choiceActive, cursor, chars.length]);

  if (!d) return null;

  const onClick = () => {
    const s = useGame.getState();
    if (!done) { finish(); return; }
    if (choiceActive) return;
    audio.play('ui_move');
    s.advanceDialogue();
  };

  const visible = chars.slice(0, shown).join('');
  // Подсвечиваем имя игрока синим и суммы колокольчиков зелёным (как в AC:GC!)
  const renderHighlighted = (txt: string) => {
    if (!playerName) return txt;
    const parts = txt.split(playerName);
    if (parts.length === 1) return txt;
    return parts.map((seg, i) => (
      <span key={i}>
        {seg}
        {i < parts.length - 1 && <span className="text-[#266cc8]">{playerName}</span>}
      </span>
    ));
  };

  const isYellow = !!d.systemYellow;
  const fillCol = isYellow ? 'rgba(255, 246, 152, 0.94)' : 'rgba(232, 244, 224, 0.90)';
  const strokeCol = isYellow ? '#fff9c4' : '#f4fae8';

  return (
    <div className="absolute inset-x-0 bottom-5 z-40 flex justify-center pointer-events-none px-3">
      <div className="relative w-[680px] max-w-[95vw] pointer-events-auto select-none anim-pop" onClick={onClick}>
        {/* Жёлтый пузырь выбора (как в hi_nook.jpg и v3_s06.jpg!) */}
        {choiceActive && d.choice && (
          <div
            className="absolute -top-4 right-1 -translate-y-full z-20 choice-bubble px-7 py-3.5 min-w-[270px] anim-pop"
            onClick={(e) => e.stopPropagation()}
          >
            {d.choice.options.map((o, i) => (
              <button
                key={o}
                type="button"
                onMouseEnter={() => { if (cursor !== i) { setCursor(i); audio.play('ui_move'); } }}
                onClick={() => { audio.play('choice'); useGame.getState().pickOption(i); }}
                className={`w-full flex items-center gap-2 text-left text-[18px] font-black leading-[1.45] cursor-pointer transition-colors ${
                  i === cursor ? 'text-[#2c1e0c]' : 'text-[#7c6a2c]'
                }`}
              >
                <span className="w-4 text-[#c83078]">{i === cursor ? '▸' : ''}</span>
                <span>{o}</span>
              </button>
            ))}
          </div>
        )}

        {/* Цветной ярлык имени говорящего (перекрывает верхний левый край облака) */}
        {d.tag && (
          <div
            className="absolute -top-3 left-11 z-10 px-7 py-1 rounded-full text-[20px] font-black text-[#262028] shadow-[0_4px_10px_rgba(20,14,35,.32)]"
            style={{ background: d.tagColor ?? '#f6e04a' }}
          >
            {d.tag}
          </div>
        )}

        {/* Точный двухдольчатый «облачный» силуэт AC:GC в SVG */}
        <svg viewBox="0 0 680 185" className="w-full h-auto ac-dialog-svg" preserveAspectRatio="none">
          <defs>
            <pattern id="ac-dlg-pat" width="38" height="38" patternUnits="userSpaceOnUse">
              <polygon points="19,5 30,28 8,28" fill="rgba(165, 196, 158, 0.16)" />
            </pattern>
          </defs>
          <path
            d="M 60,92 C 14,76 18,32 108,18 C 218,3 462,3 572,18 C 662,32 666,76 620,92 C 668,110 662,158 564,171 C 454,183 226,183 116,171 C 18,158 12,110 60,92 Z"
            fill={fillCol}
            stroke={strokeCol}
            strokeWidth="10"
            strokeLinejoin="round"
          />
          <path
            d="M 60,92 C 14,76 18,32 108,18 C 218,3 462,3 572,18 C 662,32 666,76 620,92 C 668,110 662,158 564,171 C 454,183 226,183 116,171 C 18,158 12,110 60,92 Z"
            fill="url(#ac-dlg-pat)"
          />
        </svg>

        {/* Текст реплики */}
        <div className="absolute inset-x-14 top-8 bottom-8 flex items-start overflow-hidden">
          <div className="text-[20px] sm:text-[21px] font-extrabold leading-[1.42] text-[#323632] tracking-[-0.01em] whitespace-pre-line">
            {renderHighlighted(visible)}
            {!done && <span className="inline-block w-[9px] h-[20px] ml-0.5 align-middle bg-[#323632] anim-blink" />}
          </div>
        </div>

        {/* Прыгающий сине-сиреневый треугольник ▼ */}
        {done && !choiceActive && (
          <div className="absolute right-14 bottom-6 text-[#6872d8] text-[16px] anim-bob">▼</div>
        )}
      </div>
    </div>
  );
}
