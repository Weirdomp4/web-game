import { useEffect, useRef, useState } from 'react';
import DrumScene from './three/DrumScene';
import CityScene from './three/CityScene';
import DrumHUD from './ui/DrumHUD';
import ModelViewer from './ui/ModelViewer';
import ErrorBoundary from './ui/ErrorBoundary';
import { input } from './game/input';
import MobileGameControls from './ui/MobileGameControls';

/** Новая точка входа прототипа.
 *  Старый город сохранён в репозитории, но отключён от активной игры. */
export default function App() {
  const [cityMode, setCityMode] = useState(false);
  const gameRoot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    input.attach();
    input.setCapture(() => true);
    input.clearPressed();
  }, []);

  return (
    <ErrorBoundary>
      <div ref={gameRoot} className="fixed inset-0 overflow-hidden">
        {cityMode ? <CityScene onExit={() => setCityMode(false)} /> : <><DrumScene /><DrumHUD /></>}
        <ModelViewer cityMode={cityMode} onEnterCity={() => setCityMode(true)} onExitCity={() => setCityMode(false)} />
        <MobileGameControls fullscreenTarget={gameRoot} />
      </div>
    </ErrorBoundary>
  );
}
