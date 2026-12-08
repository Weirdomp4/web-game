import type { ItemId, QuestState, VillagerDef, VillagerId } from './types';

export const VILLAGERS: VillagerDef[] = [
  { id: 'stella', name: 'Стелла', species: 'cow', body: '#8e4fa6', accent: '#f3a7c4', belly: '#f8f0f8', tagColor: '#f27ab8', voice: 330, home: { x: 13.5, z: 12.5 }, wander: 3, house: 'Бревенчатая хижина' },
  { id: 'buck', name: 'Бак', species: 'horse', body: '#7fae56', accent: '#e8893a', belly: '#f4f0e6', tagColor: '#58d4e8', voice: 200, home: { x: 72.5, z: 10.5 }, wander: 4, house: 'Дом с красной крышей' },
  { id: 'puddles', name: 'Падлс', species: 'frog', body: '#9b6ccc', accent: '#f4a7c6', belly: '#f6eefc', tagColor: '#c69af0', voice: 420, home: { x: 75.5, z: 16.5 }, wander: 5, house: 'Розовый домик' },
  { id: 'esport', name: 'Эспорт', species: 'cat', body: '#6f82b8', accent: '#f0d080', belly: '#eef2fb', tagColor: '#7fb0f0', voice: 300, home: { x: 21.5, z: 40.5 }, wander: 5, house: 'Синий дом' },
  { id: 'bud', name: 'Бад', species: 'lion', body: '#e6a24a', accent: '#8a5a2a', belly: '#f8e6c2', tagColor: '#f2b23a', voice: 240, home: { x: 15.5, z: 52.5 }, wander: 5, house: 'Жёлтый домик' },
];

export const VILLAGER_MAP = new Map<VillagerId, VillagerDef>(VILLAGERS.map((v) => [v.id, v]));

export function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Доброе утро.';
  if (hour >= 12 && hour < 18) return 'Добрый день.';
  if (hour >= 18 && hour < 23) return 'Добрый вечер.';
  return 'Ох, уже так поздно…';
}

export interface Script {
  lines: string[];
  choice?: { at: number; options: string[]; resolve: (i: number) => string[] };
  onEnd?: (picked: number) => void;
  gift?: ItemId;
  emote?: 'greet' | 'happy' | 'think';
}

export interface ScriptCtx {
  player: string;
  quest: QuestState;
  hour: number;
  rain: boolean;
  hasItem: (id: ItemId) => boolean;
}

/** Реплики о погоде — вставляются в начало разговора под дождём */
export const RAIN_LINES: Record<VillagerId, string> = {
  stella: 'Ох, какой ливень! Надеюсь, моя бумага для писем не отсыреет…',
  buck: 'Дождь, напарник? Настоящий ковбой дождя не боится! Но шляпу я всё-таки надел.',
  puddles: 'Ква-а! Дождик! Обожаю дождик! Лужи — лучшее, что придумала погода!',
  esport: 'Мяу. Шерсть намокнет. Категорически неудовлетворительно.',
  bud: 'Ррр! Грива намокла, но я всё равно великолепен!',
};

/** Реплики Стеллы — по мотивам оригинального ролика (поручение о бумаге для писем). */
export function stellaScript(ctx: ScriptCtx): Script {
  const p = ctx.player;
  if (ctx.quest === 'start') {
    return {
      lines: [
        greeting(ctx.hour),
        `Подождите-ка… Не может быть! Это вы, ${p}!`,
        'Где вы только пропадали? По-моему, я не видела вашего лица уже больше полугода! Ух ты.',
        `Так расскажите мне, ${p}, чем вы занимаетесь в последнее время?`,
        'Понимаю… Значит, у вас была веская причина прийти ко мне прямо сейчас, верно?',
        'Знаете, я уверена, что могу на вас рассчитать, когда мне нужна помощь.',
        'Дело в том, что Бак уже полгода не возвращает мою любимую бумагу для писем. Не могли бы вы сходить к нему и узнать, наконец, закончил ли он с ней?',
        'Знаю, это хлопотно, но не могли бы вы найти в себе желание сходить и забрать её для меня?',
      ],
      choice: {
        at: 7,
        options: ['Доверьте это мне!', 'Мне жаль…'],
        resolve: (i) => (i === 0 ? [`Удачи, ${p}! Уверена, вы сделаете всё как надо. Люблю!`] : ['Ох… Ну что ж. Если передумаете — я всегда здесь.']),
      },
      onEnd: (picked) => {
        if (picked === 0) ctx_setQuest('asked');
      },
      emote: 'greet',
    };
  }
  if (ctx.quest === 'asked') {
    return {
      lines: [
        `Бак живёт к западу от реки, за мостом, ${p}. Он немного рассеянный, но добрый.`,
        'Скажите, что бумага нужна мне срочно!',
      ],
      emote: 'think',
    };
  }
  if (ctx.quest === 'has_item') {
    return {
      lines: [
        'О боже, моя бумага! Вы правда её принесли!',
        `Теперь я наконец напишу это письмо. Спасибо вам огромное, ${p}!`,
        'Возьмите, это вам за хлопоты.',
      ],
      onEnd: () => {
        ctx_takeItem('stationery');
        ctx_addBells(800);
        ctx_setQuest('done');
      },
      gift: 'bells',
      emote: 'happy',
    };
  }
  return {
    lines: [`Бумага снова у меня, и я так счастлива! Спасибо ещё раз, ${p}.`, 'Обязательно заходите ещё!'],
    emote: 'happy',
  };
}

