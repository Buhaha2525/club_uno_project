/** Horloge injectable : permet aux tests de simuler le passage du temps (expiration, délais). */
export const CLOCK = Symbol('CLOCK');
export type Clock = () => Date;
export const systemClock: Clock = () => new Date();
