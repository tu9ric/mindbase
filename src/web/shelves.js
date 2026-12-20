const hues = ["#ffd54a", "#8ad99c", "#7fc7ff", "#f598bc", "#c4a0ff"];
const defaults = {
  theme: "light",
  font: 25,
  face: "Georgia, serif",
  leading: 1.52,
  margin: 64,
  accent: "green",
  dense: false,
  hide: [],
  snap: 15,
  magnet: 32,
  mm: 3.78,
  pressure: true,
  sideEraser: true,
  journal: "",
  spacing: 1.7,
  mono: true,
  autosave: 600,
  tabbar: true,
  wordcount: true,
  autoRefresh: true,
  autoScan: true,
  smart: true,
  size: 158,
  view: "grid",
  sort: "recent",
  progress: true,
  fit: "page",
  spread: false,
  flip: true,

  edges: false,
  swipe: true,
  highlight: hues[0],
  grid: 0,
  pen: 3,
  finger: false,
  md: 17,
  rate: 1,
};
let prefs = { ...defaults, ...JSON.parse(localStorage.lineaPrefs || "{}") },
  shelf = "",
  bookState = "all",
  coverEpoch = 0,
  coverQueue = [],
  coverBusy = false,
  observer;
function applyPrefs() {
  let root = document.documentElement;
  root.dataset.theme = prefs.theme;
  root.dataset.accent = prefs.accent;
  root.classList.toggle("dense", prefs.dense);
  root.classList.toggle("noTabs", !prefs.tabbar);
  root.style.setProperty("--tile", prefs.size + "px");

  localStorage.lineaPrefs = JSON.stringify(prefs);
  window.Device?.night?.(prefs.theme === "dark");
}
applyPrefs();
function settings(selected = "Внешний вид") {
  if (typeof selected !== "string") selected = "Внешний вид";
  menu(false);
  let d = modal("Настройки"),
    box = document.createElement("div");
  box.className = "preferences";
  d.append(box);
  let sections = [],
    content = box;
  let tabs = document.createElement("div");
  tabs.className = "settingsTabs";
  d.insertBefore(tabs, box);
  function head(t) {
    content = document.createElement("section");
    box.append(content);
    let tab = btn(
      "",
      t,
      () => {
        for (let [n, e, b] of sections) {
          e.hidden = n !== t;
          b.classList.toggle("active", n === t);
        }
        tab.scrollIntoView({ block: "nearest", inline: "nearest" });
        selected = t;
      },
      selected === t,
      t,
    );
    tabs.append(tab);
    content.hidden = selected !== t;
    sections.push([t, content, tab]);
  }
  function opt(k, label, choices) {
    let row = document.createElement("label");
    row.textContent = label;
    let c = document.createElement(choices ? "select" : "input");
    if (choices) {
      for (let [v, t] of choices)
        c.add(new Option(t, v, false, prefs[k] === v));
    } else {
      c.type = "checkbox";
      c.checked = prefs[k];
    }
    c.onchange = () => {
      prefs[k] = choices ? choices[c.selectedIndex][0] : c.checked;
      applyPrefs();
      if (!current && !["theme", "accent"].includes(k)) showList();
      else if (current && kind === "book" && k === "spread") go(pageNo, true);
      if (current && ["font", "face", "leading", "margin"].includes(k))
        applyTypography();
      if (current && k === "fit") fitBook(prefs.fit);
      if (k === "pen" || k === "finger") {
        width = prefs.pen;
        finger = prefs.finger;
        if (current) toolbar();
      }
    };
    row.append(c);
    content.append(row);
  }
  head("Внешний вид");
  opt("theme", "Тема", [
    ["light", "Светлая"],
    ["dark", "Тёмная"],
  ]);
  opt("accent", "Акцент", [
    ["green", "Хвойный"],
    ["blue", "Синий"],
    ["purple", "Фиолетовый"],
    ["rust", "Терракота"],
  ]);
  opt("dense", "Компактные списки");
  opt("tabbar", "Вкладки книг");
  head("Книги");
  opt("spread", "Разворот · две страницы");
  opt("flip", "Плавное перелистывание");
  opt("view", "Вид книг", [
    ["grid", "Галерея"],
    ["list", "Список"],
  ]);
  opt("size", "Обложки", [
    [118, "Маленькие"],
    [158, "Средние"],
    [206, "Крупные"],
  ]);
  opt("progress", "Показывать прогресс");
  head("Чтение");
  opt("fit", "При открытии", [
    ["page", "Вся страница"],
    ["width", "По ширине"],
  ]);
  opt("font", "Размер текста", [
    [19, "19"],
    [22, "22"],
    [25, "25"],
    [29, "29"],
    [34, "34"],
    [40, "40"],
  ]);
  opt("face", "Гарнитура", [
    ["Georgia, serif", "С засечками"],
    ["sans-serif", "Без засечек"],
    ["monospace", "Моноширинная"],
  ]);
  opt("leading", "Интервал", [
    [1.25, "Плотный"],
    [1.52, "Обычный"],
    [1.85, "Свободный"],
  ]);
  opt("margin", "Поля", [
    [32, "Узкие"],
    [64, "Обычные"],
    [96, "Широкие"],
  ]);
  content.insertAdjacentHTML(
    "beforeend",
    "<small>Текстовые книги с пометками сохраняют вёрстку. Для PDF, DjVu и комиксов используйте масштаб.</small>",
  );
  opt("edges", "Листать касанием краёв");
  opt("swipe", "Листать смахиванием");
  opt(
    "highlight",
    "Выделение",
    hues.map((h, i) => [
      h,
      ["Жёлтое", "Зелёное", "Голубое", "Розовое", "Сиреневое"][i],
    ]),
  );
  opt("rate", "Скорость озвучки", [
    [0.75, "0,75×"],
    [1, "1×"],
    [1.25, "1,25×"],
    [1.5, "1,5×"],
    [2, "2×"],
  ]);
  head("Перо");
  opt("sideEraser", "Боковая кнопка пера — ластик");
  opt("pressure", "Учитывать нажим пера");
  opt("pen", "Толщина пера", [
    [1, "1"],
    [2, "2"],
    [3, "3"],
    [5, "5"],
    [8, "8"],
  ]);
  opt("finger", "Рисовать пальцем");
  head("Линейка");
  opt("snap", "Привязка угла", [
    [0, "Без привязки"],
    [5, "5°"],
    [15, "15°"],
    [30, "30°"],
    [45, "45°"],
    [90, "90°"],
  ]);
  opt("magnet", "Зона захвата", [
    [15, "Узкая"],
    [32, "Обычная"],
    [60, "Широкая"],
  ]);
  let test = document.createElement("div"),
    range = document.createElement("input");
  test.className = "testScale";
  test.textContent = "50 мм";
  range.type = "range";
  range.min = 1.5;
  range.max = 7;
  range.step = 0.005;
  range.value = prefs.mm;
  test.style.width = prefs.mm * 50 + "px";
  range.oninput = () => {
    prefs.mm = +range.value;
    test.style.width = prefs.mm * 50 + "px";
    applyPrefs();
    for (let g of guides.values()) g.render();
  };
  content.insertAdjacentHTML(
    "beforeend",
    "<p>Приложите обычную линейку к экрану. Ползунком выставьте между рисками ровно 50 мм. Калибровка действует для этого экрана.</p>",
  );
  content.append(test, range);
  content.insertAdjacentHTML(
    "beforeend",
    "<p>Тяните за центр шкалы для перемещения, за правую ручку для поворота. Нажмите на угол для ввода длины и угла. Проведите пером у верхней грани.</p>",
  );
  head("Данные");
  opt("autoRefresh", "Обновлять книги при возврате");
  opt("autoScan", "Автоматически сканировать папку");
  let loc = document.createElement("p");
  loc.textContent = vaultKey().slice(8);
  content.append(loc);
  content.insertAdjacentHTML(
    "beforeend",
    "<p>Книги открываются из выбранной папки. Пометки и закладки хранятся рядом с книгами.</p>",
  );
  if (!current)
    content.append(
      btn(
        "folder",
        "Подключить папку",
        () => {
          d.close();
          vaults();
        },
        true,
        "Папки",
      ),
      btn(
        "refresh-cw",
        "Сканировать папку",
        () => {
          d.close();
          refresh();
        },
        false,
        "Сканировать папку",
      ),
    );
  let r = document.createElement("div");
  r.className = "row done";
  r.append(
    btn(
      "undo-2",
      "Сбросить",
      () => {
        prefs = { ...defaults };
        applyPrefs();
        if (!current) showList();
        else {
          zoomMode = prefs.fit;
          go(pageNo, true);
        }
        settings(selected);
      },
      false,
      "Сбросить",
    ),
    btn("check", "Готово", () => d.close(), true, "Готово"),
  );
  d.append(r);
  d.classList.add("prefsBox");
  d.addEventListener("close", () => d.classList.remove("prefsBox"), {
    once: true,
  });
}
function vaultKey() {
  return "shelves-" + (window.Device?.path() || folder?.name || "");
}
function shelfNames() {
  return [
    ...new Set([
      ...JSON.parse(localStorage.getItem(vaultKey()) || "[]"),
      ...docs.filter((x) => x.k === "book").flatMap((x) => x.m.shelves || []),
    ]),
  ].sort((a, b) => a.localeCompare(b));
}
function storeShelves(names) {
  localStorage.setItem(vaultKey(), JSON.stringify([...new Set(names)]));
}
async function newShelf(x) {
  let names = shelfNames(),
    n = "Новая полка",
    i = 2;
  while (names.includes(n)) n = "Новая полка " + i++;
  storeShelves([...names, n]);
  if (x) {
    x.m.shelves = [...(x.m.shelves || []), n];
    await saveBook(x);
    if (current) {
      assign(x);
      return;
    }
  }
  shelf = n;
  bookState = "all";
  showList();
  editShelf(n, true);
}
async function saveBook(x) {
  if (x.m.broken) throw Error("Повреждены пометки");
  if (current === x) {
    change();
    await flush();
  } else {
    await write(side(x.n), JSON.stringify(x.m));
    showList();
  }
}
function assign(x) {
  let d = modal("Добавить на полку");
  for (let n of shelfNames()) {
    let on = x.m.shelves?.includes(n);
    d.append(
      btn(
        on ? "check" : "folder",
        n,
        async () => {
          x.m.shelves = on
            ? x.m.shelves.filter((s) => s !== n)
            : [...(x.m.shelves || []), n];
          await saveBook(x);
          assign(x);
        },
        on,
        n,
      ),
    );
  }
  d.append(
    btn(
      "folder-plus",
      "Создать полку",
      () => newShelf(x),
      false,
      "Создать полку",
    ),
    btn("check", "Готово", () => d.close(), true, "Готово"),
  );
}
function editShelf(n, fresh = false) {
  let d = modal(n),
    all = docs.filter((x) => x.k === "book" && !x.m.broken),
    sel = new Set(all.filter((x) => x.m.shelves?.includes(n)));
  let field = document.createElement("input");
  field.value = n;
  field.setAttribute("aria-label", "Название полки");
  d.querySelector("h2").textContent = "Полка";
  d.append(field);
  if (fresh) {
    field.focus();
    field.select();
  }
  async function commit(name) {
    let names = shelfNames().filter((x) => x !== n);
    if (name) names.push(name);
    for (let x of all) {
      let on = sel.has(x) && name,
        old = x.m.shelves || [],
        next = old.filter((v) => v !== n);
      if (on && !next.includes(name)) next.push(name);
      if (JSON.stringify(next) !== JSON.stringify(old)) {
        let m = { ...x.m, shelves: next };
        await write(side(x.n), JSON.stringify(m));
        x.m = m;
      }
    }
    storeShelves(names);
    shelf = name;
    d.close();
    await refresh();
  }
  let row = document.createElement("div");
  row.className = "row";
  row.append(
    btn("trash-2", "Удалить полку", async () => {
      if (await confirmUI("Убрать полку? Книги останутся в библиотеке."))
        commit("");
    }),
    btn(
      "check",
      "Готово",
      () => commit(field.value.trim() || n),
      true,
      "Готово",
    ),
  );
  d.append(row);
  d.insertAdjacentHTML("beforeend", "<p>Выберите книги для полки</p>");
  for (let x of all) {
    let b = btn(
      sel.has(x) ? "check" : "book-open",
      x.n,
      () => {
        if (sel.has(x)) sel.delete(x);
        else sel.add(x);
        b.classList.toggle("active", sel.has(x));
        b.firstElementChild.outerHTML = icon(
          sel.has(x) ? "check" : "book-open",
        );
      },
      sel.has(x),
      base(leaf(x.n)),
    );
    d.append(b);
  }
}
function posKey(x, key = vaultKey()) {
  return "position:" + key + ":" + x.n;
}
function savePosition(x) {
  localStorage.setItem(
    posKey(x),
    JSON.stringify({
      opened: x.m.opened,
      total,
      at: pageNo,
      anchor: book?.flow?.[pageNo]?.anchor,
    }),
  );
}
function position(x, key) {
  let a = JSON.parse(localStorage.getItem(posKey(x, key)) || "{}");
  return a.opened > (x.m.opened || 0) ? a : x.m;
}
function percent(x, m = position(x)) {
  return x.m.finished
    ? 100
    : m.total
      ? Math.round((100 * ((m.at || 0) + 1)) / m.total)
      : 0;
}
function bookActions(x) {
  itemMenu(x);
}
function gallery(list) {
  let bar = $("bookbar"),
    items = $("items"),
    r = document.createElement("div");
  bar.replaceChildren(r);
  r.className = "row controls";

  if (shelf && !shelfNames().includes(shelf)) shelf = "";
  let sort = document.createElement("select");
  sort.title = "Сортировка";
  for (let [k, t] of [
    ["recent", "Недавно открытые"],
    ["name", "По названию"],
    ["author", "По автору"],
    ["new", "По дате добавления"],
    ["read", "По прогрессу"],
    ["format", "По формату"],
  ])
    sort.add(new Option(t, k, false, k === prefs.sort));
  sort.onchange = () => {
    prefs.sort = sort.value;
    applyPrefs();
    showList();
  };
  r.append(sort);
  let gap = document.createElement("div");
  gap.className = "spacer";
  r.append(
    gap,
    btn("folder-plus", "Создать полку", () => newShelf(), false, "Полка"),
    btn(
      "layout-grid",
      "Галерея",
      () => {
        prefs.view = "grid";
        applyPrefs();
        showList();
      },
      prefs.view === "grid",
    ),
    btn(
      "list",
      "Список",
      () => {
        prefs.view = "list";
        applyPrefs();
        showList();
      },
      prefs.view === "list",
    ),
  );
  if (shelf) {
    r.insertBefore(
      btn("pen-line", "Изменить полку", () => editShelf(shelf)),
      gap,
    );
    $("heading").textContent = shelf;
  }
  const libraryKey = vaultKey();
  let positions = new Map(list.map((x) => [x, position(x, libraryKey)]));
  let data = list.filter((x) =>
    shelf
      ? x.m.shelves?.includes(shelf)
      : bookState === "all" ||
        (bookState === "reading" && positions.get(x).opened && !x.m.finished) ||
        (bookState === "star" && x.m.star) ||
        (bookState === "done" && x.m.finished),
  );
  data.sort((a, b) =>
    ({
      name: () =>
        (a.m.title || leaf(a.n)).localeCompare(b.m.title || leaf(b.n)),
      author: () => (a.m.author || "").localeCompare(b.m.author || ""),
      new: () => fileMap.get(b.n)[2] - fileMap.get(a.n)[2],
      recent: () =>
        (positions.get(b).opened || 0) - (positions.get(a).opened || 0) ||
        b.time - a.time,
      read: () => percent(b, positions.get(b)) - percent(a, positions.get(a)),
      format: () => a.n.split(".").pop().localeCompare(b.n.split(".").pop()),
    })[prefs.sort](),
  );
  $("count").textContent = "Книги · " + data.length;
  items.className = "covers " + prefs.view;
  if (!data.length) {
    items.innerHTML = '<div class="empty">Здесь пока нет книг</div>';
    items.firstChild.append(
      btn(
        shelf ? "plus" : "folder",
        shelf ? "Добавить книги" : "Подключить папку",
        () => (shelf ? editShelf(shelf) : vaults()),
        true,
        shelf ? "Добавить книги" : "Подключить папку",
      ),
    );
    return;
  }
  observer = new IntersectionObserver(
    (es) => {
      for (let e of es)
        if (e.isIntersecting && e.target.isConnected) {
          observer?.unobserve(e.target);
          coverQueue.push([e.target, e.target.doc, coverEpoch, libraryKey]);
        }
      pumpCovers();
    },
    { root: $("library"), rootMargin: "220px" },
  );
  for (let x of data.slice(0, limit)) {
    let el = document.createElement("article"),
      title = x.m.title || base(leaf(x.n)),
      v = percent(x, positions.get(x));
    el.className = "volume";
    el.innerHTML =
      '<div class="cover">' +
      icon("book-open") +
      (x.m.star ? "<b>★</b>" : "") +
      '</div><div class="caption"><strong>' +
      esc(title) +
      "</strong><small>" +
      esc(
        (x.m.author ? x.m.author + " · " : "") +
          x.n.split(".").pop().toUpperCase(),
      ) +
      (prefs.progress && v ? " · " + v + "%" : "") +
      "</small></div>";
    el.title = x.n;
    el.tabIndex = 0;
    el.onclick = () => openDoc(x);
    el.onkeydown = (e) => {
      if (e.key === "Enter" && e.target === el) openDoc(x);
    };
    el.oncontextmenu = (e) => {
      e.preventDefault();
      bookActions(x);
    };
    let b = btn("ellipsis", "Меню книги", (e) => {
      e.stopPropagation();
      bookActions(x);
    });
    el.append(b);
    items.append(el);
    let c = el.firstChild;
    c.doc = x;
    observer.observe(c);
  }
  if (data.length > limit)
    items.append(
      btn(
        "plus",
        "Ещё книги",
        () => {
          limit += 100;
          showList();
        },
        true,
        "Показать ещё",
      ),
    );
}
function stopCovers() {
  coverEpoch++;
  observer?.disconnect();
  coverQueue = [];
}
let coverDB;
const recentCovers = new Map();
async function cacheCover(key, v) {
  try {
    coverDB ??= new Promise((res, rej) => {
      let r = indexedDB.open("linea-covers", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("img");
      r.onsuccess = () => res(r.result);
      r.onerror = rej;
    });
    let db = await coverDB;
    return await new Promise((res, rej) => {
      let s = db
          .transaction("img", v ? "readwrite" : "readonly")
          .objectStore("img"),
        r = v ? s.put(v, key) : s.get(key);
      r.onsuccess = () => res(r.result);
      r.onerror = rej;
    });
  } catch {}
}
async function pumpCovers() {
  if (coverBusy) return;
  coverBusy = true;
  try {
    while (coverQueue.length) {
      let [el, x, id, libraryKey] = coverQueue.shift();
      if (!el.isConnected || id !== coverEpoch || current) continue;
      try {
        let key = [libraryKey, x.n, x.size, fileMap.get(x.n)[2]].join("|"),
          v = recentCovers.get(key) || (await cacheCover(key));
        if (!v) {
          v = await makeCover(x);
          if (v) await cacheCover(key, v);
        }
        if (v) {
          recentCovers.delete(key);
          recentCovers.set(key, v);
          if (recentCovers.size > 64)
            recentCovers.delete(recentCovers.keys().next().value);
        }
        if (v && el.isConnected && id === coverEpoch) {
          let i = new Image();
          i.alt = base(leaf(x.n));
          i.src = v;
          el.querySelector("svg")?.remove();
          el.prepend(i);
        }
      } catch (e) {
        el.title = "Не удалось показать обложку";
        console.warn(String(e));
      }
      if (coverQueue.length && coverQueue.length % 6 === 0)
        await new Promise((r) => setTimeout(r, 0));
    }
  } finally {
    coverBusy = false;
  }
}
async function makeCover(x, second = null) {
  let num = second?.at || 0,
    max = second ? 1250 : 360;
  let { n, size } = x,
    c = document.createElement("canvas"),
    ctx = c.getContext("2d"),
    ext = n.split(".").pop().toLowerCase();
  c.width = second ? 1000 : 300;
  c.height = second ? 1375 : 414;
  if (ext === "pdf") {
    let step = 131072,
      r = new pdfjsLib.PDFDataRangeTransport(
        size,
        await bytes(n, 0, Math.min(step, size)),
      );
    r.requestDataRange = async (a, b) => {
      try {
        r.onDataRange(a, await bytes(n, a, b));
      } catch {
        task.destroy();
      }
    };
    let task = pdfjsLib.getDocument({
      range: r,
      length: size,
      rangeChunkSize: step,
      disableStream: true,
      disableAutoFetch: true,
      isEvalSupported: false,
      useSystemFonts: true,
    });
    try {
      let doc = await task.promise;
      if (second) second.total = doc.numPages;
      let p = await doc.getPage(num + 1),
        v = p.getViewport({ scale: 1 });
      v = p.getViewport({
        scale: Math.min(max / v.width, (max * 1.416) / v.height),
      });
      c.width = v.width;
      c.height = v.height;
      await p.render({ canvasContext: ctx, viewport: v }).promise;
    } finally {
      await task.destroy();
    }
  } else if (ext.startsWith("dj")) {
    if (!djmodule) {
      let lib = await import("./djvu_rs.js");
      await lib.default();
      djmodule = lib;
    }
    let doc = await djmodule.WasmLazyDocument.open(size, (a, len) =>
      bytes(n, a, a + len),
    );
    try {
      if (second) second.total = doc.page_count();
      let [w, h, d] = await doc.page_info(num),
        pm = await doc.render_page(
          num,
          Math.max(1, Math.floor(d * Math.min(max / w, (max * 1.416) / h))),
        );
      c.width = pm.width();
      c.height = pm.height();
      ctx.putImageData(new ImageData(pm.to_bytes(), c.width, c.height), 0, 0);
      pm.free();
    } finally {
      doc.free();
    }
  } else {
    let pages =
      second?.flow ||
      (await parseBook(
        await bytes(n),
        ext,
        !second,
        second && pinned(x.m)
          ? x.m.typeset || originalStyle
          : second
            ? bookStyle()
            : originalStyle,
      ));
    if (second) {
      second.flow = pages;
      second.total = pages.length;
    }
    let page = pages[num];
    if (!page) return;
    ctx.fillStyle = "#fffef9";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.scale(c.width / 800, c.width / 800);
    if (page.image) {
      let i = new Image();
      i.src =
        typeof page.image === "string"
          ? page.image
          : URL.createObjectURL(page.image);
      try {
        await i.decode();
        let z = Math.min(760 / i.width, 1060 / i.height);
        ctx.drawImage(
          i,
          (800 - i.width * z) / 2,
          (1100 - i.height * z) / 2,
          i.width * z,
          i.height * z,
        );
      } finally {
        if (i.src.startsWith("blob:")) URL.revokeObjectURL(i.src);
      }
    } else {
      let { font, face, margin, leading } = second
        ? pinned(x.m)
          ? x.m.typeset || originalStyle
          : bookStyle()
        : originalStyle;
      ctx.font = font + "px " + face;
      ctx.fillStyle = "#252824";
      page.forEach((s, j) =>
        ctx.fillText(
          s,
          margin,
          61 + font * 0.88 + j * font * leading,
          800 - margin * 2,
        ),
      );
      await drawSymbols(ctx, page, { font, face, margin, leading });
    }
  }
  return second ? c : c.toDataURL("image/jpeg", 0.84);
}
