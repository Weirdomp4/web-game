import { useEffect, useRef, useState } from 'react';
import DrumScene from './three/DrumScene';
import CityScene from './three/CityScene';
import DrumHUD from './ui/DrumHUD';
import ModelViewer from './ui/ModelViewer';
import ErrorBoundary from './ui/ErrorBoundary';
import { input } from './game/input';
import MobileGameControls from './ui/MobileGameControls';

type GameMode = 'drum' | 'city' | 'test-map';

/** Новая точка входа прототипа.
 *  Старый город сохранён в репозитории, но отключён от активной игры. */
export default function App() {
  const [mode, setMode] = useState<GameMode>('drum');
  const gameRoot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    input.attach();
    input.setCapture(() => true);
    input.clearPressed();
  }, []);

  const exitToDrum = () => setMode('drum');
  return (
    <ErrorBoundary>
      <div ref={gameRoot} className="fixed inset-0 overflow-hidden">
        {mode === 'city' && <CityScene onExit={exitToDrum} />}
        {mode === 'test-map' && <CityScene onExit={exitToDrum} testMap />}
        {mode === 'drum' && <><DrumScene /><DrumHUD /></>}
        <ModelViewer
          cityMode={mode === 'city'}
          testMapMode={mode === 'test-map'}
          onEnterCity={() => setMode('city')}
          onExitCity={exitToDrum}
          onEnterTestMap={() => setMode('test-map')}
          onExitTestMap={exitToDrum}
        />
        <MobileGameControls fullscreenTarget={gameRoot} />
      </div>
    </ErrorBoundary>
  );
}
