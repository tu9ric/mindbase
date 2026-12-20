let session = null;
function countTime() {
  if (!session) return;
  const now = Date.now(),
    secs = Math.floor((now - session.at) / 1000);
  if (secs > 0 && secs <= 100 && session.visible) {
    const key = session.key;
    localStorage.setItem(
      key,
      String((Number(localStorage.getItem(key)) || 0) + secs),
    );
  }
  session.at = now;
  session.visible = !document.hidden;
}
function startSession(x) {
  session = {
    at: Date.now(),
    visible: !document.hidden,
    key: "duration:" + vaultKey() + ":" + x.n,
  };
}
function endSession() {
  countTime();
  session = null;
}
setInterval(countTime, 30000);
document.addEventListener("visibilitychange", countTime);
function stats() {
  countTime();
  let key = vaultKey(),
    all = docs.map(
      (x) => +localStorage.getItem("duration:" + key + ":" + x.n) || 0,
    );
  let d = modal("Статистика чтения");
  d.classList.add("actionMenu");
  let t = all.reduce((a, b) => a + b, 0);
  let p = document.createElement("p");
  p.textContent =
    Math.floor(t / 3600) +
    " ч " +
    (Math.floor(t / 60) % 60) +
    " мин · прочитано " +
    docs.filter((x) => x.m.finished).length +
    " из " +
    docs.length +
    ". Учитывается время, пока книга открыта на этом устройстве.";
  d.append(p);
  docs
    .map((x, i) => [x, all[i]])
    .filter((a) => a[1])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .forEach(([x, n]) =>
      action(
        d,
        "book-open",
        base(leaf(x.n)) + " · " + Math.ceil(n / 60) + " мин",
        () => openDoc(x),
      ),
    );
  cancelRow(d);
}
function details(x) {
  let d = modal(x.m.title || base(leaf(x.n)));
  d.classList.add("actionMenu");
  let p = document.createElement("p");
  p.textContent = [
    x.m.author,
    x.n,
    (x.size / 1048576).toFixed(2) + " МБ",
    percent(x) + " %",
    (x.m.pins || []).length + " закл.",
    Object.values(x.m.marks || {}).flat().length + " выделений",
  ]
    .filter(Boolean)
    .join(" · ");
  d.append(p);
  for (let [k, label] of [
    ["title", "Название"],
    ["author", "Автор"],
  ])
    action(d, "pen-line", label, () =>
      ask(label, x.m[k] || "", async (v) => {
        x.m[k] = v;
        await saveBook(x);
        if (current === x)
          $("title").textContent = x.m.title || base(leaf(x.n));
      }),
    );
  cancelRow(d);
}
async function exportNotes(x) {
  let text = ["# " + (x.m.title || base(leaf(x.n))), x.m.author || ""];
  for (let i of x.m.pins || []) text.push("Закладка · " + (i + 1));
  for (let [i, marks] of Object.entries(x.m.marks || {}))
    for (let m of marks)
      text.push(
        "## Страница " + (+i + 1),
        "> " + (m.text || "Область"),
        m.comment || "",
      );
  let name = x.n + "." + Date.now() + ".annotations.md";
  await write(name, text.join("\n\n"));
  info(
    "Экспорт в папку книги",
    leaf(name) + ". Рукописные штрихи остаются в файле пометок .linea.json.",
  );
}
function lookupText() {
  let text = getSelection().toString().trim().slice(0, 1400);
  if (!text) return toast("Сначала выделите слово или фразу");
  let d = modal("Изучить выделение");
  d.classList.add("actionMenu");
  let p = document.createElement("p");
  p.textContent =
    "Выбранный текст откроется во внешнем браузере и будет отправлен выбранному сервису.";
  d.append(p);
  for (let [k, t] of [
    ["translate", "Google Переводчик"],
    ["dict", "Викисловарь"],
    ["wiki", "Википедия"],
  ])
    action(d, "search", t, () => Device.lookup(k, text));
  cancelRow(d);
}
