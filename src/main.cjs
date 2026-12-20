const {
    app,
    BrowserWindow,
    ipcMain,
    dialog,
    protocol,
    net,
  } = require("electron"),
  fs = require("fs"),
  p = require("path"),
  url = require("url"),
  cp = require("child_process");
protocol.registerSchemesAsPrivileged([
  {
    scheme: "linea",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
]);
app.setName("mindbase");
app.setPath("userData", p.join(app.getPath("appData"), "linea-notes"));
const settings = p.join(app.getPath("userData"), "folders.json"),
  def = p.join(app.getPath("documents"), "Linea");
fs.mkdirSync(def, { recursive: true });
let roots = [def],
  win,
  versions = new Map(),
  dirs = [];
if (fs.existsSync(settings))
  roots = JSON.parse(fs.readFileSync(settings)).filter((d) => fs.existsSync(d));
if (!roots.includes(def)) roots.push(def);
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}
app.on("second-instance", () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
});
function select(d) {
  roots = [d, ...roots.filter((x) => x !== d)];
  fs.writeFileSync(settings, JSON.stringify(roots));
  win.webContents.send("changed");
}
function file(n) {
  if (n.split("/").some((s) => !s || s.startsWith(".")))
    throw Error("Недопустимый путь");
  let f = p.join(roots[0], n);
  if (
    fs.realpathSync(p.dirname(f)) !== p.dirname(f) ||
    (fs.existsSync(f) && fs.lstatSync(f).isSymbolicLink())
  )
    throw Error("Ссылка");
  return f;
}
function version(f) {
  let s = fs.statSync(f);
  return s.mtimeMs + "/" + s.size;
}
function list() {
  versions.clear();
  dirs = [];
  let a = [];
  function scan(prefix) {
    dirs.push(prefix);
    for (let e of fs.readdirSync(p.join(roots[0], prefix), {
      withFileTypes: true,
    })) {
      if (e.name.startsWith(".") || e.isSymbolicLink()) continue;
      let n = prefix + e.name;
      if (e.isDirectory()) scan(n + "/");
      else if (
        e.isFile() &&
        /\.(pdf|epub|fb2|djvu|djv|txt|html|htm|cbz|mobi|azw3|linea\.json)$/i.test(
          n,
        )
      ) {
        let f = p.join(roots[0], n),
          s = fs.statSync(f);
        versions.set(n, s.mtimeMs + "/" + s.size);
        a.push([n, s.size, s.mtimeMs]);
      }
    }
  }
  scan("");
  return JSON.stringify(a);
}
function save(n, s) {
  try {
    if (!/\.(linea\.json|annotations\.md)$/i.test(n))
      throw Error("Недопустимый формат");
    let f = file(n);
    if ((fs.existsSync(f) ? version(f) : undefined) !== versions.get(n))
      throw Error("Файл изменён извне. Сохраните под другим именем.");
    let tmp = p.join(p.dirname(f), ".linea-" + require("crypto").randomUUID());
    fs.writeFileSync(tmp, s, {
      encoding: n.endsWith(".png") ? "base64" : "utf8",
      flag: "wx",
      mode: fs.existsSync(f) ? fs.statSync(f).mode : 0o600,
    });
    fs.renameSync(tmp, f);
    versions.set(n, version(f));
    return "";
  } catch (e) {
    return e.message;
  }
}
function move(from, to) {
  try {
    if (
      !/\.(pdf|epub|fb2|djvu|djv|txt|html|htm|cbz|mobi|azw3)$/i.test(from) ||
      p.dirname(from) !== p.dirname(to) ||
      p.extname(from) !== p.extname(to)
    )
      throw Error("Недопустимый путь");
    let a = file(from),
      b = file(to),
      sa = a + ".linea.json",
      sb = b + ".linea.json",
      pair = fs.existsSync(sa);
    if (fs.existsSync(b) || fs.existsSync(sb)) throw Error("Имя уже занято");
    if (
      version(a) !== versions.get(from) ||
      (pair &&
        version(file(from + ".linea.json")) !==
          versions.get(from + ".linea.json"))
    )
      throw Error("Документ изменён извне. Обновите список.");
    if (pair) fs.renameSync(sa, sb);
    try {
      fs.renameSync(a, b);
    } catch (err) {
      if (pair) fs.renameSync(sb, sa);
      throw err;
    }
    return "";
  } catch (e) {
    return e.message;
  }
}
const ops = {
  move,
  lookup: (kind, text) => {
    const base =
      kind === "translate"
        ? "https://translate.google.com/?sl=auto&tl=ru&op=translate&text="
        : kind === "dict"
          ? "https://ru.wiktionary.org/wiki/"
          : "https://ru.wikipedia.org/wiki/";
    require("electron").shell.openExternal(base + encodeURIComponent(text));
    return true;
  },
  list,
  save,
  path: () => roots[0],
  linked: () => true,
  folders: () => JSON.stringify(dirs),
  roots: () => JSON.stringify(roots),
  switchTo: (d) => {
    if (roots.includes(d)) select(d);
    return true;
  },
  choose: () => {
    dialog
      .showOpenDialog(win, { properties: ["openDirectory", "createDirectory"] })
      .then((r) => {
        if (!r.canceled) select(r.filePaths[0]);
      });
    return true;
  },
  quit: () => {
    win.close();
    return true;
  },
};
ipcMain.on("api", (e, k, ...a) => {
  if (!Object.hasOwn(ops, k)) return (e.returnValue = false);
  try {
    e.returnValue = ops[k](...a);
  } catch (err) {
    e.returnValue = null;
  }
});
app.whenReady().then(() => {
  protocol.handle("linea", async (req) => {
    try {
      let u = new URL(req.url),
        n = decodeURIComponent(u.pathname.slice(1));
      if (n.startsWith("data/")) {
        n = n.slice(5);
        if (!versions.has(n)) throw Error();
        let f = file(n),
          a = +u.searchParams.get("a"),
          len = +u.searchParams.get("n");
        if (a < 0 || len < 0 || len > fs.statSync(f).size) throw Error();
        if (!len) return new Response("");
        return new Response(
          require("stream").Readable.toWeb(
            fs.createReadStream(f, { start: a, end: a + len - 1 }),
          ),
          { headers: { "Content-Type": "application/octet-stream" } },
        );
      }
      if (!/^[a-zA-Z0-9._-]+$/.test(n)) throw Error();
      return net.fetch(url.pathToFileURL(p.join(__dirname, "web", n)).href);
    } catch {
      return new Response("Ошибка", { status: 404 });
    }
  });
  win = new BrowserWindow({
    width: 1230,
    height: 840,
    minWidth: 580,
    minHeight: 460,
    autoHideMenuBar: true,
    icon: p.join(__dirname, "linea.png"),
    webPreferences: {
      preload: p.join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((a, b, c) => c(false));
  let allowClose = false,
    checking = false;
  win.on("close", (e) => {
    if (
      allowClose ||
      win.webContents.isDestroyed() ||
      win.webContents.isCrashed()
    )
      return;
    e.preventDefault();
    if (checking) return;
    checking = true;
    win.webContents
      .executeJavaScript(
        "(async()=>{if(typeof current==='undefined'||!current)return true;await flush();return !dirty})()",
      )
      .then((ok) => {
        if (ok) {
          allowClose = true;
          win.close();
        }
      })
      .catch(() => {
        if (win.webContents.isCrashed()) win.destroy();
      })
      .finally(() => (checking = false));
  });
  win.loadURL("linea://app/index.html");
});
app.on("window-all-closed", () => app.quit());
