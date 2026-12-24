/**
 * The small pictures of the practice runs, as SVG path data on a 32-unit square, so a card (SVG) and
 * the overlay in a fight (canvas) draw the same one: the robots, the gun parts, the places.
 * Each is a list of [path, meaning]; a meaning picks the colour where it is drawn.
 */
export const robots = {
  // The shooter: a gun arm.
  Sentinel: [["M12.6 6a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0M12 12h8v9h-8zM13 24v7M19 24v7M9 13l-2 8h-5"]],
  // The wall: a slab in front.
  Bastion: [["M16.6 6a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0M16 12h9v9h-9zM18 24v7M23 24v7"], ["M5 8h7v18H5z", "slab"]],
  // The runner: low, four legs, leaning in.
  Hound: [["M8 15l18-3v7l-18 2zM5 12l4 3v6l-6-1zM10 22l-4 8M14 21l-2 9M22 20l2 10M26 19l4 10"]],
  // The mender: a cross between two rotors.
  Wisp: [["M2 9h10M20 9h10M7 9v3l4 3M25 9v3l-4 3"], ["M16 10v12M10 16h12", "mend"]],
};
export const parts = {
  // An arrow out of the far side of a slab.
  pierce: [["M13 5h6v22h-6z"], ["M2 16h8M22 16h7M25 12l4 4-4 4", "act"]],
  // A bolt between two bodies.
  shock: [["M2 12h6v8H2zM24 12h6v8h-6z"], ["M18 5l-5 10h6l-5 12", "act"]],
  // A burst.
  burst: [["M16 11a5 5 0 1 0 .1 0"], ["M16 2v5M16 25v5M2 16h5M25 16h5M6 6l4 4M22 22l4 4M26 6l-4 4M10 22l-4 4", "act"]],
  // A shield with an arrow back up into it.
  drain: [["M16 3l11 4v9c0 7-5 11-11 13C10 27 5 23 5 16V7z"], ["M16 22V11M11 16l5-5 5 5", "act"]],
  // Two bodies close to each other.
  near: [["M4 9h7v14H4zM21 9h7v14h-7z"], ["M13 16h6M15 13l-2 3 2 3M17 13l2 3-2 3", "act"]],
  // From a step down onto one.
  high: [["M2 12h10v18M18 24h9v6h-9z"], ["M9 5l12 13M21 11v7h-7", "act"]],
};
// The parts of the run now (dusk/forms.js).
Object.assign(parts, {
  // One muzzle, three ways out.
  split: [["M2 12h7v8H2z"], ["M12 13L29 5M12 16h18M12 19l17 8", "act"]],
  // One line through two bodies.
  lance: [["M9 7h5v18H9zM20 7h5v18h-5z"], ["M1 16h29M26 12l4 4-4 4", "act"]],
  // From the one hit, a bolt to another.
  arc: [["M2 17h8v11H2zM22 17h8v11h-8z"], ["M6 13l6-9 2 7 5-7 2 6 5 3", "act"]],
  // A body with bombs on it.
  blast: [["M10 8h12v18H10z"], ["M10 13a3 3 0 1 0 .1 0M21 11a3 3 0 1 0 .1 0M17 20a3 3 0 1 0 .1 0M4 6l3 3M28 6l-3 3M4 28l3-3M28 28l-3-3", "act"]],
  // A crystal.
  frost: [["M16 2v28M4 9l24 14M28 9L4 23"], ["M12 4l4 4 4-4M12 28l4-4 4 4M4 14l5-2-1-5M28 18l-5 2 1 5", "act"]],
  // An arm over the shoulder, shooting along.
  thief: [["M4 30v-8h10v8M6 16a3 3 0 1 0 6 0a3 3 0 1 0-6 0"], ["M16 5h9v5h-9zM25 7.5h5M13 12l3-2", "act"]],
});
// The two things laid over a run: a cell swelling over a robot's head, and a part that goes on to the next.
export const marks = {
  cell: [["M10 20h12v10H10z"], ["M16 5a5 5 0 1 0 .1 0M6 4l3 3M26 4l-3 3M4 12h4M24 12h4", "slab"]],
  keep: [["M5 13h22v14H5z"], ["M16 3v16M11 14l5 5 5-5", "act"]],
};
export const grounds = {
  // Low roofs side by side.
  town: [["M2 17l7-6 7 6v11H4V16M16 17l7-6 7 6M28 16v12H16M8 28v-6h4v6"]],
  // A keep of three roofs.
  castle: [["M16 2l7 6H9zM11 8v4M21 8v4M5 17l6-5h10l6 5zM8 17v5M24 17v5M2 27l6-5h16l6 5zM6 27v3M26 27v3"]],
  // Two tanks and a walk between them.
  works: [["M3 8h9v22H3zM20 4h9v26h-9zM12 16h8M12 20h8M3 13h9M20 10h9"]],
};
export const svg = (glyph, label = "") =>
  `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${label ? `aria-label="${label}"` : 'aria-hidden="true"'}>${glyph
    .map(([d, mean]) => `<path${mean ? ` class="gl-${mean}"` : ""} d="${d}"/>`)
    .join("")}</svg>`;
