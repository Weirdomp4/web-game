/* Оркестратор вступления City Folk: Ровер в неподвижном салоне → прибытие →
   высадка и прощание → отъезд → обучение камере → мэрия и Пелли →
   выбор дома → осмотр → Том Нук и ипотека → свободная игра. */
import { useGame } from './store';
import { audio } from './audio';
import { runtime, now } from './runtime';
import { emit } from './events';
import { assignPlayerHouse, getHomeExitPosition } from './world';
import { BUS_EXIT } from './layout';

const ROVER_TAG = '#c8e56a';
const PELLY_TAG = '#c8e56a';
const NOOK_TAG = '#a8e820';

export function startRoverTalk(onQuestionsDone: () => void) {
  const g = useGame.getState();
  g.say([
    'All righty! Sorry to keep you waiting!',
    "Aaah… life on your own… I know that's exactly what you're thinking. A fresh, new start and a whole new world of possibilities. How sweet is that?!",
    'Oh! SO sweet!',
    'Before we arrive, tell me a little about yourself!',
  ], 'Rover', ROVER_TAG, { onEnd: onQuestionsDone });
}

/** Точная реплика прощания Ровера из City Folk после высадки. */
export function startRoverFarewell(onEnd: () => void) {
  const g = useGame.getState();
  g.say([
    'All righty then! I hope we get a chance to chat again sometime!',
    'Head on over to the town hall before you do anything else!',
    'Bye-bye!',
  ], 'Rover', ROVER_TAG, { onEnd });
}

/** Оригинальные подписи управления камерой City Folk. */
export function startCameraTutorial(onEnd: () => void) {
  const g = useGame.getState();
  g.say([
    'Press 2 to open the Camera tab, then press 1 to take a picture!',
  ], undefined, undefined, { systemYellow: true, onEnd });
}

export function startOfficeTalk() {
  const g = useGame.getState();
  const p = g.playerName.trim() || 'neighbor';
  const town = g.townName.trim() || 'your town';
  g.say([
    `Welcome to ${town}, ${p}! My name is Pelly, and I work here at the town hall.`,
    'Let us take a look at where you will be living…',
    'There are four empty houses in town, and you may choose any one of them.',
    'Each one is in a different acre, so think about where you would like to live!',
    'Would you like to see the map?',
  ], 'Pelly', PELLY_TAG, {
    onEnd: () => useGame.getState().setIntroStage('pick_house'),
  });
}

export function startHousePreview() {
  const g = useGame.getState();
  g.setIntroStage('house_preview');
  g.say([
    'So this is your new home!',
    'It is a bit small now, but I hear it can be expanded later.',
    'That stereo is a moving-in gift from Tom Nook. Why not turn it on?',
    'Tom Nook is waiting outside. Go on and have a look around!',
  ], undefined, undefined, { systemYellow: true });
}

export function startNookTalk() {
  const g = useGame.getState();
  const p = g.playerName.trim() || 'neighbor';
  const town = g.townName.trim() || 'your town';
  g.setIntroStage('nook_talk');
  g.say([
    `Aaah, hello! You must be ${p}!`,
    `Yes, yes, I have been hearing so very much about you! Welcome to ${town}!`,
    'My name is Tom Nook, and I run a shop here in town.',
    'So, how is the house? Hmm. Yes! You have decided on a fine house.',
    'The price is 19,800 bells! But do not worry—you can work it off at my shop, yes?',
    'Shall we make it official?',
  ], 'Tom Nook', NOOK_TAG, {
    choice: {
      at: 5,
      options: ["I'll take it!", 'Keep looking...'],
      resolve: (picked) => picked === 1 ? ['Of course! Have a look at the other houses before you decide, yes?'] : [],
    },
    onEnd: (picked) => {
      if (picked === 0) finishIntro();
      else {
        assignPlayerHouse(null);
        useGame.setState({ homeHouseId: null });
        const s = useGame.getState();
        s.setIntroStage('office_talk');
        s.warpTo('office', 0, 2.1, Math.PI, () => s.setIntroStage('pick_house'));
      }
    },
  });
}

function finishIntro() {
  const st = useGame.getState();
  st.setIntroStage('done');
  useGame.setState({
    phase: 'playing', location: 'town', paused: false, mapOpen: false,
    inventoryOpen: false, boardOpen: false, dialogue: null, prompt: '',
  });
  st.setQuest('start');
  st.save();
  emit('player:happy', { t: now() });
  audio.play('bells');
  st.showToast('Добро пожаловать домой! Сохранение доступно у гироида.', 'present');
}

export function afterBusExit() {
  const g = useGame.getState();
  runtime.player.x = BUS_EXIT.x;
  runtime.player.z = BUS_EXIT.z;
  runtime.player.rot = -0.43;
  runtime.player.vx = 0;
  runtime.player.vz = 0;
  runtime.camera.snap = true;
  g.setIntroStage('walk_to_office');
  audio.setBgmMode('town');
  g.showToast('Цель: дойдите до мэрии. Карта города — M.');
}

export function onOfficeEnterDuringIntro(): boolean {
  const g = useGame.getState();
  if (g.introStage === 'walk_to_office') {
    g.setIntroStage('office_talk');
    startOfficeTalk();
    return true;
  }
  return false;
}

export function onPlayerHouseEnterDuringIntro(): boolean {
  const g = useGame.getState();
  if (g.introStage !== 'walk_to_house') return false;
  g.warpTo('home', 0, 2.25, Math.PI, startHousePreview);
  return true;
}

export function onPlayerHouseExitDuringIntro(): boolean {
  const g = useGame.getState();
  if (g.introStage !== 'house_preview') return false;
  const exit = getHomeExitPosition();
  g.warpTo('town', exit.x, exit.z, exit.rot, startNookTalk);
  return true;
}
