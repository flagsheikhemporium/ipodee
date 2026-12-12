// extract page: shows what Gelert.extractIndicators finds in the text. The logic is in core.js; this file draws it.
(async function () {
  "use strict";
  const G = window.Gelert, $ = (id) => document.getElementById(id), esc = G.esc;
  const MAX_FILE = 5 * 1024 * 1024;
  const EXAMPLE = `Invented example, for trying the tool. None of these indicators is real.

The phishing emails came from billing[at]invoice-portal.example[.]com and linked to hxxps://login.invoice-portal.example[.]com/auth?session=91c2.
The page loaded a script from 203.0.113[.]47 and later from 198.51.100[.]12:8443. A second stage was fetched from [2001:db8:85a3::8a2e:370:7334].
Dropper (SHA-256): 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08
Loader (MD5): 098f6bcd4621d373cade4e832627b4f6
The loader exploits CVE-2021-44228 (T1190) and runs commands through PowerShell (T1059.001). Traffic left through AS64500.
Internal hosts seen in the logs: src=10.20.30.40 dst=192.168.1.25 host:fileserver.corp.example.net`;
  let tlds = null, last = null;
  const status = (t, kind = "") => { $("status").textContent = t; $("status").className = "status " + kind; };
  try { const r = await fetch("../../data/tlds.json"); if (r.ok) { const d = await r.json(); tlds = new Set(d.tlds); $("tldInfo").textContent = `IANA list (${d.tlds.length} endings, version ${d.version})`; } } catch (_) { /* without the list, every well-formed name is kept */ }

  function run() {
    const text = $("text").value;
    if (!text.trim()) { $("out").hidden = true; status("Paste some text, or choose a text file."); return; }
    last = G.extractIndicators(text, { tlds, hosts: $("hosts").checked });
    const n = last.items.length;
    $("summary").textContent = n ? `${n} indicator${n === 1 ? "" : "s"} in ${last.chars.toLocaleString("en")} characters: ${G.countsText(last.counts)}.${last.truncated ? " The text was too long to read in full: only the first part was searched." : ""}`
      : `No indicators found in ${last.chars.toLocaleString("en")} characters.`;
    $("results").innerHTML = G.EXTRACT_ORDER.filter((t) => last.counts[t]).map((t) => `<article class="card"><h2>${esc(G.TYPE_NAME[t])} <span class="v-sub">${last.counts[t]}</span></h2>
      <table class="fixed"><thead><tr><th>Value</th><th>Defanged, to share</th><th>Seen</th><th>Note</th></tr></thead><tbody>${last.items.filter((i) => i.type === t).map((i) =>
        `<tr><td class="mono"><a href="../pivot/index.html?q=${encodeURIComponent(i.value)}">${esc(i.value)}</a></td><td class="mono">${esc(i.defanged)}</td><td class="n">${i.derived ? "" : i.count + "×"}</td><td>${esc([i.note, i.wasDefanged ? "written defanged" : ""].filter(Boolean).join("; "))}</td></tr>`).join("")}</tbody></table></article>`).join("")
      || `<article class="card tone-grey"><div class="v-title">Nothing found</div><p>No piece of this text matches the format of an IP address, domain, link, email address, file hash, CVE, ATT&amp;CK ID or AS number.</p></article>`;
    $("out").hidden = false; ["copyDef", "copyPlain", "csv", "json"].forEach((id) => { $(id).disabled = !n; });
    status("Done. Your text was read in this browser and sent nowhere.", "ok");
  }
  function download(name, type, text) { const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000); }
  async function copy(btn, text) { const label = btn.textContent; try { await navigator.clipboard.writeText(text); btn.textContent = "Copied"; } catch (_) { btn.textContent = "Couldn't copy: use a download"; } setTimeout(() => { btn.textContent = label; }, 1600); }

  $("go").addEventListener("click", run);
  $("hosts").addEventListener("change", () => { if (last) run(); });
  $("example").addEventListener("click", () => { $("text").value = EXAMPLE; run(); });
  $("copyDef").addEventListener("click", (e) => copy(e.target, last.items.map((i) => i.defanged).join("\n")));
  $("copyPlain").addEventListener("click", (e) => copy(e.target, last.items.map((i) => i.value).join("\n")));
  $("csv").addEventListener("click", () => download("indicators.csv", "text/csv", G.indicatorsCSV(last.items)));
  $("json").addEventListener("click", () => download("indicators.json", "application/json", JSON.stringify(last.items.map(({ type, value, defanged, count, note, wasDefanged }) => ({ type, value, defanged, times_seen: count, note, written_defanged: wasDefanged })), null, 1)));
  $("file").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (/\.(pdf|docx?|xlsx?|pptx?)$/i.test(f.name) || f.type === "application/pdf") { status(`${f.name} isn't a plain text file. Open it, copy its text, and paste it here.`, "err"); return; }
    if (f.size > MAX_FILE) { status("That file is over 5 MB. Paste the part you need.", "err"); return; }
    $("text").value = await f.text(); run();
  });
  const q = new URLSearchParams(location.search).get("q");
  if (q) { $("text").value = q; run(); }
})();
