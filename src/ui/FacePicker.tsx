import { useEffect, useState } from 'react';
import { useGame } from '../game/store';
import { audio } from '../game/audio';
import { CHR } from '../assets/chr/chrdata';
import eyeAtlasUrl from '../assets/chr/eye_atlas.png?url';
import { FACE_NAMES_BOY, FACE_NAMES_GIRL } from '../three/acPlayerModels';

// The atlas stores C4 palette indices as grayscale values 0, 17, ..., 255.
function buildFacePreviews(image: HTMLImageElement, rowStart: number, paletteHex: string): string[] {
  const source = document.createElement('canvas');
  source.width = image.naturalWidth;
  source.height = image.naturalHeight;
  const sourceCtx = source.getContext('2d', { willReadFrequently: true });
  if (!sourceCtx) return [];
  sourceCtx.drawImage(image, 0, 0);
  const atlas = sourceCtx.getImageData(0, 0, source.width, source.height).data;

  return Array.from({ length: 8 }, (_, face) => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const pixels = ctx.createImageData(64, 32);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 64; x++) {
        // e.0 is the neutral expression used for the game's selected face.
        const atlasPixel = (((rowStart + face) * 32 + y) * source.width + x) * 4;
        const index = Math.min(15, Math.round(atlas[atlasPixel] / 17));
        const dest = (y * 64 + x) * 4;
        const color = index * 8;
        pixels.data[dest] = parseInt(paletteHex.slice(color, color + 2), 16);
        pixels.data[dest + 1] = parseInt(paletteHex.slice(color + 2, color + 4), 16);
        pixels.data[dest + 2] = parseInt(paletteHex.slice(color + 4, color + 6), 16);
        pixels.data[dest + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    return canvas.toDataURL('image/png');
  });
}

export default function FacePicker() {
  const gender = useGame((s) => s.gender);
  const skinTone = useGame((s) => s.skinTone);
  const faceStyle = useGame((s) => s.faceStyle);
  const [previews, setPreviews] = useState<string[]>([]);
  const names = gender === 'girl' ? FACE_NAMES_GIRL : FACE_NAMES_BOY;

  useEffect(() => {
    let active = true;
    const image = new Image();
    image.onload = () => {
      if (active) setPreviews(buildFacePreviews(image, gender === 'girl' ? 8 : 0, CHR.palSkin[skinTone]));
    };
    image.src = eyeAtlasUrl;
    return () => { active = false; };
  }, [gender, skinTone]);

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12px] font-black text-teal">Выберите лицо</span>
        <span className="text-[11px] font-bold text-bark/60">{names[faceStyle]} · {faceStyle + 1}/8</span>
      </div>
      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
        {names.map((name, i) => (
          <button
            key={`${gender}-${i}`}
            type="button"
            title={`${name} (${i + 1}/8)`}
            aria-label={`Лицо: ${name}`}
            aria-pressed={faceStyle === i}
            onClick={() => { useGame.getState().setFaceStyle(i); audio.init(); audio.play('ui_move'); }}
            className={`flex min-w-0 flex-col items-center gap-0.5 rounded-xl border-2 px-1 py-1 transition-transform cursor-pointer hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3d8fe0] ${
              faceStyle === i ? 'border-[#3d8fe0] bg-white shadow-[0_2px_0_#3d8fe0]' : 'border-[#d4c9b5] bg-white/65 hover:border-[#74b0ec]'
            }`}
          >
            <span className="block w-full overflow-hidden rounded-md bg-[#ffbd94]" style={{ aspectRatio: '2 / 1' }}>
              {previews[i] && <img src={previews[i]} alt="" draggable={false} className="block h-full w-full object-contain" style={{ imageRendering: 'pixelated' }} />}
            </span>
            <span className="block max-w-full truncate text-[9px] font-black text-bark leading-tight">{name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}