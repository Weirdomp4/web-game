/* Точный интерфейс инвентаря Animal Crossing (GameCube):
   - hi_inv_sub.jpg: кремовое облако в белый горошек, 15 сине-лавандовых слотов + 10 розовых писем с подарками
   - hi_mail.jpg: волнистая лавандовая панель почтового ящика Mail (2×5) поверх левой части
   - hi_fish.jpg: энциклопедия рыб (8×5, синяя вкладка) + насекомые (красная) + профиль/эмоции (серая) + узоры (жёлтая)
   - hi_bury.jpg / hi_sell.jpg: голубое овальное подменю (▸) + жёлтый бейдж названия + белая перчатка-курсор! */
import { useEffect, useState } from 'react';
import { useGame } from '../game/store';
import {
  ITEMS, BUG_SLOTS, FISH_SLOTS, itemName,
  isTool, isFurn, isWall, isFloor,
} from '../game/items';
import { audio } from '../game/audio';
import { emit } from '../game/events';
import { now, runtime } from '../game/runtime';
import { buryInHole, findFacingEmptyHole } from '../game/world';
import { EnvelopeIcon, GloveCursor, ItemIcon } from './icons';
import { BoyHairPicker } from './StartScreen';
import PlayerBust from './PlayerBust';
import LetterWriter from './LetterWriter';
import { VILLAGERS } from '../game/villagers';
import type { Letter, ShirtPatternId, VillagerId } from '../game/types';

/** Кому из отправителей можно написать ответ (жители + Том Нук) */
const WRITER_IDS = new Map<string, VillagerId | 'nook'>([
  ...VILLAGERS.map((v) => [v.name, v.id] as [string, VillagerId | 'nook']),
  ['Том Нук', 'nook'],
]);

const COLS = 5;

interface SubOpt {
  label: string;
  action: () => void;
}

const PAPER_STYLES: Record<Letter['paper'], string> = {
  cream: 'bg-[#fffbec] border-[#e2c680] text-[#422a18]',
  sky: 'bg-[#ebf6ff] border-[#78b4e8] text-[#1c3252]',
  rose: 'bg-[#fff0f5] border-[#e88ca8] text-[#4c1e30]',
  leaf: 'bg-[#eefbe8] border-[#7ec26c] text-[#1e3e1c]',
};

