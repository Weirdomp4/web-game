/* Аутентичный HUD в стиле Animal Crossing (GameCube):
   - Справа снизу на улице: часы/дата (1-в-1 crop_hud.jpg)
   - В Nook 'n' Go: фиолетовый пузырь «Ваши средства» (hi_nook.jpg)
   - В доме: значки «Z Свет» и «C Камера» (v2_s04.jpg)
   - Круглый чёрный iris-переход при входе/выходе в здания (v2_s04.jpg) */
import { useEffect, useState } from 'react';
import { useGame } from '../game/store';
import { audio } from '../game/audio';
import { runtime } from '../game/runtime';
import { ITEMS } from '../game/items';
import { ItemIcon, LeafLogo } from './icons';

const DOW = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

export function formatTime(minutes: number) {
  const h = Math.floor(minutes / 60) % 24, m = Math.floor(minutes % 60);
  const hh = h % 12 === 0 ? 12 : h % 12;
  return {
    hour: String(hh),
    tens: String(Math.floor(m / 10)),
    ones: String(m % 10),
    ampm: h < 12 ? 'a.m.' : 'p.m.',
  };
}

/** Точная копия часов и календаря AC:GC (crop_hud.jpg) */
function Clock() {
  const minutes = useGame((s) => s.minutes);
  const d = new Date();
  const t = formatTime(minutes);
  return (
    <div className="absolute bottom-4 right-5 flex flex-col items-end gap-1 font-game select-none">
      <div className="flex items-center gap-1 pr-1">
        <span className="ac-circ ac-date">{d.getMonth() + 1}</span>
        <span className="ac-date-dot" />
        <span className="ac-circ ac-date">{d.getDate()}</span>
        <span className="ac-circ ac-dow ml-0.5">{DOW[d.getDay()]}</span>
      </div>
      <div className="flex items-center gap-0.5">
        <span className="ac-circ ac-digit">{t.hour}</span>
        <span className="ac-colon"><span /><span /></span>
        <span className="ac-circ ac-digit">{t.tens}</span>
        <span className="ac-circ ac-digit">{t.ones}</span>
        <span className="ac-circ ac-ampm ml-0.5">{t.ampm}</span>
      </div>
    </div>
  );
}

/** Значки «Z Свет» и «C Камера» внутри дома игрока (как в v2_s04.jpg!) */
function HomeCornerBadges() {
  const lights = useGame((s) => s.homeLights);
  return (
    <div className="absolute bottom-4 right-5 flex flex-col items-end gap-2 pointer-events-auto select-none">
      <button
        type="button"
        onClick={() => useGame.getState().toggleHomeLights()}
        className="flex items-center gap-2 rounded-full bg-[#6d38cc] border-[3px] border-[#d6beff] shadow-[0_4px_12px_rgba(0,0,0,0.5)] px-4 py-1 text-white font-black text-[14px] cursor-pointer hover:brightness-110 active:scale-95 transition"
      >
        <span className="w-6 h-6 rounded-full bg-[#9c6eff] border border-white flex items-center justify-center text-[12px]">Z</span>
        <span className="text-[#c4ff70]">{lights ? 'Свет: вкл' : 'Свет: выкл'}</span>
      </button>
      <button
        type="button"
        onClick={() => {
          runtime.camera.indoorPreset = (runtime.camera.indoorPreset + 1) % 4;
          audio.play('ui_move');
        }}
        className="flex items-center gap-2 rounded-full bg-[#e6c422] border-[3px] border-[#fff6a8] shadow-[0_4px_12px_rgba(0,0,0,0.5)] px-4 py-1 text-[#3a2606] font-black text-[14px] cursor-pointer hover:brightness-105 active:scale-95 transition"
      >
        <span className="w-6 h-6 rounded-full bg-[#fff270] border border-[#6e5208] flex items-center justify-center text-[12px]">C</span>
        <span>Камера</span>
      </button>
    </div>
  );
}

