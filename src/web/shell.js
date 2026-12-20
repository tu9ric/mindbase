function choose(k, s = "") {
  menu(false);
  shelf = s;
  bookState = k;
  subdir = $("query").value = "";
  limit = 100;
  $("library").scrollTop = 0;
  showList();
}
function navigation() {
  let nav = $("nav"),
    util = $("utilities"),
    dock = $("mobileNav"),
    primary = $("primary");
  for (let el of [nav, util, dock]) el.replaceChildren();
  $("heading").textContent =
    shelf ||
    { reading: "Читаю", star: "Избранное", done: "Прочитано" }[bookState] ||
    "Библиотека";
  for (let [k, i, t] of [
    ["all", "library-big", "Все книги"],
    ["reading", "book-open", "Читаю"],
    ["star", "star", "Избранное"],
    ["done", "book-check", "Прочитано"],
  ]) {
    let make = () => btn(i, t, () => choose(k), !shelf && bookState === k, t);
    nav.append(make());
    dock.append(make());
  }
  let h = document.createElement("div");
  h.className = "row projectHead";
  h.append(btn("plus", "Создать полку", () => newShelf(), false, "Полки"));
  nav.append(h);
  for (let name of shelfNames())
    nav.append(
      btn("folder", name, () => choose("all", name), shelf === name, name),
    );
  for (let [i, t, fn] of [
    ["chart-no-axes-column", "Статистика", stats],
    ["trash-2", "Корзина", trashView],
    ["folder", "Папка с книгами", vaults],
    ["settings", "Настройки", settings],
  ])
    util.append(
      btn(
        i,
        t,
        () => {
          menu(false);
          fn();
        },
        false,
        t,
      ),
    );
  primary.innerHTML = icon("folder-plus") + "<span>Полка</span>";
  primary.title = "Создать полку";
  primary.onclick = () => newShelf();
  pathbar();
  $("pathbar").hidden = !subdir && paths.length < 2;
}
