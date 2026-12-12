// network page: draws the graph from model.js with vis-network, keeps it per case in the browser, and builds the
// forms, the inspector and the link table. All text from a map or an import is set as text, never as HTML.
(async function () {
  "use strict";
  const N = window.Net, G = window.Gelert, $ = (id) => document.getElementById(id);
  const el = (tag, attrs, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === "text") n.textContent = v; else if (k === "class") n.className = v; else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? "" : v); } for (const k of kids.flat()) if (k != null && k !== false) n.append(k); return n; };
  const status = (t, kind = "") => { $("status").textContent = t; $("status").className = "status " + kind; };
  let graph = { nodes: [], edges: [] }, caseId = null, caseTitle = "", vessels = [], tlds = null, hidden = new Set(), selected = null;

  // ---------------------------------------------------------------- data
  try { const [v, t] = await Promise.all([fetch("../../data/vessels.json").then((r) => r.json()), fetch("../../data/tlds.json").then((r) => r.json())]); vessels = v.vessels; tlds = new Set(t.tlds); } catch (_) { /* the case import is poorer without them, nothing else */ }
  async function currentCase() {
    await Store.ready();
    const cases = await Store.listCases(), last = await Store.getMeta("lastCase");
    const c = cases.find((x) => x.id === last) || cases[0] || null;
    return c;
  }
  async function load() {
    const c = await currentCase();
    caseId = c ? c.id : "none"; caseTitle = c ? c.title || `Untitled case (${c.created.slice(0, 10)})` : "no case yet";
    graph = N.cleanGraph(await Store.getMeta("network:" + caseId) || {});
    $("caseName").textContent = `Map for: ${caseTitle}`;
    selected = null; draw(true);
  }
  let saveTimer = null;
  const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => Store.setMeta("network:" + caseId, { ...graph, title: graph.title || caseTitle }), 200); };

  // ---------------------------------------------------------------- the drawing
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || "#888";
  const nodesDS = new vis.DataSet(), edgesDS = new vis.DataSet();
  const net = new vis.Network($("graph"), { nodes: nodesDS, edges: edgesDS }, {
    autoResize: true, layout: { randomSeed: 7, improvedLayout: true },
    physics: { solver: "forceAtlas2Based", forceAtlas2Based: { gravitationalConstant: -130, springLength: 170, avoidOverlap: .8 }, stabilization: { iterations: 250 } },
    nodes: { borderWidth: 1.5, size: 16, font: { face: "system-ui, sans-serif", size: 13, strokeWidth: 3 } },
    edges: { smooth: { type: "continuous" }, width: 1.4, selectionWidth: 2.4, font: { face: "system-ui, sans-serif", size: 12, align: "top", strokeWidth: 4 } },
    interaction: { hover: true, keyboard: { enabled: true, bindToWindow: false }, multiselect: false },
  });
  function draw(fit) {
    const ink = css("--ink"), bg = css("--bg"), muted = css("--muted"), amber = css("--amber");
    const showU = $("showUnverified").checked, visible = new Set(graph.nodes.filter((n) => !hidden.has(n.type)).map((n) => n.id));
    nodesDS.clear(); edgesDS.clear();
    nodesDS.add(graph.nodes.filter((n) => visible.has(n.id)).map((n) => { const t = N.TYPES[n.type]; return { id: n.id, label: n.label.length > 40 ? n.label.slice(0, 38) + "…" : n.label, shape: t.shape, title: undefined,
      color: { background: t.color, border: bg, highlight: { background: t.color, border: ink }, hover: { background: t.color, border: ink } }, font: { color: ink, strokeColor: bg } }; }));
    edgesDS.add(graph.edges.filter((e) => visible.has(e.from) && visible.has(e.to) && (showU || e.confidence !== "unverified")).map((e) => { const r = N.RELATIONS[e.relation], weak = e.confidence === "unverified" || e.confidence === "assessed";
      return { id: e.id, from: e.from, to: e.to, label: r.label, arrows: r.directed ? { to: { enabled: true, scaleFactor: .55 } } : undefined, dashes: weak, color: { color: e.sources.length ? muted : amber, highlight: ink, hover: ink }, font: { color: muted, strokeColor: bg } }; }));
    $("empty").hidden = graph.nodes.length > 0;
    if (fit) setTimeout(() => net.fit({ animation: false }), 60);
    renderFilters(); renderSelects(); renderTable(); renderInspect();
  }
  // once the layout settles, fit it to the frame, unless the person has zoomed or moved it themselves
  let userMoved = false;
  net.on("zoom", () => { userMoved = true; }); net.on("dragEnd", (p) => { if (!p.nodes.length) userMoved = true; });
  net.on("stabilizationIterationsDone", () => { if (!userMoved) net.fit({ animation: false }); });
  window.addEventListener("gelert:capture", () => { net.stopSimulation(); net.fit({ animation: false }); net.redraw(); });
  net.on("click", (p) => { selected = p.nodes[0] ? { node: p.nodes[0] } : p.edges[0] ? { edge: p.edges[0] } : null; renderInspect(); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => draw(false));

  function renderFilters() {
    const box = $("filters"), present = Object.keys(N.TYPES).filter((t) => graph.nodes.some((n) => n.type === t));
    box.replaceChildren(...present.map((t) => el("button", { type: "button", "aria-pressed": String(!hidden.has(t)), onclick: () => { hidden.has(t) ? hidden.delete(t) : hidden.add(t); draw(false); } },
      el("span", { class: "swatch", style: `background:${N.TYPES[t].color}` }), N.TYPES[t].label)));
  }
  const nodeName = (id) => { const n = graph.nodes.find((x) => x.id === id); return n ? n.label : "?"; };
  const sourceNodes = (list) => list.length ? list.map((s) => el("li", {}, s.href ? el("a", { href: s.href, target: "_blank", rel: "noopener noreferrer", text: s.label }) : s.label, s.note ? el("span", { class: "note", text: ` · ${s.note}` }) : null)) : [el("li", { class: "note", text: "No source yet." })];
  function renderInspect() {
    const box = $("inspect");
    if (!selected) { box.hidden = true; return; }
    if (selected.node) {
      const n = graph.nodes.find((x) => x.id === selected.node); if (!n) { box.hidden = true; return; }
      const links = graph.edges.filter((e) => e.from === n.id || e.to === n.id);
      const others = graph.nodes.filter((x) => x.id !== n.id && x.type === n.type);
      const mergeSel = el("select", { "aria-label": "Merge with" }, el("option", { value: "", text: "Merge into another…" }), others.map((o) => el("option", { value: o.id, text: o.label })));
      box.replaceChildren(...[el("h3", {}, n.label, el("span", { class: "note", text: ` · ${N.TYPES[n.type].label}` })),
        Object.keys(n.ids).length ? el("p", { class: "note", text: Object.entries(n.ids).map(([k, v]) => `${k}: ${v}`).join(" · ") }) : null,
        n.note ? el("p", { text: n.note }) : null, el("p", { class: "note", text: `Sources for the entity:` }), el("ul", {}, sourceNodes(n.sources)),
        el("p", { class: "note", text: `${links.length} link${links.length === 1 ? "" : "s"}.${n.origin ? ` Added from ${n.origin}.` : ""}` }),
        el("div", { class: "row" }, el("button", { type: "button", onclick: () => { $("eFrom").value = n.id; $("eTo").focus(); } }, "Link from this"),
          others.length ? mergeSel : null, others.length ? el("button", { type: "button", onclick: () => { if (!mergeSel.value) return; const into = nodeName(mergeSel.value); if (!confirm(`Merge “${n.label}” into “${into}”? Their links and sources are combined. Only do this if they are the same ${N.TYPES[n.type].label.toLowerCase()}.`)) return; N.merge(graph, mergeSel.value, n.id); selected = { node: mergeSel.value }; save(); draw(false); status(`Merged into ${into}.`, "ok"); } }, "Merge") : null,
          el("button", { type: "button", class: "danger", onclick: () => { if (!confirm(`Remove “${n.label}” and its ${links.length} link${links.length === 1 ? "" : "s"}?`)) return; N.removeNode(graph, n.id); selected = null; save(); draw(false); } }, "Remove"))].filter(Boolean));
    } else {
      const e = graph.edges.find((x) => x.id === selected.edge); if (!e) { box.hidden = true; return; }
      box.replaceChildren(...[el("h3", { text: `${nodeName(e.from)} ${N.RELATIONS[e.relation].label} ${nodeName(e.to)}` }),
        el("p", { class: "note", text: `${N.CONFIDENCE[e.confidence]}${e.date ? ` · ${e.date}` : ""}` }), e.note ? el("p", { text: e.note }) : null,
        el("p", { class: "note", text: "Sources:" }), el("ul", {}, sourceNodes(e.sources)),
        el("div", { class: "row" }, el("button", { type: "button", class: "danger", onclick: () => { N.removeEdge(graph, e.id); selected = null; save(); draw(false); } }, "Remove the link"))].filter(Boolean));
    }
    box.hidden = false;
  }
  function renderSelects() {
    const opts = () => graph.nodes.slice().sort((a, b) => a.label.localeCompare(b.label)).map((n) => el("option", { value: n.id, text: `${n.label} (${N.TYPES[n.type].label})` }));
    for (const id of ["eFrom", "eTo"]) { const s = $(id), v = s.value; s.replaceChildren(...opts()); if (graph.nodes.some((n) => n.id === v)) s.value = v; }
    if ($("eFrom").value === $("eTo").value && graph.nodes.length > 1) $("eTo").selectedIndex = ($("eFrom").selectedIndex + 1) % graph.nodes.length;
  }
  function renderTable() {
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    $("linkTable").querySelector("tbody").replaceChildren(...graph.edges.map((e) => el("tr", {}, el("td", { text: byId.get(e.from).label }), el("td", { text: N.RELATIONS[e.relation].label }), el("td", { text: byId.get(e.to).label }),
      el("td", { class: `conf-${e.confidence}`, text: e.confidence + (e.date ? ` · ${e.date}` : "") }), el("td", {}, e.sources.length ? e.sources.flatMap((s, i) => [i ? "; " : "", s.href ? el("a", { href: s.href, target: "_blank", rel: "noopener noreferrer", text: s.label }) : s.label]) : el("span", { class: "note", text: "no source" })))));
    $("summary").textContent = graph.nodes.length ? N.summary(graph) : "Nothing yet.";
    $("problems").replaceChildren(...N.problems(graph).slice(0, 30).map((p) => el("li", { class: p.soft ? "soft" : "", text: p.text })));
  }

  // ---------------------------------------------------------------- the forms
  $("nType").replaceChildren(...Object.entries(N.TYPES).map(([k, t]) => el("option", { value: k, text: t.label })));
  $("eRel").replaceChildren(...Object.entries(N.RELATIONS).map(([k, r]) => el("option", { value: k, text: r.label })));
  $("eConf").replaceChildren(...Object.entries(N.CONFIDENCE).map(([k, c]) => el("option", { value: k, text: c.split(":")[0] + ": " + c.split(": ")[1] })));
  $("eConf").value = "reported";
  const HINT = { vessel: "IMO number", aircraft: "registration", place: "coordinates", account: "handle or profile address", domain: "", url: "", ip: "", file: "SHA-256", indicator: "" };
  const hint = () => { const k = $("nType").value; $("nIdHint").textContent = HINT[k] ? `(${HINT[k]})` : ""; $("nId").disabled = !(k in HINT) || !HINT[k]; };
  $("nType").addEventListener("change", hint); hint();
  $("nodeForm").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const type = $("nType").value, key = N.TYPES[type].key, idv = $("nId").value.trim();
    const src = $("nSrc").value.trim() || $("nHref").value.trim() ? [{ label: $("nSrc").value.trim(), href: $("nHref").value.trim() }] : [];
    const r = N.addNode(graph, { type, label: $("nLabel").value, ids: key && idv ? { [key]: idv } : {}, note: $("nNote").value, sources: src });
    status(r.added ? `Added ${r.node.label}.` : `${r.node.label} is already on the map; its details were combined.`, "ok");
    for (const id of ["nLabel", "nId", "nSrc", "nHref", "nNote"]) $(id).value = "";
    selected = { node: r.node.id }; save(); draw(false); $("nLabel").focus();
  });
  $("edgeForm").addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (graph.nodes.length < 1) { status("Add at least one entity first.", "err"); return; }
    const conf = $("eConf").value, srcLabel = $("eSrc").value.trim(), href = $("eHref").value.trim();
    if (!srcLabel && !href && conf !== "unverified") { status("A link needs a source. Say who says so, or mark the link as unverified.", "err"); $("eSrc").focus(); return; }
    if ($("eDate").value.trim() && !/^\d{4}(-\d{2}(-\d{2})?)?$/.test($("eDate").value.trim())) { status("Write the date as 2026, 2026-08 or 2026-08-10.", "err"); return; }
    try {
      const r = N.addEdge(graph, { from: $("eFrom").value, to: $("eTo").value, relation: $("eRel").value, confidence: conf, date: $("eDate").value.trim(), note: $("eNote").value, sources: srcLabel || href ? [{ label: srcLabel, href }] : [] });
      status(r.added ? "Link added." : "That link was already on the map; the source was added to it.", "ok");
      for (const id of ["eSrc", "eHref", "eDate", "eNote"]) $(id).value = "";
      selected = { edge: r.edge.id }; save(); draw(false);
    } catch (e) { status(e.message, "err"); }
  });

  // ---------------------------------------------------------------- import, example, export
  $("fromCase").addEventListener("click", async () => {
    await Store.ready(); const entries = await Store.listEntries(caseId);
    if (!entries.length) { status("This case has no saved entries yet. Run a tool and press Save result to case, then try again.", "err"); return; }
    const r = N.absorb(graph, N.fromCase(entries, { vessels, tlds }));
    save(); draw(true);
    status(r.nodes || r.edges ? `Added ${r.nodes} entit${r.nodes === 1 ? "y" : "ies"} and ${r.edges} link${r.edges === 1 ? "" : "s"} from ${entries.length} case entr${entries.length === 1 ? "y" : "ies"}. Check each one: click it to see where it came from.` : "Nothing new: everything those entries record is already on the map.", "ok");
  });
  $("example").addEventListener("click", () => {
    if (graph.nodes.length && !confirm("Add the invented example to this map?")) return;
    const ex = { nodes: [
      { id: "x1", type: "organisation", label: "Northwind Maritime Ltd (invented)", sources: [{ label: "Company register extract (invented)" }] },
      { id: "x2", type: "vessel", label: "MV Kestrel Bay (invented)", ids: { imo: "IMO 0000000" }, sources: [{ label: "Ship register entry (invented)" }] },
      { id: "x3", type: "person", label: "A. Director (invented)", note: "A company officer named in the register. Invented for the example." },
      { id: "x4", type: "place", label: "Gulf of Oman (invented scene)" }, { id: "x5", type: "event", label: "Signal gap, 10–11 June 2026 (invented)" },
      { id: "x6", type: "domain", label: "northwind-maritime.example" }, { id: "x7", type: "ip", label: "203.0.113.7" } ],
      edges: [
      { from: "x1", to: "x2", relation: "owns", confidence: "confirmed", sources: [{ label: "Ship register entry (invented)" }] },
      { from: "x3", to: "x1", relation: "member_of", confidence: "confirmed", sources: [{ label: "Company register extract (invented)" }], note: "Listed as a director." },
      { from: "x2", to: "x5", relation: "took_part", confidence: "assessed", date: "2026-06-10", sources: [{ label: "Our reading of AIS positions (invented)" }] },
      { from: "x5", to: "x4", relation: "happened_at", confidence: "reported", sources: [{ label: "News report (invented)" }] },
      { from: "x1", to: "x6", relation: "owns", confidence: "unverified", note: "The site names the company; the registration details are hidden." },
      { from: "x6", to: "x7", relation: "resolves_to", confidence: "confirmed", date: "2026-12-10", sources: [{ label: "DNS lookup (invented)" }] } ] };
    const r = N.absorb(graph, ex); save(); draw(true); status(r.nodes || r.edges ? `Added the invented example: ${r.nodes} entities and ${r.edges} links.` : "The example is already on the map.", "ok");
  });
  $("clear").addEventListener("click", () => { if (!graph.nodes.length || !confirm(`Remove all ${graph.nodes.length} entities and ${graph.edges.length} links from this map? Export a copy first if you want to keep it.`)) return; graph = { nodes: [], edges: [] }; selected = null; save(); draw(false); status("The map is empty.", "ok"); });
  $("showUnverified").addEventListener("change", () => draw(false));
  $("fit").addEventListener("click", () => { userMoved = false; net.fit({ animation: true }); });
  const stem = () => `network-${(G.fold(caseTitle) || "case").replace(/\s+/g, "-").slice(0, 40)}-${new Date().toISOString().slice(0, 10)}`;
  function download(name, type, data) { const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })), a = el("a", { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); }
  const ready = () => { if (graph.nodes.length) return true; status("The map is empty.", "err"); return false; };
  $("expJson").addEventListener("click", () => ready() && download(stem() + ".json", "application/json", JSON.stringify({ ...N.toVisualsJSON({ ...graph, title: graph.title || caseTitle }), gelert: { format: "gelert-network", version: 1, nodes: graph.nodes, edges: graph.edges } }, null, 1)));
  $("expGraphml").addEventListener("click", () => ready() && download(stem() + ".graphml", "application/xml", N.toGraphML(graph)));
  $("expCsv").addEventListener("click", () => { if (!ready()) return; download(stem() + "-nodes.csv", "text/csv", N.toNodesCSV(graph)); setTimeout(() => download(stem() + "-edges.csv", "text/csv", N.toEdgesCSV(graph)), 400); });
  $("expPng").addEventListener("click", () => {
    if (!ready()) return;
    const src = $("graph").querySelector("canvas"), c = document.createElement("canvas"); c.width = src.width; c.height = src.height;
    const g = c.getContext("2d"); g.fillStyle = css("--bg"); g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0); c.toBlob((b) => download(stem() + ".png", "image/png", b), "image/png");
  });
  $("imp").addEventListener("change", async (ev) => {
    const f = ev.target.files[0]; ev.target.value = ""; if (!f) return;
    try {
      if (f.size > 30 * 1024 * 1024) throw new Error("That file is too large to be a network map.");
      const obj = JSON.parse(await f.text()), src = obj && obj.gelert && obj.gelert.format === "gelert-network" ? obj.gelert : obj && obj.format === "gelert-network" ? obj : null;
      if (!src) throw new Error("That file isn't a map exported from Gelert's network tool.");
      const r = N.absorb(graph, N.cleanGraph(src)); save(); draw(true); status(`Imported ${r.nodes} new entities and ${r.edges} new links.`, "ok");
    } catch (e) { status(e instanceof SyntaxError ? "That file isn't valid JSON." : e.message, "err"); }
  });

  // the dashboard can switch cases while this page is open: pick up the new case when the page is looked at again
  window.addEventListener("focus", async () => { const c = await currentCase(); if (c && c.id !== caseId) load(); });
  document.addEventListener("visibilitychange", async () => { if (document.visibilityState === "visible") { const c = await currentCase(); if (c && c.id !== caseId) load(); } });
  await load();
  status(Store.persistent ? "" : "This browser isn't letting the page keep anything. Export the map before you close the tab.", Store.persistent ? "" : "err");
})();
