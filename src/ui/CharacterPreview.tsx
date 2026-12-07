import { useEffect, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { createPlayerRig, animatePlayerRig, type AcPlayerRig } from '../three/acPlayerModels';

function PreviewRig() {
  const gender = useGame((s) => s.gender);
  const boyHair = useGame((s) => s.boyHair);
  const variant = useGame((s) => s.boyHeadVariant);
  const color = useGame((s) => s.boyHairColor);
  const face = useGame((s) => s.faceStyle);
  const skin = useGame((s) => s.skinTone);
  const shoe = useGame((s) => s.shoeStyle);
  const shirt = useGame((s) => s.shirtPattern);
  const [rig, setRig] = useState<AcPlayerRig | null>(null);

  useEffect(() => {
    let cancelled = false;
    let created: AcPlayerRig | null = null;
    createPlayerRig(gender, { style: boyHair, variant, color, face, skin, shoe }).then((r) => {
      if (cancelled) { r.dispose(); return; }
      created = r;
      r.setPattern(shirt);
      setRig(r);
    });
    return () => { cancelled = true; created?.dispose(); setRig(null); };
    // Внешность в превью фиксируется после трёх ответов; пол пересобирает риг.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gender]);

  useEffect(() => {
    rig?.setAppearance({ style: boyHair, variant, color, face, skin, shoe });
  }, [rig, boyHair, variant, color, face, skin, shoe]);
  useEffect(() => { rig?.setPattern(shirt); }, [rig, shirt]);

  useFrame(({ clock }) => {
    if (!rig) return;
    const t = clock.elapsedTime;
    rig.group.rotation.y = Math.sin(t * 0.7) * 0.28;
    animatePlayerRig(rig, {
      phase: 0, moving: false, running: false, speedRatio: 0, skidding: false, turnBank: 0,
      baseY: 0, holdingTool: null, fishingState: 'idle', action: null, talking: false,
      happyT: -1, emote: null, t, blinkTex: t % 4.2 > 4.02 ? 'closed' : 'open', mouthOpen: false,
    });
  });

  return rig ? <primitive object={rig.group} /> : null;
}

/** Живой 3D-бюст персонажа после вопросов Ровера. */
export default function CharacterPreview() {
  return (
    <div className="ac-character-preview">
      <div className="ac-character-preview-title">This is you!</div>
      <Canvas dpr={[1, 1.5]} camera={{ fov: 30, near: 0.1, far: 20, position: [0, 1.05, 4.2] }} gl={{ antialias: true, toneMapping: THREE.NoToneMapping }} onCreated={({ camera }) => camera.lookAt(0, 0.82, 0)}>
        <color attach="background" args={['#dff2ef']} />
        <hemisphereLight args={['#fff9e8', '#7d9c8c', 1.7]} />
        <directionalLight position={[2, 4, 3]} intensity={1.4} color="#fff2d2" />
        <PreviewRig />
      </Canvas>
    </div>
  );
}
