import type { ItemId, LocationId } from './types';

/* Шина событий между 3D-сценой и UI. */
export interface EventMap {
  'tree:shake': { id: number; t: number };
  'weed:pull': { id: number; t: number };
  'item:pickup': { id: number; t: number };
  'item:drop': { item: ItemId; value: number; giftInside?: ItemId; giftValue?: number; t: number };
  'hole:dig': { gx: number; gz: number; t: number };
  'hole:fill': { gx: number; gz: number; t: number };
  'hole:bury': { gx: number; gz: number; item: ItemId; value?: number; t: number };
  'talk:start': { id: string; t: number };
  'talk:end': { id: string; t: number };
  'villager:emote': { id: string; kind: 'greet' | 'happy' | 'think'; t: number };
  'player:eat': { t: number };
  'player:happy': { t: number };
  'player:emote': { kind: 'happy' | 'shock' | 'think' | 'wave'; t: number };
  'player:unwrap': { t: number };
  'scene:warp': { to: LocationId; x: number; z: number; rot: number; greeting?: boolean };
  'flower:water': { gx: number; gz: number; t: number };
}

type Handler<K extends keyof EventMap> = (payload: EventMap[K]) => void;
const handlers = new Map<string, Set<(p: unknown) => void>>();

export function on<K extends keyof EventMap>(key: K, cb: Handler<K>): () => void {
  let set = handlers.get(key);
  if (!set) { set = new Set(); handlers.set(key, set); }
  const fn = cb as (p: unknown) => void;
  set.add(fn);
  return () => { set!.delete(fn); };
}

export function emit<K extends keyof EventMap>(key: K, payload: EventMap[K]) {
  const set = handlers.get(key);
  if (!set) return;
  for (const fn of set) {
    try { fn(payload); } catch (e) { console.error(e); }
  }
}
