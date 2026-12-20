let drawingBook = false,
  searchID = 0,
  voiceOn = false,
  startTouch;
function closePanel() {
  searchID++;
  $("sidepanel").hidden = true;
  $("sidepanel").replaceChildren();
}
async function panel(tab) {
  let p = $("sidepanel"),
    id = ++searchID,
    b = book;
  p.hidden = false;
  p.replaceChildren();
  let top = document.createElement("div");
  top.className = "row";
  p.append(top);
  for (let [k, i, t] of [
    ["toc", "list", "Оглавление"],
    ["find", "search", "Поиск"],
    ["notes", "sticky-note", "Пометки"],
    ["pins", "bookmark", "Закладки"],
  ])
    top.append(btn(i, t, () => panel(k), k === tab));
  top.append(btn("x", "Закрыть", closePanel));
  let title = document.createElement("h3");
  title.textContent = {
    toc: "Оглавление",
    find: "Поиск по книге",
    notes: "Пометки",
    pins: "Закладки",
  }[tab];
  p.append(title);
  let list = document.createElement("div"),
    status = document.createElement("small");
  p.append(status, list);
  function row(n, t, item) {
    let a = btn(
      "",
      t,
      async () => {
        closePanel();
        await go(n);
        if (item) card(item);
      },
      n === pageNo,
      n + 1 + "   ·   " + t,
    );
    list.append(a);
  }
  if (tab === "pins") {
    let has = meta.pins?.includes(pageNo);
    p.insertBefore(
      btn(
        "bookmark",
        has ? "Убрать" : "Добавить",
        () => {
          togglePin();
          panel("pins");
        },
        true,
        has ? "Убрать закладку" : "Добавить закладку",
      ),
      status,
    );
    for (let i of meta.pins || []) row(i, "Страница " + (i + 1));
  }
  if (tab === "notes") {
    for (let i of new Set([
      ...Object.keys(meta.marks),
      ...Object.keys(meta.pages),
    ])) {
      for (let m of meta.marks[i] || [])
        row(+i, m.comment || m.text || "Выделение", m);
      if (meta.pages[i]?.length) row(+i, "Рукописные пометки");
    }
  }
  if (tab === "toc") {
    if (b.pdf) {
      let outline = await b.pdf.getOutline();
      async function walk(items) {
        for (let o of items || []) {
          if (id !== searchID) return;
          try {
            let dest =
              typeof o.dest === "string"
                ? await b.pdf.getDestination(o.dest)
                : o.dest;
            if (dest)
              row(
                typeof dest[0] === "number"
                  ? dest[0]
                  : await b.pdf.getPageIndex(dest[0]),
                o.title,
              );
          } catch {}
          if (o.items) await walk(o.items);
        }
      }
      await walk(outline);
    }
    for (let h of b.flow?.toc || []) row(h.page, h.title);
    if (!list.children.length) {
      title.textContent = "Страницы";
      let index = 0;
      function more() {
        let end = Math.min(index + 80, total);
        for (; index < end; index++)
          row(
            index,
            b.flow?.[index]?.[0]?.slice(0, 52) || "Страница " + (index + 1),
          );
        if (index < total)
          list.append(
            btn(
              "plus",
              "Далее",
              (e) => {
                e.currentTarget.remove();
                more();
              },
              false,
              "Показать ещё",
            ),
          );
      }
      more();
    }
  }
  if (tab === "find") {
    let field = document.createElement("input");
    field.placeholder = "Слово или фраза";
    let r = document.createElement("form");
    r.className = "row";
    r.append(
      field,
      btn("search", "Искать", () => {}),
    );
    p.insertBefore(r, status);
    field.focus();
    r.onsubmit = async (e) => {
      e.preventDefault();
      let term = field.value.trim().toLowerCase();
      if (!term) return;
      let token = ++searchID;
      list.replaceChildren();
      if (b.lazy) {
        status.textContent = "Для крупных DjVu текстовый поиск недоступен";
        return;
      }
      for (let i = 0; i < total; i++) {
        if (searchID !== token || book !== b) return;
        status.textContent = "Ищу · " + (i + 1) + " / " + total;
        let t = "";
        try {
          if (b.pdf) {
            let page = await b.pdf.getPage(i + 1);
            t = (await page.getTextContent()).items.map((a) => a.str).join(" ");
            if (i !== pageNo) page.cleanup();
          } else if (b.dj) {
            let page = b.dj.page(i);
            t = page.text() || "";
            page.free();
          } else t = b.flow[i]?.join?.(" ") || "";
        } catch {}
        if (searchID !== token) return;
        t = t.replace(/\s+/g, " ");
        let a = t.toLowerCase().indexOf(term);
        if (a !== -1)
          row(i, t.slice(Math.max(0, a - 38), a + term.length + 62));
        if (i % 6 === 0) await new Promise((r) => setTimeout(r, 0));
      }
      status.textContent = "Страниц найдено · " + list.children.length;
    };
    return;
  }
  if (!list.children.length) status.textContent = "Пока пусто";
}
function togglePin() {
  meta.pins ??= [];
  let i = meta.pins.indexOf(pageNo);
  if (i === -1) meta.pins.push(pageNo);
  else meta.pins.splice(i, 1);
  meta.pins.sort((a, b) => a - b);
  change();
  layout();
}
function readerFooter(f) {
  let on = meta.pins?.includes(pageNo);
  let bar = document.createElement("input");
  bar.type = "range";
  bar.min = 1;
  bar.max = total;
  bar.value = pageNo + 1;
  bar.title = "Страница";
  bar.onchange = () => go(+bar.value - 1);
  bar.oninput = () => {
    bar.title = bar.value + " / " + total;
  };
  f.prepend(btn(on ? "bookmark-check" : "bookmark", "Закладка", togglePin, on));
  f.append(bar, btn("maximize-2", "Скрыть панели", toggleFocus));
}
function toggleFocus() {
  $("editor").classList.toggle("focus");
  closePanel();
  requestAnimationFrame(layout);
}
function stopVoice() {
  voiceOn = false;
  window.speechSynthesis?.cancel();
  window.Device?.silence?.();
}
function speakPage() {
  if (voiceOn) {
    stopVoice();
    toast("Чтение остановлено");
    return;
  }
  let t = leaves
    .map((l) => l.words.innerText)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (!t) return toast("На странице нет текста");
  if (window.Device?.say) {
    let ok = Device.say(t, prefs.rate);
    if (!ok) return toast("Нет доступного речевого движка Android");
    voiceOn = true;
    return;
  }
  if (!window.speechSynthesis) return toast("Озвучка недоступна");
  let u = new SpeechSynthesisUtterance(t);
  u.rate = prefs.rate;
  u.lang = /[А-Яа-я]/.test(t) ? "ru-RU" : "en-US";
  u.onend = () => (voiceOn = false);
  u.onerror = () => {
    if (voiceOn) toast("Голос недоступен");
    voiceOn = false;
  };
  voiceOn = true;
  speechSynthesis.speak(u);
}
window.addEventListener("keydown", (e) => {
  if (
    !current ||
    kind !== "book" ||
    $("dialog").open ||
    e.target.matches("input,textarea,select")
  )
    return;
  if (e.key === "ArrowRight" || e.key === "PageDown") turnPage(1);
  if (e.key === "ArrowLeft" || e.key === "PageUp") turnPage(-1);
  if (e.key === "Escape") {
    if (!$("sidepanel").hidden) closePanel();
    else if ($("editor").classList.contains("focus")) toggleFocus();
  }
  if ((e.ctrlKey || e.metaKey) && e.code === "KeyF") {
    e.preventDefault();
    panel("find");
  }
});
$("scroller").addEventListener(
  "touchstart",
  (e) => {
    startTouch = e.touches.length === 1 ? e.touches[0] : null;
  },
  { passive: true },
);
$("scroller").addEventListener(
  "touchend",
  (e) => {
    if (
      !startTouch ||
      !prefs.swipe ||
      $("scroller").scrollWidth > $("scroller").clientWidth + 2 ||
      mode !== "pan" ||
      !getSelection().isCollapsed
    )
      return;
    let dx = e.changedTouches[0].clientX - startTouch.clientX,
      dy = e.changedTouches[0].clientY - startTouch.clientY;
    startTouch = null;
    if (Math.abs(dx) > 64 && Math.abs(dx) > 2 * Math.abs(dy))
      turnPage(dx < 0 ? 1 : -1);
  },
  { passive: true },
);
$("scroller").addEventListener(
  "touchcancel",
  () => {
    startTouch = null;
  },
  { passive: true },
);
$("desk").addEventListener("click", (e) => {
  if (
    prefs.edges &&
    mode === "pan" &&
    $("scroller").contains(e.target) &&
    !e.target.closest(".mark") &&
    getSelection().isCollapsed &&
    $("scroller").scrollWidth <= $("scroller").clientWidth + 2
  ) {
    let r = $("scroller").getBoundingClientRect(),
      t = (e.clientX - r.left) / r.width;
    if (t < 0.18 || t > 0.82) {
      turnPage(t < 0.18 ? -1 : 1);
      return;
    }
  }
  if (
    $("editor").classList.contains("focus") &&
    !e.target.closest(".mark") &&
    getSelection().isCollapsed
  )
    toggleFocus();
});
let pairPane = null;
function closeParallel() {
  if (!pairPane) return;
  pairPane.remove();
  pairPane = null;
  $("editor").classList.remove("parallel");
  if (book) layout();
}
function parallel() {
  if (pairPane) return closeParallel();
  let choices = docs.filter((x) => x.k === "book").map((x) => x.n);
  listDialog("Читать рядом", choices, (n) => {
    let pane = (pairPane = document.createElement("section")),
      x = docs.find((a) => a.n === n),
      second = {
        at:
          n === current.n
            ? Math.min(pageNo + 1, total - 1)
            : position(x).at || 0,
      },
      busy = false;
    pane.id = "parallel";
    $("editor").append(pane);
    $("editor").classList.add("parallel");
    let top = document.createElement("header"),
      h = document.createElement("b"),
      body = document.createElement("div"),
      r = document.createElement("footer");
    h.textContent = base(leaf(n));
    top.append(h, btn("x", "Закрыть", closeParallel));
    pane.append(top, body, r);
    positionLeaves();
    later();
    async function render(i) {
      if (busy || i < 0 || i >= second.total) return;
      busy = true;
      second.at = i;
      body.textContent = "Загрузка…";
      try {
        let c = await makeCover(x, second);
        if (pairPane !== pane) return;
        body.replaceChildren(c);
        body.scrollTop = 0;
        r.replaceChildren(
          btn("chevron-left", "Назад", () => render(i - 1)),
          btn(
            "",
            "Страница",
            () =>
              ask("Страница 1–" + second.total, String(i + 1), (s) => {
                if (Number.isInteger(+s)) render(+s - 1);
              }),
            false,
            i + 1 + " / " + second.total,
          ),
          btn("chevron-right", "Далее", () => render(i + 1)),
        );
      } catch {
        body.textContent = "Не удалось открыть страницу";
      } finally {
        busy = false;
      }
    }
    render(second.at);
  });
}
