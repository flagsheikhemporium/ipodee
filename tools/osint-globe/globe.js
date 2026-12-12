// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// OSINT Globe. A plain script: d3-geo and topojson-client are in vendor/. It loads only this site's own files.
// To add a country list, edit data/lists.json (see README). The map is data/world.json (see build/build_map.sh).
(function () {
  "use strict";
  const REPO = "https://github.com/Ghongha007/osint-globe";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const canvas = $("globe"), ctx = canvas.getContext("2d"), tip = $("tip");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const projection = d3.geoOrthographic().clipAngle(90).precision(0.3);
  const path = d3.geoPath(projection, ctx);
  const graticule = d3.geoGraticule10();
  const C = { ocean0: "#15293b", ocean1: "#0a141d", land: "#1c2b3a", landHover: "#2d4459", border: "rgba(255,255,255,.17)", list: "#2dd4bf", listHover: "#7ff0df",
    rim: "rgba(94,234,212,.4)", grat: "rgba(255,255,255,.05)", label: "#eafffb", halo: "rgba(4,18,16,.85)" };
  const S = { rot: [-78, -16], zoom: 1, size: 600, dpr: 1, hover: null, sel: null, spin: !reduceMotion, anim: null, vel: null };
  let features = [], land = null, borders = null, small = [], withList = [];
  const byId = new Map(), lists = new Map();
  const suggestUrl = (name) => `${REPO}/issues/new?template=country-request.yml&title=${encodeURIComponent("Country request: " + name)}&country=${encodeURIComponent(name)}`;
  const FREE = new Set(["CK", "NU"]), THE = new Set(["United Kingdom", "United States", "Netherlands"]);
  // the area a link such as #in points at; a badly formed link is ignored
  const fromHash = () => { try { const f = byId.get(decodeURIComponent(location.hash.slice(1)).toUpperCase()); return f && f.kind !== "none" ? f : null; } catch (_) { return null; } };
  const nice = (d) => { const [y, m, dd] = d.split("-").map(Number); return `${dd} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${y}`; };

  // ---------------------------------------------------------------- data
  Promise.all([fetch("data/world.json").then((r) => r.json()), fetch("data/lists.json").then((r) => r.json())]).then(([world, L]) => {
    const obj = world.objects.world;
    features = topojson.feature(world, obj).features;
    for (const f of features) {
      Object.assign(f, f.properties);                               // name, of, kind
      const polys = f.geometry.type === "MultiPolygon" ? f.geometry.coordinates.map((c) => ({ type: "Polygon", coordinates: c })) : [f.geometry];
      let main = polys[0], a = -1;                                  // the largest piece: where labels and the view centre go
      for (const p of polys) { const x = d3.geoArea(p); if (x > a) { a = x; main = p; } }
      f.centre = d3.geoCentroid(main); f.area = d3.geoArea(f); f.bounds = d3.geoBounds(f);
      byId.set(f.id, f);
    }
    for (const l of L.lists) if (byId.has(l.iso) && /^https:\/\/github\.com\//.test(l.repo)) lists.set(l.iso, l);
    withList = [...lists.keys()].map((id) => byId.get(id));
    small = features.filter((f) => f.kind !== "none" && f.area < 0.0006);   // too small to hit reliably: also matched by nearness
    land = topojson.merge(world, obj.geometries);
    borders = topojson.mesh(world, obj, (a, b) => a !== b);
    buildLists(L); buildSearch();
    const linked = fromHash();
    if (linked) { S.spin = false; select(linked, { fly: false }); }
    resize(); kick();
  }).catch(() => { $("card").innerHTML = `<p class="card-idle">The map could not be loaded. The lists are linked below.</p>`; document.querySelector(".stage").hidden = true; });

  // ---------------------------------------------------------------- drawing
  function resize() {
    const w = Math.round(canvas.getBoundingClientRect().width) || 600;
    S.size = w; S.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * S.dpr); canvas.height = Math.round(w * S.dpr);
    render();
  }
  const radius = () => S.size * 0.46 * S.zoom;
  function setProjection() { projection.translate([S.size / 2, S.size / 2]).scale(radius()).rotate([S.rot[0], S.rot[1], 0]); }
  const visible = (p) => d3.geoDistance(p, [-S.rot[0], -S.rot[1]]) < 1.45;        // on the near side, not at the very edge

  function render() {
    if (!land) return;
    setProjection();
    const w = S.size, c = w / 2, R = radius();
    ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0); ctx.clearRect(0, 0, w, w);
    const glow = ctx.createRadialGradient(c, c, R * 0.97, c, c, R * 1.085);       // a thin atmosphere
    glow.addColorStop(0, "rgba(45,212,191,.28)"); glow.addColorStop(1, "rgba(45,212,191,0)");
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(c, c, R * 1.085, 0, 7); ctx.fill();
    const sea = ctx.createRadialGradient(c - R * 0.35, c - R * 0.4, R * 0.05, c, c, R);
    sea.addColorStop(0, C.ocean0); sea.addColorStop(1, C.ocean1);
    ctx.beginPath(); path({ type: "Sphere" }); ctx.fillStyle = sea; ctx.fill();
    ctx.beginPath(); path(graticule); ctx.strokeStyle = C.grat; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); path(land); ctx.fillStyle = C.land; ctx.fill();
    if (S.hover && !lists.has(S.hover.id)) { ctx.beginPath(); path(S.hover); ctx.fillStyle = C.landHover; ctx.fill(); }
    for (const f of withList) { ctx.beginPath(); path(f); ctx.fillStyle = f === S.hover ? C.listHover : C.list; ctx.globalAlpha = 0.88; ctx.fill(); ctx.globalAlpha = 1; }
    ctx.beginPath(); path(borders); ctx.strokeStyle = C.border; ctx.lineWidth = 0.6; ctx.stroke();
    ctx.strokeStyle = "rgba(4,30,27,.7)"; ctx.lineWidth = 0.9; ctx.lineJoin = "round";             // a dark edge, so neighbouring lists stay distinct
    for (const f of withList) { ctx.beginPath(); path(f); ctx.stroke(); }
    if (S.sel) { ctx.beginPath(); path(S.sel); ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.8; ctx.lineJoin = "round"; ctx.stroke(); }
    ctx.beginPath(); path({ type: "Sphere" }); ctx.strokeStyle = C.rim; ctx.lineWidth = 1; ctx.stroke();
    ctx.font = `600 ${Math.round(clamp(11 + S.zoom, 12, 15))}px Inter, system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    const placed = [], lh = Math.round(clamp(11 + S.zoom, 12, 15)) + 4;           // names on the countries that have a list;
    for (const f of withList) {                                                   // a name that would overlap another moves a line up
      if (!visible(f.centre)) continue;                                           // or down, or is left out (the country stays teal)
      const p = projection(f.centre); if (!p) continue;
      const w = ctx.measureText(f.name).width + 6;
      const at = [0, -lh, lh].map((dy) => [p[0], p[1] + dy]).find(([x, y]) => !placed.some((b) => Math.abs(b[0] - x) < (b[2] + w) / 2 && Math.abs(b[1] - y) < lh));
      if (!at) continue;
      placed.push([at[0], at[1], w]);
      ctx.lineWidth = 3; ctx.strokeStyle = C.halo; ctx.strokeText(f.name, at[0], at[1]); ctx.fillStyle = C.label; ctx.fillText(f.name, at[0], at[1]);
    }
  }

  // one animation loop, running only while something moves
  let running = false, last = 0;
  function kick() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(tick); } }
  function tick(t) {
    const dt = Math.min(50, t - last); last = t; let again = false;
    if (S.anim) { again = S.anim(t); if (!again) S.anim = null; }
    else if (S.vel) {                                                              // coasting after a drag
      S.rot = [S.rot[0] + S.vel[0] * dt, clamp(S.rot[1] + S.vel[1] * dt, -80, 80)];
      const k = Math.pow(0.94, dt / 16); S.vel = [S.vel[0] * k, S.vel[1] * k];
      again = Math.hypot(S.vel[0], S.vel[1]) > 0.002; if (!again) S.vel = null;
    } else if (S.spin) { S.rot = [S.rot[0] + dt * 0.006, S.rot[1]]; again = true; }
    render();
    if (again) requestAnimationFrame(tick); else running = false;
  }
  function flyTo(f) {
    const zoom = clamp(0.55 / Math.sqrt(f.area), 1, 4.2), to = [-f.centre[0], clamp(-f.centre[1], -80, 80)];
    if (reduceMotion) { S.rot = to; S.zoom = zoom; render(); return; }
    const from = S.rot.slice(), z0 = S.zoom, d = ((to[0] - from[0] + 540) % 360) - 180, t0 = performance.now();
    S.vel = null;
    S.anim = (t) => { const x = Math.min(1, (t - t0) / 850), k = 1 - Math.pow(1 - x, 3);
      S.rot = [from[0] + d * k, from[1] + (to[1] - from[1]) * k]; S.zoom = z0 + (zoom - z0) * k; return x < 1; };
    kick();
  }

  // ---------------------------------------------------------------- picking
  function inBounds(f, p) {
    const [[w, s], [e, n]] = f.bounds; if (p[1] < s || p[1] > n) return false;
    return w <= e ? p[0] >= w && p[0] <= e : p[0] >= w || p[0] <= e;               // w > e: the area crosses the 180th meridian
  }
  function pick(x, y) {
    const c = S.size / 2; if (Math.hypot(x - c, y - c) > radius()) return null;
    setProjection();
    const p = projection.invert([x, y]); if (!p || isNaN(p[0])) return null;
    for (const f of features) if (inBounds(f, p) && d3.geoContains(f, p)) return f.kind === "none" ? null : f;
    let best = null, bd = 14;                                                      // small islands and city states: the nearest within 14 px
    for (const f of small) { if (!visible(f.centre)) continue; const q = projection(f.centre), d = Math.hypot(q[0] - x, q[1] - y); if (d < bd) { bd = d; best = f; } }
    return best;
  }

  // ---------------------------------------------------------------- the card
  function card(f) {
    const l = lists.get(f.id), el = $("card");
    if (l) {
      el.innerHTML = `<h2>${esc(f.name)}</h2><p class="sub">${l.sources ? `${esc(l.sources)} sources` : "Source list"}${l.checked ? ` · checked ${esc(nice(l.checked))}` : ""}</p>
        ${l.topics ? `<ul class="topics">${l.topics.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}
        <a class="btn primary" href="${esc(l.repo)}">Open the ${esc(f.name)} list</a>
        <p class="also">Or click ${esc(f.name)} again on the globe.</p>`;
      return;
    }
    const owner = f.of && [...lists.values()].find((x) => x.name === f.of);
    el.innerHTML = `<h2>${esc(f.name)}</h2><p class="sub">${!f.of ? "" : FREE.has(f.id) ? `Self-governing, in free association with ${esc(f.of)}. ` : `A territory linked to ${esc(THE.has(f.of) ? "the " + f.of : f.of)}. `}No list yet.</p>
      <a class="btn ghost" href="${esc(suggestUrl(f.name))}">Suggest a list for ${esc(f.name)}</a>
      <p class="also">${owner ? `The <a href="${esc(owner.repo)}">${esc(owner.name)} list</a> may cover some of its records. ` : ""}Know its sources?
        <a href="${REPO}/blob/main/docs/how-a-list-is-built.md">Start the list yourself</a>.</p>`;
  }
  function select(f, o = {}) {
    if (!f) return;
    if (S.sel === f && lists.has(f.id) && o.again) { window.open(lists.get(f.id).repo, "_blank", "noopener"); return; }   // a second click opens the list
    S.sel = f; S.spin = false; card(f);
    try { history.replaceState(null, "", "#" + f.id.toLowerCase()); } catch (_) { /* fine */ }
    if (o.fly === false) { S.rot = [-f.centre[0], clamp(-f.centre[1], -80, 80)]; S.zoom = clamp(0.55 / Math.sqrt(f.area), 1, 4.2); render(); } else flyTo(f);
  }

  // ---------------------------------------------------------------- pointer, wheel, keys
  const pts = new Map(); let drag = null, pinch = null, track = null;
  const local = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); S.spin = false; S.vel = null; S.anim = null;
    if (pts.size === 1) { drag = { x: e.clientX, y: e.clientY, rot: S.rot.slice(), moved: false }; track = { x: e.clientX, y: e.clientY, t: performance.now(), v: [0, 0] }; }
    else if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), zoom: S.zoom }; drag = null; }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; S.zoom = clamp(pinch.zoom * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d, 1, 6); render(); return; }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 4) drag.moved = true;
      const k = 57.3 / radius();                                                    // degrees per pixel: the point under the finger follows it
      S.rot = [drag.rot[0] + dx * k, clamp(drag.rot[1] - dy * k, -80, 80)];
      const now = performance.now(), dt = Math.max(1, now - track.t);
      track = { x: e.clientX, y: e.clientY, t: now, v: [(e.clientX - track.x) * k / dt, -(e.clientY - track.y) * k / dt] };
      hideTip(); render(); return;
    }
    if (e.pointerType === "mouse") { const [x, y] = local(e), f = pick(x, y); if (f !== S.hover) { S.hover = f; render(); } showTip(f, x, y); }
  });
  function release(e) {
    const was = drag; pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
    if (!was || pts.size) { drag = null; return; }
    drag = null;
    if (!was.moved) { const [x, y] = local(e); const f = pick(x, y); if (f) select(f, { again: true }); return; }
    if (!reduceMotion && track && performance.now() - track.t < 80 && Math.hypot(track.v[0], track.v[1]) > 0.01) { S.vel = track.v; kick(); }
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", (e) => { pts.delete(e.pointerId); drag = null; pinch = null; });
  canvas.addEventListener("pointerleave", () => { if (S.hover) { S.hover = null; render(); } hideTip(); });
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); S.spin = false; S.anim = null; S.zoom = clamp(S.zoom * Math.exp(-e.deltaY * 0.0015), 1, 6); render(); }, { passive: false });
  canvas.addEventListener("keydown", (e) => {
    const step = 12 / S.zoom, k = e.key;
    if (k === "ArrowLeft") S.rot[0] += step; else if (k === "ArrowRight") S.rot[0] -= step;
    else if (k === "ArrowUp") S.rot[1] = clamp(S.rot[1] - step, -80, 80); else if (k === "ArrowDown") S.rot[1] = clamp(S.rot[1] + step, -80, 80);
    else if (k === "+" || k === "=") S.zoom = clamp(S.zoom * 1.3, 1, 6); else if (k === "-") S.zoom = clamp(S.zoom / 1.3, 1, 6);
    else if (k === "Enter" && S.sel && lists.has(S.sel.id)) { window.open(lists.get(S.sel.id).repo, "_blank", "noopener"); return; }   // as a second click does
    else return;
    e.preventDefault(); S.spin = false; S.anim = null; render();
  });
  $("zin").onclick = () => { S.spin = false; S.zoom = clamp(S.zoom * 1.4, 1, 6); render(); };
  $("zout").onclick = () => { S.spin = false; S.zoom = clamp(S.zoom / 1.4, 1, 6); render(); };
  function showTip(f, x, y) {
    if (!f) { hideTip(); canvas.style.cursor = ""; return; }
    const l = lists.get(f.id);
    tip.innerHTML = `<b>${esc(f.name)}</b> ${l ? `<span class="has">· ${l.sources ? esc(l.sources) + " sources" : "list"}</span>` : `<span>· no list yet</span>`}`;
    tip.style.left = canvas.offsetLeft + x + "px"; tip.style.top = canvas.offsetTop + y + "px"; tip.hidden = false; canvas.style.cursor = "pointer";
  }
  function hideTip() { tip.hidden = true; }
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener("hashchange", () => { const f = fromHash(); if (f && f !== S.sel) select(f); });

  // ---------------------------------------------------------------- lists and search
  function buildLists(L) {
    const all = [...lists.values()], n = all.reduce((a, l) => a + (l.sources || 0), 0);
    $("stats").textContent = `${all.length} country lists so far, ${n.toLocaleString("en")} checked sources.`;
    $("lists").innerHTML = all.map((l) => `<li><a href="${esc(l.repo)}" data-id="${esc(l.iso)}">${esc(l.name)}${l.sources ? ` <span>${esc(l.sources)}</span>` : ""}</a></li>`).join("");
    for (const a of $("lists").querySelectorAll("a")) {                            // pointing at a chip shows the country on the globe
      const show = () => { const f = byId.get(a.dataset.id); if (f && S.sel !== f) { S.spin = false; S.hover = f; flyTo(f); } };
      const clear = () => { if (S.hover) { S.hover = null; render(); } };
      a.addEventListener("mouseenter", show); a.addEventListener("focus", show); a.addEventListener("mouseleave", clear); a.addEventListener("blur", clear);
    }
  }
  function buildSearch() {
    const q = $("q"), box = $("results"), all = features.filter((f) => f.kind !== "none").sort((a, b) => a.name.localeCompare(b.name));
    let shown = [], at = -1;
    const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const ALIAS = { TR: "turkey", GB: "uk britain england scotland wales", US: "usa america", CI: "ivory coast", MM: "burma", CZ: "czech republic", SZ: "swaziland", CV: "cape verde",
      TL: "east timor", KP: "dprk", KR: "rok", AE: "uae emirates", CD: "drc congo-kinshasa", CG: "congo-brazzaville", VA: "vatican", MK: "macedonia", NL: "holland", MU: "chagos" };   // other names people type
    const alias = (f) => " " + (ALIAS[f.id] || "");
    function draw() {
      box.innerHTML = shown.map((f, i) => `<li role="option" id="r${i}" aria-selected="${i === at}"><span>${esc(f.name)}</span>${lists.has(f.id) ? `<span class="has">list</span>` : `<span class="none">no list yet</span>`}</li>`).join("");
      box.hidden = !shown.length; q.setAttribute("aria-expanded", String(!!shown.length)); if (at >= 0) q.setAttribute("aria-activedescendant", "r" + at); else q.removeAttribute("aria-activedescendant");
    }
    function choose(f) { shown = []; at = -1; draw(); q.value = f.name; select(f); }
    q.addEventListener("input", () => {
      const s = fold(q.value.trim());
      shown = !s ? [] : [...all.filter((f) => fold(f.name).startsWith(s)), ...all.filter((f) => !fold(f.name).startsWith(s) && (fold(f.name).includes(s) || alias(f).includes(" " + s)))].slice(0, 8);
      at = shown.length ? 0 : -1; draw();
    });
    q.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" && shown.length) { at = (at + 1) % shown.length; draw(); e.preventDefault(); }
      else if (e.key === "ArrowUp" && shown.length) { at = (at - 1 + shown.length) % shown.length; draw(); e.preventDefault(); }
      else if (e.key === "Enter" && shown[at]) { choose(shown[at]); e.preventDefault(); }
      else if (e.key === "Escape") { shown = []; at = -1; draw(); }
    });
    box.addEventListener("pointerdown", (e) => { const li = e.target.closest("li"), f = li && shown[+li.id.slice(1)]; if (f) { e.preventDefault(); choose(f); } });
    q.addEventListener("blur", () => setTimeout(() => { shown = []; at = -1; draw(); }, 120));
  }
  window.__GLOBE_TEST = { S, pick, select, render, byId, lists, project: (p) => { setProjection(); return projection(p); } };   // used by the tests
})();
