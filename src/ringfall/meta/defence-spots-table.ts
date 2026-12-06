/*
 * The places of each holding's defence (docs/ringfall/defence-layout.md), frozen from
 * `computeDefenceSpots()` in sim/defence.ts so the game and its screens read them without walking
 * the ground. Written by scripts/ringfall-defence-layout.ts (`--write`), which fails when this
 * file differs from what the map now gives.
 */
import type { SpotRole } from "./defence-layout";

export interface SpotRow {
  role: SpotRole;
  x: number;
  y: number;
  z: number;
  /** The direction a piece there watches (yaw, 0 = north / -z). */
  face: number;
}

export const DEFENCE_SPOT_TABLE: Readonly<Partial<Record<string, readonly SpotRow[]>>> = {
  wreck: [
    { role: "core", x: -7.6, y: -3, z: -937, face: 3.02 },
    { role: "gate", x: -5, y: -3, z: -915, face: 2.4 },
    { role: "high", x: -9, y: 18.3, z: -956, face: 3.04 },
    { role: "cover", x: -43, y: -2.9, z: -935.5, face: 2.07 },
    { role: "cover", x: 10.9, y: -3, z: -947.3, face: -2.68 },
    { role: "back", x: -13.8, y: -3, z: -959.9, face: 2.95 },
  ],
  station: [
    { role: "core", x: -240.9, y: 2.9, z: 347.1, face: -0.3 },
    { role: "gate", x: -247, y: 3, z: 327, face: 0.45 },
    { role: "high", x: -256, y: 6.4, z: 367, face: 0.22 },
    { role: "cover", x: -222.4, y: 3, z: 343.6, face: -0.98 },
    { role: "cover", x: -266, y: 3, z: 354.2, face: 0.61 },
    { role: "back", x: -228.9, y: 3, z: 370.8, face: -0.39 },
  ],
  waterworks: [
    { role: "core", x: 159.9, y: 2, z: 462, face: -0.04 },
    { role: "gate", x: 159, y: 2, z: 441, face: 0.33 },
    { role: "high", x: 141, y: 10.6, z: 476, face: 0.48 },
    { role: "cover", x: 168.3, y: 2, z: 465.7, face: -0.36 },
    { role: "cover", x: 140, y: 2, z: 469.1, face: 0.59 },
    { role: "back", x: 160.6, y: 2, z: 484.1, face: -0.04 },
  ],
  lodge: [
    { role: "core", x: -150.4, y: 8.9, z: -488, face: -0.12 },
    { role: "gate", x: -153, y: 9, z: -509, face: 0.08 },
    { role: "high", x: -130, y: 17.8, z: -465, face: -0.48 },
    { role: "cover", x: -126.6, y: 9, z: -491.1, face: -0.97 },
    { role: "cover", x: -182.1, y: 9, z: -478.2, face: 0.76 },
    { role: "back", x: -146.1, y: 9, z: -464.7, face: -0.15 },
  ],
  robotworks: [
    { role: "core", x: 851.9, y: 3.9, z: -624.7, face: 2.44 },
    { role: "gate", x: 867, y: 4, z: -607, face: 2.74 },
    { role: "high", x: 855, y: 20.4, z: -646, face: 2.84 },
    { role: "cover", x: 835.7, y: 4, z: -615, face: 1.82 },
    { role: "cover", x: 864.5, y: 4, z: -641.1, face: 3.07 },
    { role: "back", x: 838, y: 4, z: -641.1, face: 2.44 },
  ],
  highrise: [
    { role: "core", x: 940, y: 4, z: -151.3, face: -1.58 },
    { role: "gate", x: 919, y: 4, z: -151, face: -1.56 },
    { role: "high", x: 889, y: 12, z: -169.3, face: 2.12 },
    { role: "cover", x: 940.9, y: 4, z: -168, face: -2.23 },
    { role: "cover", x: 940.9, y: 4, z: -120, face: -0.62 },
    { role: "back", x: 976.6, y: 3.9, z: -152.4, face: -1.6 },
  ],
  powerplant: [
    { role: "core", x: 1023, y: 4, z: -330.5, face: -1.64 },
    { role: "gate", x: 1001, y: 4.1, z: -329, face: -1.54 },
    { role: "high", x: 1029, y: 17.2, z: -309.7, face: -0.97 },
    { role: "cover", x: 1024.9, y: 4, z: -356.3, face: -2.42 },
    { role: "cover", x: 1028.6, y: 4, z: -303.1, face: -0.82 },
    { role: "back", x: 1044.2, y: 4, z: -332.6, face: -1.65 },
  ],
  launchpad: [
    { role: "core", x: -1199.6, y: 5, z: 247, face: 0.12 },
    { role: "gate", x: -1197, y: 4.8, z: 225, face: 1.96 },
    { role: "high", x: -1207, y: 19, z: 258, face: 0.29 },
    { role: "cover", x: -1177.6, y: 8.8, z: 231.2, face: -1.26 },
    { role: "cover", x: -1203.2, y: 5, z: 238.4, face: 0.43 },
    { role: "back", x: -1202.6, y: 5.1, z: 271.8, face: 0.12 },
  ],
  fuel: [
    { role: "core", x: -1037.4, y: 8, z: 365.5, face: 1.05 },
    { role: "gate", x: -1019, y: 8, z: 355, face: 1.57 },
    { role: "high", x: -1053, y: 27.1, z: 393, face: 0.73 },
    { role: "cover", x: -1026.9, y: 8, z: 384.4, face: 0.26 },
    { role: "cover", x: -1055.1, y: 8, z: 341.4, face: 1.93 },
    { role: "back", x: -1061.2, y: 8, z: 383.1, face: 0.98 },
  ],
  radar: [
    { role: "core", x: -1035.4, y: 22, z: -372.3, face: 1.04 },
    { role: "gate", x: -1017, y: 22, z: -383, face: 2.88 },
    { role: "high", x: -1006, y: 34.6, z: -371.8, face: -0.78 },
    { role: "cover", x: -1027, y: 22, z: -353.8, face: 0.33 },
    { role: "cover", x: -1044.4, y: 22, z: -381.4, face: 1.51 },
    { role: "back", x: -1054.1, y: 22, z: -362.1, face: 1.06 },
  ],
};
