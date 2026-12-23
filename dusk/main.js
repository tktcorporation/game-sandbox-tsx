// Keep long presses on game controls out of mobile selection/callout menus.
for (const type of ["contextmenu", "selectstart"]) {
  document.addEventListener(type, (event) => {
    if (!matchMedia("(pointer: coarse)").matches) return;
    if (!event.target.closest?.('input, textarea, [contenteditable="true"]')) event.preventDefault();
  });
}

if (/[?&](range|encounter|gray)/.test(location.search)) import("./lab.js");
else {
  const portrait = matchMedia("(pointer: coarse) and (orientation: portrait) and (max-width: 600px)");
  const guide = document.querySelector("#rotate");
  let started = false;
  guide.oncancel = (event) => event.preventDefault();
  addEventListener(
    "keydown",
    (event) => {
      if (guide.open) event.stopImmediatePropagation();
    },
    true,
  );
  function orient() {
    if (portrait.matches) {
      if (!guide.open) {
        window.dispatchEvent(new Event("duskportrait"));
        guide.showModal();
      }
    } else {
      if (guide.open) guide.close();
      if (!started) {
        started = true;
        if (/[?&](duel|waves|run)/.test(location.search)) import("./duel.js");
        else import("./app.js");
      }
    }
  }
  portrait.addEventListener("change", orient);
  orient();
}
