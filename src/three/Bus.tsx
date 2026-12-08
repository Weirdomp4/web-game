import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { applyStrAnim, buildStrRig, strReady, loadStrAssets } from './strModels';
import { BUS_SCALE } from '../game/layout';

export { BUS_SCALE, BUS_STOP_SCALE } from '../game/layout';

function useStrReady() {
  const [ready, setReady] = useState(strReady());
  useEffect(() => {
    let live = true;
    if (!ready) loadStrAssets().then(() => { if (live) setReady(true); }).catch(console.error);
    return () => { live = false; };
  }, [ready]);
  return ready;
}

/** Статичный автобус для заглавного экрана. После вступления он уезжает
 *  и в городе не остаётся: настоящая поездка показана только в cutscene. */
export function AnimatedBus() {
  const ready = useStrReady();
  const rig = useMemo(() => (ready ? buildStrRig('obj_bus', { scale: BUS_SCALE }) : null), [ready]);
  const applied = useRef(false);
  useFrame(() => {
    if (rig && !applied.current) {
      applyStrAnim(rig, 'obj_bus_arrive', 1);
      applied.current = true;
    }
  });
  return rig ? <primitive object={rig.group} /> : null;
}

/** Оригинальный салон obj_bus: полный наружный меш с двухсторонним
 *  оригинальным материалом плюс настоящий интерьер m_bus_ind.
 *  Процедурльных стен, текстур-заглушек и модели Ровера из фигур нет. */
export function BusInteriorModel() {
  const ready = useStrReady();
  const rig = useMemo(() => (ready ? buildStrRig('obj_bus', { scale: BUS_SCALE, interior: true }) : null), [ready]);
  useFrame(({ clock }) => {
    // Медленный idle оригинального клипа: автобус неподвижен, но кузов живёт.
    if (rig) applyStrAnim(rig, 'obj_bus_plyin', (clock.elapsedTime * 0.035) % 1);
  });
  return rig ? <primitive object={rig.group} /> : null;
}
