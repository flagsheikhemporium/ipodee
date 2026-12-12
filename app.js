// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Gelert dashboard: one page that hosts the tools, hands a file or a typed value to the right one, and keeps a case
// file of saved results. It makes no network requests of its own beyond loading its files; the tools sit in frames
// served from the same place, which is what lets the page pass a file in and read a result out.
(async function () {
  "use strict";
  const G = window.Gelert, $ = (id) => document.getElementById(id);
  const HASH_LIMIT = 300 * 1024 * 1024;
  const state = { tools: [], byId: new Map(), groups: [], lock: {}, countries: [], vessels: [], file: null, pendingFile: null, current: null,
    frames: new Map(), notes: new Map(), waits: new Map(), handed: new Map(), todo: new Map(), cases: [], caseId: null, entries: [], sugg: [], sel: 0 };

  // el("p", { class: "x", text: "…" }, child, …): builds nodes without ever parsing a string as HTML
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "text") n.textContent = v; else if (k === "class") n.className = v; else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? "" : v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) n.append(k);
    return n;
  }
  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  // line icons, drawn on a 24-unit grid; the stroke comes from the stylesheet
  const ICONS = {
    spark: "M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M12 7.6l1.25 3.15L16.4 12l-3.15 1.25L12 16.4l-1.25-3.15L7.6 12l3.15-1.25z",
    clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.2 2",
    plane: "M12 2.8c.9 0 1.4 1.3 1.4 2.7v3.6l7.1 4.2v2.1l-7.1-2.2v4l2.1 1.6v1.9L12 19.6l-3.5 1.1v-1.9l2.1-1.6v-4l-7.1 2.2v-2.1l7.1-4.2V5.5c0-1.4.5-2.7 1.4-2.7z",
    video: "M4.5 5h15A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11A1.5 1.5 0 0 1 4.5 5zM10 9.2v5.6l4.8-2.8z",
    damage: "M3.5 11 12 4.5l8.5 6.5M6 9.5V20h12V9.5M12 8.5l-1.6 3.2 2.2 2-1.4 3.3M6 15.5l2.5-1",
    airfield: "M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M12 7v10M7 13l5-2.5 5 2.5M10 17l2-.8 2 .8",
    ship: "M3 14.5h18l-2.2 5.5H5.2zM6.5 14.5V10h11v4.5M9.5 10V6.5h5V10M12 6.5v-3",
    hash: "M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4zM9.5 8v8M14.5 8v8M7.5 10.2h9M7.5 13.8h9",
    anchor: "M12 7.2A2.1 2.1 0 1 0 12 3a2.1 2.1 0 0 0 0 4.2zM12 7.2V21M8.5 11h7M4.5 13.5A7.5 7.5 0 0 0 12 21a7.5 7.5 0 0 0 7.5-7.5",
    nodes: "M12 14.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM5 6.6a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2zM19 6.6a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2zM12 21.4a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2zM6.2 6l4.2 4.4M17.8 6l-4.2 4.4M12 14.2v4",
    doc: "M7 3h7.5L19 7.5V19.5A1.5 1.5 0 0 1 17.5 21H7a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 7 3zM14.5 3v4.5H19M9 14.2l2.1 2.1 3.9-4.4",
    globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.8 2.6 2.8 15.4 0 18M12 3c-2.8 2.6-2.8 15.4 0 18",
    grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
    image: "M5 4h14a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5v-13A1.5 1.5 0 0 1 5 4zM3.8 16.2l4.4-4.6 3.9 4 3-3.1 5.2 5.3M15.6 9.3a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6z",
    list: "M9 6.5h11M9 12h11M9 17.5h11M4.6 6.5h.01M4.6 12h.01M4.6 17.5h.01",
    graph: "M6 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18 10.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8 21.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8.3 5.9l7.4 1.9M16.6 10l-6.9 7.5M6.4 7.5l1.2 9",
  };
  function icon(name) {
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path");
    svg.setAttribute("class", "ic"); svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true");
    path.setAttribute("d", ICONS[name] || ICONS.grid); svg.append(path); return svg;
  }
  let toastTimer = null;
  function toast(text) { const t = $("toast"); t.textContent = text; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3600); }

  // ---------------------------------------------------------------- load the registry and the small data files
  try {
    const get = async (p) => { const r = await fetch(p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
    const [reg, lock, countries, vessels, tlds] = await Promise.all([get("tools.json"), get("tools.lock.json"), get("data/countries.json"), get("data/vessels.json"), get("data/tlds.json")]);
    state.tlds = new Set(tlds.tlds);
    state.tools = reg.tools; state.groups = reg.groups; state.elsewhere = reg.elsewhere; state.lock = lock; state.countries = countries.countries; state.vessels = vessels.vessels; state.dataCommit = vessels.commit;
    for (const t of reg.tools) state.byId.set(t.id, t);
  } catch (e) {
    $("groups").append(el("div", { class: "picked" }, el("p", { class: "p-name", text: "Gelert couldn't load its tool list." }),
      el("p", { class: "p-meta", text: location.protocol === "file:" ? "A browser won't let a page opened straight from a folder read its own files. In the Gelert folder, run: python3 gelert.py" : String(e.message) })));
    return;
  }
  const ctx = () => ({ tools: state.tools, countries: state.countries, vessels: state.vessels, tlds: state.tlds });
  const versionOf = (tool) => { const v = state.lock[tool.id]; return v ? `${tool.name} ${v.commit}${v.modified ? " (with local changes)" : ""}` : `${tool.dataset ? `${tool.dataset} ${state.dataCommit}, ` : ""}Gelert ${G.VERSION}`; };

  // ---------------------------------------------------------------- knotwork, drawn from geometry
  // A strand is two lines: a wide one in the background colour, then the strand. A strand drawn later seems to
  // pass over the earlier ones, so drawing short pieces again at every second crossing gives the over-and-under weave.
  const SVGNS = "http://www.w3.org/2000/svg";
  const line = (pts, close, cls) => { const n = document.createElementNS(SVGNS, "path"); n.setAttribute("d", pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join("") + (close ? "Z" : "")); n.setAttribute("class", cls); return n; };
  const strand = (g, pts, close) => g.append(line(pts, close, "k-gap"), line(pts, close, "k-line"));
  function braidRing(g, cx, cy, R, amp, k) {                       // two strands plaited round a circle, crossing 2k times
    const N = k * 24, at = (i, sign) => { const t = (i / N) * 2 * Math.PI, r = R + sign * amp * Math.cos(k * t); return [cx + r * Math.cos(t), cy + r * Math.sin(t)]; };
    const A = [], B = []; for (let i = 0; i < N; i++) { A.push(at(i, 1)); B.push(at(i, -1)); }
    strand(g, B, true); strand(g, A, true);
    for (let j = 1; j < 2 * k; j += 2) { const mid = 6 + 12 * j, seg = []; for (let i = mid - 4; i <= mid + 4; i++) seg.push(B[((i % N) + N) % N]); strand(g, seg, false); }
  }
  function trinityKnot(g, cx, cy, size) {                           // the three-cornered knot: one line, three crossings
    const N = 360, P = []; for (let i = 0; i < N; i++) { const t = (i / N) * 2 * Math.PI; P.push([cx + size * (Math.sin(t) + 2 * Math.sin(2 * t)), cy - size * (Math.cos(t) - 2 * Math.cos(2 * t))]); }
    strand(g, P, true);
    for (const mid of [16, 136, 256]) { const seg = []; for (let i = mid - 9; i <= mid + 9; i++) seg.push(P[((i % N) + N) % N]); strand(g, seg, false); }
  }
  function motes(svg, n) {                                           // a few points of light behind the headline, placed the same way every time
    let seed = 20261209; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) { const c = document.createElementNS(SVGNS, "circle"); c.setAttribute("cx", (rnd() * 1000).toFixed(1)); c.setAttribute("cy", (rnd() * 380).toFixed(1)); c.setAttribute("r", (0.7 + rnd() * 1.9).toFixed(2)); c.setAttribute("class", `mote m${i % 4}`); svg.append(c); }
  }
  braidRing($("braid"), 120, 120, 101.2, 8, 18); trinityKnot($("knot"), 32, 34, 9.4); motes($("motes"), 30);

  // ---------------------------------------------------------------- home and the side list
  function renderHome() {
    const groupTitle = Object.fromEntries(state.groups.map((g) => [g.id, g.title]));
    const nav = $("nav"); nav.textContent = "";
    nav.append(el("a", { href: "#/", "data-nav": "home" }, icon("grid"), "All tools"));
    for (const g of state.groups) {
      const tools = state.tools.filter((t) => t.group === g.id); if (!tools.length) continue;
      nav.append(el("h2", { text: g.title }), ...tools.map((t) => el("a", { href: `#/t/${t.id}`, "data-nav": t.id, class: `g-${t.group}`, title: t.question }, icon(t.icon), t.title)));
    }
    const grid = $("groups"); grid.textContent = "";
    for (const t of state.tools) grid.append(el("a", { class: `card g-${t.group}`, href: `#/t/${t.id}`, "data-group": t.group },
      el("span", { class: "c-top" }, el("span", { class: "c-icon" }, icon(t.icon)), el("span", { class: "c-group", text: groupTitle[t.group] })),
      el("span", { class: "c-title", text: t.title }), el("span", { class: "c-q", text: t.question }),
      el("span", { class: "c-foot" }, el("span", { class: "c-name", text: t.name }), t.load && el("span", { class: "tag", text: t.load }), t.badge && el("span", { class: "tag", text: t.badge }))));
    // one button per kind of evidence; pressing it leaves only that kind in the grid
    const filters = $("filters"); filters.textContent = "";
    const setFilter = (id) => {
      for (const b of filters.children) b.setAttribute("aria-pressed", String(b.dataset.group === id));
      for (const c of grid.children) c.hidden = !!id && c.dataset.group !== id;
    };
    filters.append(el("button", { type: "button", "data-group": "", "aria-pressed": "true", onclick: () => setFilter("") }, `All ${state.tools.length}`),
      ...state.groups.filter((g) => state.tools.some((t) => t.group === g.id)).map((g) => el("button", { type: "button", "data-group": g.id, "aria-pressed": "false", onclick: () => setFilter(g.id) }, g.title)));
    $("try").append(...["413212230", "8.8.8.8", "CVE-2021-44228", "48.8584, 2.2945", "Japan"].map((x) => el("button", { type: "button", class: "chip", onclick: () => { q.value = x; q.focus(); renderSugg(); } }, x)));
    const else_ = $("elsewhere"); else_.textContent = "";
    for (const g of state.elsewhere || []) else_.append(el("section", { class: "group" }, el("h2", { text: g.title }), el("div", { class: "cards" }, g.items.map((it) =>
      el("a", { class: "card plain", href: it.url, target: "_blank", rel: "noopener" }, el("span", { class: "c-title", text: it.name }), el("span", { class: "c-q", text: it.does }), it.run && el("span", { class: "c-run", text: it.run }))))));
    $("ver").textContent = `Gelert ${G.VERSION}`;
  }

  // ---------------------------------------------------------------- a file dropped on the home page
  function setFile(file) {
    if (!file) return;
    state.file = { file, kind: G.fileKind(file.name, file.type), sha256: null, hashNote: file.size > HASH_LIMIT ? "not computed (the file is over 300 MB)" : "working…" };
    renderPicked(); updateUseFile();
    if (file.size <= HASH_LIMIT) file.arrayBuffer().then(G.sha256Hex).then((h) => { if (state.file && state.file.file === file) { state.file.sha256 = h; state.file.hashNote = ""; renderPicked(); } })
      .catch(() => { if (state.file && state.file.file === file) { state.file.hashNote = "could not be computed"; renderPicked(); } });
  }
  function renderPicked() {
    const box = $("picked"), f = state.file; box.textContent = ""; box.hidden = !f; if (!f) return;
    const tools = G.toolsFor(f.kind, state.tools);
    box.append(el("p", { class: "p-name", text: f.file.name }),
      el("p", { class: "p-meta" }, `${G.fmtBytes(f.file.size)}${f.file.type ? " · " + f.file.type : ""} · SHA-256 `, el("span", { class: "mono", text: f.sha256 || f.hashNote })),
      tools.length ? el("p", { class: "p-ask", text: "What do you want to know?" }) : el("p", { class: "p-ask", text: "Gelert has no tool for this kind of file yet." }),
      el("div", { class: "p-qs" }, tools.map((t) => el("button", { type: "button", class: `g-${t.group}`, onclick: () => { state.pendingFile = { tool: t.id, file: f.file }; go(t.id); } }, icon(t.icon), t.question))),
      el("button", { type: "button", class: "p-clear", onclick: () => { state.file = null; $("file").value = ""; renderPicked(); updateUseFile(); } }, "Clear this file"));
  }
  $("file").addEventListener("change", (e) => setFile(e.target.files[0]));
  let dragDepth = 0;
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
  window.addEventListener("dragenter", (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; $("veil").hidden = false; });
  window.addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener("dragleave", () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $("veil").hidden = true; });
  window.addEventListener("drop", (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth = 0; $("veil").hidden = true; setFile(e.dataTransfer.files[0]); if (state.current) location.hash = "#/"; });

  // ---------------------------------------------------------------- routes: #/ is home, #/t/<tool>?q=… is a tool
  function go(id, param) {
    const p = new URLSearchParams();
    if (param && param.q != null) p.set("q", param.q);
    if (param && param.iso) p.set("iso", param.iso);
    if (param && param.coords) { p.set("lat", param.coords.lat); p.set("lon", param.coords.lon); }
    const target = `#/t/${id}${[...p].length ? "?" + p : ""}`;
    if (location.hash === target) route(); else location.hash = target;
  }
  function route() {
    const m = /^#\/t\/([a-z0-9-]+)(?:\?(.*))?$/.exec(location.hash);
    if (m && state.byId.has(m[1])) showTool(state.byId.get(m[1]), new URLSearchParams(m[2] || "")); else showHome();
    $("nav").classList.remove("open"); $("menu").setAttribute("aria-expanded", "false");
  }
  function markNav(id) { for (const a of $("nav").querySelectorAll("a")) { if (a.dataset.nav === id) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); } }
  function showHome() {
    state.current = null; $("toolView").hidden = true; $("home").hidden = false; markNav("home");
    document.title = "Gelert: check before you conclude";
  }
  function toolUrl(tool, params) {
    let u = `tools/${tool.id}/index.html`;
    if (tool.input.query && params.get("q")) u += `?${tool.input.query}=${encodeURIComponent(params.get("q"))}`;
    if (tool.input.hash && /^[a-z]{2}$/i.test(params.get("iso") || "")) u += `#${params.get("iso").toLowerCase()}`;
    return u;
  }
  function showTool(tool, params) {
    state.current = tool.id; $("home").hidden = true; $("toolView").hidden = false; markNav(tool.id);
    $("tTitle").textContent = tool.title; $("tName").textContent = tool.name === tool.title ? "" : tool.name; $("tLimit").textContent = tool.limit;
    $("toolbar").className = `toolbar g-${tool.group}`; $("tIcon").replaceChildren(icon(tool.icon));
    $("code").href = tool.code; document.title = `${tool.title} · Gelert`;
    const url = toolUrl(tool, params); $("alone").href = url;
    for (const [id, f] of state.frames) f.hidden = id !== tool.id;
    let fr = state.frames.get(tool.id);
    const lat = Number(params.get("lat")), lon = Number(params.get("lon"));
    if (tool.input.fields && params.has("lat") && Number.isFinite(lat) && Number.isFinite(lon)) state.todo.set(tool.id, () => fillFields(tool, { lat, lon }));
    if (!fr) {
      fr = el("iframe", { title: tool.name, "data-tool": tool.id }); fr.dataset.url = url;
      fr.addEventListener("load", () => onFrameLoad(tool, fr));
      fr.src = url; state.frames.set(tool.id, fr); $("frames").append(fr);   // src first: a frame added without one reports an empty page as loaded
    } else if (fr.dataset.url !== url && ((tool.input.query && params.get("q")) || (tool.input.hash && params.get("iso")))) {
      // a new value for a tool that is already open. replace() keeps the frame out of the Back button's history.
      fr.dataset.url = url; if (tool.input.query) fr.dataset.loaded = "";
      fr.contentWindow.location.replace(new URL(url, location.href).href);
    } else if (fr.dataset.loaded) runTodo(tool);
    showNote(tool.id); updateUseFile();
    if (state.pendingFile && state.pendingFile.tool === tool.id) { const f = state.pendingFile.file; state.pendingFile = null; handoff(tool, f); }
  }
  function runTodo(tool) { const fn = state.todo.get(tool.id); if (fn) { state.todo.delete(tool.id); fn(); } }

  // Small, reversible touches to a tool's page once it is in the frame: none of them change what the tool does.
  function onFrameLoad(tool, fr) {
    const doc = fr.contentDocument; if (!doc || !doc.body || fr.contentWindow.location.href === "about:blank") return;
    fr.dataset.loaded = "1";   // only now has the tool's own script run, so only now can it be handed anything
    themeFrame(tool, doc);
    // the toolbar above the frame already says whose tool this is, so the page's own eyebrow line is dropped
    for (const n of doc.querySelectorAll(".eyebrow")) n.style.setProperty("display", "none", "important");
    const m = doc.querySelector("main"); if (m) m.style.setProperty("padding-top", "18px");
    doc.addEventListener("click", (e) => {
      const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a || a.hasAttribute("download")) return;
      let u; try { u = new URL(a.getAttribute("href"), doc.baseURI); } catch (_) { return; }
      if (!/^https?:$/.test(u.protocol)) return;
      const other = /\/tools\/([a-z0-9-]+)\/(?:index\.html)?$/.exec(u.pathname);
      if (u.origin !== location.origin) { if (a.target !== "_blank") { e.preventDefault(); window.open(u.href, "_blank", "noopener"); } }
      else if (other && other[1] !== tool.id && state.byId.has(other[1])) {            // one tool linking to another: stay inside Gelert
        e.preventDefault();
        const hp = new URLSearchParams(u.hash.slice(1)), lat = u.searchParams.get("lat") ?? hp.get("lat"), lon = u.searchParams.get("lon") ?? hp.get("lon");
        go(other[1], { q: u.searchParams.get("q") ?? undefined, coords: lat != null && lon != null ? { lat, lon } : undefined });
      }
    }, true);
    doc.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); focusSearch(); } });
    runTodo(tool);
  }
  // Inside the dashboard a tool wears the dashboard's colours. Its own stylesheet is untouched: these are set on the
  // page's root element and go away with the frame. A tool that only has a dark design is left alone in the light theme.
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const THEME = ["--bg", "--panel", "--ink", "--muted", "--line", "--accent"];
  function themeFrame(tool, doc) {
    const root = doc.documentElement, mine = getComputedStyle(document.documentElement), on = !(tool.darkOnly && !dark.matches);
    for (const v of THEME) { if (on) root.style.setProperty(v, mine.getPropertyValue(v).trim()); else root.style.removeProperty(v); }
    if (tool.darkOnly) { if (on) { root.style.setProperty("--teal", mine.getPropertyValue("--accent").trim()); doc.body.style.setProperty("background", mine.getPropertyValue("--bg").trim()); } else { root.style.removeProperty("--teal"); doc.body.style.removeProperty("background"); } }
  }
  dark.addEventListener("change", () => { for (const [id, fr] of state.frames) if (fr.dataset.loaded && fr.contentDocument) themeFrame(state.byId.get(id), fr.contentDocument); });
  function fillFields(tool, values) {
    const fr = state.frames.get(tool.id), doc = fr && fr.contentDocument; if (!doc) return;
    for (const [k, sel] of Object.entries(tool.input.fields)) {
      const inp = doc.querySelector(sel); if (!inp) continue;
      inp.value = String(values[k]); inp.dispatchEvent(new Event("input", { bubbles: true })); inp.dispatchEvent(new Event("change", { bubbles: true }));
    }
    note(tool.id, "The latitude and longitude were filled in. Add the date and what you measured.", 9000);
  }

  // ---------------------------------------------------------------- handing a file to a tool
  function note(id, text, clearAfter) {
    state.notes.set(id, text); if (state.current === id) showNote(id);
    if (clearAfter) setTimeout(() => { if (state.notes.get(id) === text) { state.notes.set(id, ""); if (state.current === id) showNote(id); } }, clearAfter);
  }
  function showNote(id) { const t = state.notes.get(id) || ""; $("handoff").textContent = t; $("handoff").hidden = !t; }
  function isReady(doc, ready) {
    if (!ready) return true;
    const n = doc.querySelector(ready.sel); if (!n) return false;
    if (ready.notText) return !n.textContent.includes(ready.notText);
    if (ready.enabled) return !n.disabled;
    return true;
  }
  function handoff(tool, file) {
    const fr = state.frames.get(tool.id); if (!fr || !tool.input.file) return;
    clearInterval(state.waits.get(tool.id));
    const started = Date.now(); let told = false;
    const timer = setInterval(() => {
      if (Date.now() - started > 20 * 60 * 1000) { clearInterval(timer); note(tool.id, ""); return; }
      const doc = fr.dataset.loaded ? fr.contentDocument : null, input = doc && doc.querySelector(tool.input.file);
      if (!input || !isReady(doc, tool.input.ready)) {
        if (!told && Date.now() - started > 500) { told = true; note(tool.id, tool.input.needs ? `${file.name} is waiting. ${tool.input.needs} It will then be added by itself.` : `Adding ${file.name} when the tool has loaded…`); }
        return;
      }
      clearInterval(timer);
      try {
        const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true }));
        state.handed.set(tool.id, { file, sha256: state.file && state.file.file === file ? state.file.sha256 : null });
        note(tool.id, tool.input.note || `${file.name} was added. It stays on this computer.`, tool.input.note ? 0 : 7000);
      } catch (_) { note(tool.id, `Gelert couldn't pass ${file.name} to this tool. Choose the file inside the tool.`); }
      updateUseFile();
    }, 300);
    state.waits.set(tool.id, timer);
  }
  function updateUseFile() {
    const b = $("useFile"), tool = state.byId.get(state.current), f = state.file;
    const given = tool && state.handed.get(tool.id);
    const show = tool && f && tool.input.file && (tool.accepts || []).includes(f.kind) && !(given && given.file === f.file);
    b.hidden = !show; if (show) b.textContent = `Use ${f.file.name.length > 28 ? f.file.name.slice(0, 25) + "…" : f.file.name} here`;
  }
  $("useFile").addEventListener("click", () => { const tool = state.byId.get(state.current); if (tool && state.file) handoff(tool, state.file.file); });

  // ---------------------------------------------------------------- saving a tool's result to the case file
  const loadImage = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("image")); im.src = src; });
  async function snapshot(n) {
    const tag = n.tagName.toLowerCase(); let src = n, w, h;
    if (tag === "svg") {
      const vb = n.viewBox && n.viewBox.baseVal, r = n.getBoundingClientRect(); w = (vb && vb.width) || r.width; h = (vb && vb.height) || r.height; if (!w || !h) return null;
      const xml = new XMLSerializer().serializeToString(n).replace(/^<svg\b/, `<svg width="${w}" height="${h}"`);
      src = await loadImage("data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml));
    } else if (tag === "img") { if (!n.complete || !n.naturalWidth) return null; w = n.naturalWidth; h = n.naturalHeight; }
    else if (tag === "canvas") { w = n.width; h = n.height; if (!w || !h) return null; }
    else return null;
    for (const [maxW, q] of [[1100, 0.85], [900, 0.75], [700, 0.65]]) {
      const cw = Math.round(Math.min(maxW, tag === "svg" ? w * 2 : w)), ch = Math.round(h * (cw / w));
      const c = document.createElement("canvas"); c.width = cw; c.height = ch;
      // a chart drawn as SVG brings its own white; a canvas can be see-through, so it gets the page's own background
      const g = c.getContext("2d"); g.fillStyle = tag === "canvas" ? n.ownerDocument.defaultView.getComputedStyle(n.ownerDocument.body).backgroundColor || "#fff" : "#fff"; g.fillRect(0, 0, cw, ch); g.drawImage(src, 0, 0, cw, ch);
      const data = c.toDataURL("image/jpeg", q); if (data.length <= 1400000) return data;
    }
    return null;
  }
  // A tool's result as plain text. Field lists become "label: value" lines and list items get a dash, so the saved
  // text reads the way the page does. Buttons and form controls are left out: they are not part of a result.
  function readText(root) {
    const view = root.ownerDocument.defaultView, out = [];
    const flat = (n) => (n.innerText || n.textContent || "").replace(/\s+/g, " ").trim();
    const block = (n) => (n.innerText || n.textContent || "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    const controls = [...root.querySelectorAll("button, select, input, textarea, [data-nosave]")].map((n) => [n, n.style.getPropertyValue("display"), n.style.getPropertyPriority("display")]);
    controls.forEach(([n]) => n.style.setProperty("display", "none", "important"));
    const emit = (c) => {
      const tag = c.tagName.toLowerCase();
      if (c !== root && view.getComputedStyle(c).display === "none") return;
      if (tag === "dl") {
        const kids = [...c.children];
        for (let i = 0; i < kids.length; i++) {
          if (kids[i].tagName === "DT" && kids[i + 1] && kids[i + 1].tagName === "DD") { out.push(`${flat(kids[i])}: ${flat(kids[i + 1])}`); i++; }
          else { const s = flat(kids[i]); if (s) out.push(s); }
        }
      } else if (tag === "ul" || tag === "ol") { for (const li of c.children) { const s = flat(li); if (s) out.push("- " + s); } }
      else if (c.querySelector("dl, ul, ol")) [...c.children].forEach(emit);
      else { const s = block(c); if (s) out.push(s); }
    };
    try { emit(root); } finally { controls.forEach(([n, v, pr]) => { if (v) n.style.setProperty("display", v, pr); else n.style.removeProperty("display"); }); }
    return out.join("\n");
  }
  async function describeInput(tool, fr, doc) {
    if (tool.input.file) {
      const inp = doc.querySelector(tool.input.file), files = inp && inp.files ? [...inp.files] : [];
      if (files.length > 1) return { kind: "file", name: files.map((f) => f.name).join(", "), size: files.reduce((a, f) => a + f.size, 0), type: `${files.length} files`, unhashed: "not computed for several files together: hash each file yourself" };
      if (files.length === 1) {
        const f = files[0], h = state.handed.get(tool.id);
        let sha = h && h.sha256 && h.file.name === f.name && h.file.size === f.size && h.file.lastModified === f.lastModified ? h.sha256 : "", unhashed = "";
        if (!sha) { if (f.size <= HASH_LIMIT) sha = await G.sha256Hex(await f.arrayBuffer()); else unhashed = "not computed (the file is over 300 MB)"; }
        return { kind: "file", name: f.name, size: f.size, type: f.type, sha256: sha, unhashed };
      }
    }
    if (tool.capture.query) { const q = doc.querySelector(tool.capture.query); if (q && q.value.trim()) return { kind: "text", text: q.value.trim() }; }
    if (tool.input.hash) { const h = fr.contentWindow.location.hash.slice(1); if (h) return { kind: "text", text: h.toUpperCase() }; }
    return { kind: "none" };
  }
  async function capture() {
    const tool = state.byId.get(state.current), fr = tool && state.frames.get(tool.id), doc = fr && fr.contentDocument; if (!doc) return;
    const cap = tool.capture;
    if (cap.started && !doc.querySelector(cap.started)) { toast("Nothing to save yet. Run the tool first, then save its result."); return; }
    $("save").disabled = true;
    try {
      // a tool can tidy its own view first (the network map fits itself to the frame), then the picture is taken
      if (tool.prepare) { fr.contentWindow.dispatchEvent(new fr.contentWindow.CustomEvent("gelert:capture")); await new Promise((r) => setTimeout(r, 450)); }
      const text = cap.text.map((sel) => [...doc.querySelectorAll(sel)].map(readText).filter(Boolean).join("\n")).filter(Boolean).join("\n\n");
      const images = [];
      for (const sel of cap.images || []) for (const n of doc.querySelectorAll(sel)) { if (images.length >= 4) break; const d = await snapshot(n).catch(() => null); if (d) images.push(d); }
      const input = await describeInput(tool, fr, doc);
      const entry = G.cleanEntry({ id: uid("e"), at: new Date().toISOString(), tool: { id: tool.id, name: tool.name, version: versionOf(tool), question: tool.question }, input, text, images, note: "", limit: tool.limit });
      entry.caseId = state.caseId; await Store.putEntry(entry); await loadEntries(entry.id); openDrawer(true); toast("Saved to the case file.");
    } catch (e) { toast("Couldn't save this result: " + e.message); }
    finally { $("save").disabled = false; }
  }
  $("save").addEventListener("click", capture);

  // ---------------------------------------------------------------- the case file
  const newCase = (title) => ({ id: uid("c"), title: title || "", created: new Date().toISOString() });
  const currentCase = () => state.cases.find((c) => c.id === state.caseId);
  async function initCases() {
    await Store.ready();
    state.cases = await Store.listCases();
    if (!state.cases.length) { const c = newCase(); await Store.putCase(c); state.cases = [c]; }
    const last = await Store.getMeta("lastCase");
    state.caseId = state.cases.some((c) => c.id === last) ? last : state.cases[0].id;
    if (!Store.persistent) { $("drNote").textContent = "This browser isn't letting Gelert save anything (a private window can do that). Entries will be lost when you close the tab: export before you leave."; $("drNote").classList.add("warn"); }
    renderCases(); await loadEntries();
  }
  function renderCases() {
    const sel = $("caseSel"); sel.textContent = "";
    for (const c of state.cases) sel.append(el("option", { value: c.id, text: c.title || `Untitled case (${c.created.slice(0, 10)})`, selected: c.id === state.caseId }));
    sel.value = state.caseId; $("caseTitle").value = currentCase().title;
  }
  async function loadEntries(freshId) {
    state.entries = await Store.listEntries(state.caseId);
    $("caseCount").textContent = String(state.entries.length); $("drEmpty").hidden = state.entries.length > 0;
    const list = $("entries"); list.textContent = "";
    for (const e of state.entries) list.append(entryNode(e, e.id === freshId));
    if (freshId) { const n = list.querySelector(`[data-id="${freshId}"]`); if (n) n.scrollIntoView({ block: "nearest" }); }
  }
  function entryNode(e, fresh) {
    const isNote = !e.tool.id, local = new Date(e.at);
    const whenText = local.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const inputText = e.input.kind === "file" ? `${e.input.name}${e.input.size != null ? ` (${G.fmtBytes(e.input.size)})` : ""}${e.input.sha256 ? ` · SHA-256 ${e.input.sha256.slice(0, 12)}…` : ""}` : e.input.kind === "text" ? e.input.text : "";
    let saveTimer = null;
    const ta = el("textarea", { "aria-label": "Your note on this entry", placeholder: isNote ? "What you found, where, and how you know" : "Your note: what you checked this against, and what you made of it" });
    ta.value = e.note;
    ta.addEventListener("input", () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { e.note = ta.value.slice(0, 20000); Store.putEntry(e); }, 350); });
    const textBox = e.text ? el("div", { class: "e-text", text: e.text }) : null;
    const more = e.text && e.text.length > 320 ? el("button", { type: "button", class: "e-more", "aria-expanded": "false", onclick: () => { const open = textBox.classList.toggle("open"); more.textContent = open ? "Show less" : "Show all"; more.setAttribute("aria-expanded", String(open)); } }, "Show all") : null;
    const known = state.byId.get(e.tool.id);
    return el("li", { class: `entry${isNote ? " is-note" : ""}${fresh ? " fresh" : ""}${known ? ` g-${known.group}` : ""}`, "data-id": e.id },
      el("div", { class: "e-head" }, el("span", { class: "e-tool", text: isNote ? "Note" : e.tool.name }), el("span", { class: "e-when", text: whenText, title: e.at })),
      !isNote && el("p", { class: "e-q", text: e.tool.question }),
      inputText && el("p", { class: "e-input", text: inputText, title: e.input.sha256 ? `SHA-256 ${e.input.sha256}` : null }),
      textBox, more,
      e.images.length ? el("div", { class: `e-imgs${e.images.length === 1 ? " one" : ""}` }, e.images.map((src) => el("img", { src, alt: "Image saved from the tool's result", onclick: () => zoom(src) }))) : null,
      ta,
      el("div", { class: "e-foot" }, el("span", { class: "e-limit", text: e.limit ? `Limit: ${e.limit}` : "" }),
        el("button", { type: "button", class: "e-del", onclick: async () => { if (!confirm("Remove this entry from the case?")) return; await Store.deleteEntry(e.id); await loadEntries(); } }, "Remove")));
  }
  function zoom(src) { const z = el("div", { class: "zoom", role: "dialog", "aria-label": "Saved image, full size", tabindex: "0", onclick: () => z.remove() }, el("img", { src, alt: "Saved image, full size" })); z.addEventListener("keydown", (e) => { if (e.key === "Escape" || e.key === "Enter") z.remove(); }); document.body.append(z); z.focus(); }
  // The case file and the guide share one place at the right edge: opening one closes the other.
  function openPanel(which) {
    $("drawer").hidden = which !== "drawer"; $("guide").hidden = which !== "guide"; $("layout").classList.toggle("with-drawer", !!which);
    $("caseBtn").setAttribute("aria-expanded", String(which === "drawer")); $("askBtn").setAttribute("aria-expanded", String(which === "guide"));
  }
  const openDrawer = (open) => openPanel(open ? "drawer" : null);
  $("caseBtn").addEventListener("click", () => openDrawer($("drawer").hidden));
  $("drClose").addEventListener("click", () => { openDrawer(false); $("caseBtn").focus(); });

  // ---------------------------------------------------------------- the guide: fixed answers from core.js, shown as a conversation
  const chat = $("chat");
  function say(who, paras, actions) {
    const li = el("li", { class: who }, paras.map((p) => el("p", { text: p })),
      actions && actions.length ? el("div", { class: "g-actions" }, actions.map((a) => { const tool = a.tool && state.byId.get(a.tool);
        return a.url ? el("a", { class: "btn", href: a.url, target: "_blank", rel: "noopener" }, a.label)
          : el("button", { type: "button", class: tool ? `g-${tool.group}` : "", onclick: () => { if (a.openCase) return openPanel("drawer"); if (matchMedia("(max-width: 1180px)").matches) openPanel(null); go(a.tool, a.param); } }, tool ? icon(tool.icon) : null, a.label); })) : null);
    chat.append(li); li.scrollIntoView({ block: "nearest" });
  }
  function ask(text) { const t = text.trim(); if (!t) return; say("me", [t]); const r = G.guide(t, ctx()); say("bot", r.say, r.actions); }
  $("askBtn").addEventListener("click", () => {
    const opening = $("guide").hidden; openPanel(opening ? "guide" : null);
    if (opening) { if (!chat.children.length) say("bot", G.guide("", ctx()).say); $("ask").focus(); }
  });
  $("gClose").addEventListener("click", () => { openPanel(null); $("askBtn").focus(); });
  $("askForm").addEventListener("submit", (e) => { e.preventDefault(); ask($("ask").value); $("ask").value = ""; });
  $("starters").append(...["Is this photo AI-made?", "Has this video appeared before?", "What does this ship code mean?", "Check an AI summary", "Are my files uploaded?"].map((x) => el("button", { type: "button", onclick: () => ask(x) }, x)));
  $("caseSel").addEventListener("change", async (e) => { state.caseId = e.target.value; await Store.setMeta("lastCase", state.caseId); renderCases(); await loadEntries(); });
  $("caseNew").addEventListener("click", async () => { const c = newCase(); await Store.putCase(c); state.cases.unshift(c); state.caseId = c.id; await Store.setMeta("lastCase", c.id); renderCases(); await loadEntries(); $("caseTitle").focus(); });
  let titleTimer = null;
  $("caseTitle").addEventListener("input", () => { const c = currentCase(); c.title = $("caseTitle").value.trim(); clearTimeout(titleTimer); titleTimer = setTimeout(async () => { await Store.putCase(c); const o = $("caseSel").selectedOptions[0]; if (o) o.textContent = c.title || `Untitled case (${c.created.slice(0, 10)})`; }, 300); });
  $("addNote").addEventListener("click", async () => {
    const entry = G.cleanEntry({ id: uid("e"), at: new Date().toISOString(), tool: {}, input: { kind: "none" }, text: "", images: [], note: "" });
    entry.caseId = state.caseId; await Store.putEntry(entry); await loadEntries(entry.id);
    const ta = $("entries").querySelector(`[data-id="${entry.id}"] textarea`); if (ta) ta.focus();
  });
  function download(name, type, text) {
    const url = URL.createObjectURL(new Blob([text], { type })), a = el("a", { href: url, download: name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  const fileStem = () => `gelert-${(G.fold(currentCase().title) || "case").replace(/\s+/g, "-").slice(0, 50)}-${new Date().toISOString().slice(0, 10)}`;
  const exportable = () => { if (state.entries.length) return true; toast("This case has no entries to export yet."); return false; };
  $("expHtml").addEventListener("click", () => exportable() && download(fileStem() + ".html", "text/html", G.reportHTML(currentCase(), state.entries)));
  $("expMd").addEventListener("click", () => exportable() && download(fileStem() + ".md", "text/markdown", G.reportMarkdown(currentCase(), state.entries)));
  $("expJson").addEventListener("click", () => exportable() && download(fileStem() + ".json", "application/json", G.caseJSON(currentCase(), state.entries.map(({ caseId, ...e }) => e))));
  $("impJson").addEventListener("change", async (ev) => {
    const f = ev.target.files[0]; ev.target.value = ""; if (!f) return;
    try {
      if (f.size > 80 * 1024 * 1024) throw new Error("That file is too large to be a Gelert case.");
      const got = G.cleanCase(JSON.parse(await f.text())), c = { ...got.case, id: uid("c") };
      await Store.putCase(c);
      for (const e of got.entries) await Store.putEntry({ ...e, id: uid("e"), caseId: c.id });
      state.cases.unshift(c); state.caseId = c.id; await Store.setMeta("lastCase", c.id); renderCases(); await loadEntries(); toast(`Imported “${c.title}” with ${got.entries.length} ${got.entries.length === 1 ? "entry" : "entries"}.`);
    } catch (e) { toast(e instanceof SyntaxError ? "That file isn't a Gelert case (it isn't valid JSON)." : e.message); }
  });
  $("caseDel").addEventListener("click", async () => {
    const c = currentCase(), n = state.entries.length;
    if (!confirm(`Delete “${c.title || "Untitled case"}” and its ${n} ${n === 1 ? "entry" : "entries"} from this browser? This can't be undone.`)) return;
    await Store.deleteCase(c.id); state.cases = state.cases.filter((x) => x.id !== c.id);
    if (!state.cases.length) { const fresh = newCase(); await Store.putCase(fresh); state.cases = [fresh]; }
    state.caseId = state.cases[0].id; await Store.setMeta("lastCase", state.caseId); renderCases(); await loadEntries();
  });

  // ---------------------------------------------------------------- the search box
  const q = $("q"), sugg = $("sugg");
  const EXAMPLES = ["413212230", "780A1B", "8.8.8.8", "CVE-2021-44228", "T1566", "48.8584, 2.2945", "Japan"];
  function focusSearch() { q.focus(); q.select(); }
  function closeSugg() { sugg.hidden = true; q.setAttribute("aria-expanded", "false"); q.removeAttribute("aria-activedescendant"); }
  function renderSugg() {
    const text = q.value.trim(); sugg.textContent = ""; state.sugg = text ? G.classify(text, ctx()) : []; state.sel = 0;
    if (!text) sugg.append(el("li", { class: "s-none", role: "presentation" }, "Try: ", EXAMPLES.map((x) => el("button", { type: "button", class: "chip", onmousedown: (e) => { e.preventDefault(); q.value = x; renderSugg(); } }, x))));
    else if (!state.sugg.length) sugg.append(el("li", { class: "s-none", role: "presentation", text: "Nothing matches. Try a tool's name, a country, or paste an identifier." }));
    state.sugg.forEach((s, i) => sugg.append(el("li", { role: "option", id: `sugg-${i}`, "aria-selected": String(i === 0), onmousedown: (e) => { e.preventDefault(); pick(i); } },
      el("span", { class: "s-label", text: s.label }), el("span", { class: "s-detail", text: s.detail || "" }), el("span", { class: `s-tool g-${state.byId.get(s.tool).group}`, text: state.byId.get(s.tool).title }))));
    sugg.hidden = false; q.setAttribute("aria-expanded", "true"); if (state.sugg.length) q.setAttribute("aria-activedescendant", "sugg-0");
  }
  function moveSel(d) {
    if (!state.sugg.length) return; state.sel = (state.sel + d + state.sugg.length) % state.sugg.length;
    [...sugg.querySelectorAll("[role=option]")].forEach((li, i) => { li.setAttribute("aria-selected", String(i === state.sel)); if (i === state.sel) li.scrollIntoView({ block: "nearest" }); });
    q.setAttribute("aria-activedescendant", `sugg-${state.sel}`);
  }
  function pick(i) { const s = state.sugg[i]; if (!s) return; closeSugg(); q.value = ""; q.blur(); go(s.tool, s.param); }
  q.addEventListener("input", renderSugg); q.addEventListener("focus", renderSugg); q.addEventListener("blur", () => setTimeout(closeSugg, 120));
  q.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); moveSel(1); } else if (e.key === "ArrowUp") { e.preventDefault(); moveSel(-1); }
    else if (e.key === "Enter") { e.preventDefault(); pick(state.sel); } else if (e.key === "Escape") { closeSugg(); q.blur(); }
  });
  document.addEventListener("keydown", (e) => {
    const typing = /^(input|textarea|select)$/i.test((e.target && e.target.tagName) || "");
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); focusSearch(); } else if (e.key === "/" && !typing) { e.preventDefault(); focusSearch(); }
  });
  if (/Mac|iPhone|iPad/.test(navigator.platform || "")) $("kbd").textContent = "⌘ K";
  if (matchMedia("(max-width: 820px)").matches) q.placeholder = "Search, or paste anything";
  $("menu").addEventListener("click", () => { const open = $("nav").classList.toggle("open"); $("menu").setAttribute("aria-expanded", String(open)); });

  renderHome(); await initCases();
  window.addEventListener("hashchange", route); route();
})();
