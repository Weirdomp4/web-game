import type { IntroStage } from './types';

/** Сцены, в которых мир и управление игроком скрыты: сначала неподвижный салон
 *  с Ровером, затем прибытие, посадка/высадка и отъезд у остановки. */
export const INTRO_CUTSCENE_STAGES = [
  'rover_talk',
  'bus_arrive',
  'bus_open',
  'bus_exit',
  'rover_farewell',
  'bus_close',
  'bus_departure',
] as const satisfies readonly IntroStage[];

export function isIntroCutscene(stage: IntroStage): boolean {
  return (INTRO_CUTSCENE_STAGES as readonly string[]).includes(stage);
}
