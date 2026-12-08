/* Живой 3D-бюст персонажа для окна карманов: та же модель Animal Crossing: City Folk,
   что и в городе, — с выбранной причёской, лицом, цветом волос, тоном кожи, обувью, нарядом и инструментом. */
import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { animatePlayerRig, createPlayerRig, type AcPlayerRig } from '../three/acPlayerModels';
import { HandheldTool } from '../three/Player';
import type { ToolId } from '../game/types';

const _handPos = new THREE.Vector3();

function BustModel({ rig, tool }: { rig: AcPlayerRig; tool: ToolId | null }) {
  const root = useRef<THREE.Group>(null);
  const toolRef = useRef<THREE.Group>(null);
  const st = useRef({ nextBlink: 1.4, blinkStart: -10 });

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const s = st.current;
    if (t >= s.nextBlink) {
      s.blinkStart = t;
      s.nextBlink = t + 2.2 + Math.random() * 2.6;
    }
    const be = t - s.blinkStart;
    const blinkTex: 'open' | 'half' | 'closed' =
      be < 0 ? 'open' : be < 0.045 ? 'half' : be < 0.13 ? 'closed' : be < 0.175 ? 'half' : 'open';
    // Медленно поворачиваем бюст, чтобы было видно причёску со всех сторон
    if (root.current) root.current.rotation.y = Math.sin(t * 0.55) * 0.45;
    animatePlayerRig(rig, {
      phase: 0,
      moving: false,
      running: false,
      speedRatio: 0,
      skidding: false,
      turnBank: 0,
      baseY: 0,
      holdingTool: tool,
      fishingState: 'idle',
      action: null,
      talking: false,
      happyT: -1,
      emote: null,
      t,
      blinkTex,
      mouthOpen: false,
    });
    if (toolRef.current && root.current) {
      rig.toolAnchor.getWorldPosition(_handPos);
      root.current.worldToLocal(_handPos);
      toolRef.current.position.copy(_handPos);
    }
  });

  return (
    <group ref={root}>
      <primitive object={rig.group} />
      {tool && (
        <group ref={toolRef}>
          <HandheldTool tool={tool} />
        </group>
      )}
    </group>
  );
}

export default function PlayerBust({ size = 96 }: { size?: number }) {
  const gender = useGame((s) => s.gender);
  const boyHair = useGame((s) => s.boyHair);
  const boyHeadVariant = useGame((s) => s.boyHeadVariant);
  const boyHairColor = useGame((s) => s.boyHairColor);
  const faceStyle = useGame((s) => s.faceStyle);
  const skinTone = useGame((s) => s.skinTone);
  const shoeStyle = useGame((s) => s.shoeStyle);
  const shirtPattern = useGame((s) => s.shirtPattern);
  const equippedTool = useGame((s) => s.equippedTool);

  const [rig, setRig] = useState<AcPlayerRig | null>(null);

  useEffect(() => {
    let cancelled = false;
    let created: AcPlayerRig | null = null;
    const stNow = useGame.getState();
    void createPlayerRig(gender, {
      style: stNow.boyHair,
      variant: stNow.boyHeadVariant,
      color: stNow.boyHairColor,
      face: stNow.faceStyle,
      skin: stNow.skinTone,
      shoe: stNow.shoeStyle,
    }).then((r) => {
      if (cancelled) { r.dispose(); return; }
      created = r;
      const cur = useGame.getState();
      r.setAppearance({
        style: cur.boyHair,
        variant: cur.boyHeadVariant,
        color: cur.boyHairColor,
        face: cur.faceStyle,
        skin: cur.skinTone,
        shoe: cur.shoeStyle,
      });
      r.setPattern(cur.shirtPattern);
      setRig(r);
    });
    return () => { cancelled = true; created?.dispose(); setRig(null); };
  }, [gender]);

  useEffect(() => {
    rig?.setAppearance({
      style: boyHair,
      variant: boyHeadVariant,
      color: boyHairColor,
      face: faceStyle,
      skin: skinTone,
      shoe: shoeStyle,
    });
    rig?.setPattern(shirtPattern);
  }, [rig, boyHair, boyHeadVariant, boyHairColor, faceStyle, skinTone, shoeStyle, shirtPattern]);

  return (
    <div
      style={{ width: size, height: size }}
      className="relative rounded-full bg-[radial-gradient(circle_at_50%_38%,#d6efff,#6cb2ea_78%)] border-[4px] border-white shadow-[0_0_0_3px_#78b4f0] overflow-hidden shrink-0"
    >
      <Canvas
        dpr={[1, 2]}
        camera={{ fov: 22, near: 0.1, far: 20, position: [0, 1.08, 3.6] }}
        gl={{ antialias: true, alpha: true }}
        onCreated={({ camera }) => { camera.lookAt(0, 0.98, 0); }}
        style={{ width: '100%', height: '100%' }}
      >
        <hemisphereLight args={['#ffffff', '#b9b0c8', 1.5]} />
        <directionalLight position={[1.5, 3, 4]} intensity={1.25} color="#fff4e6" />
        {rig && <BustModel rig={rig} tool={equippedTool} />}
      </Canvas>
    </div>
  );
}
