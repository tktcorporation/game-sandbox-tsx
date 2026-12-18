export type Tape = { v: 1; ticks: number; frames: number[][] };
type Raid = {
  t: number;
  front?: number;
  limit?: number;
  entry: number;
  end: string;
  a: boolean;
  b: boolean;
  reached: boolean;
  core: number;
  p: { streetKills?: number; kills?: number; hits?: number; shots?: number; taken: number; hp: number };
  enemies: {
    type: string;
    hp: number;
    dealt: number;
    spotted?: boolean;
    shared?: number;
    chased?: number;
    blocked?: number;
  }[];
  events: [number, string, number?][];
  path: [number, number][];
};
export function capture(g: object, keys: Record<string, boolean>): asserts g is { tape: Tape };
export function checkpoint(g: object): void;
export function replay(
  specs: unknown,
  entry: unknown,
  tape: unknown,
  training?: unknown,
  retreated?: boolean,
  rules?: number,
): Raid;

export function restore(specs: unknown, entry: unknown, tape: unknown, training?: unknown, rules?: number): Raid;
