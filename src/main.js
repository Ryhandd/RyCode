import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open as pick, ask as confirmDlg } from "@tauri-apps/plugin-dialog";
import { EditorState } from "@codemirror/state";
import {
  EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightSpecialChars,
  drawSelection, dropCursor, highlightActiveLine, scrollPastEnd,
} from "@codemirror/view";
import {
  foldGutter, indentOnInput, bracketMatching, foldKeymap, syntaxHighlighting, HighlightStyle,
} from "@codemirror/language";
import { history, defaultKeymap, historyKeymap, indentWithTab } from "@codemirror/commands";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import { closeBrackets, autocompletion, closeBracketsKeymap, completionKeymap } from "@codemirror/autocomplete";
import { tags as t } from "@lezer/highlight";

// ---------- util ----------
const $ = (s) => document.querySelector(s);
const base = (p) => p.split(/[\\/]/).pop();
const parent = (p) => p.slice(0, Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\")));
const isInside = (p, dir) => p === dir || p.startsWith(dir + "/") || p.startsWith(dir + "\\");
const el = (tag, text = "", cls = "") => {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* abaikan */ } },
};
let msgT;
function say(text, kind = "ok") {
  const m = $("#msg");
  m.textContent = text;
  m.className = kind;
  m.title = text;
  clearTimeout(msgT);
  msgT = setTimeout(() => { m.textContent = ""; m.title = ""; }, kind === "err" ? 7000 : 3500);
}
const errText = (e) => String(e?.message ?? e);

