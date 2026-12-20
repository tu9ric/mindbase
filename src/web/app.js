const $ = (s) => document.getElementById(s),
  android = !!window.Device,
  esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";"),
  icon = (n) =>
    '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
    (icons[n] || icons["circle"]) +
    "</svg>";
document
  .querySelectorAll("i")
  .forEach((e) => (e.outerHTML = icon(e.textContent)));
let folder,
  files = [],
  fileMap = new Map(),
  docs = [],
  current = null,
  meta = {},
  kind = "",
  filter = "book",
  timer,
  notice,
  dirty = false,
  mdDirty = false,
  saving = Promise.resolve(),
  generation = 0;
const bookPattern = /\.(pdf|epub|fb2|djvu|djv|txt|html|htm|cbz|mobi|azw3)$/i,
  side = (n) => n + ".linea.json",
  base = (n) => n.replace(/\.[^.]+$/, "");
function toast(t) {
  clearTimeout(notice);
  $("toast").textContent = t;
  $("toast").hidden = false;
  notice = setTimeout(() => ($("toast").hidden = true), 4200);
}
function btn(id, label, fn, active = false, txt = "") {
  let b = document.createElement("button");
  b.title = label;
  b.setAttribute("aria-label", label);
  b.innerHTML = (id ? icon(id) : "") + esc(txt);
  b.onclick = fn;
  if (active) b.className = "active";
  return b;
}
function modal(title) {
  let d = $("dialog");
  d.classList.remove("actionMenu");
  d.innerHTML = "<h2>" + esc(title) + "</h2>";
  if (!d.open) d.showModal();
  return d;
}
function ask(t, v, done) {
  let d = modal(t),
    i = document.createElement("input");
  i.value = v;
  i.maxLength = 110;
  d.append(i);
  let row = document.createElement("div");
  row.className = "row";
  let ok = btn(
    "check",
    "Готово",
    () => {
      d.close();
      done(i.value.trim());
    },
    false,
    "Готово",
  );
  ok.className = "green";
  row.append(
    btn("x", "Отмена", () => d.close(), false, "Отмена"),
    ok,
  );
  d.append(row);
  i.onkeydown = (e) => {
    if (e.key === "Enter") ok.click();
  };
  i.focus();
  i.select();
}
function info(t, s) {
  let d = modal(t),
    p = document.createElement("p");
  p.textContent = s;
  d.append(
    p,
    btn("check", "Закрыть", () => d.close(), true, "Понятно"),
  );
}
function menu(v) {
  document
    .querySelector("aside")
    .classList.toggle(
      "open",
      v ?? !document.querySelector("aside").classList.contains("open"),
    );
}
$("library").addEventListener(
  "click",
  (e) => {
    if (
      document.querySelector("aside").classList.contains("open") &&
      !e.target.closest(".mobile")
    ) {
      menu(false);
      e.stopPropagation();
    }
  },
  true,
);
async function connect() {
  if (!android && !folder) {
    folder = await showDirectoryPicker({ mode: "readwrite" });
    await refresh();
  }
}
async function bytes(n, a = 0, end) {
  let f = fileMap.get(n);
  if (!f) throw Error("Файл не найден");
  end ??= f[1];
  if (android) {
    let r = await fetch(
      "data/" + encodeURIComponent(n) + "?a=" + a + "&n=" + (end - a),
      { cache: "no-store" },
    );
    if (!r.ok) throw Error("Не удалось прочитать " + n);
    return new Uint8Array(await r.arrayBuffer());
  }
  return new Uint8Array(await f[3].slice(a, end).arrayBuffer());
}
async function read(n) {
  return new TextDecoder().decode(await bytes(n));
}
async function write(n, s) {
  metadataCache.delete(n);
  if (android) {
    let err = Device.save(n, s);
    if (err) throw Error(err);
  } else {
    let h = await (handles.get(dir(n)) || folder).getFileHandle(leaf(n), {
        create: true,
      }),
      w = await h.createWritable();
    await w.write(s);
    await w.close();
  }
}
let metadataVault = "",
  metadataCache = new Map();
