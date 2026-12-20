let leaves = [],
  spreadStart = 0,
  turnLayer = null;
function clearSpread() {
  clearDetail();
  cancelAnimationFrame(pinchFrame);
  zoomStart = null;
  leaves = [];
  turnLayer?.remove();
  turnLayer = null;
  $("shell").replaceChildren();
  $("shell").classList.remove("spread");
}
function pageLabel() {
  return (
    (leaves.length > 1
      ? spreadStart + 1 + "–" + (spreadStart + 2)
      : String(pageNo + 1)) +
    " / " +
    total
  );
}
function turnPage(dir) {
  return go(spreadStart + dir * (prefs.spread ? 2 : 1));
}
function activateLeaf(target, refresh = true) {
  if (!target || (target.num === pageNo && target.el.id === "page" && refresh))
    return;
  for (let l of leaves) {
    for (let el of [l.el, l.scan, l.words, l.marks]) el.removeAttribute("id");
  }
  target.el.id = "page";
  target.scan.id = "scan";
  target.words.id = "words";
  target.marks.id = "marks";
  pageNo = target.num;
  pageW = target.width;
  pageH = target.height;
  redo = [];
  if (refresh) {
    meta.at = pageNo;
    savePosition(current);
    layout(false);
    paint();
  }
}
function paintOther(ctx) {
  for (let l of leaves) {
    if (l.num === pageNo) continue;
    let r = l.el.getBoundingClientRect(),
      a = ink.getBoundingClientRect();
    ctx.save();
    ctx.translate(r.left - a.left, r.top - a.top);
    ctx.scale(r.width / l.width, r.width / l.width);
    ctx.beginPath();
    ctx.rect(0, 0, l.width, l.height);
    ctx.clip();
    for (let s of meta.pages[l.num] || []) stroke(ctx, s);
    ctx.restore();
  }
}
let pageSlot = 0,
  zoomMode = "page",
  zoomStart = null;
