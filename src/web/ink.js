let mode = "pen",
  color = "#173d38",
  width = 3,
  finger = false,
  active = null,
  redo = [],
  points = new Map(),
  gesture,
  frame = 0,
  layer = 0,
  padMark = null;
const ink = $("ink"),
  colors = [
    "#173d38",
    "#26778c",
    "#6855ad",
    "#be4f3e",
    "#de912d",
    "#f6d970",
    "#ffffff",
  ];
function resetInk() {
  active = null;
  redo = [];
  layer = 0;
  padMark = null;
  finger = prefs.finger;
  width = prefs.pen;
  mode = "pan";
}
function lines() {
  return (meta.pages[pageNo] ??= []);
}
function palette(t) {
  let c = document.createElement("input");
  c.type = "color";
  c.value = color;
  c.oninput = () => (color = c.value);
  t.append(c);
  let w = document.createElement("input");
  w.type = "range";
  w.min = 1;
  w.max = 42;
  w.value = width;
  w.oninput = () => (width = +w.value);
  t.append(w);
  for (let col of colors) {
    let b = btn("", col, () => {
      color = c.value = col;
    });
    b.className = "swatch";
    b.style.background = col;
    t.append(b);
  }
}
function toolbar() {
  let t = $("tools");
  t.replaceChildren();
  let book = kind === "book";
  function tool(i, name, k, txt = "") {
    t.append(
      btn(
        i,
        name,
        () => {
          mode = k;
          toolbar();
          paint();
        },
        mode === k,
        txt,
      ),
    );
  }
  if (book && !drawingBook) {
    hideRuler(ink);
    ink.style.pointerEvents = "none";
    t.append(
      btn("list", "Оглавление", () => panel("toc")),
      btn("search", "Поиск по книге", () => panel("find")),
      btn("sticky-note", "Пометки", () => panel("notes")),
      btn("bookmark", "Закладки", () => panel("pins")),
      btn("highlighter", "Выделить", highlight, false, "Выделить"),
      btn(
        "pen-tool",
        "Писать",
        () => {
          drawingBook = true;
          mode = "pen";
          toolbar();
        },
        false,
        "Перо",
      ),
      btn("panels-top-left", "Читать рядом", parallel),
      btn("scan-line", "Выделить область", () => {
        drawingBook = true;
        mode = "area";
        toolbar();
      }),
      btn("search", "Словарь и перевод", lookupText),
      btn("volume-2", "Читать вслух", speakPage),
      btn("settings", "Настройки", () => settings("Чтение")),
    );
    return;
  }
  if (book) {
    t.append(
      btn(
        "arrow-left",
        "Чтение",
        () => {
          drawingBook = false;
          mode = "pan";
          toolbar();
          paint();
        },
        true,
        "Читать",
      ),
    );
    tool("text-select", "Выделение текста", "text");
    t.append(
      btn("highlighter", "Сохранить выделение", highlight, false, "Выделить"),
    );
  }
  tool("hand", "Перемещение", "pan");
  tool("pen-tool", "Перо", "pen");
  t.append(guideButton(ink));
  tool("paintbrush", "Кисть", "brush");
  tool("highlighter", "Маркер", "marker");
  tool("eraser", "Стереть штрих", "erase");
  t.append(
    btn("undo-2", "Отменить", () => undo(lines(), redo)),
    btn("redo-2", "Вернуть", () => again(lines(), redo)),
    btn(
      "pencil",
      "Рисовать пальцем",
      () => {
        finger = !finger;
        toolbar();
      },
      finger,
      "Палец",
    ),
  );
  palette(t);
  ink.style.pointerEvents =
    book && ["pan", "text"].includes(mode) ? "none" : "auto";
}
function fit(c) {
  let d = Math.min(
      devicePixelRatio,
      1.8,
      Math.sqrt(3000000 / (c.clientWidth * c.clientHeight || 1)),
    ),
    w = Math.round(c.clientWidth * d),
    h = Math.round(c.clientHeight * d);
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  let ctx = c.getContext("2d");
  ctx.setTransform(d, 0, 0, d, 0, 0);
  return ctx;
}
function view(c) {
  if (c !== ink) return [0, 0, c.clientWidth / 600];

  let r = $("page").getBoundingClientRect(),
    b = ink.getBoundingClientRect();
  return [r.left - b.left, r.top - b.top, r.width / pageW];
}
function segment(ctx, s, i) {
  let [x, y, p] = s.p[i],
    [a, b, q] = s.p[Math.max(0, i - 1)];
  ctx.strokeStyle = s.c;
  ctx.lineCap = "round";
  ctx.lineWidth = s.w * (s.k === "marker" ? 1 : 0.2 + (0.8 * (p + q)) / 2);
  ctx.beginPath();
  ctx.moveTo(a, b);
  ctx.lineTo(x === a && y === b ? x + 0.01 : x, y);
  ctx.stroke();
}
const pathsInk = new WeakMap();
function stroke(ctx, s) {
  if (!s.p.length) return;
  if (s.k === "pen" && s.p.length > 2) {
    let saved = pathsInk.get(s);
    if (!saved || saved.n !== s.p.length) {
      let batches = [],
        bucket;
      for (let i = 1; i < s.p.length; i++) {
        let [x, y, p] = s.p[i],
          [a, b, q] = s.p[i - 1],
          k = Math.round((p + q) * 8);
        if (k !== bucket) {
          bucket = k;
          let line = new Path2D();
          line.moveTo(a, b);
          batches.push([line, s.w * (0.2 + (0.8 * k) / 16)]);
        }
        batches.at(-1)[0].lineTo(x, y);
      }
      saved = { n: s.p.length, batches };
      pathsInk.set(s, saved);
    }
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.strokeStyle = s.c;
    for (let [line, w] of saved.batches) {
      ctx.lineWidth = w;
      ctx.stroke(line);
    }
    return;
  }
  if (s.k === "marker") {
    ctx.globalAlpha = 0.32;
    ctx.beginPath();
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.strokeStyle = s.c;
    ctx.lineWidth = s.w;
    for (let p of s.p) ctx.lineTo(p[0], p[1]);
    ctx.lineTo(s.p.at(-1)[0] + 0.01, s.p.at(-1)[1]);
    ctx.stroke();
    ctx.globalAlpha = 1;
  } else {
    ctx.globalAlpha = s.k === "brush" ? 0.55 : 1;
    for (let i = 0; i < s.p.length; i++) segment(ctx, s, i);
    ctx.globalAlpha = 1;
  }
}
function paint(c = ink, arr) {
  if (
    c.hidden ||
    !current ||
    !c.clientWidth ||
    (c === ink && kind === "book" && !leaves.length)
  )
    return;
  if (guides.has(c)) guides.get(c).render();
  let ctx = fit(c),
    w = c.clientWidth,
    h = c.clientHeight,
    [x, y, z] = view(c);
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(z, z);
  if (c === ink && kind === "book") {
    ctx.beginPath();
    ctx.rect(0, 0, pageW, pageH);
    ctx.clip();
  }
  let all = arr || lines();
  let visible = [true];
  visible.forEach((v, l) => {
    if (v)
      for (let s of all) {
        if ((s.l || 0) !== l) continue;
        let r = s.box;
        if (
          r &&
          (r[0] * z + x > w ||
            r[1] * z + y > h ||
            r[2] * z + x < 0 ||
            r[3] * z + y < 0)
        )
          continue;
        stroke(ctx, s);
      }
  });
  ctx.restore();
  if (c === ink && kind === "book") paintOther(ctx);
}
function later() {
  if (!frame)
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!ink.hidden) paint();
    });
}
function undo(a, r, c = ink) {
  if (a.length) {
    r.push(a.pop());
    paint(c, a);
    change();
  }
}
function again(a, r, c = ink) {
  if (r.length) {
    a.push(r.pop());
    paint(c, a);
    change();
  }
}
let lastPen = -1000;
function bind(c, pad, stack) {
  let small = !!pad,
    arr = () => pad || lines(),
    hist = () => stack || redo;
  function xy(e) {
    let r = c.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  function add(e) {
    let [a, b] = xy(e);
    if (active.guide) [a, b] = projectGuide(a, b);
    let [u, v, z] = view(c),
      x = (a - u) / z,
      y = (b - v) / z,
      s = active.s,
      A = arr();
    if (active.erase) {
      let i = A.findLastIndex(
        (t) =>
          (t.l || 0) === (small ? 0 : layer) &&
          (!t.box ||
            (x >= t.box[0] - 12 / z &&
              x <= t.box[2] + 12 / z &&
              y >= t.box[1] - 12 / z &&
              y <= t.box[3] + 12 / z)) &&
          t.p.some((p) => Math.hypot(p[0] - x, p[1] - y) < 12 / z + t.w / 2),
      );
      if (i >= 0) {
        hist().push(A.splice(i, 1)[0]);
        if (c === ink) {
          later();
        } else paint(c, A);
        change();
      }
      return;
    }
    let p =
        e.pointerType === "pen" && prefs.pressure && !active.guide
          ? Math.max(0.06, e.pressure)
          : 0.85,
      last = s.p.at(-1);
    if (last && Math.hypot(x - last[0], y - last[1]) * z < 0.45) return;
    s.p.push([
      Math.round(x * 100) / 100,
      Math.round(y * 100) / 100,
      Math.round(p * 100) / 100,
    ]);
    let r = s.box;
    r[0] = Math.min(r[0], x - s.w);
    r[1] = Math.min(r[1], y - s.w);
    r[2] = Math.max(r[2], x + s.w);
    r[3] = Math.max(r[3], y + s.w);
    let ctx = active.ctx;
    ctx.save();
    ctx.translate(u, v);
    ctx.scale(z, z);
    ctx.globalAlpha = s.k === "marker" ? 0.25 : s.k === "brush" ? 0.55 : 1;
    segment(ctx, s, s.p.length - 1);
    ctx.restore();
  }
  c.onpointerdown = (e) => {
    if (
      c === ink &&
      !active &&
      mode !== "pan" &&
      (e.pointerType !== "touch" || finger) &&
      !leaves.some((l) => {
        let r = l.el.getBoundingClientRect();
        return (
          e.clientX >= r.left &&
          e.clientX <= r.right &&
          e.clientY >= r.top &&
          e.clientY <= r.bottom
        );
      })
    )
      return;
    if (
      e.pointerType === "touch" &&
      (active?.pen ||
        performance.now() - lastPen < 220 ||
        Math.max(e.width, e.height) > 55)
    )
      return;
    if (e.pointerType === "pen") {
      lastPen = performance.now();
      if (active && !active.pen) {
        if (active.s === arr().at(-1)) arr().pop();
        active = null;
        paint(c, arr());
      }
    }
    if (active && active.pen && e.pointerType !== "pen") return;
    c.setPointerCapture(e.pointerId);
    if (
      !small &&
      (mode === "pan" ||
        (e.pointerType === "touch" && !finger) ||
        e.button === 1)
    ) {
      return;
    }
    if (active) return;
    points.clear();

    let k = small ? "pen" : mode,
      z = view(c)[2];
    let s = {
      k,
      l: small ? 0 : layer,
      c: k === "marker" && color === colors[0] ? "#ffcd27" : color,
      w: (width * (k === "marker" ? 5 : k === "brush" ? 3 : 1)) / z,
      p: [],
      box: [Infinity, Infinity, -Infinity, -Infinity],
    };
    active = {
      id: e.pointerId,
      ctx: fit(c),
      s,
      pen: e.pointerType === "pen",
      erase:
        k === "erase" ||
        e.button === 5 ||
        (e.pointerType === "pen" && e.button === 2 && prefs.sideEraser),
    };
    lockGuide(c, e);
    if (!active.erase) {
      arr().push(s);
      hist().length = 0;
    }
    add(e);
  };
  c.onpointermove = (e) => {
    if (active?.id !== e.pointerId) return;
    let events = e.getCoalescedEvents?.();
    if (events?.length) for (let ev of events) add(ev);
    else add(e);
  };
  c.onlostpointercapture =
    c.onpointerup =
    c.onpointercancel =
      (e) => {
        if (active?.id === e.pointerId) {
          if (active.pen) lastPen = performance.now();
          if (
            e.type === "pointercancel" &&
            !active.pen &&
            arr().at(-1) === active.s
          ) {
            arr().pop();
            active = null;
            paint(c, arr());
            return;
          }
          if (active.guide && e.type === "pointerup") add(e);
          let repaint = !small || active.s.k === "marker";
          active = null;
          change();
          if (repaint) paint(c, arr());
        }
      };
}
bind(ink);
ink.onwheel = (e) => {
  if (!e.ctrlKey && !e.metaKey) $("scroller").scrollBy(e.deltaX, e.deltaY);
};
window.addEventListener("resize", () => {
  if (current && kind === "book") layout();

  if (padMark) paint($("pad"), padMark.ink);
});
