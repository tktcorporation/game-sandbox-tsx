const glyphs: Record<string, string> = {
  crest: '<path d="M4 31V14L20 4l16 10v17l-16 6zM4 14l16 9 16-9M20 23v14M11 10l17 9v13M12 32V19l16-9"/>',
  cup: '<path d="M10 5h20v10q0 11-10 11T10 15ZM10 10H4q0 12 8 12m18-12h6q0 12-8 12M20 26v8M12 35h16"/>',
  box: '<path d="m3 14 17-9 17 9-17 9zM3 20l17 9 17-9M3 26l17 9 17-9"/>',
  raid: '<circle cx="20" cy="20" r="13"/><circle cx="20" cy="20" r="4"/><path d="M20 1v11m0 16v11M1 20h11m16 0h11"/>',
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
export const insignia = `<svg class="wordmark" role="img" aria-label="KEEP" viewBox="0 0 350 102" stroke="none" fill="currentColor">
<path d="M0 0h25v42L52 0h29L48 47l34 55H52L25 57v45H0zM87 0h76v21h-50v19h42v21h-42v20h50v21H87zM172 0h76v21h-50v19h42v21h-42v20h50v21h-76z"/>
<path fill-rule="evenodd" d="M257 0h66l15 15v40l-15 15h-40v32h-26zm26 21v28h25l5-5V26l-5-5z"/>
<path fill="#ff672e" d="M311 81h27v21h-27Z"/></svg>`;