function positionLeaves() {
  if (!leaves.length) return;
  const sc = $("scroller"),
    shell = $("shell"),
    cols = prefs.spread ? 2 : 1;
  let ratio = Math.max(...leaves.map((l) => l.height / l.width));
  if (!sc.clientWidth || !sc.clientHeight) return;
  let width = sc.clientWidth / cols;
  if (zoomMode === "page")
    scale = Math.min(1, sc.clientHeight / (width * ratio));
  if (zoomMode === "width") scale = 1;
  pageSlot = width * scale;
  const height = pageSlot * ratio;
  shell.classList.toggle("spread", !!prefs.spread);
  shell.style.width = pageSlot * cols + "px";
  shell.style.height = height + "px";
  shell.style.marginTop = Math.max(0, (sc.clientHeight - height) / 2) + "px";
  for (let [i, l] of leaves.entries()) {
    let k = pageSlot / l.width;
    l.el.style.cssText =
      "width:" +
      l.width +
      "px;height:" +
      l.height +
      "px;left:" +
      i * pageSlot +
      "px;top:" +
      (height - l.height * k) / 2 +
      "px;transform:scale(" +
      k +
      ")";
  }
  scheduleDetail();
  let b = $("zoomLabel");
  if (b) b.textContent = Math.round(scale * 100) + " %";
}
function anchorAt(x, y) {
  let r = $("shell").getBoundingClientRect();
  return [(x - r.left) / r.width, (y - r.top) / r.height];
}
function zoomAt(value, x, y, anchor) {
  if (!leaves.length || loading || !Number.isFinite(value)) return;
  const sc = $("scroller"),
    box = sc.getBoundingClientRect();
  x ??= box.left + sc.clientWidth / 2;
  y ??= box.top + sc.clientHeight / 2;
  let [a, b] = anchor || anchorAt(x, y);
  zoomMode = "manual";
  scale = Math.max(0.08, Math.min(6, value));
  positionLeaves();
  const r = $("shell").getBoundingClientRect();
  sc.scrollBy(r.left + a * r.width - x, r.top + b * r.height - y);
  later();
}
function fitBook(mode) {
  zoomMode = mode;
  positionLeaves();
  $("scroller").scrollTo(0, 0);
  later();
}
function zoomMenu() {
  let d = modal("Масштаб страницы");
  d.classList.add("actionMenu");
  action(d, "maximize-2", "Вся страница", () => fitBook("page"));
  action(d, "columns-3", "По ширине", () => fitBook("width"));
  for (let k of [0.75, 1, 1.25, 1.5, 2, 3])
    action(d, "zoom-in", Math.round(k * 100) + " %", () => zoomAt(k));
  cancelRow(d);
}
function zoomControls() {
  let b = btn("", "Масштаб", zoomMenu, false, Math.round(scale * 100) + " %");
  b.id = "zoomLabel";
  return [
    btn("zoom-out", "Уменьшить", () => zoomAt(scale / 1.2)),
    b,
    btn("zoom-in", "Увеличить", () => zoomAt(scale * 1.2)),
  ];
}
let pinchFrame = 0;
function pinchStart(e) {
  if (!leaves.length || e.touches.length !== 2 || active?.pen) return;
  let [a, b] = e.touches,
    x = (a.clientX + b.clientX) / 2,
    y = (a.clientY + b.clientY) / 2;
  zoomStart = {
    dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
    scale,
    anchor: anchorAt(x, y),
  };
  startTouch = null;
}
function pinchMove(e) {
  if (!zoomStart || e.touches.length !== 2) return;
  if (e.cancelable) e.preventDefault();
  let [a, b] = e.touches,
    x = (a.clientX + b.clientX) / 2,
    y = (a.clientY + b.clientY) / 2;
  let z =
      (zoomStart.scale *
        Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) /
      zoomStart.dist,
    anchor = zoomStart.anchor;
  cancelAnimationFrame(pinchFrame);
  pinchFrame = requestAnimationFrame(() => zoomAt(z, x, y, anchor));
}
for (let node of [$("scroller"), ink]) {
  node.addEventListener("touchstart", pinchStart, { passive: true });
  node.addEventListener("touchmove", pinchMove, { passive: false });
  for (let name of ["touchend", "touchcancel"])
    node.addEventListener(name, () => (zoomStart = null), { passive: true });
  node.addEventListener(
    "wheel",
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomAt(scale * Math.exp(-e.deltaY * 0.002), e.clientX, e.clientY);
    },
    { passive: false },
  );
}
$("scroller").ondblclick = (e) => {
  if (
    mode !== "pan" ||
    !getSelection().isCollapsed ||
    e.target.closest(".mark")
  )
    return;
  scale > 1 ? fitBook(prefs.fit) : zoomAt(2, e.clientX, e.clientY);
};
function leafForPoint(e) {
  if (current && kind === "book" && !active && leaves.length > 1) {
    let l = leaves.find((l) => {
      let b = l.el.getBoundingClientRect();
      return (
        e.clientX >= b.left &&
        e.clientX <= b.right &&
        e.clientY >= b.top &&
        e.clientY <= b.bottom
      );
    });
    if (l) activateLeaf(l);
  }
}
$("desk").addEventListener(
  "pointerdown",
  (e) => {
    if (e.target === ink || $("shell").contains(e.target)) leafForPoint(e);
  },
  true,
);
function animateTurn(old, next, dir) {
  turnLayer?.remove();
  let layer = document.createElement("div"),
    page = document.createElement("div"),
    a = dir > 0 ? old.at(-1) : old[0],
    b = dir > 0 ? next[0] : next.at(-1);
  if (!a || !b) return;
  let slot = pageSlot;
  layer.className = "pageTurn";
  turnLayer = layer;
  page.className = "sheet";
  layer.append(page);
  let forward = dir > 0;
  let start = forward ? (prefs.spread ? slot : 0) : 0;
  page.style.cssText =
    "left:" +
    start +
    "px;width:" +
    slot +
    "px;transform-origin:" +
    (forward ? "left" : "right") +
    " center;";
  function face(l, back) {
    let el = document.createElement("div");
    el.className = back ? "verso" : "recto";
    let c = document.createElement("canvas");
    c.width = l.scan.width;
    c.height = l.scan.height;
    let ctx = c.getContext("2d");
    ctx.drawImage(l.scan, 0, 0);
    ctx.scale(c.width / l.width, c.width / l.width);
    for (let s of meta.pages[l.num] || []) stroke(ctx, s);
    el.append(c);
    page.append(el);
  }
  let single = !prefs.spread,
    returning = single && !forward;
  if (single) {
    page.style.transformOrigin = "left center";
    face(returning ? b : a, false);
  } else {
    face(a, false);
    face(b, true);
  }
  let from = returning ? -91 : 0,
    to = single ? (forward ? -91 : 0) : forward ? -180 : 180;
  let anim = page.animate(
    [
      { transform: "rotateY(" + from + "deg)" },
      {
        transform:
          "rotateY(" +
          (from + to) / 2 +
          "deg) skewY(" +
          (forward ? -2 : 2) +
          "deg)",
      },
      { transform: "rotateY(" + to + "deg)" },
    ],
    {
      duration: single ? 280 : 365,
      easing: "cubic-bezier(.25,.55,.3,1)",
      fill: "forwards",
    },
  );
  anim.finished
    .catch(() => {})
    .finally(() => {
      layer.remove();
      if (layer === turnLayer) turnLayer = null;
    });
}
let warmTimer;
function getLeaf(b, i) {
  if (b.cache.has(i)) {
    let l = b.cache.get(i);
    b.cache.delete(i);
    b.cache.set(i, l);
    return Promise.resolve(l);
  }
  if (b.pending.has(i)) return b.pending.get(i);
  let l = {
    num: i,
    el: document.createElement("div"),
    scan: document.createElement("canvas"),
    words: document.createElement("div"),
    marks: document.createElement("div"),
  };
  l.el.className = "leaf";
  l.scan.className = "leafScan";
  l.words.className = "leafWords";
  l.marks.className = "leafMarks";
  l.el.append(l.scan, l.words, l.marks);

  let request = renderLeaf(l, i, b, renderID)
    .then(() => {
      if (book === b) {
        b.cache.set(i, l);
        let pixels = 0;
        for (let page of b.cache.values())
          pixels += page.scan.width * page.scan.height;
        while (b.cache.size > 1 && (pixels > 9000000 || b.cache.size > 5)) {
          let key = b.cache.keys().next().value,
            old = b.cache.get(key);
          pixels -= old.scan.width * old.scan.height;
          b.cache.delete(key);
        }
      }
      return l;
    })
    .finally(() => b.pending.delete(i));
  b.pending.set(i, request);
  return request;
}
function warmPage(b, i) {
  clearTimeout(warmTimer);
  if (!b.pdf || i < 0 || i >= total || b.cache.has(i)) return;
  warmTimer = setTimeout(() => {
    if (book === b && !loading && !document.hidden && !active)
      getLeaf(b, i).catch(() => {});
  }, 320);
}
async function go(num, initial = false) {
  if (loading || !book || num < 0 || num >= total || !Number.isInteger(num))
    return;
  clearTimeout(warmTimer);
  stopVoice();
  loading = true;
  let id = ++renderID,
    b = book,
    old = leaves,
    prev = spreadStart,
    start = prefs.spread ? num - (num % 2) : num,
    next = [];
  region = null;
  getSelection().removeAllRanges();
  $("status").textContent = "Загрузка…";
  try {
    for (
      let i = start;
      i < Math.min(total, start + (prefs.spread ? 2 : 1));
      i++
    ) {
      let l = await getLeaf(b, i);
      if (id !== renderID || book !== b) return;
      next.push(l);
    }
    clearDetail();
    for (let l of old)
      for (let el of [l.el, l.scan, l.words, l.marks]) el.removeAttribute("id");
    spreadStart = start;
    leaves = next;
    $("shell").replaceChildren(...next.map((l) => l.el));
    activateLeaf(
      next.find((l) => l.num === num),
      false,
    );
    meta.at = num;
    meta.total = total;
    meta.anchor = b.flow?.[num]?.anchor;
    meta.opened = Date.now();
    savePosition(current);
    if (!initial) change();
    $("scroller").scrollTo(0, 0);
    layout(false);
    marks();
    paint();
    warmPage(b, !initial && prev > start ? start - 1 : start + next.length);
    if (prefs.flip && !initial && prev !== start && old.length)
      animateTurn(old, next, start - prev);
  } finally {
    if (id === renderID) {
      loading = false;
      $("status").textContent = "";
    }
  }
}
// Only rasterise the visible PDF area at screen resolution after a gesture.
let detailTimer,
  detailEpoch = 0,
  detailTask;
