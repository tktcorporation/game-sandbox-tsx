import type { replay } from "./replay.js";
export const bounty: number;
export function challenge(specs: { type: string }[]): {
  label: string;
  met: (g: ReturnType<typeof replay>) => boolean;
};
