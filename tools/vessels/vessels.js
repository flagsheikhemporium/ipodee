// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// vessel-list page: searches the china-state-vessels dataset in the browser and shows each row as the dataset has it.
(async function () {
  "use strict";
  const G = window.Gelert, $ = (id) => document.getElementById(id), esc = G.esc;
  const CAT = G.CATEGORY, ORDER = ["research", "survey", "navy_survey", "intelligence", "space_tracking", "coast_guard", "militia"];
  const FIELDS = [["former_names", "Former names"], ["hull_number", "Hull number"], ["imo", "IMO number"], ["mmsi", "MMSI"], ["call_sign", "Call sign"], ["flag", "Flag"], ["operator", "Operator"],
    ["home_port", "Home port"], ["type_or_class", "Type or class"], ["built_year", "Built"], ["label_source", "Who says so"], ["label_tier", "Kind of label"], ["confidence", "Confidence"],
    ["confidence_reason", "Why that confidence"], ["registry_check", "Register check"], ["identifier_sources", "Identifiers from"], ["last_checked", "Last checked"]];
  let data = null, cat = "";
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  // a source cell holds web addresses and plain words; only http(s) addresses become links
  const linkify = (s) => esc(s).replace(/https?:\/\/[^\s;,&]+(?:&amp;[^\s;,&]+)*/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u.replace(/^https?:\/\/(www\.)?/, "").split(/[/?]/)[0]}</a>`);
  const decode = (v) => ` <a class="src" data-nosave href="../id-decoder/index.html?q=${encodeURIComponent(v)}">Decode it with id-decoder</a>`;

  function card(v) {
    const rows = FIELDS.filter(([k]) => v[k]).map(([k, label]) => `<dt>${label}</dt><dd>${k === "label_source" || k === "identifier_sources" || k === "registry_check" ? linkify(v[k]) : esc(v[k])}${k === "mmsi" || k === "imo" || k === "call_sign" ? decode(v[k]) : ""}</dd>`).join("");
    return `<article class="card${v.category === "militia" ? " tone-amber" : ""}">
      <div class="v-title">${esc(v.name_en)}${v.name_zh ? ` <span class="v-sub">${esc(v.name_zh)}</span>` : ""} <span class="v-sub">· ${esc(cap(CAT[v.category] || v.category))}</span></div>
      <dl>${rows}</dl>
      ${v.notable_activity ? `<p class="activity">${esc(v.notable_activity)}</p>` : ""}
      ${v.sources ? `<p class="note">Sources: ${linkify(v.sources)}</p>` : ""}
      <p class="src">Dataset row ${esc(v.id)}</p>
    </article>`;
  }

  function search(q) {
    const all = data.vessels, t = q.trim();
    if (!t) return all;
    const hits = G.matchVessels(t, all).map((h) => h.vessel);
    if (hits.length) return hits;
    const f = G.fold(t);
    return f.length < 3 ? [] : all.filter((v) => ["operator", "home_port", "type_or_class", "id"].some((k) => v[k] && G.fold(v[k]).includes(f)));
  }
  function run() {
    const q = $("q").value, found = search(q).filter((v) => !cat || v.category === cat);
    found.sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category) || a.name_en.localeCompare(b.name_en));
    $("status").textContent = q.trim() ? `${found.length} of ${data.vessels.length} vessels match.` : `${found.length} vessel${found.length === 1 ? "" : "s"}${cat ? ` (${CAT[cat]})` : " on the list"}. Type a name or an identifier to search.`;
    $("results").innerHTML = found.length ? found.map(card).join("")
      : `<article class="card tone-grey"><div class="v-title">Not on the list</div><p>Nothing here matches “${esc(q.trim().slice(0, 80))}”${cat ? ` among ${esc(CAT[cat])} entries` : ""}. That doesn't mean the ship has no state link: the list has ${data.vessels.length} vessels. For what an identifier itself tells you, use <a href="../id-decoder/index.html?q=${encodeURIComponent(q.trim().slice(0, 40))}">id-decoder</a>.</p></article>`;
    try { history.replaceState(null, "", q.trim() ? "?q=" + encodeURIComponent(q.trim()) : location.pathname); } catch (_) { /* not allowed in some frames */ }
  }

  try {
    const r = await fetch("../../data/vessels.json"); if (!r.ok) throw new Error(String(r.status));
    data = await r.json();
  } catch (e) { $("status").textContent = "Could not load the list: " + e.message; return; }
  const counts = {}; for (const v of data.vessels) counts[v.category] = (counts[v.category] || 0) + 1;
  $("cats").innerHTML = [["", `All (${data.vessels.length})`], ...ORDER.filter((c) => counts[c]).map((c) => [c, `${cap(CAT[c] || c)} (${counts[c]})`])]
    .map(([c, label]) => `<button type="button" data-cat="${esc(c)}" aria-pressed="${c === cat}">${esc(label)}</button>`).join("");
  $("cats").addEventListener("click", (e) => { const b = e.target.closest("[data-cat]"); if (!b) return; cat = b.dataset.cat; $("cats").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); run(); });
  $("form").addEventListener("submit", (e) => { e.preventDefault(); run(); });
  $("q").addEventListener("input", run);
  const q = new URLSearchParams(location.search).get("q");
  if (q) $("q").value = q;
  run();
})();
