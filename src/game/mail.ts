/* Почта: ответы жителей на письма игрока и «фоновые» письма, которые приходят по расписанию. */
import type { ItemId, Letter, PendingReply, VillagerId } from './types';
import { VILLAGER_MAP } from './villagers';
import { FRUITS } from './items';

export const PAPER_OF: Record<VillagerId | 'nook', Letter['paper']> = {
  stella: 'cream', buck: 'sky', puddles: 'rose', esport: 'sky', bud: 'leaf', nook: 'leaf',
};

export function writerName(to: VillagerId | 'nook'): string {
  return to === 'nook' ? 'Том Нук' : (VILLAGER_MAP.get(to)?.name ?? 'Житель');
}

let mailUid = 1;
const uid = (p: string) => `${p}_${Date.now().toString(36)}_${mailUid++}`;

function snippet(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > 46 ? `${clean.slice(0, 46)}…` : clean;
}

const REPLIES: Record<VillagerId | 'nook', string[]> = {
  stella: [
    'Получила ваше письмо! Вы пишете: «{s}» — как мило, я перечитала дважды. У меня как раз чай с вишнёвым вареньем, жаль, что аромат по почте не передать!',
    'Спасибо за письмо, {p}! «{s}» — вы умеете поднять настроение. Заглядывайте в мою хижину у пруда — расскажете всё лично!',
    '{p}, ваше письмо пахнет настоящими приключениями! «{s}» — я прямо представила всё в лицах. Берегите себя и кушайте фрукты!',
  ],
  buck: [
    'Напарник {p}, письмо получил! «{s}» — крепко сказано, уважаю. Настоящий ковбой и пишёт по-настоящему!',
    'Йо-хо, {p}! «{s}» — ха! Вот это по-нашему, по-ковбойски. Приходите, покажу, как черешня поспевает, напарник!',
    'Напарник, вы пишете: «{s}». Прочёл вслух своей лошади — она одобрила. А у неё строгий вкус!',
  ],
  puddles: [
    'Ква! {p}, мне пришло письмо! «{s}» — я прыгала по лужам, когда читала, и теперь оно немного в капельках. Извини-извини!',
    '{p}! «{s}» — квакое чудесное письмо! Давай встретимся у пруда и расскажешь ещё, ква?',
    'Ура-ура, письмо от {p}! «{s}» — я перечитала четыре раза и показала лягушонкам. Они впечатлены, ква!',
  ],
  esport: [
    'Мяу. {p}, ваше письмо: «{s}». Обдумал. Вывод: вы интересный собеседник. Продолжайте в том же духе. Мяу.',
    '{p}, «{s}» — прочёл между двумя послеобеденными снами. Второе чтение назначено на завтра. Это высшая похвала, мяу.',
    'Хм. «{s}». Звучит как тренировка для ума. Я бы такое не осилил — я тренирую только глаза. Мяу. Но вам — зачёт.',
  ],
  bud: [
    'Ррр! {p}! «{s}» — прочёл и зарычал от удовольствия! Закат сегодня особенно хорош для таких новостей!',
    '{p}, письмо отличное! «{s}» — я повторял это на рассвете, и даже птицы притихли. Это успех, ррр!',
  ],
  nook: [
    'Уважаемый(ая) {p}! Благодарю за письмо! «{s}» — очень познавательно, да-да! В знак признательности прилагаю небольшой презент.',
    '{p}, спасибо, что пишете! «{s}» — я показал письмо Тимми и Томми, они тоже рады. Заходите в Nook \'n\' Go — товар уже ждёт!',
    'Дорогой(ая) {p}! «{s}» — чудесные новости, да-да! Клиенты, которые пишут письма, — лучшие клиенты. Примите мою благодарность!',
  ],
};

const SIGNS: Record<VillagerId | 'nook', string> = {
  stella: 'Всегда ваша, Стелла',
  buck: 'Ваш напарник, Бак',
  puddles: 'Ква-ква, Падлс',
  esport: 'С уважением и дремотой, Эспорт',
  bud: 'Ррр, Бад',
  nook: 'Ваш Том Нук',
};

