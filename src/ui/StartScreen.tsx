import { useEffect, useState } from 'react';
import { useGame } from '../game/store';
import { audio } from '../game/audio';
import { runtime } from '../game/runtime';
import { BOY_HAIR_STYLES, HAIR_COLORS } from '../three/boyHeads';
import { GIRL_HAIR_NAMES, SKIN_SWATCHES } from '../three/acPlayerModels';
import FacePicker from './FacePicker';
import { TitleLogo } from './Intro';
import type { Gender } from '../game/types';

/** Компактный редактор внешности Animal Crossing: City Folk (13 причёсок × A/B, 9 цветов, 8 лиц, 8 тонов кожи, 20 пар обуви). */
export function BoyHairPicker({ compact = false }: { compact?: boolean }) {
  const gender = useGame((s) => s.gender);
  const boyHair = useGame((s) => s.boyHair);
  const variant = useGame((s) => s.boyHeadVariant);
  const hairColor = useGame((s) => s.boyHairColor);
  const skinTone = useGame((s) => s.skinTone);
  const shoeStyle = useGame((s) => s.shoeStyle);

  const isGirl = gender === 'girl';
  const curIdx = Math.max(0, BOY_HAIR_STYLES.findIndex((h) => h.id === boyHair));
  const cur = BOY_HAIR_STYLES[curIdx];
  const hairLabel = isGirl ? GIRL_HAIR_NAMES[cur.id] : cur.name;
  const codePrefix = isGirl ? 'girl' : 'boy';
  const headCode = boyHair === 'boy_msd' ? `${codePrefix}_msd_${variant}` : `${codePrefix}${cur.code}${variant}`;

  const stepHair = (delta: number) => {
    const next = BOY_HAIR_STYLES[(curIdx + delta + BOY_HAIR_STYLES.length) % BOY_HAIR_STYLES.length];
    useGame.getState().setBoyHair(next.id);
    audio.init();
    audio.play('ui_move');
  };

  const stepShoe = (delta: number) => {
    useGame.getState().setShoeStyle(shoeStyle + delta);
    audio.init();
    audio.play('ui_move');
  };

  return (
    <div
      className={`rounded-2xl border-[2.5px] ${
        isGirl ? 'border-[#f0a8cc] bg-[#fff2f8]/92' : 'border-[#9ec8f2] bg-[#eef7ff]/92'
      } ${compact ? 'px-3 py-2' : 'px-3.5 py-2'} text-left space-y-1.5`}
    >
      {/* Причёска + вариант A/B */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[12px] font-black text-teal shrink-0">Причёска:</span>
          <button
            type="button"
            onClick={() => stepHair(-1)}
            aria-label="Предыдущая причёска"
            className="w-6 h-6 rounded-full bg-white border-2 border-[#462e1e] font-black text-[11px] text-bark flex items-center justify-center cursor-pointer hover:bg-[#fff4c8] active:scale-95"
          >
            ◄
          </button>
          <span className="text-[12.5px] font-black text-bark min-w-[144px] text-center truncate">
            {hairLabel}{' '}
            <span className="text-[10.5px] font-extrabold text-bark/55">({curIdx + 1}/{BOY_HAIR_STYLES.length})</span>
          </span>
          <button
            type="button"
            onClick={() => stepHair(1)}
            aria-label="Следующая причёска"
            className="w-6 h-6 rounded-full bg-white border-2 border-[#462e1e] font-black text-[11px] text-bark flex items-center justify-center cursor-pointer hover:bg-[#fff4c8] active:scale-95"
          >
            ►
          </button>
        </div>

        <div className="inline-flex rounded-full bg-white border-2 border-[#74b0ec] p-0.5 text-[10.5px] font-black">
          <button
            type="button"
            title="Вариация A — полная причёска целиком"
            onClick={() => { useGame.getState().setBoyHeadVariant('a'); audio.init(); audio.play('ui_move'); }}
            className={`px-2 py-0.5 rounded-full cursor-pointer transition ${
              variant === 'a' ? 'bg-[#3d8fe0] text-white shadow-sm' : 'text-bark/65 hover:text-bark'
            }`}
          >
            A · полная
          </button>
          <button
            type="button"
            title="Вариация B — обрезанная сверху голова для головного убора"
            onClick={() => { useGame.getState().setBoyHeadVariant('b'); audio.init(); audio.play('ui_move'); }}
            className={`px-2 py-0.5 rounded-full cursor-pointer transition ${
              variant === 'b' ? 'bg-[#e07a3d] text-white shadow-sm' : 'text-bark/65 hover:text-bark'
            }`}
          >
            B · под шапку
          </button>
        </div>
      </div>

      {/* Цвет волос (палитры Shampoodle из Palette.arc) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-extrabold text-bark/65 mr-0.5">Волосы:</span>
          {HAIR_COLORS.map((c) => {
            const active = hairColor === c.id;
            return (
              <button
                key={c.id}
                type="button"
                title={c.name}
                aria-label={c.name}
                onClick={() => { useGame.getState().setBoyHairColor(c.id); audio.init(); audio.play('ui_move'); }}
                className={`w-4.5 h-4.5 rounded-full cursor-pointer transition-transform ${
                  active ? 'scale-120 ring-2 ring-[#462e1e] ring-offset-1 ring-offset-white' : 'border border-black/25 hover:scale-110'
                }`}
                style={{ background: c.hex }}
              />
            );
          })}
        </div>
        <span className="text-[10px] font-extrabold text-bark/45 tabular-nums shrink-0">{headCode}</span>
      </div>

      <FacePicker />

      {/* Обувь (Kicks b0) */}
      <div className="flex items-center justify-end gap-2">
        <div className="flex items-center gap-1">
          <span className="text-[11px] font-extrabold text-bark/65 mr-0.5">Обувь:</span>
          <button
            type="button"
            onClick={() => stepShoe(-1)}
            aria-label="Предыдущая обувь"
            className="w-5.5 h-5.5 rounded-full bg-white border-2 border-[#462e1e] font-black text-[10px] text-bark flex items-center justify-center cursor-pointer hover:bg-[#fff4c8] active:scale-95"
          >
            ◄
          </button>
          <span className="text-[11.5px] font-black text-bark min-w-[46px] text-center tabular-nums">
            #{shoeStyle + 1}/20
          </span>
          <button
            type="button"
            onClick={() => stepShoe(1)}
            aria-label="Следующая обувь"
            className="w-5.5 h-5.5 rounded-full bg-white border-2 border-[#462e1e] font-black text-[10px] text-bark flex items-center justify-center cursor-pointer hover:bg-[#fff4c8] active:scale-95"
          >
            ►
          </button>
        </div>
      </div>

      {/* Тон кожи (8 уровней загара из Palette.arc) */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-[11px] font-extrabold text-bark/65 mr-0.5">Кожа:</span>
        {SKIN_SWATCHES.map((hex, i) => {
          const active = skinTone === i;
          return (
            <button
              key={hex}
              type="button"
              title={`Тон кожи ${i + 1}/8`}
              aria-label={`Тон кожи ${i + 1}`}
              onClick={() => { useGame.getState().setSkinTone(i); audio.init(); audio.play('ui_move'); }}
              className={`w-4.5 h-4.5 rounded-full cursor-pointer transition-transform ${
                active ? 'scale-120 ring-2 ring-[#462e1e] ring-offset-1 ring-offset-white' : 'border border-black/20 hover:scale-110'
              }`}
              style={{ background: hex }}
            />
          );
        })}
      </div>
    </div>
  );
}

export const GENDER_OPTIONS: { id: Gender; label: string; sub: string; active: string; iconColor: string }[] = [
  {
    id: 'boy', label: 'Мальчик', sub: '13 причёсок · 8 лиц (City Folk)', active: 'bg-[#e5f3ff] border-[#3d8fe0] shadow-[0_3px_0_#3d8fe0]', iconColor: '#2f7fd6',
  },
  {
    id: 'girl', label: 'Девочка', sub: '13 причёсок · 8 лиц (City Folk)', active: 'bg-[#ffeaf4] border-[#e26aa4] shadow-[0_3px_0_#e26aa4]', iconColor: '#d9548e',
  },
];

/** Нейтральный значок пола (не портрет персонажа) */
export function GenderGlyph({ id, color }: { id: Gender; color: string }) {
  return id === 'boy' ? (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="10" cy="14.5" r="5.5" />
      <path d="M14 10.5 L20.5 4" />
      <path d="M15.5 4 H20.5 V9" />
    </svg>
  ) : (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="9" r="5.5" />
      <path d="M12 14.5 V21" />
      <path d="M8.8 18 H15.2" />
    </svg>
  );
}

export default function StartScreen() {
  const hasSave = useGame((s) => s.hasSave);
  const savedPreview = useGame((s) => s.savedPreview);
  const phase = useGame((s) => s.phase);
  const [titleCard, setTitleCard] = useState(true);

  useEffect(() => { if (phase === 'start') setTitleCard(true); }, [phase]);

  if (phase !== 'start') return null;

  const beginNewGame = () => {
    const g = useGame.getState();
    runtime.player.previewYaw = 0;
    audio.init();
    audio.setMuted(g.muted);
    audio.startBgm();
    audio.play('ui_open');
    g.startNewGameIntro();
  };

  const continueSave = () => {
    const g = useGame.getState();
    runtime.player.previewYaw = 0;
    audio.init();
    audio.setMuted(g.muted);
    audio.startBgm();
    audio.play('ui_open');
    g.startGame(false);
  };

  // Первый экран City Folk: логотип и Press Start. Новая игра сразу начинается в автобусе.
  if (titleCard) {
    return (
      <div
        className="absolute inset-0 z-50 flex flex-col items-center justify-center anim-fade select-none cursor-pointer"
        onClick={() => {
          audio.init();
          audio.setMuted(useGame.getState().muted);
          audio.play('ui_open');
          if (hasSave) setTitleCard(false);
          else beginNewGame();
        }}
      >
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(24,42,70,.08)_0%,rgba(24,42,70,0)_45%,rgba(20,28,45,.32)_100%)] pointer-events-none" />
        <div className="relative z-10 flex flex-col items-center gap-7">
          <TitleLogo />
          <div className="anim-press flex items-center gap-2 text-[23px] font-black text-[#fffbe6] drop-shadow-[0_3px_0_#35516c]">
            <span>Press</span><span className="ac-title-a">A</span>
          </div>
          <div className="text-[12px] font-extrabold text-white/85 drop-shadow">© 2008 Nintendo</div>
        </div>
      </div>
    );
  }

  // Для существующего сохранения показываем короткое меню вместо отдельного редактора персонажа.
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/35 anim-fade px-4">
      <div className="panel w-[460px] max-w-[95vw] px-7 py-6 text-center anim-pop">
        <div className="flex justify-center mb-4"><TitleLogo scale={0.72} /></div>
        {hasSave && savedPreview && (
          <button type="button" className="btn btn-primary w-full !py-3 !text-[16px]" onClick={continueSave}>
            Продолжить · {savedPreview.playerName}
          </button>
        )}
        <button type="button" className={`btn ${hasSave ? 'btn-secondary' : 'btn-primary'} w-full !py-3 !text-[16px] mt-2.5`} onClick={beginNewGame}>
          Новая игра
        </button>
        {hasSave && savedPreview && (
          <div className="mt-3 text-[12.5px] font-extrabold text-bark/60">
            Город: «{savedPreview.townName}»
          </div>
        )}
      </div>
    </div>
  );
}
