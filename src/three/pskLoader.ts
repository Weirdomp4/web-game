/* Парсер бинарного формата Unreal ActorX (.psk):
   читает чанки ACTRHEAD, PNTS0000, VTXW0000, FACE0000, MATT0000, REFSKELT.
   Подходит как для причёсок (Boy head), так и для будущих моделей шапок/девочек в .psk. */

export interface PskWedge {
  pointIndex: number;
  u: number;
  v: number;
  matIndex: number;
}

export interface PskFace {
  w0: number;
  w1: number;
  w2: number;
  matIndex: number;
  auxMatIndex: number;
  smoothingGroup: number;
}

export interface PskBone {
  name: string;
  parentIndex: number;
  quat: [number, number, number, number];
  pos: [number, number, number];
}

export interface PskData {
  points: [number, number, number][];
  wedges: PskWedge[];
  faces: PskFace[];
  materials: string[];
  bones: PskBone[];
}

function readAscii(bytes: Uint8Array, offset: number, maxLen: number): string {
  let end = offset;
  const limit = Math.min(bytes.length, offset + maxLen);
  while (end < limit && bytes[end] !== 0) end++;
  let out = '';
  for (let i = offset; i < end; i++) out += String.fromCharCode(bytes[i]);
  return out.trim();
}

export function decodeBase64Bytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function parsePsk(bytes: Uint8Array): PskData {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const points: [number, number, number][] = [];
  const wedges: PskWedge[] = [];
  const faces: PskFace[] = [];
  const materials: string[] = [];
  const bones: PskBone[] = [];

  let pos = 0;
  while (pos + 32 <= bytes.length) {
    const id = readAscii(bytes, pos, 20);
    const dataSize = view.getInt32(pos + 24, true);
    const dataCount = view.getInt32(pos + 28, true);
    pos += 32;
    const byteLen = dataSize * dataCount;
    if (byteLen < 0 || pos + byteLen > bytes.length) break;

    if (id === 'PNTS0000' && dataSize >= 12) {
      for (let i = 0; i < dataCount; i++) {
        const o = pos + i * dataSize;
        points.push([
          view.getFloat32(o, true),
          view.getFloat32(o + 4, true),
          view.getFloat32(o + 8, true),
        ]);
      }
    } else if (id === 'VTXW0000' && dataSize >= 16) {
      const pointMask = points.length <= 65536 ? 0xffff : 0xffffffff;
      for (let i = 0; i < dataCount; i++) {
        const o = pos + i * dataSize;
        const pointIndex = (view.getUint32(o, true) & pointMask) >>> 0;
        const u = view.getFloat32(o + 4, true);
        const v = view.getFloat32(o + 8, true);
        const matIndex = view.getUint8(o + 12);
        wedges.push({ pointIndex, u, v, matIndex });
      }
    } else if (id === 'FACE0000' && dataSize >= 12) {
      const wide = dataSize >= 18;
      for (let i = 0; i < dataCount; i++) {
        const o = pos + i * dataSize;
        if (wide) {
          faces.push({
            w0: view.getUint32(o, true),
            w1: view.getUint32(o + 4, true),
            w2: view.getUint32(o + 8, true),
            matIndex: view.getUint8(o + 12),
            auxMatIndex: view.getUint8(o + 13),
            smoothingGroup: view.getInt32(o + 14, true),
          });
        } else {
          faces.push({
            w0: view.getUint16(o, true),
            w1: view.getUint16(o + 2, true),
            w2: view.getUint16(o + 4, true),
            matIndex: view.getUint8(o + 6),
            auxMatIndex: view.getUint8(o + 7),
            smoothingGroup: view.getInt32(o + 8, true),
          });
        }
      }
    } else if (id === 'MATT0000' && dataSize >= 64) {
      for (let i = 0; i < dataCount; i++) {
        materials.push(readAscii(bytes, pos + i * dataSize, 64));
      }
    } else if (id === 'REFSKELT' && dataSize >= 104) {
      for (let i = 0; i < dataCount; i++) {
        const o = pos + i * dataSize;
        bones.push({
          name: readAscii(bytes, o, 64),
          parentIndex: view.getInt32(o + 72, true),
          quat: [
            view.getFloat32(o + 76, true),
            view.getFloat32(o + 80, true),
            view.getFloat32(o + 84, true),
            view.getFloat32(o + 88, true),
          ],
          pos: [
            view.getFloat32(o + 92, true),
            view.getFloat32(o + 96, true),
            view.getFloat32(o + 100, true),
          ],
        });
      }
    }

    pos += byteLen;
  }

  return { points, wedges, faces, materials, bones };
}