let scanAgain = false,
  scanning = false,
  scanWaiters = new Map(),
  libraryStamp = "";
function scanBooksDone(id, result) {
  let p = scanWaiters.get(id);
  if (p) {
    scanWaiters.delete(id);
    p(result);
  }
}
function scanListing() {
  if (!Device.scanBooks) return Promise.resolve(JSON.parse(Device.list()));
  return new Promise((resolve) => {
    let id = crypto.randomUUID();
    scanWaiters.set(id, resolve);
    Device.scanBooks(id);
  });
}
async function refresh(quiet = false) {
  if (current) return;
  if (scanning) {
    scanAgain = true;
    return;
  }
  scanning = true;
  try {
    let root = vaultKey();
    if (root !== metadataVault) {
      metadataVault = root;
      metadataCache.clear();
    }
    let epoch = ++indexID;
    if (android) {
      let listing = await scanListing();
      if (!listing) {
        toast("Нет доступа к папке. Подключите её заново.");
        return;
      }
      files = listing || [];
      paths = JSON.parse(Device.folders() || "[]");
    } else if (folder) {
      files = [];
      paths = [];
      handles.clear();
      await walkFolder(folder, "");
    }
    if (epoch !== indexID || current || root !== vaultKey()) {
      scanAgain = true;
      return;
    }
    const stamp = JSON.stringify([
      root,
      files.map((f) => f.slice(0, 3)),
      paths,
    ]);
    if (quiet === true && stamp === libraryStamp) return;
    libraryStamp = stamp;
    const previousScroll = $("library").scrollTop;
    binFiles = files.filter((f) => isBin(f[0]));
    files = files.filter((f) => !isBin(f[0]));
    fileMap = new Map(files.map((f) => [f[0], f]));
    let freshDocs = [];
    for (let key of metadataCache.keys())
      if (!fileMap.has(key)) metadataCache.delete(key);
    for (let [n, size, time] of files) {
      if (!bookPattern.test(n)) continue;
      let a = fileMap.get(side(n)),
        m = {};
      if (a)
        try {
          const cached = metadataCache.get(a[0]),
            stamp = a[1] + "/" + a[2];
          if (cached && cached.stamp === stamp) m = cached.data;
          else {
            let parsed = JSON.parse(await read(a[0]));
            if (epoch !== indexID) return;
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
              throw Error();
            m = parsed;
            if (a[2] && a[1] < 256000)
              metadataCache.set(a[0], { stamp, data: m });
          }
        } catch {
          m = { broken: true };
        }
      freshDocs.push({
        n,
        size,
        time: Math.max(time, a?.[2] || 0),
        m,
        k: "book",
      });
    }
    if (epoch !== indexID) return;
    docs = freshDocs;
    docs.sort((a, b) => b.time - a.time);
    showList();
    $("library").scrollTop = previousScroll;
  } finally {
    scanning = false;
    if (scanAgain && !current) {
      scanAgain = false;
      setTimeout(refresh, 0);
    }
  }
}
let searchTimer;
function queueSearch() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(showList, 85);
}
function showList() {
  clearTimeout(searchTimer);
  stopCovers();
  $("library").classList.add("books");
  $("items").replaceChildren();
  $("bookbar").hidden = false;
  navigation();
  let q = norm($("query").value.trim()),
    list = docs.filter(
      (x) =>
        x.n.startsWith(subdir) &&
        (!q ||
          norm(
            [
              x.n,
              ...(x.m.shelves || []),
              x.m.author || "",
              x.m.title || "",
            ].join(" "),
          ).includes(q)),
    );
  if (!android && !folder) {
    $("items").append(
      btn("folder", "Подключить папку", connect, true, "Подключить папку"),
    );
    return;
  }
  gallery(list);
}
async function pick() {
  await connect();
  if (android) Device.pick();
  else $("input").click();
}
$("input").onchange = async (e) => {
  let f = e.target.files[0];
  if (!f) return;
  e.target.value = "";
  if (!bookPattern.test(f.name)) return toast("Неподдерживаемый формат");
  if (!files.some((a) => a[0] === f.name)) await write(f.name, f);
  await imported(f.name);
};
async function imported(n) {
  await refresh();
  let x = docs.find((x) => x.n === n);
  if (x) await openDoc(x);
}
function change() {
  if (book?.style && pinned(meta)) meta.typeset = book.style;
  dirty = true;
  $("status").textContent = "…";
  clearTimeout(timer);
  timer = setTimeout(flush, prefs.autosave || 650);
}
function flush() {
  clearTimeout(timer);
  if (!current || !dirty) return saving;
  const x = current,
    data = JSON.stringify(meta);
  dirty = false;
  saving = saving
    .then(() => write(side(x.n), data))
    .then(() => {
      if (current === x && !dirty) $("status").textContent = "Сохранено";
    })
    .catch((e) => {
      dirty = true;
      $("status").textContent = "Ошибка";
      toast(e.message);
    });
  return saving;
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flush();
});
window.onbeforeunload = (e) => {
  if (dirty) {
    flush();
    e.preventDefault();
    e.returnValue = "";
  }
};
async function back() {
  let box = document.querySelector(".confirmBox[open]");
  if (box) {
    box.close();
    return;
  }
  if (document.querySelector(".rulerBox[open]")) {
    document.querySelector(".rulerBox[open]").close();
    return;
  }
  if ($("dialog").open) {
    $("dialog").close();
    return;
  }
  if (current && kind === "book" && pairPane) {
    closeParallel();
    return;
  }
  if (!current && document.querySelector("aside").classList.contains("open")) {
    menu(false);
    return;
  }
  if (current && kind === "book" && !$("sidepanel").hidden) {
    closePanel();
    return;
  }
  if (current && $("editor").classList.contains("focus")) {
    toggleFocus();
    return;
  }
  if (!current) {
    if (shelf || subdir || bookState !== "all" || $("query").value) {
      choose("all");
      return;
    }
    if (android) Device.quit();
    return;
  }
  if (kind === "book") {
    closeParallel();
    closePanel();
    stopVoice();
    $("editor").classList.remove("focus");
    $("editor").classList.remove("reading");
  }
  await flush();
  if (dirty) return;
  hideRuler(ink);
  endSession();
  generation++;
  current = null;

  releaseBook();
  $("home").hidden = false;
  $("editor").hidden = true;
  await refresh();
}
function options() {
  itemMenu(current);
}
async function openDoc(x) {
  if (scanning) return toast("Обновляю список книг…");
  if (!x || !bookPattern.test(x.n)) return;
  if (x.m.broken) return toast("Не удалось прочитать пометки. Проверьте JSON.");
  current = x;
  stopCovers();
  kind = "book";
  meta = x.m;
  generation++;
  showTabs(x.n);
  $("home").hidden = true;
  $("editor").hidden = false;
  $("title").textContent = x.m.title || base(leaf(x.n));
  $("status").textContent = "";
  $("tools").replaceChildren();
  $("foot").replaceChildren();
  $("scroller").hidden = ink.hidden = true;
  resetInk();
  try {
    await loadBook(x);
    if (current === x) startSession(x);
  } catch (e) {
    if (current === x) {
      await back();
      info("Не удалось открыть", String(e));
    }
  }
}
window.onunhandledrejection = (e) =>
  toast(e.reason?.message || String(e.reason));
window.onerror = (msg, url, line) => toast(msg + " · " + line);
refresh();
let refreshOnReturn = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    refreshOnReturn = Date.now();
    return;
  }
  if (
    refreshOnReturn &&
    Date.now() - refreshOnReturn > 3000 &&
    !current &&
    !$("dialog").open &&
    prefs.autoRefresh !== false
  )
    refresh();
  refreshOnReturn = 0;
});

async function scanLoop() {
  const started = performance.now();
  try {
    if (
      !document.hidden &&
      !current &&
      !$("dialog").open &&
      prefs.autoScan !== false
    )
      await refresh(true);
  } catch (e) {
    toast("Не удалось сканировать папку · " + e.message);
  }
  setTimeout(scanLoop, Math.max(15000, (performance.now() - started) * 3));
}
setTimeout(scanLoop, 15000);
