/** Общие координаты вокзаля и автобуса для мира, заставки и коллизий.
 *  В City Folk автобус подъезжает вдоль X и останавливается севернее платформы:
 *  дверь у него на стороне +Z, поэтому пассажир выходит на юг к остановке. */
export const BUS_SCALE = 0.023;
export const BUS_STOP_SCALE = 0.04;

export const BUS_STOP = { x: 26.0, z: 6.35 } as const;
export const BUS_ARRIVAL = { x: 27.5, z: 4.25 } as const;
export const BUS_DOOR = { x: 27.35, z: 5.05 } as const;
export const BUS_EXIT = { x: 27.35, z: 6.35 } as const;

/** Габарит видимой платформы obj_busstop0 при BUS_STOP_SCALE. */
export const BUS_STOP_HALF_X = 1.95;
export const BUS_STOP_HALF_Z = 0.66;
export const BUS_STOP_HEIGHT = 0.025;
