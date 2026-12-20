let binFiles = [];
const binRE = /^~mbtrash-([a-z0-9]+)~(.+)$/i;
function isBin(n) {
  return binRE.test(leaf(n));
}
function originalName(n) {
  return dir(n) + leaf(n).replace(binRE, "$2");
}
function cancelRow(d) {
  d.append(btn("x", "Закрыть", () => d.close(), false, "Закрыть"));
}
function confirmUI(message, yes = "Удалить") {
  return new Promise((resolve) => {
    let d = document.createElement("dialog");
    document.body.append(d);
    d.className = "confirmBox";
    let h = document.createElement("h2"),
      r = document.createElement("div");
    h.textContent = message;
    r.className = "row";
    r.append(
      btn("x", "Отмена", () => d.close("no"), false, "Отмена"),
      btn(
        yes === "Удалить" ? "trash-2" : "check",
        yes,
        () => d.close("yes"),
        true,
        yes,
      ),
    );
    d.append(h, r);
    d.onclose = () => {
      d.remove();
      resolve(d.returnValue === "yes");
    };
    d.showModal();
  });
}
function menuGroup(d, t) {
  let h = document.createElement("h3");
  h.textContent = t;
  d.append(h);
}
function action(d, i, t, fn, red = false) {
  let b = btn(
    i,
    t,
    () => {
      d.close();
      fn();
    },
    false,
    t,
  );
  if (red) b.className = "danger";
  d.append(b);
}
async function moveItem(n, to) {
  if (!to || n === to) return;
  let entries = [...files, ...binFiles];
  if (
    entries.some(
      (f) => norm(f[0]) === norm(to) || norm(f[0]) === norm(to + ".linea.json"),
    )
  )
    return toast("Имя уже занято");
  if (!window.Device?.move)
    return toast(
      "Откройте установленное приложение mindbase для управления файлами",
    );
  if (current) {
    if (current.n !== n) return;
    await flush();
    if (dirty) return;
    closePanel();
    closeParallel();
    $("editor").classList.remove("focus");
    await back();
    if (current) return;
  }
  let err = Device.move(n, to);
  if (err !== "") {
    await refresh();
    return info("Не удалось изменить файл", err || "Проверьте доступ к папке");
  }
  let pos = localStorage.getItem(posKey({ n }));
  if (pos) {
    localStorage.setItem(posKey({ n: to }), pos);
    localStorage.removeItem(posKey({ n }));
  }
  tabs = tabs.map((t) => (t === n ? to : t));
  metadataCache.delete(n);
  metadataCache.delete(side(n));
  await refresh();
  toast(
    isBin(to)
      ? "Перемещено в корзину"
      : isBin(n)
        ? "Восстановлено"
        : "Переименовано",
  );
}
function renameItem(x) {
  let old = base(leaf(x.n));
  ask("Переименовать", old, (t) => {
    if (!t || t.startsWith(".") || isBin(t) || /[\\/:*?"<>|\x00-\x1f]/.test(t))
      return toast("Недопустимое имя");
    moveItem(x.n, dir(x.n) + t + leaf(x.n).slice(old.length));
  });
}
async function removeItem(x) {
  if (
    await confirmUI(
      "Переместить «" +
        base(leaf(x.n)) +
        "» в корзину? Исходный файл и его пометки можно будет восстановить.",
      "В корзину",
    )
  )
    await moveItem(
      x.n,
      dir(x.n) + "~mbtrash-" + Date.now().toString(36) + "~" + leaf(x.n),
    );
}
function itemMenu(x) {
  let d = modal(x.m.title || base(leaf(x.n)));
  d.classList.add("actionMenu");
  let add = (i, t, f, r) => action(d, i, t, f, r),
    inside = current === x;
  if (!inside) add("book-open", "Читать", () => openDoc(x));
  else {
    add("panels-top-left", "Читать рядом", parallel);
    add("sticky-note", "Пометки", () => panel("notes"));
    add("settings", "Настройки чтения", () => settings("Чтение"));
  }
  add("file-text", "О книге", () => details(x));
  add("library-big", "Полки", () => assign(x));
  add("star", x.m.star ? "Убрать из избранного" : "В избранное", () => {
    x.m.star = !x.m.star;
    saveBook(x);
  });
  add(
    "book-check",
    x.m.finished ? "Вернуть в чтение" : "Отметить прочитанной",
    () => {
      x.m.finished = !x.m.finished;
      saveBook(x);
    },
  );
  add("copy", "Экспорт пометок", () => exportNotes(x));
  add("pen-line", "Переименовать файл", () => renameItem(x));
  add("trash-2", "В корзину", () => removeItem(x), true);
  cancelRow(d);
}
function trashView() {
  let d = modal("Корзина");
  let f = binFiles.filter((x) => bookPattern.test(x[0]));
  let note = document.createElement("p");
  note.textContent = f.length
    ? "Выберите элемент, чтобы восстановить его."
    : "Здесь пока пусто.";
  d.append(note);
  for (let [n] of f)
    action(d, "undo-2", originalName(n), () => moveItem(n, originalName(n)));
  cancelRow(d);
}