// ---------- tema ----------
function setTheme(th) {
  document.documentElement.dataset.theme = th;
  store.set("rycode.theme", th);
  $("#btntheme").textContent = th === "dark" ? "☀ Terang" : "☾ Gelap";
}
setTheme(store.get("rycode.theme") || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark"));

// ---------- ikon (SVG kecil, tanpa library) ----------
const svg = (d) => `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
$("#newf").innerHTML = svg('<path d="M9 1.5H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V5.5z"/><path d="M9 1.5v4h4M8 8v4M6 10h4"/>');
$("#newd").innerHTML = svg('<path d="M1.5 4a1 1 0 0 1 1-1h3.5l1.5 1.5h6a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z"/><path d="M8 7v4M6 9h4"/>');
$("#refresh").innerHTML = svg('<path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9"/><path d="M13.5 2v3h-3"/>');

// ---------- bahasa: dimuat lazy, hanya saat file dengan ekstensi itu dibuka ----------
const L = {
  js: () => import("@codemirror/lang-javascript").then((m) => m.javascript({ jsx: true })),
  ts: () => import("@codemirror/lang-javascript").then((m) => m.javascript({ jsx: true, typescript: true })),
  html: () => import("@codemirror/lang-html").then((m) => m.html()),
  css: () => import("@codemirror/lang-css").then((m) => m.css()),
  json: () => import("@codemirror/lang-json").then((m) => m.json()),
  md: () => import("@codemirror/lang-markdown").then((m) => m.markdown()),
  py: () => import("@codemirror/lang-python").then((m) => m.python()),
  rs: () => import("@codemirror/lang-rust").then((m) => m.rust()),
};
const EXT = {
  js: "js", jsx: "js", mjs: "js", cjs: "js", ts: "ts", tsx: "ts", mts: "ts", cts: "ts",
  html: "html", htm: "html", vue: "html", svelte: "html", css: "css", scss: "css", less: "css",
  json: "json", md: "md", markdown: "md", py: "py", rs: "rs",
};
const LANG_NAME = { js: "JavaScript", ts: "TypeScript", html: "HTML", css: "CSS", json: "JSON", md: "Markdown", py: "Python", rs: "Rust" };
const langOf = (p) => EXT[p.split(".").pop().toLowerCase()];

// ---------- editor (setup sendiri, lebih kecil dari basicSetup) ----------
const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.modifier, t.controlKeyword], color: "var(--sx-kw)" },
  { tag: [t.string, t.special(t.string), t.regexp], color: "var(--sx-str)" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "var(--sx-num)" },
  { tag: [t.comment, t.lineComment, t.blockComment], color: "var(--sx-com)", fontStyle: "italic" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "var(--sx-fn)" },
  { tag: [t.propertyName, t.attributeName], color: "var(--sx-prop)" },
  { tag: [t.typeName, t.className, t.namespace], color: "var(--sx-type)" },
  { tag: [t.tagName, t.heading], color: "var(--sx-tag)", fontWeight: "600" },
  { tag: [t.link, t.url], color: "var(--sx-fn)", textDecoration: "underline" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strong, fontWeight: "700" },
  { tag: t.invalid, color: "var(--danger)" },
]);
const theme = EditorView.theme({
  "&": { backgroundColor: "var(--bg)", color: "var(--tx)", height: "100%" },
  ".cm-content": { caretColor: "var(--accent)", fontFamily: "var(--mono)" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--accent)", borderLeftWidth: "2px" },
  ".cm-scroller": { fontFamily: "var(--mono)", lineHeight: "1.6" },
  ".cm-gutters": { backgroundColor: "var(--bg)", color: "var(--mu2)", border: "none" },
  ".cm-activeLine": { backgroundColor: "var(--line)" },
  ".cm-activeLineGutter": { backgroundColor: "var(--line)", color: "var(--tx)" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": { backgroundColor: "var(--sel)" },
  ".cm-selectionMatch": { backgroundColor: "var(--sel2)" },
  "&.cm-focused .cm-matchingBracket": { backgroundColor: "var(--sel2)", outline: "1px solid var(--bd2)" },
  ".cm-foldPlaceholder": { backgroundColor: "var(--s2)", border: "none", color: "var(--mu)" },
  ".cm-tooltip": { backgroundColor: "var(--s2)", border: "1px solid var(--bd)", color: "var(--tx)", borderRadius: "6px" },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "var(--accent-bg)", color: "var(--tx)" },
  ".cm-panels": { backgroundColor: "var(--s1)", color: "var(--tx)" },
  ".cm-panels.cm-panels-bottom": { borderTop: "1px solid var(--bd)" },
  ".cm-searchMatch": { backgroundColor: "var(--find)" },
  ".cm-searchMatch-selected": { outline: "1px solid var(--accent)" },
});

const files = new Map(); // path -> { state, saved (Text), dirty }
let root = null, cur = null;

const tracker = EditorView.updateListener.of((u) => {
  if (u.docChanged && cur) {
    const f = files.get(cur);
    if (f) setDirty(cur, !(u.state.doc.length === f.saved.length && u.state.doc.eq(f.saved)));
  }
  if (u.selectionSet || u.docChanged) showPos(u.state);
});
const setup = [
  lineNumbers(), highlightActiveLineGutter(), highlightSpecialChars(), history(), foldGutter(),
  drawSelection(), dropCursor(), EditorState.allowMultipleSelections.of(true), indentOnInput(),
  bracketMatching(), closeBrackets(), autocompletion(), highlightActiveLine(), highlightSelectionMatches(),
  keymap.of([indentWithTab, ...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, ...completionKeymap]),
  theme, syntaxHighlighting(highlight), scrollPastEnd(), tracker,
];
const blank = () => EditorState.create({ doc: "", extensions: [theme, EditorView.editable.of(false), EditorState.readOnly.of(true)] });
const view = new EditorView({ parent: $("#editor"), state: blank() });

function showPos(state) {
  if (!cur) return ($("#pos").textContent = "");
  const h = state.selection.main.head, line = state.doc.lineAt(h);
  $("#pos").textContent = `Baris ${line.number}, Kolom ${h - line.from + 1}`;
}

// ---------- terminal ----------
const out = $("#out"), hist = [];
let hi = 0, busy = false, last = null, scrollQ = false;
function setBusy(b) {
  busy = b;
  $(".in i").textContent = b ? ">" : "$";
  $("#tstop").disabled = !b;
  $("#cmd").placeholder = b ? "Perintah sedang berjalan. Ketik input lalu Enter, atau tekan Stop." : "Ketik perintah lalu Enter, mis. npm install";
}
// Scroll & pemangkasan dikerjakan sekali per frame (lebih ringan untuk output yang deras).
function flush() {
  if (scrollQ) return;
  scrollQ = true;
  requestAnimationFrame(() => {
    scrollQ = false;
    let extra = out.childElementCount - 2000;
    while (extra-- > 0) out.firstChild.remove();
    out.scrollTop = out.scrollHeight;
  });
}
function log(text, kind = "") {
  last = null;
  out.append(el("div", text, kind));
  flush();
}
// Output mentah: prompt tanpa newline tetap tampil, \r menimpa baris, kode warna ANSI dibuang.
function put(text, kind = "") {
  const clean = text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "").replace(/\x1b\][^\x07]*\x07/g, "").replace(/\r\n/g, "\n");
  for (const p of clean.split(/(\n|\r)/)) {
    if (p === "\r") { if (last) last.textContent = ""; continue; }
    if (!p) continue;
    if (p === "\n") { if (!last) out.append(el("div", "", kind)); last = null; continue; }
    if (!last) { last = el("div", "", kind); out.append(last); }
    last.textContent += p;
  }
  flush();
}
listen("term", ({ payload: { kind, data } }) => {
  if (kind === "exit") {
    setBusy(false);
    log(data === "0" ? "✓ Selesai" : `✗ Berhenti dengan kode ${data}`, data === "0" ? "ok" : "err");
  } else put(data, kind === "err" ? "err" : "");
});
async function runCmd(c) {
  hist.push(c);
  hi = hist.length;
  if (c.trim() === "clear" || c.trim() === "cls") return out.replaceChildren();
  log("$ " + c, "cmd");
  setBusy(true);
  try { await invoke("run_command", { cmd: c, cwd: root }); } catch (er) { setBusy(false); log(errText(er), "err"); }
}
const stop = () => busy && invoke("kill_command").catch((e) => log(errText(e), "err"));
$("#cmd").onkeydown = async (e) => {
  const i = e.target;
  if (e.key === "Enter") {
    const c = i.value;
    i.value = "";
    if (busy) {
      put(c + "\n", "cmd");
      try { await invoke("send_input", { data: c + "\n" }); } catch (er) { log(errText(er), "err"); }
    } else if (c.trim()) await runCmd(c);
  } else if (e.ctrlKey && e.key === "c" && i.selectionStart === i.selectionEnd) { e.preventDefault(); stop(); }
  else if (e.ctrlKey && e.key === "d" && busy) { e.preventDefault(); invoke("close_input"); }
  else if (e.ctrlKey && e.key === "l") { e.preventDefault(); out.replaceChildren(); last = null; }
  else if (e.key === "ArrowUp" && hi > 0) { e.preventDefault(); i.value = hist[--hi]; }
  else if (e.key === "ArrowDown" && hi < hist.length) { e.preventDefault(); i.value = hist[++hi] ?? ""; }
};
$("#tstop").onclick = stop;
$("#tclear").onclick = () => { out.replaceChildren(); last = null; $("#cmd").focus(); };
$("#term").onclick = (e) => { if (e.target === out && !getSelection().toString()) $("#cmd").focus(); };

// ---------- pemisah editor/terminal ----------
const KEY = "rycode.termh", rootEl = document.documentElement;
const mainEl = $(".main-container"), ws = $(".workspace"), gutter = $("#gutter"), term = $("#term");
const cssPx = (name, fallback) => parseFloat(getComputedStyle(rootEl).getPropertyValue(name)) || fallback;
function setTermH(h) {
  if (!ws.clientHeight) return;
  const max = ws.clientHeight - cssPx("--editor-min", 140) - cssPx("--gutter", 5);
  const v = Math.round(Math.max(cssPx("--term-min", 80), Math.min(h, max)));
  rootEl.style.setProperty("--term-h", v + "px");
  gutter.setAttribute("aria-valuenow", String(v));
  view.requestMeasure();
}
const persist = () => { if (term.offsetHeight) store.set(KEY, String(term.offsetHeight)); };
gutter.onpointerdown = (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  gutter.setPointerCapture(e.pointerId);
  document.body.classList.add("drag");
};
gutter.onpointermove = (e) => {
  if (gutter.hasPointerCapture(e.pointerId)) setTermH(ws.getBoundingClientRect().bottom - e.clientY);
};
const endDrag = (e) => {
  if (gutter.hasPointerCapture(e.pointerId)) gutter.releasePointerCapture(e.pointerId);
  document.body.classList.remove("drag");
  persist();
};
gutter.onpointerup = endDrag;
gutter.onpointercancel = endDrag;
gutter.ondblclick = () => { rootEl.style.removeProperty("--term-h"); store.set(KEY, null); view.requestMeasure(); };
gutter.onkeydown = (e) => {
  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
  e.preventDefault();
  setTermH(term.offsetHeight + (e.key === "ArrowUp" ? 20 : -20));
  persist();
};
const savedH = Number(store.get(KEY));
if (savedH > 0) setTermH(savedH);
if (store.get("rycode.termhidden") === "1") mainEl.classList.add("h");
requestAnimationFrame(() => rootEl.classList.add("ready")); // aktifkan transisi setelah render pertama

function toggleTerm(force) {
  const hidden = mainEl.classList.toggle("h", force);
  store.set("rycode.termhidden", hidden ? "1" : null);
  if (hidden) { if (cur) view.focus(); } else $("#cmd").focus();
  setTimeout(() => view.requestMeasure(), 200);
}
$("#thide").onclick = () => toggleTerm(true);
$("#btnterm").onclick = () => toggleTerm();

// ---------- editor & tab ----------
async function mkState(path, doc) {
  const k = langOf(path);
  let lang = [];
  if (k) { try { lang = await L[k](); } catch { /* tanpa warna sintaks */ } }
  return EditorState.create({ doc, extensions: [setup, lang] });
}
function setDirty(p, d) {
  const f = files.get(p);
  if (f && f.dirty !== d) { f.dirty = d; tabs(); }
}
function tabs() {
  $("#tabs").replaceChildren(...[...files].map(([p, f]) => {
    const d = el("div", "", "t" + (p === cur ? " on" : "") + (f.dirty ? " m" : ""));
    const x = el("button", "", "x");
    x.title = "Tutup (Ctrl+W)";
    x.setAttribute("aria-label", "Tutup " + base(p));
    x.onclick = (e) => { e.stopPropagation(); close(p); };
    d.append(el("span", base(p)), x);
    d.title = p + (f.dirty ? " (belum disimpan)" : "");
    d.onclick = () => show(p);
    d.onauxclick = (e) => e.button === 1 && close(p);
    return d;
  }));
  $("#tabs .on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  $("#welcome").hidden = !!cur;
  $("#lang").textContent = cur ? LANG_NAME[langOf(cur)] || "Teks" : "";
  document.title = (cur ? base(cur) + (files.get(cur)?.dirty ? " •" : "") + " - " : "") + "RyCode" + (root ? " - " + base(root) : "");
  markCurrent();
}
function show(p, focus = true) {
  if (cur && files.has(cur)) files.get(cur).state = view.state;
  cur = p;
  view.setState(files.get(p).state);
  if (focus) view.focus();
  showPos(view.state);
  tabs();
}
async function openFile(p, focus = true) {
  try {
    if (!files.has(p)) {
      const state = await mkState(p, await invoke("read_file", { path: p }));
      files.set(p, { state, saved: state.doc, dirty: false });
    }
    show(p, focus);
  } catch (e) { say("Tidak bisa membuka " + base(p) + ": " + errText(e), "err"); }
}
function drop(p) {
  files.delete(p);
  if (cur !== p) return tabs();
  cur = null;
  const n = [...files.keys()].pop();
  if (n) show(n); else { view.setState(blank()); showPos(view.state); tabs(); }
}
async function close(p) {
  const f = files.get(p);
  if (!f) return;
  if (p === cur) f.state = view.state;
  if (f.dirty) {
    const ok = await confirmDlg(`"${base(p)}" punya perubahan yang belum disimpan. Tutup tanpa menyimpan?`, { title: "RyCode", kind: "warning", okLabel: "Tutup", cancelLabel: "Batal" });
    if (!ok) return;
  }
  drop(p);
}
async function save() {
  if (!cur) return say("Belum ada file yang dibuka", "err");
  const p = cur, f = files.get(p), doc = view.state.doc;
  f.state = view.state;
  try {
    await invoke("write_file", { path: p, content: doc.toString() });
    f.saved = doc;
    if (cur === p) setDirty(p, !view.state.doc.eq(doc));
    say("Tersimpan: " + base(p));
  } catch (e) { say("Gagal menyimpan: " + errText(e), "err"); }
}
async function saveAll() {
  if (cur) files.get(cur).state = view.state;
  let n = 0;
  for (const [p, f] of files) {
    if (!f.dirty) continue;
    const doc = f.state.doc;
    try {
      await invoke("write_file", { path: p, content: doc.toString() });
      f.saved = doc;
      // bisa saja ada ketikan baru selama menulis: hanya bersih kalau isinya masih sama
      const now = p === cur ? view.state.doc : f.state.doc;
      f.dirty = !now.eq(doc);
      n++;
    } catch (e) { say("Gagal menyimpan " + base(p) + ": " + errText(e), "err"); return tabs(); }
  }
  tabs();
  say(n ? `${n} file tersimpan` : "Semua file sudah tersimpan");
}

// ---------- dialog input nama (window.prompt tidak jalan di semua webview) ----------
const askBox = $("#ask"), askI = $("#aski"), askE = $("#aske");
let askApply = null;
function askName(label, value, apply) {
  $("#askl").textContent = label;
  askI.value = value;
  askE.textContent = "";
  askApply = apply;
  askBox.hidden = false;
  askI.focus();
  const dot = value.lastIndexOf(".");
  askI.setSelectionRange(0, dot > 0 ? dot : value.length);
}
const closeAsk = () => { askBox.hidden = true; askApply = null; };
$("#askc").onclick = closeAsk;
askBox.onmousedown = (e) => { if (e.target === askBox) closeAsk(); };
$("#askf").onsubmit = async (e) => {
  e.preventDefault();
  const v = askI.value.trim();
  if (!v) return (askE.textContent = "Nama tidak boleh kosong");
  try { await askApply(v); closeAsk(); } catch (er) { askE.textContent = errText(er); }
};

// ---------- explorer ----------
const tree = $("#tree"), ctx = $("#ctx");
const expanded = new Set();
let sel = null; // item terpilih { path, isDir, node, kids, depth }

function select(item) {
  tree.querySelectorAll(".n.on").forEach((x) => x.classList.remove("on"));
  sel = item;
  item?.node.classList.add("on");
}
function markCurrent() {
  tree.querySelectorAll(".n.cur").forEach((x) => x.classList.remove("cur"));
  if (cur) findNode(cur)?.node.classList.add("cur");
}
const findNode = (p) => [...tree.querySelectorAll(".n")].find((n) => n.dataset.path === p)?._item;

function node(en, depth) {
  const w = el("div"), n = el("div", "", "n " + (en.is_dir ? "d" : "f")), kids = el("div");
  n.append(el("span", en.name));
  n.dataset.path = en.path;
  n.dataset.ext = en.is_dir ? "" : langOf(en.name) || "";
  n.style.paddingLeft = 8 + depth * 14 + "px";
  n.title = en.path;
  kids.hidden = true;
  w.append(n, kids);
  const item = { path: en.path, isDir: en.is_dir, node: n, kids, depth };
  n._item = item;
  n.onclick = () => {
    select(item);
    if (en.is_dir) toggleDir(item);
    else openFile(en.path, false); // fokus tetap di panel file (Delete/F2 tetap jalan)
  };
  n.oncontextmenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    select(item);
    menu(e.clientX, e.clientY, item);
  };
  if (sel?.path === en.path) { sel = item; n.classList.add("on"); }
  if (en.path === cur) n.classList.add("cur");
  if (en.is_dir && expanded.has(en.path)) { n.classList.add("o"); kids.hidden = false; load(en.path, kids, depth + 1); }
  return w;
}
async function load(path, host, depth) {
  try {
    const list = await invoke("read_dir", { path });
    host.replaceChildren(...list.map((en) => node(en, depth)));
    if (!list.length && depth > 0) host.append(Object.assign(el("div", "(kosong)", "n none"), { style: `padding-left:${8 + depth * 14}px` }));
  } catch (e) { say("Gagal membaca folder: " + errText(e), "err"); }
}
async function toggleDir(item, force) {
  const o = item.node.classList.toggle("o", force);
  item.kids.hidden = !o;
  if (o) { expanded.add(item.path); await load(item.path, item.kids, item.depth + 1); }
  else expanded.delete(item.path);
}
async function refreshDir(dir) {
  if (!root) return;
  if (dir === root) return load(root, tree, 0);
  const it = findNode(dir);
  if (it) await toggleDir(it, true);
  else await load(root, tree, 0);
}
function targetDir(item = sel) {
  if (!item) return root;
  return item.isDir ? item.path : parent(item.path);
}

function newItem(isDir, item = sel) {
  if (!root) return say("Buka folder dulu (Ctrl+O)", "err");
  const dir = targetDir(item);
  const where = dir === root ? base(root) : dir.slice(root.length + 1);
  askName(`${isDir ? "Nama folder baru" : "Nama file baru"} di "${where}"`, "", async (name) => {
    const p = await invoke("create_item", { root, dir, name, isDir });
    await refreshDir(dir);
    const it = findNode(p);
    if (it) select(it);
    if (!isDir) await openFile(p);
    say((isDir ? "Folder dibuat: " : "File dibuat: ") + name);
  });
}
function rename(item = sel) {
  if (!item) return;
  askName("Ganti nama menjadi", base(item.path), async (name) => {
    if (name === base(item.path)) return;
    const np = await invoke("rename_item", { root, path: item.path, name });
    const old = item.path;
    // pindahkan tab yang terbuka ke path baru (urutan tab tetap)
    const moved = [...files].map(([p, f]) => [isInside(p, old) ? np + p.slice(old.length) : p, f]);
    files.clear();
    moved.forEach(([p, f]) => files.set(p, f));
    if (cur && isInside(cur, old)) cur = np + cur.slice(old.length);
    [...expanded].filter((p) => isInside(p, old)).forEach((p) => { expanded.delete(p); expanded.add(np + p.slice(old.length)); });
    sel = { path: np };
    await refreshDir(parent(old));
    tabs();
    say(`Nama diganti: ${base(old)} → ${name}`);
  });
}
async function remove(item = sel) {
  if (!root || !item) return;
  const label = base(item.path);
  const yes = await confirmDlg(
    `Hapus ${item.isDir ? "folder beserta seluruh isinya" : "file"} "${label}"?\nTindakan ini tidak bisa dibatalkan.`,
    { title: "RyCode - Hapus", kind: "warning", okLabel: "Hapus", cancelLabel: "Batal" },
  );
  if (!yes) return;
  try {
    await invoke("delete_item", { root, path: item.path });
  } catch (e) { return say(errText(e), "err"); }
  [...files.keys()].filter((p) => isInside(p, item.path)).forEach(drop);
  [...expanded].filter((p) => isInside(p, item.path)).forEach((p) => expanded.delete(p));
  if (sel === item) sel = null;
  await refreshDir(parent(item.path));
  say("Dihapus: " + label);
}

// menu klik kanan
function menu(x, y, item) {
  const rows = item?.isDir
    ? [["File baru di sini", () => newItem(false, item)], ["Folder baru di sini", () => newItem(true, item)], null,
       ["Ganti nama", () => rename(item), "F2"], ["Hapus", () => remove(item), "Del", "danger"]]
    : item
      ? [["Buka", () => openFile(item.path)], ["File baru", () => newItem(false, item)], null,
         ["Ganti nama", () => rename(item), "F2"], ["Hapus", () => remove(item), "Del", "danger"]]
      : [["File baru", () => newItem(false, null)], ["Folder baru", () => newItem(true, null)], ["Muat ulang", () => refreshDir(root)]];
  ctx.replaceChildren(...rows.map((r) => {
    if (!r) return el("hr");
    const b = el("button", "", r[3] || "");
    b.append(el("span", r[0]));
    if (r[2]) b.append(el("kbd", r[2]));
    b.onclick = () => { ctx.hidden = true; r[1](); };
    return b;
  }));
  ctx.hidden = false;
  ctx.style.left = Math.max(0, Math.min(x, innerWidth - ctx.offsetWidth - 4)) + "px";
  ctx.style.top = Math.max(0, Math.min(y, innerHeight - ctx.offsetHeight - 4)) + "px";
  ctx.firstChild?.focus();
}
addEventListener("mousedown", (e) => { if (!ctx.contains(e.target)) ctx.hidden = true; });
tree.oncontextmenu = (e) => {
  e.preventDefault();
  if (!root) return;
  select(null);
  menu(e.clientX, e.clientY, null);
};
tree.onkeydown = (e) => {
  if (!sel?.node) return;
  if (e.key === "Delete") { e.preventDefault(); remove(); }
  else if (e.key === "Enter") { e.preventDefault(); sel.node.click(); }
};
// Menu bawaan webview (Reload/Inspect) dimatikan, kecuali di editor dan kolom input.
addEventListener("contextmenu", (e) => { if (!e.target.closest(".cm-editor, input")) e.preventDefault(); });

async function openFolder() {
  let p;
  try { p = await pick({ directory: true, title: "Pilih folder proyek" }); } catch (e) { return say(errText(e), "err"); }
  if (!p) return;
  if (Array.isArray(p)) p = p[0];
  root = p;
  sel = null;
  expanded.clear();
  store.set("rycode.root", p);
  $("#folder").textContent = base(p);
  $("#folder").title = p;
  $("#cwd").textContent = p;
  $("#tools").hidden = false;
  $("#empty").hidden = true;
  tree.hidden = false;
  await load(p, tree, 0);
  tabs();
  say("Folder dibuka: " + base(p));
}
$("#open").onclick = openFolder;
$("#newf").onclick = () => newItem(false);
$("#newd").onclick = () => newItem(true);
$("#refresh").onclick = () => refreshDir(root).then(() => say("Daftar file dimuat ulang"));

// ---------- cari file (Ctrl+P) ----------
const qo = $("#qo"), qi = $("#qi"), ql = $("#ql");
let timer, qa = 0, qseq = 0;
function quick() {
  if (!root) return say("Buka folder dulu (Ctrl+O)", "err");
  qo.hidden = false;
  qi.value = "";
  ql.replaceChildren();
  qi.focus();
}
const closeQuick = () => { qo.hidden = true; if (cur) view.focus(); };
function qmark(i) {
  const items = ql.children;
  if (!items.length) return;
  qa = (i + items.length) % items.length;
  [...items].forEach((li, j) => li.classList.toggle("on", j === qa));
  items[qa].scrollIntoView({ block: "nearest" });
}
qi.oninput = () => {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const q = qi.value.trim(), seq = ++qseq;
    if (!q) return ql.replaceChildren();
    try {
      const r = await invoke("search_files", { root, query: q, limit: 50 });
      if (seq !== qseq) return; // hasil lama, abaikan
      if (!r.length) return ql.replaceChildren(el("li", "Tidak ada file yang cocok", "none"));
      ql.replaceChildren(...r.map((p) => {
        const li = el("li");
        li.append(el("b", base(p)), el("small", parent(p).slice(root.length + 1)));
        li.onclick = () => { qo.hidden = true; openFile(p); };
        return li;
      }));
      qmark(0);
    } catch (e) { say("Pencarian gagal: " + errText(e), "err"); }
  }, 120);
};
qi.onkeydown = (e) => {
  if (e.key === "ArrowDown") { e.preventDefault(); qmark(qa + 1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); qmark(qa - 1); }
  else if (e.key === "Enter") { e.preventDefault(); ql.children[qa]?.click(); }
};
qo.onmousedown = (e) => { if (e.target === qo) closeQuick(); };

// ---------- daftar pintasan (F1) ----------
const hp = $("#hp"), card = $("#hpcard");
let prevFocus = null;
const KEYS = {
  "Dasar": [
    ["Ctrl+O", "Buka folder"], ["Ctrl+N", "File baru"], ["Ctrl+S", "Simpan file"], ["Ctrl+Shift+S", "Simpan semua file"],
    ["Ctrl+P", "Cari & buka file"], ["Ctrl+W", "Tutup tab"], ["Ctrl+`", "Tampil/sembunyi terminal"],
    ["F1", "Buka/tutup daftar ini"], ["Esc", "Tutup jendela kecil / menu"],
  ],
  "Panel file (kiri)": [
    ["Klik", "Buka file / buka-tutup folder"], ["Klik kanan", "Menu: file baru, folder baru, ganti nama, hapus"],
    ["F2", "Ganti nama item terpilih"], ["Delete", "Hapus item terpilih (ada konfirmasi)"],
  ],
  "Menulis kode": [
    ["Ctrl+F", "Cari & ganti di file"], ["Ctrl+Z / Ctrl+Y", "Batal / ulangi"],
    ["Ctrl+/", "Jadikan komentar"], ["Tab / Shift+Tab", "Tambah / kurangi indentasi"],
    ["Ctrl+D", "Pilih kata yang sama berikutnya"], ["Alt+↑ / ↓", "Pindahkan baris"],
    ["Ctrl+Shift+K", "Hapus baris"], ["Ctrl+Space", "Saran kode (autocomplete)"],
  ],
  "Terminal": [
    ["Enter", "Jalankan perintah"], ["Ctrl+C / Stop", "Hentikan perintah yang berjalan"],
    ["↑ / ↓", "Perintah sebelumnya"], ["Ctrl+L / clear", "Bersihkan layar"], ["Geser garis pemisah", "Ubah tinggi terminal"],
  ],
};
card.replaceChildren(el("h3", "Pintasan keyboard"), el("p", "Di macOS, pakai Cmd sebagai ganti Ctrl.", "hint"), ...Object.entries(KEYS).flatMap(([g, rows]) => [
  el("h4", g),
  ...rows.map(([k, d]) => { const r = el("div", "", "row"); r.append(el("span", d), el("kbd", k)); return r; }),
]));
function openHelp() { prevFocus = document.activeElement; hp.hidden = false; card.focus(); }
function closeHelp() { hp.hidden = true; prevFocus?.focus?.(); }
const help = () => (hp.hidden ? openHelp() : closeHelp());
hp.onmousedown = (e) => { if (e.target === hp) closeHelp(); };
$("#hbtn").onclick = help;
$("#btntheme").onclick = () => setTheme(rootEl.dataset.theme === "dark" ? "light" : "dark");

