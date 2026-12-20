const guides = new Map();
function hideRuler(c) {
  let g = guides.get(c);
  if (!g) return;
  g.ob.disconnect();
  g.el.parentElement.remove();
  guides.delete(c);
  g.button.classList.remove("active");
}
function guideButton(c) {
  let b = btn(
    "ruler",
    "Линейка",
    () => {
      if (guides.has(c)) hideRuler(c);
      else showRuler(c, b);
    },
    guides.has(c),
    c.id === "ink" ? "Линейка" : "",
  );
  if (guides.has(c)) guides.get(c).button = b;
  return b;
}
function showRuler(c, button) {
  if (c === ink && ["pan", "erase", "text", "area"].includes(mode)) {
    mode = "pen";
    toolbar();
    button = $("tools").querySelector('[title="Линейка"]');
  }
  let el = document.createElement("div"),
    bar = document.createElement("div"),
    label = document.createElement("button"),
    turn = document.createElement("button"),
    drag = document.createElement("button");
  el.className = "straight";
  bar.className = "ticks";
  drag.innerHTML = icon("move");
  turn.innerHTML = icon("rotate-cw");
  turn.title = "Повернуть";
  drag.title = "Переместить";
  label.title = "Угол и длина";
  label.className = "angle";
  let parent = c.parentElement;
  let clip = document.createElement("div");
  clip.className = "guideClip";
  parent.append(clip);
  clip.append(el);
  el.append(bar, drag, label, turn);
  button.classList.add("active");
  let g = {
    el,
    c,
    button,
    x: c.clientWidth * 0.5,
    y: c.clientHeight * 0.49,
    angle: 0,
    length: 0,
    measure: null,
  };
  guides.set(c, g);
  function render() {
    let w = Math.ceil(2 * Math.hypot(c.clientWidth, c.clientHeight) + 32),
      unit = unitFor(c),
      step = 1;
    while (unit * step < 4) step *= 2;
    g.w = w;
    el.style.width = w + "px";
    clip.style.cssText =
      "left:" +
      c.offsetLeft +
      "px;top:" +
      c.offsetTop +
      "px;width:" +
      c.clientWidth +
      "px;height:" +
      c.clientHeight +
      "px";
    el.style.left = g.x + "px";
    el.style.top = g.y + "px";
    let arm = Math.min(c.clientWidth * 0.3, 145);
    drag.style.left = "calc(50% - " + arm + "px)";
    turn.style.left = "calc(50% + " + arm + "px)";
    el.style.transform = "rotate(" + g.angle + "deg) translateX(-50%)";
    label.textContent =
      +g.angle.toFixed(1) +
      "°" +
      (g.length
        ? " · " + g.length + " мм"
        : g.measure !== null
          ? " · " + g.measure.toFixed(1) + " мм"
          : "");
    let key = w + "/" + unit;
    if (g.key === key) return;
    g.key = key;
    bar.replaceChildren();
    for (
      let n = -Math.floor(w / (2 * unit * step)) * step;
      n * unit < w / 2;
      n += step
    ) {
      let tick = document.createElement("i");
      tick.style.left = w / 2 + n * unit + "px";
      tick.style.height =
        n % (10 * step) === 0 ? "11px" : n % (5 * step) === 0 ? "8px" : "4px";
      if (n % (10 * step) === 0) tick.textContent = n;
      bar.append(tick);
    }
  }
  g.render = render;
  function place() {
    g.x = Math.max(30, Math.min(c.clientWidth - 30, g.x));
    g.y = Math.max(18, Math.min(c.clientHeight - 24, g.y));
    render();
  }
  g.ob = new ResizeObserver(place);
  g.ob.observe(c);
  render();
  let fingers = new Map(),
    initial = null,
    moved = false,
    rotation = false;
  function state() {
    let [a, b] = fingers.values();
    if (!b) return { x: a.x, y: a.y, rad: Math.atan2(a.y - g.y, a.x - g.x) };
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      rad: Math.atan2(b.y - a.y, b.x - a.x),
    };
  }
  function begin() {
    initial = { ...state(), gx: g.x, gy: g.y, angle: g.angle };
  }
  function local(e) {
    let r = c.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function down(e) {
    if (e.pointerType === "pen" && !e.target.closest("button"))
      return c.onpointerdown?.(e);
    if (fingers.size >= 2 || active?.pen) return;
    if (!fingers.size) {
      rotation = turn.contains(e.target);
      moved = false;
    }
    fingers.set(e.pointerId, local(e));
    if (fingers.size === 2) {
      rotation = false;
      moved = true;
    }
    e.target.setPointerCapture(e.pointerId);
    begin();
    e.stopPropagation();
  }
  function move(e) {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, local(e));
    let q = state(),
      s = initial;
    if (Math.hypot(q.x - s.x, q.y - s.y) > 3) moved = true;
    if (fingers.size === 2 || rotation) {
      let a = s.angle + ((q.rad - s.rad) * 180) / Math.PI;
      a = ((a + 540) % 360) - 180;
      let k = prefs.snap || 0;
      g.angle =
        k && Math.abs(a - Math.round(a / k) * k) < 2
          ? Math.round(a / k) * k
          : a;
      if (!rotation) {
        let t = ((g.angle - s.angle) * Math.PI) / 180,
          dx = s.gx - s.x,
          dy = s.gy - s.y;
        g.x = q.x + dx * Math.cos(t) - dy * Math.sin(t);
        g.y = q.y + dx * Math.sin(t) + dy * Math.cos(t);
      }
    } else {
      g.x = s.gx + q.x - s.x;
      g.y = s.gy + q.y - s.y;
    }
    place();
  }
  function up(e) {
    if (!fingers.delete(e.pointerId)) return;
    rotation = false;
    if (fingers.size) begin();
  }
  el.onpointerdown = down;
  el.onpointermove = move;
  el.onpointerup = el.onlostpointercapture = el.onpointercancel = up;
  el.addEventListener(
    "click",
    (e) => {
      if (moved && e.detail) {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    },
    true,
  );
  label.onclick = () => {
    let form = document.createElement("form");
    form.className = "measure";
    form.innerHTML =
      '<label>Угол, ° <input type="number" step="0.1" min="-360" max="360" value="' +
      +g.angle.toFixed(1) +
      '"></label><label>Длина, мм <input type="number" min="0" max="10000" step="0.1" value="' +
      g.length +
      '"></label><small>0 — свободная длина. Ведите перо вдоль верхнего края. Для точных размеров откалибруйте шкалу в настройках.</small>';
    let pop = document.createElement("dialog");
    pop.className = "rulerBox";
    document.body.append(pop);
    pop.append(form);
    let r = document.createElement("div");
    r.className = "row";
    let [angle, length] = form.querySelectorAll("input");
    for (let a of [0, 45, 90, -45]) {
      let b = btn("", a + "°", () => (angle.value = a), false, a + "°");
      b.type = "button";
      r.append(b);
    }
    let ok = btn("check", "Готово", () => {}, true, "Готово");
    form.append(r, ok);
    form.onsubmit = (e) => {
      e.preventDefault();
      g.angle = +angle.value;
      g.length = +length.value;
      g.measure = null;
      place();
      pop.close();
    };
    pop.onclose = () => pop.remove();
    pop.showModal();
  };
}
function unitFor(c) {
  return prefs.mm || 3.78;
}
function lockGuide(c, e) {
  let g = guides.get(c);
  if (!g || e.button === 5 || active.erase) return;
  let r = c.getBoundingClientRect(),
    rad = (g.angle * Math.PI) / 180,
    cos = Math.cos(rad),
    sin = Math.sin(rad);
  let x = e.clientX - r.left - g.x,
    y = e.clientY - r.top - g.y,
    dist = Math.abs(-x * sin + y * cos);
  if (dist > prefs.magnet || Math.abs(x * cos + y * sin) > g.w / 2 + 30) return;
  active.guide = { g, cos, sin, start: x * cos + y * sin, unit: unitFor(c) };
}
function projectGuide(x, y) {
  let { g, cos, sin, start, unit } = active.guide,
    at = (x - g.x) * cos + (y - g.y) * sin;
  if (g.length && Math.abs(at - start) > 1)
    at = start + Math.sign(at - start) * unit * g.length;
  g.measure = Math.abs(at - start) / unit;
  if (!g.frame)
    g.frame = requestAnimationFrame(() => {
      g.frame = 0;
      g.render();
    });
  return [g.x + at * cos, g.y + at * sin];
}