function rollGift(to: VillagerId | 'nook'): { id: ItemId; value?: number } | undefined {
  if (Math.random() > 0.55) return undefined;
  if (to === 'nook') {
    if (Math.random() < 0.6) return { id: 'bells', value: 300 + Math.floor(Math.random() * 10) * 100 };
    const goods: ItemId[] = ['wall_brick', 'floor_stone', 'cake', 'aloe'];
    return { id: goods[Math.floor(Math.random() * goods.length)] };
  }
  const r = Math.random();
  if (r < 0.4) return { id: FRUITS[Math.floor(Math.random() * FRUITS.length)] };
  if (r < 0.75) return { id: 'bells', value: 100 + Math.floor(Math.random() * 8) * 100 };
  const goods: ItemId[] = ['chair', 'lamp', 'gyroid_green', 'aloe', 'table'];
  return { id: goods[Math.floor(Math.random() * goods.length)] };
}

/** Ответ жителя на письмо игрока */
export function buildReplyLetter(p: PendingReply, player: string): Letter {
  const pool = REPLIES[p.to] ?? REPLIES.stella;
  const body = (pool[Math.floor(Math.random() * pool.length)] ?? '')
    .replace(/\{s\}/g, snippet(p.text))
    .replace(/\{p\}/g, player);
  return {
    id: uid('reply'),
    from: writerName(p.to),
    header: `Здравствуй, ${player}!`,
    body,
    sign: SIGNS[p.to] ?? 'Сосед',
    read: false,
    paper: PAPER_OF[p.to] ?? 'cream',
    gift: rollGift(p.to),
  };
}

/* «Фоновые» письма — приходят раз в игровой день для живости мира. */
const AMBIENT: ((player: string, town: string) => Omit<Letter, 'id' | 'read'>)[] = [
  (player, town) => ({
    from: 'Мама',
    header: `Милый(ая) ${player}!`,
    body: `Как поживает мой любимый житель «${town}»? У нас тут похолодало, а у вас, надеюсь, солнечно. Посылаю немного фруктов — не забывай перекусывать между делами!`,
    sign: 'Целую, Мама',
    paper: 'rose',
    gift: { id: FRUITS[Math.floor(Math.random() * FRUITS.length)], value: undefined },
  }),
  (player) => ({
    from: 'Чип',
    header: `Эй, ${player}!`,
    body: 'Ночью видел, как у реки светились поплавки — значит, клёв будет знатный! Держи на удочку и не пропусти поклёвку: подсекать надо в ту же секунду!',
    sign: 'Рыбак Чип',
    paper: 'sky',
    gift: { id: 'bells', value: 300 + Math.floor(Math.random() * 5) * 100 },
  }),
  (player, town) => ({
    from: 'Мэрия',
    header: `Уважаемый(ая) ${player}!`,
    body: `Напоминаем: сорняки в «${town}» сами себя не вырвут! Город, в котором чисто, — город, в котором хочется жить. Спасибо, что заботитесь о нашем общем доме.`,
    sign: 'Секретарь мэрии',
    paper: 'leaf',
  }),
  (player) => ({
    from: 'Падлс',
    header: `Ква-привет, ${player}!`,
    body: 'Я сегодня насчитала у пруда целых двенадцать луж и одну очень важную лягушку (это я). Если пойдёт дождь — приходи, покажу лучшую лужу в городе. Ква!',
    sign: 'Твоя соседка Падлс',
    paper: 'rose',
  }),
  (player, town) => ({
    from: 'Том Нук',
    header: `Уважаемый(ая) ${player}!`,
    body: `Спешу сообщить: в Nook \'n\' Go обновление полок каждый день! Рыбу и фрукты скупаю по-прежнему щедро. Ваш вклад в экономику «${town}» бесценен, да-да!`,
    sign: 'Ваш Том Нук',
    paper: 'leaf',
    gift: Math.random() < 0.4 ? { id: 'sapling' } : undefined,
  }),
];

export function ambientLetter(day: number, player: string, town: string): Letter {
  const make = AMBIENT[day % AMBIENT.length] ?? AMBIENT[0];
  return { id: uid('amb'), read: false, ...make(player, town) };
}
