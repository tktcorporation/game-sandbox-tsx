const selectors = {
  home: ".top>*,.rail,.rail .word,#service span,#arrival,.baseLine>*",
  units: ".head>*,.bench,.turn>div:last-child",
  train: ".kw header>*,.kw-bench",
  scout: ".match header>*,.match aside,.match-units button,.match-map span,.match-map>div>div,.survey-camera",
  edit: ".tac header,.tac aside,.tac footer,.tac-map span,.tac-map>div>div,.tac-msg:not(:empty)",
  loss: ".kr header>div,.kr-brief,.kr-journey,.kr nav button,.kr footer button",
};
export function measureUI(page, key) {
  return page.evaluate(
    ({ selector }) => {
      for (const a of document.getAnimations())
        if (Number.isFinite(a.effect?.getTiming().iterations)) a.finish();
      const w = innerWidth,
        h = innerHeight;
      const boxes = [];
      for (const el of document.querySelectorAll(selector)) {
        if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
        const b = el.getBoundingClientRect();
        const x = Math.max(0, b.left),
          y = Math.max(0, b.top),
          right = Math.min(w, b.right),
          bottom = Math.min(h, b.bottom);
        if (right > x && bottom > y) boxes.push([x, y, right - x, bottom - y]);
      }
      // Union of clipped rectangles on a one CSS pixel mask.
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const ctx = c.getContext("2d");
      for (const r of boxes) ctx.fillRect(...r);
      const pixels = ctx.getImageData(0, 0, w, h).data;
      let area = 0;
      for (let i = 3; i < pixels.length; i += 4) area += pixels[i] / 255;
      return {
        w,
        h,
        percent: +((100 * area) / (w * h)).toFixed(2),
        boxes,
        overflow: [...document.querySelectorAll("button")]
          .filter((b) => b.checkVisibility() && b.scrollWidth > b.clientWidth + 2)
          .map((b) => b.textContent.trim()),
      };
    },
    { selector: selectors[key] },
  );
}
