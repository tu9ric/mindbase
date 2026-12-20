let paths = [],
  subdir = "",
  handles = new Map(),
  indexID = 0,
  limit = 100,
  tabs = [];
const leaf = (n) => n.split("/").pop(),
  dir = (n) => n.slice(0, n.lastIndexOf("/") + 1),
  desktop = !!window.Device?.desktop;
async function walkFolder(h, p) {
  paths.push(p);
  handles.set(p, h);
  for await (let c of h.values()) {
    if (c.name.startsWith(".")) continue;
    if (c.kind === "directory") await walkFolder(c, p + c.name + "/");
    else {
      let f = await c.getFile();
      files.push([p + f.name, f.size, f.lastModified, f]);
    }
  }
}
function pathbar() {
  let p = $("pathbar");
  p.replaceChildren();
  let root = android ? Device.path() : folder?.name || "Папка";
  p.append(
    btn(
      "folder",
      root,
      () => browse(""),
      false,
      (android && !Device.linked()
        ? "Библиотека"
        : leaf(root).split(":").pop()) || "Библиотека",
    ),
  );
  if (subdir)
    p.append(
      btn(
        "chevron-left",
        "Вверх",
        () => browse(dir(subdir.slice(0, -1))),
        false,
        subdir,
      ),
    );
  let dirs = paths.filter(
    (v) =>
      v.startsWith(subdir) && v !== subdir && dir(v.slice(0, -1)) === subdir,
  );
  for (let v of dirs.slice(0, 8))
    p.append(btn("folder", v, () => browse(v), false, leaf(v.slice(0, -1))));
  if (dirs.length > 8)
    p.append(
      btn("ellipsis", "Все папки", () => listDialog("Папки", dirs, browse)),
    );
}
function browse(p) {
  subdir = p;
  shelf = $("query").value = "";
  bookState = "all";
  limit = 100;
  showList();
}
function listDialog(t, items, fn) {
  menu(false);
  let d = modal(t);
  if (!items.length) d.insertAdjacentHTML("beforeend", "<p>Пока пусто</p>");
  for (let s of items)
    d.append(
      btn(
        "chevron-right",
        s,
        () => {
          d.close();
          fn(s);
        },
        false,
        s,
      ),
    );
  d.append(btn("x", "Закрыть", () => d.close(), true, "Закрыть"));
}
async function vaultChanged() {
  shelf = "";
  bookState = "all";
  subdir = $("query").value = "";

  tabs = [];
  await refresh();
}
window.addEventListener("vaultchanged", vaultChanged);
function vaults() {
  menu(false);
  let d = modal("Папка с книгами");
  d.insertAdjacentHTML(
    "beforeend",
    "<p>Выберите папку с книгами. Приложение сканирует её вместе с подпапками и открывает исходные файлы. Пометки сохраняются рядом с книгами.</p>",
  );
  let add = (n, t, fn) =>
    d.append(
      btn(
        n,
        t,
        () => {
          d.close();
          fn();
        },
        false,
        t,
      ),
    );
  add("folder-plus", "Подключить папку", async () => {
    if (android) Device.choose();
    else {
      folder = await showDirectoryPicker({ mode: "readwrite" });
      vaultChanged();
    }
  });
  if (android) {
    if (!desktop)
      add("library", "Внутренняя библиотека", () => {
        Device.switchTo("");
        vaultChanged();
      });
    for (let id of JSON.parse(Device.roots()))
      add("folder", id, () => {
        Device.switchTo(id);
        if (!desktop) vaultChanged();
      });
    if (!Device.linked()) add("import", "Добавить книгу из файла", pick);
  }
  if (paths.length > 1)
    add("list", "Перейти в подпапку", () =>
      listDialog("Папки", paths.filter(Boolean).sort(), browse),
    );

  add("x", "Закрыть", () => {});
}
function norm(s) {
  return s.normalize("NFC").toLowerCase();
}
function showTabs(n) {
  tabs = tabs.filter((k) => fileMap.has(k));
  if (!tabs.includes(n)) tabs.push(n);
  let t = $("tabs");
  t.replaceChildren();
  if (tabs.length < 2) return;
  for (let k of tabs) {
    let b = btn(
      "",
      k,
      () => {
        if (k !== n) navigate(k);
      },
      k === n,
      base(leaf(k)),
    );
    let close = btn("x", "Закрыть вкладку", async () => {
      tabs = tabs.filter((x) => x !== k);
      if (k === n) {
        if (tabs.length) await navigate(tabs.at(-1));
        else await back();
      } else showTabs(n);
    });
    t.append(b, close);
    if (k === n)
      requestAnimationFrame(() =>
        b.scrollIntoView({ block: "nearest", inline: "nearest" }),
      );
  }
}
async function navigate(n) {
  if (loading) return;
  let x = docs.find((d) => d.n === n);
  if (!x) return;
  await flush();
  if (dirty) return;
  endSession();
  closePanel();
  closeParallel();
  hideRuler(ink);
  stopVoice();
  releaseBook();
  await openDoc(x);
}
