// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// network: the ontology and the graph logic, with no page in it. Runs in the browser and in Node (tests).
// A graph is entities and links of fixed types. Every link carries its sources and how sure it is; nothing is
// inferred. The one exception is a fact of format (a link's host is the domain in it), which says so as its source.
(function (root, factory) {
  const N = factory(root.Gelert || (typeof require === "function" ? require("../../core.js") : null));
  if (typeof module === "object" && module.exports) module.exports = N; else root.Net = N;
})(typeof self !== "undefined" ? self : this, function (G) {
  "use strict";
  // ---------------------------------------------------------------- the ontology
  const TYPES = {
    person: { label: "Person", shape: "dot", color: "#f4a3c0", key: null },
    organisation: { label: "Organisation", shape: "triangle", color: "#e9bd62", key: null },
    vessel: { label: "Vessel", shape: "diamond", color: "#7ccbf2", key: "imo" },
    aircraft: { label: "Aircraft", shape: "triangleDown", color: "#9fd3ff", key: "registration" },
    place: { label: "Place", shape: "square", color: "#c5e86c", key: "coords" },
    event: { label: "Event", shape: "star", color: "#ff9e7a", key: null },
    account: { label: "Online account", shape: "dot", color: "#b9a2ff", key: "handle" },
    domain: { label: "Domain", shape: "hexagon", color: "#57e39f", key: "domain" },
    url: { label: "Web page", shape: "hexagon", color: "#8fe9bf", key: "url" },
    ip: { label: "IP address", shape: "hexagon", color: "#3fbf8a", key: "ip" },
    file: { label: "File", shape: "box", color: "#dfe9e3", key: "sha256" },
    indicator: { label: "Other indicator", shape: "ellipse", color: "#9db3a6", key: "value" },
  };
  // A relation can be directed ("A owns B") or not ("A and B were in contact"). `from`/`to` list the entity types it
  // usually joins; a link outside them is allowed but flagged, because an odd pairing is often a mistake.
  const ANY = Object.keys(TYPES);
  const RELATIONS = {
    owns: { label: "owns", directed: true, from: ["person", "organisation"], to: ["organisation", "vessel", "aircraft", "domain", "account", "place"] },
    operates: { label: "operates or manages", directed: true, from: ["person", "organisation"], to: ["vessel", "aircraft", "domain", "ip", "account", "place"] },
    member_of: { label: "works for or is part of", directed: true, from: ["person", "organisation"], to: ["organisation"] },
    controls: { label: "runs the account", directed: true, from: ["person", "organisation"], to: ["account"] },
    based_at: { label: "is based at", directed: true, from: ["person", "organisation", "vessel", "aircraft"], to: ["place"] },
    was_at: { label: "was at", directed: true, from: ["person", "vessel", "aircraft", "file"], to: ["place", "event"] },
    took_part: { label: "took part in", directed: true, from: ["person", "organisation", "vessel", "aircraft", "account"], to: ["event"] },
    happened_at: { label: "happened at", directed: true, from: ["event"], to: ["place"] },
    published: { label: "posted or published", directed: true, from: ["person", "organisation", "account", "domain"], to: ["file", "url"] },
    appears_in: { label: "appears in", directed: true, from: ANY, to: ["file", "url"] },
    on_domain: { label: "is on the domain", directed: true, from: ["url", "account"], to: ["domain"] },
    resolves_to: { label: "resolves to", directed: true, from: ["domain"], to: ["ip"] },
    hosted_on: { label: "is hosted on", directed: true, from: ["domain", "url"], to: ["ip", "organisation"] },
    associated: { label: "is associated with", directed: true, from: ["indicator", "file", "domain", "ip", "url"], to: ANY },
    in_contact: { label: "were in contact", directed: false, from: ANY, to: ANY },
    met: { label: "met or were side by side", directed: false, from: ["person", "vessel", "aircraft"], to: ["person", "vessel", "aircraft"] },
    linked: { label: "are linked (say how in the note)", directed: false, from: ANY, to: ANY },
  };
  const CONFIDENCE = {
    confirmed: "Confirmed: an official record or the primary source says so",
    reported: "Reported: a named secondary source says so",
    assessed: "Assessed: our own reading of the evidence",
    unverified: "Unverified: a lead, not yet checked",
  };

  // ---------------------------------------------------------------- cleaning (everything from a file or an import passes here)
  const str = (v, n) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n);
  const okHref = (h) => { const t = str(h, 2000); if (!t) return ""; try { const u = new URL(t); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : ""; } catch (_) { return ""; } };
  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  function cleanSource(s) { const o = s && typeof s === "object" ? s : {}; const label = str(o.label, 300), href = okHref(o.href), note = str(o.note, 2000); return label || href || note ? { label: label || (href ? new URL(href).hostname : "Note"), href, note } : null; }
  function cleanNode(n) {
    const o = n && typeof n === "object" ? n : {};
    const ids = {}; for (const [k, v] of Object.entries(o.ids && typeof o.ids === "object" ? o.ids : {}).slice(0, 12)) { const kk = str(k, 40), vv = str(v, 300); if (kk && vv) ids[kk] = vv; }
    return { id: str(o.id, 60) || uid("n"), type: TYPES[o.type] ? o.type : "indicator", label: str(o.label, 200) || "Unnamed", ids, note: str(o.note, 4000),
      sources: (Array.isArray(o.sources) ? o.sources : []).map(cleanSource).filter(Boolean).slice(0, 30), origin: str(o.origin, 200) };
  }
  function cleanEdge(e) {
    const o = e && typeof e === "object" ? e : {};
    return { id: str(o.id, 60) || uid("l"), from: str(o.from, 60), to: str(o.to, 60), relation: RELATIONS[o.relation] ? o.relation : "linked", confidence: CONFIDENCE[o.confidence] ? o.confidence : "unverified",
      date: /^\d{4}(-\d{2}(-\d{2})?)?$/.test(str(o.date, 10)) ? str(o.date, 10) : "", note: str(o.note, 4000),
      sources: (Array.isArray(o.sources) ? o.sources : []).map(cleanSource).filter(Boolean).slice(0, 30), origin: str(o.origin, 200) };
  }
  function cleanGraph(g) {
    const o = g && typeof g === "object" ? g : {};
    const nodes = (Array.isArray(o.nodes) ? o.nodes : []).slice(0, 3000).map(cleanNode), ids = new Set(), keep = [];
    for (const n of nodes) if (!ids.has(n.id)) { ids.add(n.id); keep.push(n); }
    const edges = (Array.isArray(o.edges) ? o.edges : []).slice(0, 10000).map(cleanEdge).filter((e) => ids.has(e.from) && ids.has(e.to));
    return { format: "gelert-network", version: 1, title: str(o.title, 200), nodes: keep, edges };
  }

  // ---------------------------------------------------------------- checks
  // A link with no source is not a link: it is a question. Problems are reported, never fixed silently.
  function problems(g) {
    const out = [], byId = new Map(g.nodes.map((n) => [n.id, n]));
    for (const e of g.edges) {
      const a = byId.get(e.from), b = byId.get(e.to), r = RELATIONS[e.relation], name = `${a ? a.label : "?"} ${r.label} ${b ? b.label : "?"}`;
      if (!e.sources.length && e.confidence !== "unverified") out.push({ edge: e.id, text: `“${name}” has no source. Add one, or mark the link as unverified.` });
      if (a && b && (!r.from.includes(a.type) || !r.to.includes(b.type))) out.push({ edge: e.id, text: `“${name}” joins a ${TYPES[a.type].label.toLowerCase()} and a ${TYPES[b.type].label.toLowerCase()}, which this relation doesn't usually do. Check it's the right relation.`, soft: true });
    }
    const seen = new Map();
    for (const n of g.nodes) { const k = keyOf(n); if (k && seen.has(k)) out.push({ node: n.id, text: `“${n.label}” and “${seen.get(k).label}” have the same ${TYPES[n.type].key}. Merge them if they are the same ${TYPES[n.type].label.toLowerCase()}.`, soft: true }); else if (k) seen.set(k, n); }
    return out;
  }
  const keyOf = (n) => { const k = TYPES[n.type].key; const v = k && (n.ids[k] || (["domain", "ip", "url", "indicator"].includes(n.type) ? n.label : "")); return v ? `${n.type}:${String(v).toLowerCase()}` : ""; };

  // ---------------------------------------------------------------- editing
  function addNode(g, n) {
    const c = cleanNode(n), k = keyOf(c);
    const same = g.nodes.find((x) => (k && keyOf(x) === k) || (!k && x.type === c.type && x.label.toLowerCase() === c.label.toLowerCase()));
    if (same) { for (const s of c.sources) if (!same.sources.some((x) => x.label === s.label && x.href === s.href)) same.sources.push(s); for (const [kk, v] of Object.entries(c.ids)) if (!same.ids[kk]) same.ids[kk] = v; return { node: same, added: false }; }
    g.nodes.push(c); return { node: c, added: true };
  }
  function addEdge(g, e) {
    const c = cleanEdge(e);
    if (!g.nodes.some((n) => n.id === c.from) || !g.nodes.some((n) => n.id === c.to)) throw new Error("Both ends of a link must be entities in the map.");
    const same = g.edges.find((x) => x.relation === c.relation && ((x.from === c.from && x.to === c.to) || (!RELATIONS[c.relation].directed && x.from === c.to && x.to === c.from)) && (x.date || "") === (c.date || ""));
    if (same) { for (const s of c.sources) if (!same.sources.some((x) => x.label === s.label && x.href === s.href)) same.sources.push(s); const rank = ["unverified", "assessed", "reported", "confirmed"]; if (rank.indexOf(c.confidence) > rank.indexOf(same.confidence)) same.confidence = c.confidence; return { edge: same, added: false }; }
    g.edges.push(c); return { edge: c, added: true };
  }
  function removeNode(g, id) { g.nodes = g.nodes.filter((n) => n.id !== id); g.edges = g.edges.filter((e) => e.from !== id && e.to !== id); }
  function removeEdge(g, id) { g.edges = g.edges.filter((e) => e.id !== id); }
  function merge(g, keepId, goneId) {
    const keep = g.nodes.find((n) => n.id === keepId), gone = g.nodes.find((n) => n.id === goneId); if (!keep || !gone || keep === gone) return;
    for (const s of gone.sources) if (!keep.sources.some((x) => x.label === s.label && x.href === s.href)) keep.sources.push(s);
    for (const [k, v] of Object.entries(gone.ids)) if (!keep.ids[k]) keep.ids[k] = v;
    if (gone.note) keep.note = [keep.note, gone.note].filter(Boolean).join("\n");
    for (const e of g.edges) { if (e.from === goneId) e.from = keepId; if (e.to === goneId) e.to = keepId; }
    removeNode(g, goneId);
  }

  // ---------------------------------------------------------------- from a Gelert case file
  // Reads the entries saved by the dashboard and proposes entities and links. It uses only what an entry records:
  // the file it checked (with its hash), the value typed in, the vessel list's own fields, a position in a photo's
  // metadata, and the indicators in a result. Each proposal names the entry it came from.
  function fromCase(entries, ctx) {
    const c = ctx || {}, g = { nodes: [], edges: [] }, entrySrc = (e, i) => ({ label: `Case entry ${i + 1}: ${e.tool.name || "note"}, ${e.at.slice(0, 10)}`, href: "", note: e.input && e.input.sha256 ? `SHA-256 ${e.input.sha256}` : "" });
    const vessels = c.vessels || [];
    const vesselNode = (v, src) => {
      const ids = {}; for (const k of ["imo", "mmsi", "call_sign", "hull_number"]) if (v[k]) ids[k] = v[k];
      const list = { label: `china-state-vessels, row ${v.id}`, href: `https://github.com/OSINT-JOURNO/china-state-vessels`, note: [v.label_source && `Label: ${v.label_source}`, v.confidence && `Confidence: ${v.confidence}`].filter(Boolean).join(" · ") };
      const vn = addNode(g, { type: "vessel", label: v.name_en, ids, note: [G && G.CATEGORY[v.category], v.type_or_class].filter(Boolean).join(" · "), sources: [src, list], origin: src.label }).node;
      // the dataset's own fields become links, with the dataset row and its sources as the source
      if (v.operator) { const org = addNode(g, { type: "organisation", label: v.operator.replace(/\s*\(.*$/, "").slice(0, 120), sources: [list], origin: src.label }).node; addEdge(g, { from: org.id, to: vn.id, relation: "operates", confidence: v.confidence && /^high/.test(v.confidence) ? "reported" : "assessed", sources: [list], note: v.operator.length > 120 || /\(/.test(v.operator) ? v.operator : "", origin: src.label }); }
      if (v.home_port) { const p = addNode(g, { type: "place", label: v.home_port, sources: [list], origin: src.label }).node; addEdge(g, { from: vn.id, to: p.id, relation: "based_at", confidence: "reported", sources: [list], origin: src.label }); }
      return vn;
    };
    (entries || []).forEach((e, i) => {
      const src = entrySrc(e, i), t = e.tool.id, inp = e.input || {};
      let fileNode = null;
      if (inp.kind === "file" && inp.name) fileNode = addNode(g, { type: "file", label: inp.name, ids: inp.sha256 ? { sha256: inp.sha256 } : {}, note: inp.size != null ? `${G ? G.fmtBytes(inp.size) : inp.size + " bytes"}` : "", sources: [src], origin: src.label }).node;
      if ((t === "vessels" || t === "id-decoder") && inp.kind === "text" && G) for (const m of G.matchVessels(inp.text, vessels).slice(0, 5)) vesselNode(m.vessel, src);
      if (t === "photo-details" && fileNode) {
        const pos = /Position: (-?\d{1,2}\.\d+), (-?\d{1,3}\.\d+)/.exec(e.text || "");
        if (pos) { const label = `${(+pos[1]).toFixed(5)}, ${(+pos[2]).toFixed(5)}`, p = addNode(g, { type: "place", label, ids: { coords: label }, sources: [src], origin: src.label }).node; addEdge(g, { from: fileNode.id, to: p.id, relation: "was_at", confidence: "unverified", sources: [{ label: "The file's own metadata", href: "", note: "A position in metadata is where the device thought it was, and it can be edited." }, src], origin: src.label }); }
      }
      if ((t === "pivot" || t === "extract") && G) {
        const items = t === "pivot" ? G.parseIndicator(inp.text || "").map((r) => ({ type: r.type, value: r.value, host: r.host })) : G.extractIndicators(e.text || "", { tlds: c.tlds, hosts: false }).items.map((r) => ({ type: r.type, value: r.value }));
        for (const it of items.slice(0, 200)) {
          const type = it.type === "ipv4" || it.type === "ipv6" ? "ip" : it.type === "domain" ? "domain" : it.type === "url" ? "url" : it.type === "coords" ? "place" : it.type === "email" ? null : "indicator";
          if (!type) continue;                                          // email addresses point at people: add them by hand if they matter
          const n = addNode(g, { type, label: it.value, ids: TYPES[type].key ? { [TYPES[type].key]: it.value } : {}, sources: [src], origin: src.label }).node;
          if (type === "url") { let host = it.host; if (!host) try { host = new URL(it.value).hostname; } catch (_) { host = ""; }
            if (host) { const d = addNode(g, { type: G.parseIPv4(host) || G.parseIPv6(host) ? "ip" : "domain", label: host, sources: [src], origin: src.label }).node; addEdge(g, { from: n.id, to: d.id, relation: d.type === "ip" ? "hosted_on" : "on_domain", confidence: "confirmed", sources: [{ label: "The address itself", href: "", note: "The host is part of the link." }], origin: src.label }); } }
        }
      }
    });
    return g;
  }
  // Adds proposals to a graph, skipping what is already there; returns how many entities and links were new.
  function absorb(g, proposal) {
    const map = new Map(); let nodes = 0, edges = 0;
    for (const n of proposal.nodes) { const r = addNode(g, n); map.set(n.id, r.node.id); if (r.added) nodes++; }
    for (const e of proposal.edges) { const r = addEdge(g, { ...e, id: undefined, from: map.get(e.from), to: map.get(e.to) }); if (r.added) edges++; }
    return { nodes, edges };
  }

  // ---------------------------------------------------------------- export
  const typeLabel = (t) => TYPES[t].label, relLabel = (r) => RELATIONS[r].label;
  const ONE = { person: "person", organisation: "organisation", vessel: "vessel", aircraft: "aircraft", place: "place", event: "event", account: "online account", domain: "domain", url: "web page", ip: "IP address", file: "file", indicator: "other indicator" };
  const MANY = { person: "people", organisation: "organisations", vessel: "vessels", aircraft: "aircraft", place: "places", event: "events", account: "online accounts", domain: "domains", url: "web pages", ip: "IP addresses", file: "files", indicator: "other indicators" };
  function summary(g) {
    const counts = {}; for (const n of g.nodes) counts[n.type] = (counts[n.type] || 0) + 1;
    const parts = Object.keys(TYPES).filter((t) => counts[t]).map((t) => `${counts[t]} ${(counts[t] === 1 ? ONE : MANY)[t]}`);
    const unsourced = g.edges.filter((e) => !e.sources.length).length;
    return `${g.nodes.length} entit${g.nodes.length === 1 ? "y" : "ies"} and ${g.edges.length} link${g.edges.length === 1 ? "" : "s"}${parts.length ? ` (${parts.join(", ")})` : ""}.${unsourced ? ` ${unsourced} link${unsourced === 1 ? " has" : "s have"} no source yet.` : ""}`;
  }
  const linkLines = (g) => { const byId = new Map(g.nodes.map((n) => [n.id, n])); return g.edges.map((e) => `${byId.get(e.from).label} ${relLabel(e.relation)} ${byId.get(e.to).label}${e.date ? ` (${e.date})` : ""} · ${e.confidence} · ${e.sources.length ? e.sources.map((s) => s.label + (s.href ? ` <${s.href}>` : "")).join("; ") : "no source"}`); };
  // the osint-visuals network-graph format, so a map made here can be published with that skill
  function toVisualsJSON(g) {
    const records = {}, rec = (id, label, status, sources, fields, uncertainty) => { records[id] = { label, status, sources: sources.map((s) => ({ label: s.label, ...(s.href ? { href: s.href } : {}), ...(s.note ? { quote: s.note } : {}) })), ...(fields ? { fields } : {}), ...(uncertainty ? { uncertainty } : {}) }; return id; };
    return { schema_version: 1, title: g.title || "Untitled network", subtitle: "Made with Gelert", handling: "WORKING MAP · CHECK EVERY LINK BEFORE PUBLISHING",
      scope_note: "Entities and links were entered or proposed in Gelert. Each link shows its sources and confidence. Nothing in this map is inferred.",
      types: Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [k, { label: v.label, shape: v.shape }])),
      relations: Object.fromEntries(Object.entries(RELATIONS).map(([k, v]) => [k, { label: v.label, default: true }])),
      nodes: g.nodes.map((n) => ({ id: n.id, label: n.label, kind: n.type, records: n.sources.length ? [rec("n-" + n.id, n.label, "recorded", n.sources, Object.keys(n.ids).length ? n.ids : null, null)] : [], ...(n.note ? { details: n.note } : {}) })),
      edges: g.edges.map((e) => ({ id: e.id, from: e.from, to: e.to, relation: e.relation, directed: RELATIONS[e.relation].directed, records: [rec("e-" + e.id, `${relLabel(e.relation)}${e.date ? `, ${e.date}` : ""}`, e.confidence === "confirmed" || e.confidence === "reported" ? "recorded" : "review", e.sources.length ? e.sources : [{ label: "No source yet", note: "" }], { confidence: e.confidence, ...(e.date ? { date: e.date } : {}) }, e.note ? [e.note] : null)] })),
      records };
  }
  const xml = (s) => String(s).replace(/[<>&"']/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[ch]));
  function toGraphML(g) {
    const keys = [["type", "node"], ["note", "node"], ["relation", "edge"], ["confidence", "edge"], ["date", "edge"], ["sources", "edge"], ["note", "edge"]];
    return `<?xml version="1.0" encoding="UTF-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns">\n` + keys.map(([k, f]) => `  <key id="${f[0]}_${k}" for="${f}" attr.name="${k}" attr.type="string"/>`).join("\n") +
      `\n  <key id="label" for="node" attr.name="label" attr.type="string"/>\n  <graph id="G" edgedefault="directed">\n` +
      g.nodes.map((n) => `    <node id="${xml(n.id)}"><data key="label">${xml(n.label)}</data><data key="n_type">${xml(typeLabel(n.type))}</data><data key="n_note">${xml(n.note)}</data></node>`).join("\n") + "\n" +
      g.edges.map((e) => `    <edge id="${xml(e.id)}" source="${xml(e.from)}" target="${xml(e.to)}"><data key="e_relation">${xml(relLabel(e.relation))}</data><data key="e_confidence">${xml(e.confidence)}</data><data key="e_date">${xml(e.date)}</data><data key="e_sources">${xml(e.sources.map((s) => s.label + (s.href ? " " + s.href : "")).join("; "))}</data><data key="e_note">${xml(e.note)}</data></edge>`).join("\n") +
      `\n  </graph>\n</graphml>\n`;
  }
  const csvCell = (v) => { const t = String(v ?? ""), safe = /^[=+\-@\t\r]/.test(t) ? "'" + t : t; return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
  const toNodesCSV = (g) => ["Id,Label,Type,Identifiers,Note,Sources", ...g.nodes.map((n) => [n.id, n.label, typeLabel(n.type), Object.entries(n.ids).map(([k, v]) => `${k}: ${v}`).join("; "), n.note, n.sources.map((s) => s.label + (s.href ? " " + s.href : "")).join("; ")].map(csvCell).join(","))].join("\r\n") + "\r\n";
  const toEdgesCSV = (g) => ["Source,Target,Type,Label,Confidence,Date,Sources,Note", ...g.edges.map((e) => [e.from, e.to, RELATIONS[e.relation].directed ? "Directed" : "Undirected", relLabel(e.relation), e.confidence, e.date, e.sources.map((s) => s.label + (s.href ? " " + s.href : "")).join("; "), e.note].map(csvCell).join(","))].join("\r\n") + "\r\n";

  return { TYPES, RELATIONS, CONFIDENCE, cleanGraph, cleanNode, cleanEdge, problems, addNode, addEdge, removeNode, removeEdge, merge, fromCase, absorb, summary, linkLines, toVisualsJSON, toGraphML, toNodesCSV, toEdgesCSV, keyOf };
});
