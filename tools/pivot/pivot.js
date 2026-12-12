// pivot page: shows what Gelert.parseIndicator reads in the text. All of the logic is in core.js; this file draws it.
(function () {
  "use strict";
  const G = window.Gelert, $ = (id) => document.getElementById(id), esc = G.esc;
  const TONE = { ipv4: (r) => (r.public ? "" : "tone-amber"), ipv6: (r) => (r.public ? "" : "tone-amber"), asn: (r) => (r.public ? "" : "tone-amber"), email: () => "tone-grey" };
  const self = (q, text) => `<a href="?q=${encodeURIComponent(q)}">${esc(text)}</a>`;

  function card(r) {
    const tone = (TONE[r.type] || (() => ""))(r);
    const next = [];
    if (r.type === "url" && r.host) next.push(self(r.host, `Look at the host, ${r.host}`));
    if (r.type === "email") next.push(self(r.domain, `Look at the domain part, ${r.domain}`));
    if ((r.type === "ipv4" || r.type === "ipv6") && r.facts.some((f) => f.label === "IPv4 address inside it")) { const v4 = r.facts.find((f) => f.label === "IPv4 address inside it").value; next.push(self(v4, `Look at the IPv4 address inside it, ${v4}`)); }
    if (r.type === "coords") next.push(`<a href="../photo-time-check/index.html#lat=${encodeURIComponent(r.lat)}&amp;lon=${encodeURIComponent(r.lon)}">Test a time at this place with photo-time-check</a>`);
    return `<article class="card ${tone}">
      <div class="v-title">${esc(r.title)}: <span class="mono">${esc(r.value)}</span></div>
      <dl>${r.facts.map((f) => `<dt>${esc(f.label)}</dt><dd>${esc(f.value)}${f.source ? `<span class="src">Source: ${esc(f.source)}</span>` : ""}</dd>`).join("")}
        ${r.defanged !== r.value ? `<dt>Safe to share as</dt><dd><span class="mono">${esc(r.defanged)}</span> <button type="button" class="ex" data-copy="${esc(r.defanged)}">Copy</button></dd>` : ""}</dl>
      ${r.cautions.length ? `<ul class="cautions">${r.cautions.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}
      ${next.length ? `<p class="note" data-nosave>${next.join(" · ")}</p>` : ""}
      ${r.pivots.length ? `<div class="pivots" data-nosave><h3>Where to look it up</h3><p class="note">Each link opens an outside site and sends this ${r.type === "coords" ? "location" : "indicator"} to it.</p>
        <ul>${r.pivots.map((p) => `<li><a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.name)}</a> <span class="shows">${esc(p.shows)}</span></li>`).join("")}</ul></div>` : ""}
    </article>`;
  }

  function run() {
    const q = $("q").value.trim();
    if (!q) { $("results").innerHTML = ""; return; }
    const res = G.parseIndicator(q);
    $("results").innerHTML = res.length
      ? (res[0].wasDefanged ? `<p class="note">Read as <span class="mono">${esc(G.refang(q))}</span> (it was written defanged).</p>` : "") + (res.length > 1 ? `<p class="note">This can be read ${res.length} ways; each is shown below.</p>` : "") + res.map(card).join("")
      : `<article class="card tone-grey"><div class="v-title">Not recognised</div><p>“${esc(q.length > 120 ? q.slice(0, 117) + "…" : q)}” doesn't match the format of an IP address, domain, URL, file hash, CVE, ATT&amp;CK ID, AS number or coordinates. For a ship or aircraft code, use <a href="../id-decoder/index.html?q=${encodeURIComponent(q.slice(0, 40))}">id-decoder</a>.</p></article>`;
    try { history.replaceState(null, "", "?q=" + encodeURIComponent(q)); } catch (_) { /* not allowed in some frames */ }
  }

  $("form").addEventListener("submit", (e) => { e.preventDefault(); run(); });
  document.querySelectorAll(".panel .ex").forEach((b) => b.addEventListener("click", () => { $("q").value = b.textContent; run(); }));
  $("results").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-copy]"); if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = "Copied"; } catch (_) { b.textContent = "Select and copy it by hand"; }
    setTimeout(() => { b.textContent = "Copy"; }, 1600);
  });
  const q = new URLSearchParams(location.search).get("q");
  if (q) { $("q").value = q; run(); }
})();