/** Реплики Бака (напарник в ковбойской манере). */
export function buckScript(ctx: ScriptCtx): Script {
  const p = ctx.player;
  if (ctx.quest === 'asked') {
    return {
      lines: [
        `Привет, ${p}! Как ваши дела?`,
        'Где это вы пропадали?',
        'Где вы сидели безвылазно последние семь месяцев, напарник? Что, в спячку впали?',
        'Впрочем, вам ведь что-то нужно, верно? Так что это?',
      ],
      choice: {
        at: 3,
        options: ['Бумага Стеллы…', 'Да так, просто…'],
        resolve: (i) => [
          ...(i === 1 ? ['Ха-ха, ну конечно. Вы ведь за бумагой Стеллы, да? Я знал.'] : []),
          'Нет-нет, я вовсе не забыл про неё. Честное слово! Я просто…',
          'Если я сейчас отдам вам это…',
          '…вы ведь сразу убежите, напарник? Спасибо за помощь! И не забывайте, напарник!',
        ],
      },
      onEnd: () => {
        ctx_giveItem('stationery');
        ctx_setQuest('has_item');
      },
      gift: 'stationery',
      emote: 'greet',
    };
  }
  if (ctx.quest === 'has_item') {
    return { lines: ['Ну что, вы уже отнесли бумагу Стелле? Скорее идите, она ждёт, напарник!'], emote: 'think' };
  }
  if (ctx.quest === 'done') {
    return { lines: [`Как жизнь, ${p}? Рад, что вы со Стеллой разобрались.`, 'Теперь она наконец перестанет мне писать гневные письма. Хе-хе.'], emote: 'happy' };
  }
  return {
    lines: [
      `Как дела, напарник? Люблю посидеть у дома и посмотреть на черешню.`,
      'Вы уже видели новый Nook \'n\' Go к востоку от реки? Красавец!',
    ],
    emote: 'greet',
  };
}

const GENERIC: Record<string, string[][]> = {
  puddles: [
    ['Привет! Я Падлс. Люблю дождь, лужи и поболтать.', 'Говорят, если трясти деревья, можно найти колокольчики. Надо попробовать!', 'Ой, мне пора. Пока-пока!'],
    ['Ква. Сегодня такая хорошая погода, правда?', 'Я всё утро считала цветы у пруда. Сбилась после двадцати.', 'Ладно, увидимся!'],
    ['Вы не видели мою любимую лужу? Она была где-то здесь…', 'А, вот же она. Хорошего дня, {p}!'],
  ],
  esport: [
    ['Мяу. Я Эспорт. Спортом занимаюсь… в основном глазами.', 'Вы не видели мой мяч? …Шучу. Я его не потерял, я его никогда не имел.', 'Ну всё, мяу, побежал.'],
    ['Привет, {p}. Я тут размышлял о смысле жизни.', 'Пришёл к выводу: он в сне после обеда. Мяу.', 'До встречи.'],
    ['Хм-м. По-моему, к востоку от реки вкуснее черешня.', 'Хотя я её не ем. Но вижу, что вкуснее.', 'Пока!'],
  ],
  bud: [
    ['Ррр! Привет, {p}. Я Бак… то есть Бад. Мы с Баком не родственники, если что.', 'Люблю рычать на закате. Это так расслабляет.', 'Ррр, пока!'],
    ['Добрый день! Хочешь совет? Никогда не спи под черешней.', 'Птицы думают, что ты тоже черешня. Плохо кончается.', 'Удачи!'],
  ],
};

export function genericScript(id: VillagerId, ctx: ScriptCtx): Script {
  const pool = GENERIC[id] ?? GENERIC.puddles;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  const gift: ItemId | undefined = Math.random() < 0.3 ? (['chair', 'table', 'lamp', 'gyroid'] as ItemId[])[Math.floor(Math.random() * 4)] : undefined;
  const lines = pick.map((l) => l.replace(/\{p\}/g, ctx.player));
  if (gift) lines.push('Держите, мне это не нужно. Хорошего дня!');
  return { lines, gift, onEnd: () => { if (gift) ctx_giveItem(gift); }, emote: 'greet' };
}

export function buildScript(id: VillagerId, ctx: ScriptCtx): Script {
  let script: Script;
  if (id === 'stella') script = stellaScript(ctx);
  else if (id === 'buck') script = buckScript(ctx);
  else script = genericScript(id, ctx);
  // Под дождём жители сначала комментируют погоду (индекс выбора сдвигается на 1!)
  if (ctx.rain && Math.random() < 0.7) {
    script = {
      ...script,
      lines: [RAIN_LINES[id], ...script.lines],
      choice: script.choice ? { ...script.choice, at: script.choice.at + 1 } : undefined,
    };
  }
  return script;
}

/* Эти хуки заполняет стор, чтобы реплики могли менять состояние игры. */
export const hooks: {
  setQuest: (q: QuestState) => void;
  giveItem: (id: ItemId) => void;
  takeItem: (id: ItemId) => void;
  addBells: (n: number) => void;
} = { setQuest: () => {}, giveItem: () => {}, takeItem: () => {}, addBells: () => {} };

function ctx_setQuest(q: QuestState) { hooks.setQuest(q); }
function ctx_giveItem(id: ItemId) { hooks.giveItem(id); }
function ctx_takeItem(id: ItemId) { hooks.takeItem(id); }
function ctx_addBells(n: number) { hooks.addBells(n); }
