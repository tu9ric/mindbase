let book = null,
  pageNo = 0,
  pageW = 800,
  pageH = 1100,
  total = 1,
  scale = 1,
  loading = false,
  djmodule,
  renderID = 0,
  region = null;
pdfjsLib.GlobalWorkerOptions.workerSrc = "pdf.worker.min.js";
function releaseBook() {
  clearSpread();
  clearTimeout(warmTimer);
  book?.cache?.clear();
  renderID++;
  loading = false;
  book?.task?.destroy();
  book?.dj?.free();
  book = null;

  getSelection().removeAllRanges();
}
async function loadBook(x) {
  let { n, size } = x,
    ext = n.split(".").pop().toLowerCase(),
    b = (book = { cache: new Map(), pending: new Map() });
  meta.pages ??= {};
  meta.marks ??= {};
  mode = "pan";
  drawingBook = false;
  $("editor").classList.add("reading");
  scale = 1;
  zoomMode = prefs.fit || "page";
  $("status").textContent = "Загрузка…";
  if (ext === "pdf") {
    let chunk = 262144,
      r = new pdfjsLib.PDFDataRangeTransport(
        size,
        await bytes(n, 0, Math.min(chunk, size)),
      );
    r.requestDataRange = async (a, end) => {
      let buf = await bytes(n, a, end);
      if (book === b) r.onDataRange(a, buf);
    };
    if (b !== book) return;
    b.task = pdfjsLib.getDocument({
      range: r,
      length: size,
      rangeChunkSize: chunk,
      disableStream: true,
      disableAutoFetch: true,
      isEvalSupported: false,
      useSystemFonts: true,
    });
    b.pdf = await b.task.promise;
    if (b !== book) {
      b.pdf.destroy();
      return;
    }
    total = b.pdf.numPages;
  } else if (ext.startsWith("dj")) {
    if (!djmodule) {
      let lib = await import("./djvu_rs.js");
      await lib.default();
      djmodule = lib;
    }
    b.lazy = size > 64 * 1024 * 1024;
    b.dj = b.lazy
      ? await djmodule.WasmLazyDocument.open(size, (a, len) =>
          bytes(n, a, a + len),
        )
      : djmodule.WasmDocument.from_bytes(await bytes(n));
    if (b !== book) {
      b.dj.free();
      return;
    }
    total = b.dj.page_count();
  } else {
    b.ext = ext;
    b.style = pinned(meta) ? meta.typeset || originalStyle : bookStyle();
    let source = await bytes(n);
    b.flow = await parseBook(source, ext, false, b.style);
    if (ext !== "cbz" && source.length < 16000000) b.source = source;
    if (b !== book) return;
    total = b.flow.length;
  }
  if (book !== b) return;
  if (!total) throw Error("Нет читаемых страниц");
  $("scroller").hidden = ink.hidden = false;
  toolbar();
  const last = position(x);
  let resume = last.at || 0;
  if (b.flow && last.total && last.total !== total && !pinned(meta)) {
    const ratio = resume / Math.max(1, last.total - 1);
    resume = Math.round(ratio * (total - 1));
    if (last.anchor) {
      let ind = b.flow.findIndex((p) => p.anchor === last.anchor);
      if (ind >= 0) resume = ind;
    }
  }
  await go(Math.min(resume, total - 1), true);
}
function xml(s) {
  return new DOMParser().parseFromString(s, "application/xml");
}
function decode(u) {
  let enc = new TextDecoder()
    .decode(u.subarray(0, 200))
    .match(/encoding=["']([^"']+)/i)?.[1];
  return new TextDecoder(enc || "utf-8").decode(u);
}
const originalStyle = {
  font: 25,
  face: "Georgia, serif",
  leading: 1.52,
  margin: 64,
};
function bookStyle() {
  return {
    inline: true,
    font: prefs.font,
    face: prefs.face,
    leading: prefs.leading,
    margin: prefs.margin,
  };
}
function pinned(m) {
  return !!(
    m.pins?.length ||
    [...Object.values(m.marks || {}), ...Object.values(m.pages || {})].some(
      (a) => a.length,
    )
  );
}
async function applyTypography() {
  if (!book?.flow || book.ext === "cbz" || loading) return;
  if (pinned(meta))
    return toast(
      "Вёрстка этой книги закреплена для сохранения пометок. Используйте масштаб.",
    );
  const b = book,
    style = bookStyle(),
    progress = pageNo / Math.max(1, total - 1);
  let token = (b.styleToken = Symbol());
  const source = b.source || (await bytes(current.n));
  if (b !== book || token !== b.styleToken) return;
  const pages = await parseBook(source, b.ext, false, style);
  if (token !== b.styleToken) return;
  if (b !== book || !pages.length || pinned(meta)) return;
  b.flow = pages;
  b.style = style;
  b.cache.clear();
  b.pending.clear();
  total = pages.length;
  await go(Math.round(progress * (total - 1)), true);
}
async function parseBook(u, ext, first = false, style = originalStyle) {
  if (ext === "cbz") {
    let sum = 0,
      images = fflate.unzipSync(u, {
        filter: (f) => {
          if (
            !/\.(jpe?g|png|gif|webp)$/i.test(f.name) ||
            f.name.startsWith("__MACOSX/")
          )
            return false;
          sum += f.originalSize;
          if (sum > 192 * 1024 * 1024)
            throw Error("Архив комикса слишком велик для распаковки");
          return true;
        },
      });
    let names = Object.keys(images).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );
    return names.slice(0, first ? 1 : undefined).map((n) => ({
      image: new Blob([images[n]], {
        type:
          "image/" + n.split(".").pop().toLowerCase().replace(/^jpg$/, "jpeg"),
      }),
    }));
  }
  if (ext === "mobi" || ext === "azw3") {
    let { MOBI } = await import("./mobi.js"),
      doc = await new MOBI({ unzlib: fflate.unzlibSync }).open(new Blob([u]));
    try {
      let pages = [],
        toc = [];
      for (let section of doc.sections) {
        let d = await section.createDocument(),
          body = d.body || d.documentElement;
        let fragment = flow(
          new TextEncoder().encode(body.outerHTML),
          "html",
          first,
          style,
        );
        if (fragment.length) {
          for (let h of fragment.toc || [])
            toc.push({ ...h, page: h.page + pages.length });
          pages.push(...fragment);
        }
        if (first && pages.length) break;
      }
      pages.toc = toc;
      return pages;
    } finally {
      doc.destroy?.();
    }
  }
  return flow(u, ext, first, style);
}
function flow(u, ext, first = false, style = originalStyle) {
  const { font, face, margin, leading } = style,
    capacity = Math.max(4, Math.floor(990 / (font * leading))),
    lineWidth = 800 - 2 * margin;
  let pages = [],
    rows = [],
    ctx = document.createElement("canvas").getContext("2d");
  pages.toc = [];
  pages.symbols = new Map();
  let symbolKeys = new Map(),
    sequence = 0;
  ctx.font = font + "px " + face;
  function done() {
    if (rows.length) pages.push(rows);
    rows = [];
  }
  const measurements = new Map();
  function measure(line) {
    let width = measurements.get(line);
    if (width === undefined) {
      width = ctx.measureText(
        line.replace(/[\uE000-\uF8FF]/g, (c) =>
          pages.symbols.has(c) ? "\u2003" : c,
        ),
      ).width;
      if (measurements.size >= 4096) measurements.clear();
      if (line.length < 256) measurements.set(line, width);
    }
    return width;
  }
  function para(s) {
    let line = "";
    for (let word of s.trim().split(/\s+/)) {
      if (first && pages.length) return;
      if (line && measure(line + " " + word) > lineWidth) {
        rows.push(line);
        line = "";
        if (rows.length >= capacity) done();
      }
      line += (line ? " " : "") + word;
    }
    if (line) {
      rows.push(line);
      if (rows.length >= capacity) done();
    }
    if (rows.length) rows.push("");
  }
  function visit(node, img) {
    let text = "";
    function flushText() {
      if (text.trim()) para(text);
      text = "";
    }
    function walk(e) {
      if (first && pages.length) return;
      if (e.nodeType === 3) {
        text += e.data;
        return;
      }
      let tag = e.localName;
      if (
        !tag ||
        ["script", "style", "head", "binary", "noscript"].includes(tag)
      )
        return;
      if (tag === "img" || tag === "image") {
        let src =
          e.getAttribute("src") ||
          e.getAttribute("xlink:href") ||
          e.getAttribute("l:href") ||
          e.getAttribute("href");
        let data = src && img(src);
        if (data) {
          if (
            style.inline &&
            ext === "epub" &&
            (/inline|icon|symbol|glyph|dingbat/i.test(
              e.getAttribute("class") || "",
            ) ||
              /^(?:[0-9.]+(?:em|rem)|[0-9]{1,2}px)$/.test(
                e.getAttribute("height") || "",
              ))
          ) {
            let symbol = symbolKeys.get(src);
            if (!symbol && symbolKeys.size < 6400) {
              symbol = String.fromCharCode(0xe000 + symbolKeys.size);
              symbolKeys.set(src, symbol);
              pages.symbols.set(symbol, data);
            }
            text += symbol || e.getAttribute("alt") || "";
            return;
          }
          flushText();
          done();
          pages.push({ image: data, anchor: src + "#" + ++sequence });
        }
        return;
      }
      let block =
        /^(p|div|section|h[1-6]|li|br|tr|title|v|blockquote|subtitle)$/.test(
          tag,
        );
      if (block) flushText();
      if (/^(h[1-6]|title)$/.test(tag) && e.textContent.trim())
        pages.toc.push({
          page: pages.length,
          title: e.textContent.trim().slice(0, 160),
        });
      for (let child of e.childNodes) walk(child);
      if (block) flushText();
    }
    if (node) walk(node);
    flushText();
    done();
  }
  if (ext === "txt") {
    for (let p of decode(u).split(/\r?\n/)) {
      if (first && pages.length) break;
      if (p.trim()) para(p);
    }
    done();
  } else if (ext === "html" || ext === "htm") {
    visit(
      new DOMParser().parseFromString(decode(u), "text/html").body,
      () => null,
    );
  } else if (ext === "fb2") {
    let d = xml(decode(u)),
      pics = new Map(
        [...d.getElementsByTagNameNS("*", "binary")].map((e) => [e.id, e]),
      );
    for (let body of d.getElementsByTagNameNS("*", "body"))
      visit(body, (s) => {
        let e = pics.get(s.slice(1));
        return e
          ? "data:image/jpeg;base64," + e.textContent.replace(/\s/g, "")
          : null;
      });
  } else {
    let z = fflate.unzipSync(u, {
        filter: (f) =>
          /\.(xml|opf|x?html?|jpe?g|png|gif|webp)$/i.test(f.name) &&
          f.originalSize < 33554432,
      }),
      get = (p) => decode(z[p]),
      path = (p, s) =>
        decodeURIComponent(new URL(s, "https://book/" + p).pathname.slice(1)),
      opf = xml(get("META-INF/container.xml"))
        .querySelector("rootfile")
        .getAttribute("full-path"),
      d = xml(get(opf)),
      ids = new Map(
        [...d.querySelectorAll("item")].map((e) => [
          e.id,
          e.getAttribute("href"),
        ]),
      );
    const assets = new Map();
    for (let item of d.querySelectorAll("itemref")) {
      if (first && pages.length) break;
      let p = path(opf, ids.get(item.getAttribute("idref")));
      if (!z[p]) continue;
      let doc = xml(get(p)),
        body = doc.querySelector("body");
      if (!body)
        body = new DOMParser().parseFromString(get(p), "text/html").body;
      visit(body, (s) => {
        let key = path(p, s);
        if (assets.has(key)) return assets.get(key);
        let data = z[key];
        if (!data) return null;
        let image = new Blob([data], {
          type:
            "image/" + s.split(".").pop().toLowerCase().replace("jpg", "jpeg"),
        });
        assets.set(key, image);
        delete z[key];
        return image;
      });
    }
  }
  if (pages.symbols.size)
    for (let page of pages) {
      if (!Array.isArray(page)) continue;
      page.forEach((line, j) => {
        page[j] = line.replace(/[\uE000-\uF8FF]/g, (c, index) => {
          const data = pages.symbols.get(c);
          if (!data) return c;
          (page.inline ??= []).push({ j, index, data });
          return "\u2003";
        });
      });
    }
  return pages;
}
async function drawSymbols(ctx, page, style) {
  if (!page.inline) return;
  const { font, face, margin, leading } = style;
  ctx.font = font + "px " + face;
  for (let { j, index, data } of page.inline) {
    let url = URL.createObjectURL(data);
    try {
      let img = new Image();
      img.src = url;
      await img.decode();
      let x = margin + ctx.measureText(page[j].slice(0, index)).width,
        y = 61 + j * font * leading;
      let k = Math.min(font / img.width, font / img.height);
      ctx.drawImage(
        img,
        x + (font - img.width * k) / 2,
        y + (font - img.height * k) / 2,
        img.width * k,
        img.height * k,
      );
    } catch {
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}
function span(target, s, x, y, w, h, font) {
  if (!s.trim()) return;
  let el = document.createElement("span");
  el.textContent = s + " ";
  el.style.cssText =
    "left:" +
    x +
    "px;top:" +
    y +
    "px;font-size:" +
    h +
    "px;font-family:" +
    font;
  let ctx = target.scan.getContext("2d");
  ctx.font = h + "px " + font;
  el.style.transform = "scaleX(" + w / (ctx.measureText(s).width || 1) + ")";
  target.words.append(el);
}
async function renderLeaf(target, num, b, id) {
  let c = target.scan,
    ctx = c.getContext("2d");
  if (b.pdf) {
    let p = await b.pdf.getPage(num + 1);
    if (b !== book) return;
    let v = p.getViewport({ scale: 1 }),
      k = Math.min(1600 / v.width, Math.sqrt(2950000 / (v.width * v.height)));
    v = p.getViewport({ scale: k });
    target.width = c.width = Math.round(v.width);
    target.height = c.height = Math.round(v.height);
    let [, data] = await Promise.all([
      p.render({ canvasContext: ctx, viewport: v }).promise,
      p.getTextContent().catch(() => ({ items: [] })),
    ]);
    if (b !== book) return;
    for (let a of data.items) {
      if (!a.str || !a.transform) continue;
      let t = pdfjsLib.Util.transform(v.transform, a.transform),
        h = Math.hypot(t[2], t[3]);
      span(target, a.str, t[4], t[5] - h * 0.85, a.width * k, h, "sans-serif");
    }
    p.cleanup();
  } else if (b.dj) {
    let p = b.lazy ? null : b.dj.page(num),
      [w, h, dpi] = p
        ? [p.width_at(100), p.height_at(100), 100]
        : await b.dj.page_info(num);
    let d = Math.max(
      1,
      Math.floor(dpi * Math.min(1540 / w, Math.sqrt(2600000 / (w * h)))),
    );
    let pm = b.lazy ? await b.dj.render_page(num, d) : null;
    if (b !== book) {
      pm?.free();
      return;
    }
    target.width = c.width = p ? p.width_at(d) : pm.width();
    target.height = c.height = p ? p.height_at(d) : pm.height();
    ctx.putImageData(
      new ImageData(
        p ? p.render(d) : pm.to_bytes(),
        target.width,
        target.height,
      ),
      0,
      0,
    );
    if (p) {
      for (let a of JSON.parse(p.text_zones_json(d) || "[]"))
        span(target, a.t, a.x, a.y, a.w, a.h, "serif");
      p.free();
    }
    pm?.free();
  } else {
    target.width = 800;
    target.height = 1100;
    c.width = 1600;
    c.height = 2200;
    ctx.scale(2, 2);
    let page = b.flow[num];
    if (page.image) {
      let i = new Image(),
        url =
          typeof page.image === "string"
            ? page.image
            : URL.createObjectURL(page.image);
      i.src = url;
      try {
        await i.decode();
        let z = Math.min(
          b.style.inline && b.ext === "epub" ? 1.5 : Infinity,
          760 / i.width,
          1060 / i.height,
        );
        ctx.drawImage(
          i,
          (800 - i.width * z) / 2,
          (1100 - i.height * z) / 2,
          i.width * z,
          i.height * z,
        );
      } catch {
        toast("Не удалось показать иллюстрацию");
      } finally {
        if (url.startsWith("blob:")) URL.revokeObjectURL(url);
      }
    } else {
      let { font, face, leading, margin } = b.style;
      ctx.font = font + "px " + face;
      ctx.fillStyle = "#252824";
      page.forEach((s, j) => {
        let y = 61 + j * font * leading,
          w = 800 - margin * 2;
        ctx.fillText(s, margin, y + font * 0.88, w);
        span(
          target,
          s,
          margin,
          y,
          Math.min(w, ctx.measureText(s).width),
          font,
          face,
        );
      });
      await drawSymbols(ctx, page, b.style);
    }
  }
  if (b !== book) return;
}
function layout(schedule = true) {
  if (!leaves.length) return;
  positionLeaves();
  let f = $("foot");
  f.replaceChildren(
    btn("chevron-left", "Назад", () => turnPage(-1)),
    btn(
      "",
      "Перейти к странице",
      () =>
        ask("Страница 1–" + total, String(pageNo + 1), (n) =>
          go(Number(n) - 1),
        ),
      false,
      pageLabel(),
    ),
    btn("chevron-right", "Далее", () => turnPage(1)),
    ...zoomControls(),
    btn(
      "scan-line",
      "Выделить область",
      () => {
        drawingBook = true;
        mode = "area";
        toolbar();
        toast("Обведите прямоугольник на странице");
      },
      mode === "area",
    ),
  );
  readerFooter(f);
  if (schedule) later();
}
$("scroller").onscroll = () => {
  scheduleDetail();
  if (kind === "book" && leaves.some((l) => meta.pages?.[l.num]?.length))
    later();
};
function addMark(rects, text) {
  (meta.marks[pageNo] ??= []).push({
    rects,
    text,
    ink: [],
    color: prefs.highlight,
  });
  mode = "pan";
  toolbar();
  marks();
  change();
  toast("Коснитесь выделения, чтобы открыть карточку");
}
function highlight() {
  let s = getSelection();
  let selected = leaves.find((p) => p.words.contains(s.anchorNode));
  if (selected) activateLeaf(selected);
  if (
    !s.rangeCount ||
    s.isCollapsed ||
    !$("words").contains(s.anchorNode) ||
    !$("words").contains(s.focusNode)
  ) {
    mode = "pan";
    toolbar();
    return toast(
      "Выделите текст долгим нажатием или выберите рамку внизу для скана",
    );
  }
  let b = $("page").getBoundingClientRect(),
    k = pageW / b.width,
    r = [...s.getRangeAt(0).getClientRects()]
      .filter((a) => a.width > 0)
      .map((a) => [
        (a.left - b.left) * k,
        (a.top - b.top) * k,
        a.width * k,
        a.height * k,
      ]),
    t = s.toString();
  s.removeAllRanges();
  if (r.length) addMark(r, t);
}
$("tools").addEventListener("mousedown", (e) => e.preventDefault());
function marks() {
  for (let leaf of leaves) markLeaf(leaf);
}
function markLeaf(leaf) {
  let m = leaf.marks;
  m.replaceChildren();
  for (let item of meta.marks[leaf.num] || [])
    for (let [x, y, w, h] of item.rects) {
      let e = document.createElement("div");
      e.className = "mark" + (item.ink.length ? " note" : "");
      e.style.cssText =
        "left:" + x + "px;top:" + y + "px;width:" + w + "px;height:" + h + "px";
      if (item.color) e.style.background = item.color + "75";
      e.onclick = () => {
        activateLeaf(leaf);
        card(item);
      };
      m.append(e);
    }
}
function card(item) {
  let d = modal("На полях");
  padMark = item;
  let p = document.createElement("p");
  p.textContent = item.text.slice(0, 140);
  let c = document.createElement("canvas");
  c.className = "pad";
  c.id = "pad";
  c.style.height =
    Math.min(innerHeight * 0.38, (d.clientWidth - 48) * 0.62) + "px";
  let r = document.createElement("div");
  r.className = "row";
  let st = [];
  r.append(
    btn("undo-2", "Отменить", () => undo(item.ink, st, c)),
    btn("redo-2", "Вернуть", () => again(item.ink, st, c)),
    btn("trash-2", "Удалить выделение", async () => {
      if (await confirmUI("Удалить выделение вместе с карточкой?")) {
        meta.marks[pageNo].splice(meta.marks[pageNo].indexOf(item), 1);
        change();
        d.close();
      }
    }),
    btn("check", "Готово", () => d.close(), true, "Готово"),
  );
  let field = document.createElement("input");
  field.placeholder = "Комментарий";
  field.value = item.comment || "";
  field.oninput = () => {
    item.comment = field.value;
    change();
  };
  let picks = document.createElement("div");
  picks.className = "row";
  for (let col of hues) {
    let b = btn("", col, () => {
      item.color = col;
      change();
      marks();
    });
    b.className = "swatch";
    b.style.background = col;
    picks.append(b);
  }
  r.prepend(guideButton(c));
  d.append(p, picks, c, field, r);
  bind(c, item.ink, st);
  paint(c, item.ink);
  d.onclose = () => {
    hideRuler(c);
    padMark = null;
    marks();
    d.onclose = null;
  };
}
function pos(e) {
  let b = $("page").getBoundingClientRect(),
    k = pageW / b.width;
  return [
    Math.max(0, Math.min(pageW, (e.clientX - b.left) * k)),
    Math.max(0, Math.min(pageH, (e.clientY - b.top) * k)),
  ];
}
for (let event of ["pointerdown", "pointermove", "pointerup", "pointercancel"])
  ink.addEventListener(
    event,
    (e) => {
      if (mode !== "area") return;
      e.stopImmediatePropagation();
      if (event === "pointerdown") {
        ink.setPointerCapture(e.pointerId);
        region = pos(e);
      } else if (region) {
        let [x, y] = region,
          [a, b] = pos(e),
          rect = [
            Math.min(x, a),
            Math.min(y, b),
            Math.abs(a - x),
            Math.abs(b - y),
          ];
        paint();
        if (event === "pointermove") {
          let ctx = fit(ink),
            [u, v, z] = view(ink);
          ctx.save();
          ctx.translate(u, v);
          ctx.scale(z, z);
          ctx.fillStyle = "#ffd45188";
          ctx.fillRect(...rect);
          ctx.restore();
        } else {
          region = null;
          if (event === "pointerup" && rect[2] > 3 && rect[3] > 3)
            addMark([rect], "Фрагмент страницы");
        }
      }
    },
    true,
  );
