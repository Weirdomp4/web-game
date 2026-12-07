import { useEffect, useState } from 'react';
import DrumScene from './three/DrumScene';
import CityScene from './three/CityScene';
import DrumHUD from './ui/DrumHUD';
import ModelViewer from './ui/ModelViewer';
import ErrorBoundary from './ui/ErrorBoundary';
import { input } from './game/input';

/** Новая точка входа прототипа.
 *  Старый город сохранён в репозитории, но отключён от активной игры. */
export default function App() {
  const [cityMode, setCityMode] = useState(false);
  useEffect(() => {
    input.attach();
    input.setCapture(() => true);
    input.clearPressed();
  }, []);

  return (
    <ErrorBoundary>
      <div className="fixed inset-0 overflow-hidden">
        {cityMode ? <CityScene onExit={() => setCityMode(false)} /> : <><DrumScene /><DrumHUD /></>}
        <ModelViewer cityMode={cityMode} onEnterCity={() => setCityMode(true)} onExitCity={() => setCityMode(false)} />
      </div>
    </ErrorBoundary>
  );
}
