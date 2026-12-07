/**
 * What a `prop` box is, by its tint: the renderer draws each as that thing. Its own file so the
 * models (view/models.ts) can be drawn without loading the world (KEEP draws Ringfall's robots).
 */
export const PROP = { pallets: 0, sandbags: 1, barrier: 2, cab: 3, bed: 4, car: 5, rubble: 6, tarp: 7, board: 8, shelf: 9, counter: 10, bench: 11, bedroll: 12 } as const;
