import { useEffect, useRef, useState, type FormEvent } from 'react';
import { audio } from '../game/audio';
import { useGame } from '../game/store';
import { HousePickMap } from './Intro';
import CharacterPreview from './CharacterPreview';
import type { BoyHairStyle, HairColorId, ShirtPatternId } from '../game/types';

type RoverStep = 'clock' | 'clock_adjust' | 'name' | 'name_choice' | 'gender_confirm' | 'town' | 'town_confirm' | 'map' | 'excited' | 'house' | 'money' | 'summary';

const ROVER_TAG = '#c8e56a';
const BOY_HAIR: BoyHairStyle[] = ['boy00', 'boy01', 'boy02', 'boy03', 'boy04', 'boy05', 'boy06', 'boy07'];
const GIRL_HAIR: BoyHairStyle[] = ['boy00', 'boy05', 'boy01', 'boy04', 'boy08', 'boy09', 'boy10', 'boy11'];
const HAIR_COLORS: HairColorId[] = ['brown', 'pink', 'brown', 'lightbrown', 'brown', 'ginger', 'black', 'brown'];
const SHIRTS: ShirtPatternId[] = ['default', 'check', 'default', 'star', 'check', 'nook', 'default', 'check'];

function formatClock(minutes: number) {
  const h = Math.floor(minutes / 60) % 24, m = Math.floor(minutes % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function NameKeyboard({ value, onChange, onDone, town = false }: { value: string; onChange: (v: string) => void; onDone: () => void; town?: boolean }) {
  const [layout, setLayout] = useState<'ru' | 'en'>('ru');
  const inputRef = useRef<HTMLInputElement>(null);
  const rows = layout === 'ru'
    ? ['ЙЦУКЕНГШЩЗХЪ', 'ФЫВАПРОЛДЖЭ', 'ЯЧСМИТЬБЮ']
    : ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
  useEffect(() => { inputRef.current?.focus(); }, []);
  const put = (text: string) => {
    const chars = Array.from(value);
    if (chars.length >= 8) return;
    onChange([...chars, ...Array.from(text)].slice(0, 8).join(''));
    audio.play('ui_move');
  };
  const submit = (e: FormEvent) => { e.preventDefault(); if (value.trim()) onDone(); else audio.play('error'); };
  return (
    <form onSubmit={submit} className="ac-keyboard-window">
      <div className="ac-keyboard-rover">Rover</div>
      <div className="ac-keyboard-question">{town ? 'And what is your town called?' : 'What is your name?'}</div>
      <div className="ac-keyboard-screen">
        <input
          ref={inputRef}
          value={value}
          maxLength={8}
          onChange={(e) => onChange(Array.from(e.target.value).slice(0, 8).join(''))}
          placeholder={town ? 'Town name' : 'Your name'}
          aria-label={town ? 'Название города' : 'Имя жителя'}
          className="ac-keyboard-input"
          autoComplete="off"
          spellCheck={false}
        />
        <span className="ac-keyboard-count">{Array.from(value).length}/8</span>
      </div>
      <div className="ac-keyboard-layout">
        <button type="button" onClick={() => setLayout('ru')} className={layout === 'ru' ? 'active' : ''}>АБВ</button>
        <button type="button" onClick={() => setLayout('en')} className={layout === 'en' ? 'active' : ''}>ABC</button>
      </div>
      <div className="ac-keyboard-keys">
        {rows.map((row, ri) => (
          <div key={ri} className="ac-keyboard-row">
            {Array.from(row).map((letter) => (
              <button key={letter} type="button" onClick={() => put(letter)} className="ac-keyboard-key">{letter}</button>
            ))}
          </div>
        ))}
        <div className="ac-keyboard-row ac-keyboard-bottom">
          <button type="button" className="ac-keyboard-key wide" onClick={() => put(' ')}>Space</button>
          <button type="button" className="ac-keyboard-key wide" onClick={() => { onChange(Array.from(value).slice(0, -1).join('')); audio.play('ui_move'); }}>Backspace</button>
          <button type="submit" className="ac-keyboard-key done">Done</button>
        </div>
      </div>
    </form>
  );
}

function ClockAdjust({ onConfirm }: { onConfirm: () => void }) {
  const minutes = useGame((s) => s.minutes);
  const [offset, setOffset] = useState(0);
  const [dayOffset, setDayOffset] = useState(0);
  const date = new Date(Date.now() + dayOffset * 86400000);
  return (
    <div className="ac-clock-window">
      <div className="ac-keyboard-rover">Rover</div>
      <h2>Is the date and time correct?</h2>
      <div className="ac-clock-date">{date.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>
      <div className="ac-clock-time">{formatClock((minutes + offset + 1440) % 1440)}</div>
      <div className="ac-clock-controls">
        <button type="button" onClick={() => setOffset((v) => v - 15)}>− 15 min</button>
        <button type="button" onClick={() => setOffset((v) => v + 15)}>+ 15 min</button>
        <button type="button" onClick={() => setDayOffset((v) => v - 1)}>− day</button>
        <button type="button" onClick={() => setDayOffset((v) => v + 1)}>+ day</button>
      </div>
      <button type="button" className="btn btn-primary" onClick={() => { useGame.setState({ minutes: (minutes + offset + 1440) % 1440 }); audio.play('choice'); onConfirm(); }}>Perfect!</button>
    </div>
  );
}

/** Полный опрос Ровера в салоне автобуса, как в City Folk. */
export default function RoverSetup({ onComplete }: { onComplete: (name: string, town: string) => void }) {
  const [step, setStep] = useState<RoverStep>('clock');
  const [name, setName] = useState('');
  const [town, setTown] = useState('');
  const answers = useRef<number[]>([]);
  const started = useRef(false);
  const minutes = useGame((s) => s.minutes);

  const askClock = () => {
    const now = new Date();
    useGame.getState().say([
      `The date and time are ${now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} at ${formatClock(minutes)}.`,
      'Are the date and time correct?',
    ], 'Rover', ROVER_TAG, {
      choice: { at: 1, options: ['Yup!', 'Nope'], resolve: () => [] },
      onEnd: (picked) => { if (picked === 1) setStep('clock_adjust'); else askName(); },
    });
  };

  const askName = () => {
    setStep('name');
    useGame.getState().say(['Before we arrive, tell me a little about yourself!', 'What is your name?'], 'Rover', ROVER_TAG, { onEnd: () => setStep('name') });
  };

  const submitName = () => {
    const clean = name.trim();
    if (!clean) { audio.play('error'); return; }
    setStep('name_choice');
    useGame.getState().say([
      `${clean}. Nice name! I like it!`,
      'Does that name sound cool or cute?',
    ], 'Rover', ROVER_TAG, {
      choice: { at: 1, options: ['Cool, eh?', 'Cute, hm?', "That's not it."], resolve: () => [] },
      onEnd: (picked) => {
        if (picked === 2) { setName(''); askName(); return; }
        useGame.getState().setGender(picked === 0 ? 'boy' : 'girl');
        if (picked === 0) askBoyConfirm(); else askGirlConfirm();
      },
    });
  };

  const askBoyConfirm = () => {
    setStep('gender_confirm');
    useGame.getState().say(["It's masculine like you."], 'Rover', ROVER_TAG, {
      choice: { at: 0, options: ['I know!', "I'm not a boy!"], resolve: () => [] },
      onEnd: (picked) => { if (picked === 1) useGame.getState().setGender('girl'); askTown(); },
    });
  };

  const askGirlConfirm = () => {
    setStep('gender_confirm');
    useGame.getState().say(["It's fun and feminine, the perfect name for you."], 'Rover', ROVER_TAG, {
      choice: { at: 0, options: ['I know!', "I'm not a girl!"], resolve: () => [] },
      onEnd: (picked) => { if (picked === 1) useGame.getState().setGender('boy'); askTown(); },
    });
  };

  const askTown = () => {
    setStep('town');
    useGame.getState().say(['So, where are you headed?', 'What is your town called?'], 'Rover', ROVER_TAG, { onEnd: () => setStep('town') });
  };

  const submitTown = () => {
    const clean = town.trim();
    if (!clean) { audio.play('error'); return; }
    setStep('town_confirm');
    useGame.getState().say([`You're going to ${clean}?`], 'Rover', ROVER_TAG, {
      choice: { at: 0, options: ['Yup!', 'No!'], resolve: () => [] },
      onEnd: (picked) => { if (picked === 1) askTown(); else setStep('map'); },
    });
  };

  const askExcited = () => {
    setStep('excited');
    useGame.getState().say(["Aren't you excited about moving to a new town?"], 'Rover', ROVER_TAG, {
      choice: { at: 0, options: ['Oh, yeah!', 'Not really.'], resolve: () => [] },
      onEnd: (picked) => { answers.current = [picked]; askHouse(); },
    });
  };

  const askHouse = () => {
    setStep('house');
    useGame.getState().say(["You're dreaming about your new house, aren't you?"], 'Rover', ROVER_TAG, {
      choice: { at: 0, options: ["You're right.", 'Leave me alone!'], resolve: () => [] },
      onEnd: (picked) => { answers.current.push(picked); askMoney(); },
    });
  };

  const askMoney = () => {
    setStep('money');
    useGame.getState().say(['You have some money with you, right?'], 'Rover', ROVER_TAG, {
      choice: { at: 0, options: ['Oh, yeah!', 'Just a little...'], resolve: () => [] },
      onEnd: (picked) => {
        answers.current.push(picked);
        const [a, b, c] = answers.current;
        const index = a * 4 + b * 2 + c;
        const g = useGame.getState();
        g.setFaceStyle(index);
        g.setBoyHair((g.gender === 'girl' ? GIRL_HAIR : BOY_HAIR)[index]);
        g.setBoyHeadVariant('a');
        g.setBoyHairColor(HAIR_COLORS[index]);
        g.setShirtPattern(SHIRTS[index]);
        g.setShoeStyle(g.gender === 'girl' ? 9 : 10);
        setStep('summary');
        g.say([
          `Well, ${name.trim()}! Welcome to ${town.trim()}!`,
          'You look great! I think you will fit in just fine.',
          'Your bus is here! Come on, let us get off!',
        ], 'Rover', ROVER_TAG, { onEnd: () => onComplete(name.trim(), town.trim()) });
      },
    });
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    askClock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      {(step === 'name' || step === 'town') && (
        <NameKeyboard value={step === 'name' ? name : town} onChange={step === 'name' ? setName : setTown} onDone={step === 'name' ? submitName : submitTown} town={step === 'town'} />
      )}
      {step === 'clock_adjust' && <ClockAdjust onConfirm={askName} />}
      {step === 'map' && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/45 anim-fade px-3">
          <div className="text-center">
            <div className="ac-map-rover-line">Rover: «Here is your town! The Town Hall is marked, and there are four empty houses.»</div>
            <HousePickMap mode="preview" townName={town.trim()} onOk={askExcited} />
          </div>
        </div>
      )}
      {step === 'summary' && <CharacterPreview />}
    </>
  );
}