/** Круглый чёрный iris-переход при входе/выходе в дом и магазин (v2_s04.jpg) */
function IrisWipe() {
  const iris = useGame((s) => s.iris);
  if (iris === 'open') return null;
  const r = iris === 'closing' || iris === 'closed' ? 0 : 95;
  return (
    <div
      className="fixed inset-0 z-60 pointer-events-none"
      style={{
        background: `radial-gradient(circle at 50% 50%, transparent ${r}vmax, #000000 ${r + 0.4}vmax)`,
        transition: iris === 'closed' ? 'none' : 'all 0.3s ease-in-out',
      }}
    >
      <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
        <defs>
          <mask id="ac-iris-mask">
            <rect width="100" height="100" fill="white" />
            <circle
              cx="50" cy="50"
              r={iris === 'closing' || iris === 'closed' ? 0 : 75}
              fill="black"
              style={{ transition: iris === 'closed' ? 'none' : 'r 0.32s cubic-bezier(0.4, 0, 0.2, 1)' }}
            />
          </mask>
        </defs>
        <rect width="100" height="100" fill="#000000" mask="url(#ac-iris-mask)" />
      </svg>
    </div>
  );
}

function Toasts() {
  const toasts = useGame((s) => s.toasts);
  if (!toasts.length) return null;
  return (
    <div className="absolute top-14 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 pointer-events-none z-40">
      {toasts.map((t) => (
        <div key={t.id} className="anim-toast flex items-center gap-2 rounded-full bg-[#fdf6dc] border-[3px] border-[#fff9e6] shadow-[0_0_0_3px_#74b0ec,0_6px_14px_rgba(20,24,52,.35)] px-4 py-1 font-black text-[14px] text-bark">
          {t.icon && <ItemIcon id={t.icon} size={24} />}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}

export function ControlsList() {
  const rows: [string, string][] = [
    ['WASD / стрелки', 'ходьба · Shift — бег (с заносом!)'],
    ['E / Пробел', 'A: говорить, войти, трясти, копать, ловить, доска, почта'],
    ['Q', 'B: поднять предмет, сорвать сорняки, убрать мебель'],
    ['Tab / I', 'карманы, письма, рыбы, насекомые, эмоции, узоры'],
    ['Почта', 'доставка в 9:00 / 14:00 / 18:00 · «Ответить» — прямо из письма'],
    ['M', 'карта города (5×6 акров)'],
    ['Z / C (в доме)', 'переключить свет / повернуть камеру'],
    ['Esc', 'пауза и перемотка времени (+1 час)'],
  ];
  return (
    <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px] text-bark text-left">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <span className="keycap justify-self-start whitespace-nowrap">{k}</span>
          <span className="self-center font-bold">{v}</span>
        </div>
      ))}
    </div>
  );
}

export function PauseMenu() {
  const paused = useGame((s) => s.paused);
  const muted = useGame((s) => s.muted);
  const cameraMode = useGame((s) => s.cameraMode);
  const weather = useGame((s) => s.weather);
  const stats = useGame((s) => s.stats);
  if (!paused) return null;
  const g = useGame.getState();
  return (
    <div className="fixed inset-0 z-45 flex items-center justify-center bg-black/38 anim-fade px-3" onClick={() => g.togglePause()}>
      <div className="panel w-[510px] max-w-[95vw] px-7 py-6 text-center anim-pop" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-center mb-1"><LeafLogo size={46} /></div>
        <h2 className="text-[26px] font-black text-bark mb-3">Пауза</h2>
        <div className="flex justify-center gap-2 flex-wrap mb-4">
          <button className="btn btn-primary" onClick={() => { audio.play('ui_close'); g.togglePause(); }}>Продолжить</button>
          <button className="btn btn-secondary" onClick={() => { audio.play('ui_open'); g.addMinutes(60); g.showToast('Время перемотано на +1 час'); }}>+1 час</button>
          <button className="btn btn-secondary" onClick={() => { audio.play('ui_move'); g.toggleWeather(); }}>
            {weather === 'rain' ? 'Погода: дождь' : 'Погода: ясно'}
          </button>
          <button className="btn btn-secondary" onClick={() => { audio.play('ui_move'); g.toggleCameraMode(); }}>
            {cameraMode === 'acre' ? 'Камера: акры' : 'Камера: плавная'}
          </button>
          <button className="btn btn-secondary" onClick={() => { g.toggleMute(); audio.setMuted(!g.muted); }}>{muted ? 'Звук: выкл' : 'Звук: вкл'}</button>
          <button className="btn btn-secondary" onClick={() => { g.save(); g.backToTitle(); }}>В меню</button>
        </div>
        <div className="text-[12.5px] font-extrabold text-bark/75 mb-3">
          Деревья: {stats.shaken} · Сорняки: {stats.weeds} · Ямы: {stats.dug} · Посажено: {stats.planted} · Улов: {stats.caught} · Продано: {stats.sold}
        </div>
        <div className="rounded-2xl bg-white/70 p-3"><ControlsList /></div>
      </div>
    </div>
  );
}

