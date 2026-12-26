export const rifle = { mag: 18, reserve: 54, body: 19, critical: 30, period: 0.109, reload: 1.33, range: 47 }
export const rules = {
  cycle: 15,
  quietStart: 3,
  masked: 6,
  use: 0.47,
  exit: 1.85,
  med: 55,
  healTime: 0.65,
  maxShooters: 2,
  commit: 0.38,
}
export const lure = { reach: 17, beats: 3, spacing: 0.78, inspect: 4.55, focus: 2.15, fov: 0.66 }
export const types = {
  scout: {
    calibrate: 1,
    lead: 0.34,
    name: '巡回機',
    eye: 1.09,
    health: 91,
    sight: 21,
    fov: 113,
    patrol: 1.62,
    hunt: 3.48,
    wind: 0.84,
    interval: 1.55,
    damage: 16,
    hue: 0xcb5031,
  },
  rush: {
    name: '追跡機',
    eye: 0.81,
    health: 68,
    sight: 15,
    fov: 98,
    patrol: 2.1,
    hunt: 4.55,
    wind: 0.65,
    interval: 1.12,
    damage: 13,
    hue: 0xffb233,
  },
  watch: {
    lead: 0.38,
    name: '監視機',
    eye: 1.43,
    health: 128,
    sight: 29,
    fov: 146,
    patrol: 1.04,
    hunt: 2.05,
    wind: 1.12,
    interval: 2.12,
    damage: 29,
    hue: 0x23979a,
  },
}
// Patrols are in world space. Upper floor points carry their own height.
export { default as patrols } from '../data/patrols.json' with { type: 'json' }