function clearDetail() {
  clearTimeout(detailTimer);
  detailEpoch++;
  detailTask?.cancel();
  detailTask = null;
  for (let l of leaves) {
    l.detail?.remove();
    l.detail = null;
  }
}
function scheduleDetail() {
  clearTimeout(detailTimer);
  if (!book?.pdf) return;
  const epoch = ++detailEpoch,
    b = book;
  detailTask?.cancel();
  detailTask = null;
  detailTimer = setTimeout(async () => {
    let box = $("scroller").getBoundingClientRect();
    for (let l of leaves) {
      const r = l.el.getBoundingClientRect(),
        k = r.width / l.width;
      const x = Math.max(0, box.left - r.left),
        y = Math.max(0, box.top - r.top);
      const w = Math.min(r.right, box.right) - r.left - x,
        h = Math.min(r.bottom, box.bottom) - r.top - y;
      if (w < 1 || h < 1 || k * devicePixelRatio <= 1.05) {
        l.detail?.remove();
        l.detail = null;
        continue;
      }
      const d = Math.min(devicePixelRatio, Math.sqrt(3000000 / (w * h)));
      if (k * d <= 1) continue;
      try {
        let p = await b.pdf.getPage(l.num + 1);
        if (detailEpoch !== epoch || b !== book) return;
        let viewport = p.getViewport({
          scale: (r.width * d) / p.getViewport({ scale: 1 }).width,
        });
        const c = document.createElement("canvas");
        c.width = Math.ceil(w * d);
        c.height = Math.ceil(h * d);
        c.style.cssText =
          "position:absolute;pointer-events:none;left:" +
          x / k +
          "px;top:" +
          y / k +
          "px;width:" +
          c.width / d / k +
          "px;height:" +
          c.height / d / k +
          "px";
        detailTask = p.render({
          canvasContext: c.getContext("2d"),
          viewport,
          transform: [1, 0, 0, 1, -x * d, -y * d],
        });
        await detailTask.promise;
        if (detailEpoch !== epoch || b !== book) return;
        detailTask = null;
        l.detail?.remove();
        l.detail = c;
        l.scan.after(c);
        p.cleanup();
      } catch {
        if (detailEpoch !== epoch) return;
      }
    }
  }, 185);
}
let dragTouch = null;
ink.addEventListener(
  "touchstart",
  (e) => {
    dragTouch =
      e.touches.length === 1 && !finger && !active && mode !== "area"
        ? e.touches[0]
        : null;
  },
  { passive: true },
);
ink.addEventListener(
  "touchmove",
  (e) => {
    if (!dragTouch || e.touches.length !== 1 || active) return;
    const t = e.touches[0];
    $("scroller").scrollBy(
      dragTouch.clientX - t.clientX,
      dragTouch.clientY - t.clientY,
    );
    dragTouch = t;
  },
  { passive: true },
);