function LetterReaderModal() {
  const reading = useGame((s) => s.readingLetter);
  const letters = useGame((s) => s.letters);
  const mailbox = useGame((s) => s.mailbox);
  if (!reading) return null;
  const arr = reading.source === 'letters' ? letters : mailbox;
  const letter = arr[reading.index];
  if (!letter) return null;
  const g = useGame.getState();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 anim-fade px-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) { g.closeReadingLetter(); audio.play('ui_close'); } }}
    >
      <div className={`w-[480px] max-w-[94vw] rounded-[24px] border-[5px] shadow-[0_20px_48px_rgba(0,0,0,0.5)] px-8 py-6 anim-pop ${PAPER_STYLES[letter.paper]}`}>
        <div className="flex items-center justify-between border-b-2 border-dashed border-current/20 pb-2 mb-3">
          <span className="text-[19px] font-black">{letter.header}</span>
          <span className="text-[12px] font-extrabold opacity-65">от: {letter.from}</span>
        </div>
        <p className="text-[17px] font-extrabold leading-[1.58] min-h-[120px] whitespace-pre-line">
          {letter.body}
        </p>
        <div className="text-right text-[16px] font-black mt-4 italic">{letter.sign}</div>
        <div className="mt-5 flex items-center justify-between gap-2 flex-wrap">
          {letter.gift ? (
            <button
              className="btn btn-primary !py-1.5 !px-4 !text-[14px]"
              onClick={() => g.detachGiftFromLetter(reading.source, reading.index)}
            >
              Снять подарок
            </button>
          ) : (
            <span className="text-[12px] font-bold opacity-55">Без вложений</span>
          )}
          <div className="flex gap-2">
            {WRITER_IDS.has(letter.from) && (
              <button
                className="btn btn-primary !py-1.5 !px-4 !text-[14px]"
                title="Написать ответ — письмо уйдёт по почте"
                onClick={() => g.openLetterWriter(letter.from, WRITER_IDS.get(letter.from)!, letter.paper)}
              >
                Ответить
              </button>
            )}
            <button
              className="btn btn-secondary !py-1.5 !px-5 !text-[14px]"
              onClick={() => { g.closeReadingLetter(); audio.play('ui_close'); }}
            >
              Закрыть
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Inventory() {
  const open = useGame((s) => s.inventoryOpen);
  const tab = useGame((s) => s.inventoryTab);
  const mode = useGame((s) => s.inventoryMode);
  const inv = useGame((s) => s.inventory);
  const equippedTool = useGame((s) => s.equippedTool);
  const grabbedSlot = useGame((s) => s.grabbedSlot);
  const letters = useGame((s) => s.letters);
  const mailbox = useGame((s) => s.mailbox);
  const sel = useGame((s) => s.selectedSlot);
  const sub = useGame((s) => s.submenuOpen);
  const reading = useGame((s) => s.readingLetter);
  const bells = useGame((s) => s.bells);
  const town = useGame((s) => s.townName);
  const player = useGame((s) => s.playerName);
  const location = useGame((s) => s.location);
  const caughtFish = useGame((s) => s.caughtFish);
  const caughtBugs = useGame((s) => s.caughtBugs);
  const shirtPattern = useGame((s) => s.shirtPattern);
  const stats = useGame((s) => s.stats);
  const quest = useGame((s) => s.quest);

  const [subCursor, setSubCursor] = useState(0);
  const [hoverEncy, setHoverEncy] = useState<string>('');

  const facingHole = open && location === 'town' && equippedTool === 'shovel'
    ? findFacingEmptyHole(runtime.player.x, runtime.player.z, runtime.player.rot)
    : null;

  // Строим пункты голубого подменю под выбранный слот (предмет / письмо / почта / инструмент)
  const buildSubmenu = (): SubOpt[] => {
    const g = useGame.getState();
    const quit: SubOpt = { label: 'Выход', action: () => { g.setSubmenu(false); audio.play('ui_close'); } };

    // Экипированный инструмент на портрете
    if (sel === -1 && equippedTool) {
      return [
        { label: 'Убрать в карман', action: () => g.unequipTool() },
        quit,
      ];
    }

    // Письмо из почтового ящика (200..209)
    if (sel >= 200 && sel < 210) {
      const mi = sel - 200;
      const l = mailbox[mi];
      if (!l) return [];
      const opts: SubOpt[] = [
        { label: 'Читать', action: () => g.openReadingLetter('mailbox', mi) },
        { label: 'Забрать', action: () => g.takeLetterFromMailbox(mi) },
      ];
      if (l.gift) opts.push({ label: 'Подарок', action: () => g.detachGiftFromLetter('mailbox', mi) });
      if (WRITER_IDS.has(l.from)) opts.push({ label: 'Ответить', action: () => g.openLetterWriter(l.from, WRITER_IDS.get(l.from)!, l.paper) });
      opts.push({ label: 'Выбросить', action: () => g.deleteLetter('mailbox', mi) });
      opts.push(quit);
      return opts;
    }

    // Письмо в кармане (100..109)
    if (sel >= 100 && sel < 110) {
      const li = sel - 100;
      const l = letters[li];
      if (!l) return [];
      const opts: SubOpt[] = [
        { label: 'Читать', action: () => g.openReadingLetter('letters', li) },
      ];
      if (l.gift) opts.push({ label: 'Подарок', action: () => g.detachGiftFromLetter('letters', li) });
      if (WRITER_IDS.has(l.from)) opts.push({ label: 'Ответить', action: () => g.openLetterWriter(l.from, WRITER_IDS.get(l.from)!, l.paper) });
      opts.push({ label: 'Выбросить', action: () => g.deleteLetter('letters', li) });
      opts.push(quit);
      return opts;
    }

    // Обычный слот кармана (0..14)
    const slot = inv[sel];
    if (!slot) return [];
    const def = ITEMS[slot.id];

    // Режим продажи у Тома Нука (hi_sell.jpg!)
    if (mode === 'sell') {
      return [
        { label: 'Продать', action: () => g.startSellToNook(sel) },
        quit,
      ];
    }

    const opts: SubOpt[] = [];
    if (isTool(slot.id)) {
      opts.push({ label: 'Взять в руки', action: () => g.equipFromSlot(sel) });
    }
    if (slot.id === 'present') {
      opts.push({ label: 'Открыть', action: () => g.unwrapPresentAt(sel) });
    }
    if (def.kind === 'fruit') {
      opts.push({
        label: 'Съесть',
        action: () => {
          g.removeItemAt(sel, 1);
          g.showToast(`Вы съели: ${def.name}`, slot.id);
          emit('player:eat', { t: now() });
          g.setInventoryOpen(false);
        },
      });
    }
    if (def.kind === 'bells') {
      opts.push({
        label: 'В кошелёк',
        action: () => {
          g.addBells(slot.value ?? 0);
          g.removeItemAt(sel, 1);
          audio.play('bells');
          g.showToast(`+${(slot.value ?? 0).toLocaleString('ru-RU')} колок. в кошелёк`, slot.id === 'coin' ? 'coin' : 'bells');
        },
      });
    }
    // Закопать в выкопанную яму (hi_bury.jpg — сажает фрукт/саженец в настоящее дерево!)
    if (location === 'town' && facingHole && def.kind !== 'quest') {
      opts.push({
        label: def.kind === 'fruit' || def.kind === 'sapling' ? 'Посадить' : 'Закопать',
        action: () => {
          const res = buryInHole(facingHole.gx, facingHole.gz, slot.id, slot.value);
          if (res) {
            g.removeItemAt(sel, 1);
            emit('hole:bury', { gx: facingHole.gx, gz: facingHole.gz, item: slot.id, value: slot.value, t: now() });
            g.setInventoryOpen(false);
            if (res === 'sapling') {
              g.addStat('planted');
              g.showToast(`Посажен росток (${def.name})! Вырастет через ~75с или «+1 час».`, 'sapling');
            } else {
              g.showToast(`Закопано: ${itemName(slot.id, slot.value)}`, slot.id);
            }
          }
        },
      });
    }
    // Внутри дома: поклеить обои, постелить пол, поставить мебель!
    if (location === 'home' && isWall(slot.id)) {
      opts.push({ label: 'Поклеить обои', action: () => g.applyWallFromSlot(sel) });
    }
    if (location === 'home' && isFloor(slot.id)) {
      opts.push({ label: 'Постелить пол', action: () => g.applyFloorFromSlot(sel) });
    }
    if (location === 'home' && isFurn(slot.id)) {
      opts.push({
        label: 'Поставить',
        action: () => {
          const p = runtime.player;
          g.placeFurnitureFromSlot(sel, p.x + Math.sin(p.rot) * 0.95, p.z + Math.cos(p.rot) * 0.95, p.rot + Math.PI);
        },
      });
    }

    // Переставить слот (Grab)
    opts.push({ label: 'Переместить', action: () => { audio.play('ui_move'); g.grabOrSwapSlot(sel); } });

    // Положить на землю (на улице)
    if (location === 'town') {
      opts.push({
        label: 'Положить',
        action: () => {
          g.removeItemAt(sel, 1);
          emit('item:drop', {
            item: slot.id,
            value: slot.value ?? 0,
            giftInside: slot.giftInside,
            giftValue: slot.giftValue,
            t: now(),
          });
        },
      });
    }
    opts.push(quit);
    return opts;
  };

  const subOpts = sub ? buildSubmenu() : [];
  useEffect(() => { setSubCursor(0); }, [sub, sel]);

  // Навигация с клавиатуры
  useEffect(() => {
    if (!open || reading) return;
    const onKey = (e: KeyboardEvent) => {
      const s = useGame.getState();
      if (s.submenuOpen) {
        const opts = buildSubmenu();
        if (e.code === 'ArrowUp' || e.code === 'KeyW') {
          e.preventDefault(); audio.play('ui_move');
          setSubCursor((c) => (c + opts.length - 1) % Math.max(1, opts.length));
        } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
          e.preventDefault(); audio.play('ui_move');
          setSubCursor((c) => (c + 1) % Math.max(1, opts.length));
        } else if (e.code === 'Enter' || e.code === 'KeyE' || e.code === 'Space') {
          e.preventDefault(); audio.play('choice');
          opts[subCursor]?.action();
        } else if (e.code === 'Escape' || e.code === 'KeyQ' || e.code === 'Backspace') {
          e.preventDefault(); s.setSubmenu(false); audio.play('ui_close');
        }
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyQ' || e.code === 'Backspace') {
        e.preventDefault();
        if (s.grabbedSlot !== null) { useGame.setState({ grabbedSlot: null }); audio.play('ui_close'); }
        else if (s.inventoryTab !== 'pockets') { s.setInventoryTab('pockets'); audio.play('ui_move'); }
        else { s.setInventoryOpen(false); audio.play('ui_close'); }
        return;
      }

      if (s.inventoryTab !== 'pockets') return;

      const mvItem = (dx: number, dy: number) => {
        if (s.selectedSlot >= 0 && s.selectedSlot < 15) {
          const r = Math.floor(s.selectedSlot / COLS), c = s.selectedSlot % COLS;
          const nr = Math.max(0, Math.min(2, r + dy));
          const nc = c + dx;
          if (nc >= COLS) { s.selectSlot(100 + nr * 2); audio.play('ui_move'); return; }
          s.selectSlot(nr * COLS + Math.max(0, nc)); audio.play('ui_move');
        } else if (s.selectedSlot >= 100 && s.selectedSlot < 110) {
          const idx = s.selectedSlot - 100;
          const r = Math.floor(idx / 2), c = idx % 2;
          const nr = Math.max(0, Math.min(4, r + dy));
          const nc = c + dx;
          if (nc < 0) { s.selectSlot(Math.min(2, nr) * COLS + (COLS - 1)); audio.play('ui_move'); return; }
          s.selectSlot(100 + nr * 2 + Math.min(1, nc)); audio.play('ui_move');
        }
      };

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); mvItem(-1, 0); }
      else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); mvItem(1, 0); }
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); mvItem(0, -1); }
      else if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); mvItem(0, 1); }
      else if (e.code === 'Enter' || e.code === 'KeyE' || e.code === 'Space') {
        e.preventDefault();
        if (s.grabbedSlot !== null && s.selectedSlot >= 0 && s.selectedSlot < 15) {
          s.grabOrSwapSlot(s.selectedSlot);
        } else {
          const has = (s.selectedSlot >= 0 && s.selectedSlot < 15 && !!s.inventory[s.selectedSlot])
            || (s.selectedSlot >= 100 && s.selectedSlot < 110 && !!s.letters[s.selectedSlot - 100])
            || (s.selectedSlot >= 200 && s.selectedSlot < 210 && !!s.mailbox[s.selectedSlot - 200])
            || (s.selectedSlot === -1 && !!s.equippedTool);
          if (has) { s.setSubmenu(true); audio.play('ui_open'); }
          else audio.play('error');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reading, sub, subCursor, sel, equippedTool, facingHole, mode]);

  if (!open) return null;
  const g = useGame.getState();

  // Текст жёлтой плашки tooltip (hi_bury.jpg / hi_inv_sub.jpg!)
  let tooltip = '';
  if (sel === -1 && equippedTool) tooltip = ITEMS[equippedTool].name;
  else if (sel >= 0 && sel < 15 && inv[sel]) tooltip = itemName(inv[sel]!.id, inv[sel]!.value);
  else if (sel >= 100 && sel < 110 && letters[sel - 100]) tooltip = `Письмо: ${letters[sel - 100]!.from}`;
  else if (sel >= 200 && sel < 210 && mailbox[sel - 200]) tooltip = `Почта: ${mailbox[sel - 200]!.from}`;

  const onSlotClick = (i: number) => {
    if (grabbedSlot !== null) {
      g.grabOrSwapSlot(i);
      return;
    }
    g.selectSlot(i);
    if (inv[i]) { g.setSubmenu(true); audio.play('ui_open'); }
    else audio.play('error');
  };

  const QUEST_LABEL = {
    start: 'Поговорите со Стеллой у бревенчатой хижины',
    asked: 'Заберите бумагу для писем у Бака (за мостом)',
    has_item: 'Верните бумагу Стелле',
    done: 'Поручение Стеллы выполнено! ★',
  }[quest];

  return (
    <div
      className="fixed inset-0 z-35 flex items-center justify-center bg-black/28 anim-fade px-2"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !reading) { g.setInventoryOpen(false); audio.play('ui_close'); } }}
    >
      <div className="relative flex items-center justify-center anim-pop">
        {/* ---- Левая жёлтая вкладка (карандаш — узоры одежды, как в hi_inv_sub.jpg!) ---- */}
        {mode === 'normal' && (
          <button
            type="button"
            title="Узоры одежды"
            onClick={() => { audio.play('ui_move'); g.setInventoryTab(tab === 'patterns' ? 'pockets' : 'patterns'); }}
            className={`absolute -left-5 top-1/2 -translate-y-1/2 z-10 w-12 h-16 rounded-l-full border-[3px] border-[#d8b020] shadow-md flex items-center justify-center cursor-pointer transition-transform ${
              tab === 'patterns' ? 'bg-[#ffe84a] -translate-x-1.5 scale-105' : 'bg-[#f6d040] hover:-translate-x-1'
            }`}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <path d="M4 20 L8 19 L19 8 L16 5 L5 16 Z" fill="#3a2818" />
              <path d="M16 5 L19 8 L20.5 6.5 L17.5 3.5 Z" fill="#6e4a2a" />
            </svg>
          </button>
        )}

        {/* ---- Правые цветные вкладки: Рыбы (синяя), Профиль/Эмоции (серая), Насекомые (красная) ---- */}
        {mode === 'normal' && (
          <div className="absolute -right-6 top-1/2 -translate-y-1/2 z-10 flex flex-col gap-2">
            <button
              type="button"
              title="Энциклопедия рыб"
              onClick={() => { audio.play('ui_move'); g.setInventoryTab(tab === 'fish' ? 'pockets' : 'fish'); }}
              className={`w-12 h-14 rounded-r-full border-[3px] border-[#1d28a0] shadow-md flex items-center justify-center cursor-pointer transition-transform ${
                tab === 'fish' ? 'bg-[#3648e8] translate-x-1.5 scale-105' : 'bg-[#2a38cc] hover:translate-x-1'
              }`}
            >
              <svg width="26" height="18" viewBox="0 0 32 20"><ellipse cx="14" cy="10" rx="10" ry="6" fill="#fff" /><path d="M23 10 L30 4 V16 Z" fill="#fff" /><circle cx="9" cy="9" r="1.6" fill="#2a38cc" /></svg>
            </button>
            <button
              type="button"
              title="Профиль и эмоции"
              onClick={() => { audio.play('ui_move'); g.setInventoryTab(tab === 'profile' ? 'pockets' : 'profile'); }}
              className={`w-12 h-14 rounded-r-full border-[3px] border-[#383440] shadow-md flex items-center justify-center cursor-pointer transition-transform ${
                tab === 'profile' ? 'bg-[#645c6e] translate-x-1.5 scale-105' : 'bg-[#504a58] hover:translate-x-1'
              }`}
            >
              <svg width="22" height="22" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#fff" /><circle cx="9" cy="10" r="1.5" fill="#504a58" /><circle cx="15" cy="10" r="1.5" fill="#504a58" /><path d="M8.5 14 Q12 17.5 15.5 14" stroke="#504a58" strokeWidth="2" fill="none" strokeLinecap="round" /></svg>
            </button>
            <button
              type="button"
              title="Энциклопедия насекомых"
              onClick={() => { audio.play('ui_move'); g.setInventoryTab(tab === 'bugs' ? 'pockets' : 'bugs'); }}
              className={`w-12 h-14 rounded-r-full border-[3px] border-[#78121c] shadow-md flex items-center justify-center cursor-pointer transition-transform ${
                tab === 'bugs' ? 'bg-[#d02838] translate-x-1.5 scale-105' : 'bg-[#b21c2a] hover:translate-x-1'
              }`}
            >
              <svg width="24" height="20" viewBox="0 0 28 24"><ellipse cx="9" cy="9" rx="6" ry="5" fill="#fff" /><ellipse cx="19" cy="9" rx="6" ry="5" fill="#fff" /><ellipse cx="10" cy="16" rx="4" ry="3.5" fill="#fff" /><ellipse cx="18" cy="16" rx="4" ry="3.5" fill="#fff" /></svg>
            </button>
          </div>
        )}

        {/* ==================== ОСНОВНОЕ ОБЛАКО ИНВЕНТАРЯ (в белый горошек!) ==================== */}
        {tab === 'pockets' && (
          <div className="inv-cloud w-[720px] max-w-[93vw] px-10 sm:px-14 pt-6 pb-8 relative">
            {mode === 'sell' && (
              <div className="absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap bg-[#a8e820] border-[3px] border-white shadow-lg px-5 py-1 rounded-full text-[13.5px] font-black text-[#24300a]">
                Выберите предмет для продажи Тому Нуку
              </div>
            )}

            <div className="flex items-start gap-6">
              {/* Левая основная зона: портрет + город/имя + Bells + 5×3 Предметы */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-4">
                  {/* Портрет + экипированный инструмент (кликабельный для снятия!) */}
                  <button
                    type="button"
                    onClick={() => {
                      if (equippedTool) { g.selectSlot(-1); g.setSubmenu(true); audio.play('ui_open'); }
                    }}
                    className={`cursor-pointer rounded-full transition-transform hover:scale-105 ${sel === -1 && equippedTool ? 'ring-4 ring-[#f6d040]' : ''}`}
                    title={equippedTool ? `В руках: ${ITEMS[equippedTool].name} (нажмите, чтобы убрать)` : player}
                  >
                      <PlayerBust size={92} />
                  </button>

                  {/* Название города и имя игрока на двух голубых полосах (hi_inv_sub.jpg!) */}
                  <div className="flex-1 min-w-0">
                    <div className="name-bar px-4 py-0.5 text-center font-black text-[20px] text-[#283044] truncate">
                      {town}
                    </div>
                    <div className="name-bar px-4 py-0.5 mt-1.5 text-center font-black text-[20px] text-[#283044] truncate">
                      {player}
                    </div>

                    {/* Bells / Колокольчики */}
                    <div className="flex items-center justify-between gap-2 mt-2">
                      <span className="font-black text-[18px] text-[#2f9cb4]">Колок.</span>
                      <span className="px-4 py-0.5 rounded-full border-[3px] border-[#3da8be] bg-white text-[#e0322a] font-black text-[20px] tabular-nums shadow-inner">
                        {bells.toLocaleString('ru-RU')}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Заголовок Items + сетка 5×3 (15 слотов) */}
                <div className="flex items-center justify-between mt-1.5 mb-1">
                  <span className="font-black text-[22px] text-[#6d74e8] tracking-wide">Предметы</span>
                  {grabbedSlot !== null && (
                    <span className="text-[12px] font-black text-[#c83a70] bg-white/85 px-2.5 py-0.5 rounded-full">
                      Выберите слот для обмена...
                    </span>
                  )}
                  {facingHole && grabbedSlot === null && mode === 'normal' && (
                    <span className="text-[11.5px] font-black text-[#2e7c36] bg-[#e6fae4] border border-[#72c46c] px-2.5 py-0.5 rounded-full">
                      Перед вами ямка — можно посадить фрукт!
                    </span>
                  )}
                </div>

                <div className="relative grid grid-cols-5 gap-x-2.5 gap-y-2 w-fit">
                  {inv.map((slot, i) => {
                    const isSel = sel === i;
                    const isGrab = grabbedSlot === i;
                    return (
                      <div
                        key={i}
                        onMouseEnter={() => { if (!sub) g.selectSlot(i); }}
                        onClick={() => onSlotClick(i)}
                        className={`ac-slot ${slot ? '' : 'empty'} ${isSel ? 'selected' : ''} ${isGrab ? 'grabbed' : ''}`}
                      >
                        {slot && <ItemIcon id={slot.id} size={40} />}
                        {slot && slot.count > 1 && <span className="count">{slot.count}</span>}
                      </div>
                    );
                  })}

                  {/* Перчатка-курсор поверх сетки предметов */}
                  {sel >= 0 && sel < 15 && mode !== 'mail' && (
                    <div
                      className="absolute pointer-events-none z-20 transition-all duration-75"
                      style={{ left: (sel % COLS) * 66 + 26, top: Math.floor(sel / COLS) * 64 + 26 }}
                    >
                      <GloveCursor size={42} />
                    </div>
                  )}
                </div>
              </div>

              {/* Правая колонка: Письма (2×5 = 10 розовых слотов, как в hi_inv_sub.jpg!) */}
              <div className="shrink-0 flex flex-col items-center pt-1">
                <span className="font-black text-[21px] text-[#c8424c] mb-1.5">Письма</span>
                <div className="relative grid grid-cols-2 gap-1.5">
                  {letters.map((l, i) => {
                    const code = 100 + i;
                    return (
                      <div
                        key={i}
                        onMouseEnter={() => { if (!sub) g.selectSlot(code); }}
                        onClick={() => {
                          if (mode === 'sell') { audio.play('error'); return; }
                          g.selectSlot(code);
                          if (l) { g.setSubmenu(true); audio.play('ui_open'); }
                          else audio.play('error');
                        }}
                        className={`ac-letter-slot ${l ? '' : 'empty'} ${sel === code ? 'selected' : ''}`}
                      >
                        {l && <EnvelopeIcon size={34} read={l.read} hasGift={!!l.gift} />}
                      </div>
                    );
                  })}
                  {sel >= 100 && sel < 110 && (
                    <div
                      className="absolute pointer-events-none z-20 transition-all duration-75"
                      style={{ left: ((sel - 100) % 2) * 54 + 20, top: Math.floor((sel - 100) / 2) * 54 + 20 }}
                    >
                      <GloveCursor size={38} />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* ---- Волнистая лавандовая панель ПОЧТОВОГО ЯЩИКА (hi_mail.jpg!) ---- */}
            {mode === 'mail' && (
              <div className="mail-wave-panel absolute left-28 -top-4 -bottom-4 w-[188px] z-25 flex flex-col items-center justify-center py-4 px-5 anim-pop">
                <div className="text-[22px] font-black text-[#1c26a8] mb-2">Почта</div>
                <div className="relative grid grid-cols-2 gap-2">
                  {mailbox.map((l, i) => {
                    const code = 200 + i;
                    return (
                      <div
                        key={i}
                        onMouseEnter={() => { if (!sub) g.selectSlot(code); }}
                        onClick={() => {
                          g.selectSlot(code);
                          if (l) { g.setSubmenu(true); audio.play('ui_open'); }
                          else audio.play('error');
                        }}
                        className={`mail-slot ${sel === code ? 'selected' : ''}`}
                      >
                        {l && <EnvelopeIcon size={34} read={l.read} hasGift={!!l.gift} />}
                      </div>
                    );
                  })}
                  {sel >= 200 && sel < 210 && (
                    <div
                      className="absolute pointer-events-none z-20 transition-all duration-75"
                      style={{ left: ((sel - 200) % 2) * 56 + 18, top: Math.floor((sel - 200) / 2) * 56 + 18 }}
                    >
                      <GloveCursor size={38} />
                    </div>
                  )}
                </div>
                <div className="mt-2 text-[10.5px] font-black text-[#1d2268] text-center leading-tight">
                  Нажмите на письмо, чтобы прочесть или забрать
                </div>
              </div>
            )}

            {/* ---- Жёлтый овальный бейдж названия выбранного предмета (hi_bury.jpg!) ---- */}
            <div className={`mt-2.5 flex items-center justify-between gap-2 px-10 min-h-[30px] ${mode === 'mail' ? 'pl-[268px]' : ''}`}>
              <div>
                {tooltip && <span className="ac-tooltip-pill inline-block">{tooltip}</span>}
              </div>
              <span className="text-[11px] font-black text-bark/60 whitespace-nowrap">
                {mode === 'mail' ? 'Esc — закрыть' : 'Tab — закрыть · E — выбор'}
              </span>
            </div>

            {/* ---- Голубое овальное подменю AC:GC с фиолетовой ▸ (hi_inv_sub.jpg!) ---- */}
            {sub && subOpts.length > 0 && (
              <div
                className="ac-submenu absolute z-40 anim-pop"
                style={{
                  right: sel >= 100 && sel < 110 ? 12 : undefined,
                  left: sel >= 200 ? 290 : sel === -1 ? 115 : sel < 15 ? Math.min(430, (sel % COLS) * 66 + 108) : undefined,
                  top: sel === -1 ? 30 : sel >= 100 && sel < 110 ? Math.min(180, Math.floor((sel - 100) / 2) * 48 + 30) : sel >= 200 ? Math.min(180, Math.floor((sel - 200) / 2) * 48 + 36) : 130,
                }}
              >
                {subOpts.map((opt, idx) => (
                  <button
                    key={opt.label}
                    type="button"
                    onMouseEnter={() => { if (subCursor !== idx) { setSubCursor(idx); audio.play('ui_move'); } }}
                    onClick={() => { audio.play('choice'); opt.action(); }}
                    className={`w-full flex items-center gap-1.5 text-left text-[17px] font-black leading-[1.45] cursor-pointer whitespace-nowrap ${
                      idx === subCursor ? 'text-[#6c16c8]' : 'text-[#6c7c9a]'
                    }`}
                  >
                    <span className="w-3.5 text-[#a018d8]">{idx === subCursor ? '▸' : ''}</span>
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== ВКЛАДКА: ЭНЦИКЛОПЕДИЯ РЫБ (hi_fish.jpg, 8×5!) ==================== */}
        {tab === 'fish' && (
          <div className="fish-panel w-[690px] max-w-[92vw] px-10 py-6 text-center anim-pop">
            <div className="inline-flex items-center gap-2 bg-[#4a56d8] border-[3px] border-[#263096] text-white font-black text-[22px] px-10 py-1 rounded-full shadow mb-3">
              <span>Рыбы</span>
              <span className="text-[14px] text-[#dce4ff]">({caughtFish.length}/8)</span>
            </div>
            <div className="grid grid-cols-8 gap-2 justify-items-center">
              {FISH_SLOTS.map((fid, i) => {
                const caught = fid ? caughtFish.includes(fid) : false;
                return (
                  <div
                    key={i}
                    onMouseEnter={() => setHoverEncy(caught && fid ? `${ITEMS[fid].name} — ${ITEMS[fid].price} колок.` : '')}
                    onMouseLeave={() => setHoverEncy('')}
                    className={`w-12 h-12 rounded-full border-[3.5px] flex items-center justify-center transition-transform ${
                      caught ? 'bg-[#5c7be8] border-[#42b478] hover:scale-110 cursor-pointer' : 'bg-[#4f6cc4]/70 border-[#4aa878]/80'
                    }`}
                  >
                    {caught && fid && <ItemIcon id={fid} size={34} />}
                  </div>
                );
              })}
            </div>
            <div className="mt-3 min-h-[28px]">
              {hoverEncy ? (
                <span className="ac-tooltip-pill">{hoverEncy}</span>
              ) : (
                <span className="text-[12.5px] font-black text-[#1d2870]">
                  Возьмите удочку в карманах и закиньте (E) в реку или пруд, чтобы пополнить коллекцию!
                </span>
              )}
            </div>
          </div>
        )}

        {/* ==================== ВКЛАДКА: ЭНЦИКЛОПЕДИЯ НАСЕКОМЫХ (8×5!) ==================== */}
        {tab === 'bugs' && (
          <div className="bug-panel w-[690px] max-w-[92vw] px-10 py-6 text-center anim-pop">
            <div className="inline-flex items-center gap-2 bg-[#b82636] border-[3px] border-[#6c101a] text-white font-black text-[22px] px-10 py-1 rounded-full shadow mb-3">
              <span>Насекомые</span>
              <span className="text-[14px] text-[#ffdce0]">({caughtBugs.length}/4)</span>
            </div>
            <div className="grid grid-cols-8 gap-2 justify-items-center">
              {BUG_SLOTS.map((bid, i) => {
                const caught = bid ? caughtBugs.includes(bid) : false;
                return (
                  <div
                    key={i}
                    onMouseEnter={() => setHoverEncy(caught && bid ? `${ITEMS[bid].name} — ${ITEMS[bid].price} колок.` : '')}
                    onMouseLeave={() => setHoverEncy('')}
                    className={`w-12 h-12 rounded-full border-[3.5px] flex items-center justify-center transition-transform ${
                      caught ? 'bg-[#e66c7a] border-[#e8c448] hover:scale-110 cursor-pointer' : 'bg-[#c45864]/65 border-[#d89458]/70'
                    }`}
                  >
                    {caught && bid && <ItemIcon id={bid} size={34} />}
                  </div>
                );
              })}
            </div>
            <div className="mt-3 min-h-[28px]">
              {hoverEncy ? (
                <span className="ac-tooltip-pill">{hoverEncy}</span>
              ) : (
                <span className="text-[12.5px] font-black text-[#5c121a]">
                  Возьмите сачок и взмахивайте (E) рядом с цветами и деревьями!
                </span>
              )}
            </div>
          </div>
        )}

        {/* ==================== ВКЛАДКА: ПРОФИЛЬ И ЭМОЦИИ ==================== */}
        {tab === 'profile' && (
          <div className="inv-cloud w-[620px] max-w-[92vw] px-12 py-7 text-center anim-pop">
            <div className="flex items-center justify-center gap-5">
              <PlayerBust size={104} />
              <div className="text-left">
                <div className="text-[24px] font-black text-bark leading-tight">{player}</div>
                <div className="text-[15px] font-extrabold text-teal">Житель города «{town}»</div>
                <div className="mt-1 text-[13px] font-black text-[#d8322a]">{bells.toLocaleString('ru-RU')} колокольчиков</div>
              </div>
            </div>
            <div className="mt-3">
              <BoyHairPicker compact />
            </div>
            <div className="mt-3 rounded-2xl bg-white/80 border-2 border-[#e0d2a8] px-4 py-1.5 text-[13px] font-black text-bark">
              Текущая цель: <span className="text-teal">{QUEST_LABEL}</span>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2 text-[12px] font-black text-bark/80">
              <div className="rounded-xl bg-white/75 py-1.5">Деревья: {stats.shaken}</div>
              <div className="rounded-xl bg-white/75 py-1.5">Сорняки: {stats.weeds}</div>
              <div className="rounded-xl bg-white/75 py-1.5">Ямы: {stats.dug}</div>
              <div className="rounded-xl bg-white/75 py-1.5">Посажено: {stats.planted}</div>
              <div className="rounded-xl bg-white/75 py-1.5">Улов: {stats.caught}</div>
              <div className="rounded-xl bg-white/75 py-1.5">Продано: {stats.sold}</div>
              <div className="rounded-xl bg-white/75 py-1.5">Разговоры: {stats.talks}</div>
              <div className="rounded-xl bg-white/75 py-1.5">Поднято: {stats.picked}</div>
            </div>
            <div className="mt-4">
              <div className="text-[13px] font-black text-teal mb-1.5">Показать эмоцию:</div>
              <div className="flex justify-center gap-2 flex-wrap">
                {([
                  ['happy', 'Радость'],
                  ['wave', 'Помахать'],
                  ['shock', 'Удивление'],
                  ['think', 'Задуматься'],
                ] as const).map(([kind, label]) => (
                  <button
                    key={kind}
                    className="btn btn-secondary !py-1 !px-3.5 !text-[13px]"
                    onClick={() => {
                      emit('player:emote', { kind, t: now() });
                      audio.play('pop');
                      g.setInventoryOpen(false);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ==================== ЛЕВАЯ ВКЛАДКА: УЗОРЫ ОДЕЖДЫ ==================== */}
        {tab === 'patterns' && (
          <div className="inv-cloud w-[540px] max-w-[92vw] px-12 py-7 text-center anim-pop">
            <div className="text-[22px] font-black text-bark mb-1">Узоры одежды</div>
            <p className="text-[12.5px] font-bold text-bark/65 mb-4">Нажмите на узор, чтобы сразу переодеть вашего персонажа!</p>
            <div className="grid grid-cols-2 gap-3">
              {([
                { id: 'default' as ShirtPatternId, name: 'Родной наряд', bg: 'linear-gradient(135deg,#9a1818,#fef6d0,#268a3a)' },
                { id: 'nook' as ShirtPatternId, name: "Форма Nook 'n' Go", bg: 'repeating-linear-gradient(90deg,#2b6fd4 0 12px,#fff 12px 24px)' },
                { id: 'star' as ShirtPatternId, name: 'Звёздный свитер', bg: 'radial-gradient(circle,#ffe04a 32%,#2684d4 35%)' },
                { id: 'check' as ShirtPatternId, name: 'Весенняя клетка', bg: 'conic-gradient(#3da658 90deg,#fef2b0 0 180deg,#3da658 0 270deg,#fef2b0 0)' },
              ]).map((pat) => (
                <button
                  key={pat.id}
                  type="button"
                  onClick={() => {
                    g.setShirtPattern(pat.id);
                    audio.play('unwrap');
                    g.showToast(`Наряд изменён: ${pat.name}`);
                  }}
                  className={`flex items-center gap-3 rounded-2xl border-[3px] px-3 py-2.5 bg-white/90 cursor-pointer transition-all ${
                    shirtPattern === pat.id ? 'border-[#2794b0] shadow-[0_3px_0_#2794b0] -translate-y-0.5' : 'border-[#d8caa8] hover:border-[#74b0ec]'
                  }`}
                >
                  <span className="w-11 h-11 rounded-xl border-2 border-[#462e1e] shrink-0" style={{ background: pat.bg }} />
                  <span className="text-[14px] font-black text-bark text-left">{pat.name}</span>
                </button>
              ))}
            </div>
            <button className="btn btn-secondary !py-1.5 !px-5 !text-[13px] mt-4" onClick={() => g.setInventoryTab('pockets')}>
              Назад в карманы
            </button>
          </div>
        )}
      </div>

      <LetterReaderModal />
      <LetterWriter />
    </div>
  );
}
