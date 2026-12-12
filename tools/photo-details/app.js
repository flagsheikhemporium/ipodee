// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// photo-details page: shows what meta.js reads from the chosen file, and prepares the picture for a reverse search.
(function () {
  "use strict";
  const G = window.Gelert, M = window.PhotoMeta, $ = (id) => document.getElementById(id), esc = G.esc;
  const MAX = 150 * 1024 * 1024;
  let img = null, flipped = false, fileName = "photo";
  const status = (t, kind = "") => { $("status").textContent = t; $("status").className = "status " + kind; };

  function draw() {
    if (!img) return;
    const c = $("photo"), k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext("2d"); g.save();
    if (flipped) { g.translate(c.width, 0); g.scale(-1, 1); }
    g.drawImage(img, 0, 0, c.width, c.height); g.restore();
  }
  const toBlob = () => new Promise((res) => $("photo").toBlob(res, "image/png"));

  async function open(file) {
    if (!file) return;
    if (file.size > MAX) { status("That file is over 150 MB, which is more than this page will read.", "err"); return; }
    status(`Reading ${file.name}…`); fileName = file.name.replace(/\.[a-z0-9]{1,5}$/i, "") || "photo";
    const buf = await file.arrayBuffer(), meta = M.readMeta(buf), sha = await G.sha256Hex(buf);
    // the picture itself, if the browser can show this format
    flipped = false; $("flip").setAttribute("aria-pressed", "false");
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { img = im; draw(); $("stage").hidden = false; $("idle").hidden = true; $("search").hidden = false; URL.revokeObjectURL(url); };
    im.onerror = () => { img = null; $("stage").hidden = true; $("search").hidden = true; $("idle").hidden = false; $("idle").textContent = "This browser can't show the picture, but the file was read."; URL.revokeObjectURL(url); };
    im.src = url;

    const dims = meta.width && meta.height ? `${meta.width} × ${meta.height} px` : "";
    const fact = (label, value) => (value ? `<dt>${esc(label)}</dt><dd>${value}</dd>` : "");
    $("facts").innerHTML = `<h2>The file</h2><dl>${fact("Name", esc(file.name))}${fact("Kind", esc(meta.format || file.type || "not recognised"))}${fact("Size", esc(`${G.fmtBytes(file.size)} (${file.size.toLocaleString("en")} bytes)`))}${fact("Picture size", esc(dims))}
      ${fact("SHA-256", `<span class="mono">${esc(sha)}</span>`)}${fact("Metadata found", esc([meta.has.exif && "Exif", meta.has.iptc && "IPTC", meta.has.xmp && "XMP", meta.has.text && "text", meta.has.c2pa && "Content Credentials"].filter(Boolean).join(", ") || "none"))}</dl>
      ${meta.has.c2pa ? `<p class="caveat">This file carries Content Credentials (C2PA), a signed record of how it was made. Read them with <a href="../aitrace/index.html">AI traces</a>.</p>` : ""}`;
    const groups = meta.groups.map((g) => `<article class="card"><h2>${esc(g.title)}</h2><dl>${g.rows.map((r) => `<dt>${esc(r.label)}</dt><dd>${esc(r.value)}</dd>`).join("")}</dl>
      ${g.title === "Place" && meta.gps ? `<p class="note" data-nosave><a href="../pivot/index.html?q=${encodeURIComponent(`${meta.gps.lat.toFixed(6)}, ${meta.gps.lon.toFixed(6)}`)}">Look at this place on a map</a> · <a href="../photo-time-check/index.html#lat=${encodeURIComponent(meta.gps.lat.toFixed(6))}&amp;lon=${encodeURIComponent(meta.gps.lon.toFixed(6))}">Test a time here</a></p>` : ""}
      ${g.caveat ? `<p class="caveat">${esc(g.caveat)}</p>` : ""}</article>`).join("");
    const none = `<article class="card tone-grey"><div class="v-title">No metadata in this file</div><p>${esc(meta.unread || "The file records nothing about its camera, time, place or software. That is normal for a picture that passed through a messaging or social app, and it says nothing about the picture, either way.")}</p></article>`;
    $("meta").innerHTML = (meta.groups.length ? groups : none) + (meta.xmp ? `<details class="panel"><summary>The raw XMP packet</summary><pre>${esc(meta.xmp)}</pre></details>` : "");
    $("out").hidden = false;
    status("Done. The photo was read in this browser and not uploaded.", "ok");
  }

  $("file").addEventListener("change", (e) => open(e.target.files[0]));
  const drop = $("drop");
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => open(e.dataTransfer.files[0]));
  $("flip").addEventListener("click", () => { flipped = !flipped; $("flip").setAttribute("aria-pressed", String(flipped)); draw(); });
  $("copy").addEventListener("click", async () => {
    const b = $("copy"), label = "Copy the picture";
    try { await navigator.clipboard.write([new ClipboardItem({ "image/png": await toBlob() })]); b.textContent = flipped ? "Copied, mirrored" : "Copied"; }
    catch (_) { b.textContent = "Couldn't copy: download it instead"; }
    setTimeout(() => { b.textContent = label; }, 1800);
  });
  $("save").addEventListener("click", async () => {
    const url = URL.createObjectURL(await toBlob()), a = document.createElement("a"); a.href = url; a.download = `${fileName}${flipped ? "-mirrored" : ""}.png`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  });
})();