export default function HUD() {
  const phase = useGame((s) => s.phase);
  const location = useGame((s) => s.location);
  const prompt = useGame((s) => s.prompt);
  const townName = useGame((s) => s.townName);
  const bells = useGame((s) => s.bells);
  const equippedTool = useGame((s) => s.equippedTool);
  const dialogue = useGame((s) => s.dialogue);
  const invOpen = useGame((s) => s.inventoryOpen);
  const mapOpen = useGame((s) => s.mapOpen);
  const boardOpen = useGame((s) => s.boardOpen);
  const muted = useGame((s) => s.muted);
  const weather = useGame((s) => s.weather);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useGame.getState();
      const introWalk = s.phase === 'intro' && ['walk_to_office', 'walk_to_house', 'house_preview'].includes(s.introStage);
      if (s.phase !== 'playing' && !introWalk) return;
      if (s.phase === 'intro') {
        if (e.code === 'KeyM' && !s.dialogue && s.location === 'town') {
          e.preventDefault();
          const wasOpen = s.mapOpen;
          s.toggleMap();
          audio.play(wasOpen ? 'ui_close' : 'ui_open');
        }
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Tab' || e.code === 'KeyI') {
        e.preventDefault();
        if (s.dialogue || s.boardOpen) return;
        const wasOpen = s.inventoryOpen;
        s.toggleInventory();
        audio.play(wasOpen ? 'ui_close' : 'ui_open');
      } else if (e.code === 'KeyM') {
        if (s.dialogue || s.boardOpen || s.location !== 'town') return;
        const wasOpen = s.mapOpen;
        s.toggleMap();
        audio.play(wasOpen ? 'ui_close' : 'ui_open');
      } else if (e.code === 'KeyZ' && s.location === 'home' && !s.dialogue && !s.inventoryOpen && !s.paused) {
        s.toggleHomeLights();
      } else if (e.code === 'KeyC' && s.location === 'home' && !s.dialogue && !s.inventoryOpen && !s.paused) {
        runtime.camera.indoorPreset = (runtime.camera.indoorPreset + 1) % 4;
        audio.play('ui_move');
      } else if (e.code === 'KeyH' && !s.dialogue && !s.inventoryOpen && !s.boardOpen) {
        setShowHelp((v) => !v);
      } else if (e.code === 'Escape') {
        if (s.readingLetter) { s.closeReadingLetter(); audio.play('ui_close'); }
        else if (s.boardOpen) { s.setBoardOpen(false); audio.play('ui_close'); }
        else if (s.mapOpen) { s.setMapOpen(false); audio.play('ui_close'); }
        else if (s.inventoryOpen) { s.setInventoryOpen(false); audio.play('ui_close'); }
        else if (!s.dialogue) { s.togglePause(); audio.play(s.paused ? 'ui_close' : 'ui_open'); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (phase !== 'playing' && !(phase === 'intro' && ['walk_to_office', 'walk_to_house', 'house_preview'].includes(useGame.getState().introStage))) return null;
  const g = useGame.getState();
  const overlayOpen = invOpen || mapOpen || boardOpen;
  const locLabel = location === 'home' ? 'Ваш дом' : location === 'nook' ? "Nook 'n' Go" : location === 'office' ? 'Мэрия' : townName;

  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-20 font-game">
        <Toasts />

        {/* Верхний левый угол: компактный аккуратный ярлык локации + инструмент в руке */}
        {!overlayOpen && (
          <div className="absolute top-3.5 left-4 flex flex-col items-start gap-1.5">
            <div className="flex items-center gap-1.5 pointer-events-auto">
              <div className="hint-pill">
                <span className="font-black text-[#f4ff8a]">{locLabel}</span>
              </div>
              {weather === 'rain' && (
                <div className="hint-pill anim-fade" title="Идёт дождь — зонтик в карманах!">
                  <svg width="13" height="15" viewBox="0 0 24 28" fill="#8ec8ff" aria-hidden>
                    <path d="M12 1C12 1 3 12.5 3 18a9 9 0 0 0 18 0C21 12.5 12 1 12 1Z" />
                  </svg>
                  <span className="text-[#bfe0ff]">Дождь</span>
                </div>
              )}
              {equippedTool && location === 'town' && (
                <button
                  type="button"
                  onClick={() => { g.unequipTool(); }}
                  title="Нажмите, чтобы убрать инструмент"
                  className="hint-pill cursor-pointer hover:brightness-110 !py-0.5 !px-2.5"
                >
                  <ItemIcon id={equippedTool} size={20} />
                  <span>{ITEMS[equippedTool].name}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowHelp((v) => !v)}
                className="hint-pill cursor-pointer hover:brightness-110 !px-2.5"
                title="Подсказка управления (H)"
              >
                <span className="keycap !h-[18px] !min-w-[18px] !text-[10px]">H</span>
                <span>?</span>
              </button>
            </div>

            {showHelp && !dialogue && (
              <div className="rounded-2xl bg-[#fdf6dc]/95 border-[3px] border-[#fff9e6] shadow-xl p-3 max-w-[360px] anim-pop">
                <ControlsList />
              </div>
            )}
          </div>
        )}

        {/* Верхний правый угол: компактные кнопки + фиолетовый пузырь «Ваши средства» в Nook 'n' Go! */}
        <div className="absolute top-3.5 right-4 flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              className="btn btn-secondary !px-2.5 !py-1 !text-[12.5px]"
              onClick={() => { g.toggleMute(); audio.setMuted(!g.muted); }}
              title={muted ? 'Включить звук' : 'Выключить звук'}
              aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" />
                {muted ? (
                  <>
                    <line x1="23" y1="9" x2="17" y2="15" />
                    <line x1="17" y1="9" x2="23" y2="15" />
                  </>
                ) : (
                  <>
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  </>
                )}
              </svg>
            </button>
            {location === 'town' && (
              <button
                className="btn btn-secondary !px-3 !py-1 !text-[12.5px]"
                onClick={() => { g.toggleMap(); audio.play('ui_open'); }}
              >
                Карта
              </button>
            )}
            <button
              className="btn btn-secondary !px-3 !py-1 !text-[12.5px]"
              onClick={() => { g.toggleInventory(); audio.play('ui_open'); }}
            >
              Карманы
            </button>
            <button
              className="btn btn-primary !px-3 !py-1 !text-[12.5px]"
              onClick={() => { g.togglePause(); audio.play('ui_open'); }}
            >
              Пауза
            </button>
          </div>

          {/* Фиолетовый пузырь «Ваши средства» внутри Nook 'n' Go (как в hi_nook.jpg!) */}
          {location === 'nook' && (
            <div className="nook-funds text-right anim-pop">
              <div className="text-[12px] font-extrabold text-[#e6d8ff] leading-tight">Ваши средства</div>
              <div className="text-[19px] font-black leading-tight tabular-nums">
                <span className="text-[#ffe84a]">{bells.toLocaleString('ru-RU')}</span>{' '}
                <span className="text-[13px] text-white/95">колок.</span>
              </div>
            </div>
          )}
        </div>

        {/* Контекстная подсказка взаимодействия снизу по центру */}
        {prompt && !dialogue && !overlayOpen && (
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 anim-fade">
            <div className="hint-pill !text-[13.5px] !px-4 !py-1.5 shadow-lg">
              <span className="keycap">{prompt.slice(0, 1)}</span>
              <span>{prompt.slice(4)}</span>
            </div>
          </div>
        )}

        {/* Правый нижний угол: часы на улице, или Z Свет / C Камера в доме */}
        {location === 'town' && !dialogue && !overlayOpen && <Clock />}
        {location === 'home' && !dialogue && !overlayOpen && <HomeCornerBadges />}
      </div>

      <IrisWipe />
    </>
  );
}
