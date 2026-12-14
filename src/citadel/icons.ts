const glyphs: Record<string, string> = {
  crest:
    '<path d="M20 1 24 14 38 20 24 24 20 39 16 24 2 20 16 14Z"/><circle cx="20" cy="20" r="12"/><path d="M6 6 14 10M34 6 26 10M6 34 14 30M34 34 26 30"/>',
  cup: '<path fill="currentColor" d="m20 3 12 5-2 16-10 11-10-11L8 8zm0 4-3 9-6 2 6 2 3 9 3-9 6-2-6-2z" fill-rule="evenodd"/><path d="M2 8q0 19 17 29M38 8q0 19-17 29M2 14l4-3M38 14l-4-3"/>',
  box: '<path fill="#a5faff" stroke="#daffff" d="M20 2 32 13 20 38 8 13Z"/><path stroke="none" fill="#5491ec" d="M8 13h24L20 38Z"/><path stroke="none" fill="#e9ffff" d="m20 2 4 11-4 23-5-23Z"/>',
  raid: '<path fill="currentColor" d="M6 4l6 2 20 23-3 3L7 11Z M34 4l-6 2L8 29l3 3 22-21Z"/><path stroke-width="3" d="m6 23 11 10M34 23 23 33M4 36l7-8m25 8-7-8"/>',
  map: '<path d="M2 29 13 14 21 20 28 15 38 30 27 35 16 31 2 35ZM16 31l1-8M27 35l-2-12"/><path fill="currentColor" d="M21 2 15 9 21 19 27 9Z"/>',
  army: '<path d="M7 32c0-14 26-14 26 0Z M3 28Q2 21 10 20M37 28q1-7-7-8"/><circle cx="20" cy="13" r="6"/><path d="M11 10a5 5 0 1 0 0 8m18-8a5 5 0 1 1 0 8"/>',
  log: '<path d="M20 34c-6-5-10-5-17-5V7q10-1 17 5 7-6 17-5v22c-7 0-11 0-17 5Zm0 0V12m-12 2 7 2m-7 3 7 2m10-5 7-2m-7 7 7-2"/>',
  sound: '<path d="M5 16h6l10-9v26l-10-9H5ZM26 14q6 6 0 12m5-17q11 11 0 22"/>',
  off: '<path d="M5 16h6l10-9v26l-10-9H5ZM26 15l10 10m0-10L26 25"/>',
  help: '<path stroke-width="3" d="M13 14a7 7 0 1 1 10 6q-3 1-3 5m0 5v1"/>',
  arrow: '<path d="M9 20H32M23 11l9 9-9 9"/>',
};
export const icon = (key: string) =>
  `<svg aria-hidden="true" viewBox="0 0 40 40" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${glyphs[key]}</svg>`;
export const insignia = `<svg class="insignia" viewBox="-150 -50 300 100" fill="none" stroke="currentColor">
<g id="wing"><path d="M-10 10Q-38 14-93-17q26 23 71 35M-15 14Q-49 12-68 5q30 17 47 15M-12 20l-34 1 21 6Z" fill="currentColor"/>
<path d="M-25 0H-136m76-4h-48M-25 7h-59"/><path fill="currentColor" d="M-99 0l-6-4-11 4 11 4Zm-41-3 6 3-6 3-6-3Z"/></g><use href="#wing" transform="scale(-1 1)"/>
<circle r="28"/><circle r="32" stroke-dasharray="32 18"/><ellipse rx="51" ry="14" transform="rotate(-27)"/>
<path fill="currentColor" fill-rule="evenodd" d="M0-49 8-9 33 0 8 8 0 45-8 8-33 0-8-9ZM0-22 5 0 0 21-5 0Z"/>
<path d="m-16-17 32 34m-32 0 32-34"/></svg>`;