// tombol di layar sambutan
const ACT = { open: openFolder, newf: () => newItem(false, null), quick, help };
$("#welcome").onclick = (e) => { const a = e.target.closest("[data-act]"); if (a) ACT[a.dataset.act](); };

// ---------- pintasan global ----------
// Capture phase + e.code: tetap jalan walau fokus di editor dan apa pun layout keyboardnya.
addEventListener("keydown", (e) => {
  if (e.key === "F1") { e.preventDefault(); return help(); }
  if (e.key === "F2" && sel?.node && askBox.hidden && e.target.tagName !== "INPUT") { e.preventDefault(); return rename(); }
  // cegah reload halaman (semua tab yang belum disimpan bisa hilang)
  if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && e.code === "KeyR")) return e.preventDefault();
  if (e.key === "Escape") {
    if (!askBox.hidden) return closeAsk();
    if (!hp.hidden) return closeHelp();
    if (!qo.hidden) return closeQuick();
    ctx.hidden = true;
    return;
  }
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const a = e.shiftKey
    ? { KeyS: saveAll }[e.code]
    : { KeyS: save, KeyO: openFolder, KeyP: quick, KeyN: () => newItem(false, null), KeyW: () => cur && close(cur), Backquote: () => toggleTerm() }[e.code];
  if (a) { e.preventDefault(); e.stopPropagation(); a(); }
}, true);

// Peringatkan bila menutup aplikasi saat masih ada file yang belum disimpan.
getCurrentWindow().onCloseRequested(async (e) => {
  if (cur && files.has(cur)) files.get(cur).state = view.state;
  const n = [...files.values()].filter((f) => f.dirty).length;
  if (n && !(await confirmDlg(`${n} file belum disimpan. Keluar tanpa menyimpan?`, { title: "RyCode", kind: "warning", okLabel: "Keluar", cancelLabel: "Batal" }))) e.preventDefault();
}).catch(() => { /* bukan di Tauri (mis. preview browser) */ });

setBusy(false);
tabs();
