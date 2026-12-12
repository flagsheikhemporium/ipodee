// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
// aircraft-shortlist page. Plain script: data.js (tables), embed.js (image -> numbers), ONNX Runtime Web.
(function () {
  "use strict";
  const D = window.AS_DATA, $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const f32 = (b) => { const u = Uint8Array.from(atob(b), (c) => c.charCodeAt(0)); return new Float32Array(u.buffer); };
  const i8 = (b) => { const u = Uint8Array.from(atob(b), (c) => c.charCodeAt(0)); return new Int8Array(u.buffer); };
  const N = D.types.length, TEXT = f32(D.text), Q = i8(D.refs.q), SCALE = f32(D.refs.scale);
  let session = null, img = null, crop = null;

  $("ntypes").textContent = N; document.querySelectorAll(".ntypes2").forEach((e) => (e.textContent = N));
  $("mb").textContent = Math.round(D.model.bytes / 1e6);
  $("loadModel").textContent = `Load the model (about ${Math.round(D.model.bytes / 1e6)} MB)`;
  const pct = (x) => `${Math.round(x * 100)}%`;
  $("accuracy").textContent = `Measured on ${D.eval.n_test} held-back Commons photos of these types (taken by different photographers or on different days from the reference photos): ` +
    `the right type came first ${pct(D.eval.test_top1)} of the time and was in the top five ${pct(D.eval.test_top5)} of the time. ` +
    `Real news photos are often harder (distance, haze, crops, unusual angles), so expect worse.`;
  $("typelist").textContent = D.types.map((t) => t.name).join(" · ");

  function status(t, kind = "") { $("status").textContent = t; $("status").className = "status " + kind; }

  // ---- model: download once, keep in the browser's cache where allowed
  async function loadModel() {
    $("loadModel").disabled = true; $("prog").hidden = false;
    try {
      let url = D.model.url, cached = null, cache = null;
      try { cache = await caches.open("aircraft-shortlist-" + D.model.revision); cached = await cache.match(url); } catch (_) { cache = null; }
      if (cached) { status("Loading the model from this browser's cache…"); url = URL.createObjectURL(await cached.blob()); }
      else status("Downloading the model…");
      session = await AS.createSession(url, (got, total) => { if (total) { $("prog").value = got / total; status(`Downloading the model: ${Math.round(got / 1e6)} of ${Math.round(total / 1e6)} MB…`); } });
      if (!cached && cache) { try { await cache.add(D.model.url); } catch (_) { /* storage not allowed here: fine */ } }
      $("file").disabled = false; $("prog").hidden = true; $("loadModel").textContent = "Model loaded";
      status("Ready. Choose a photo.", "ok");
      if (img) $("go").disabled = false;
    } catch (e) { $("loadModel").disabled = false; $("prog").hidden = true; status("Couldn't load the model: " + e.message + ". Check your connection and try again.", "err"); }
  }

  // ---- photo, with an optional drag-to-crop box
  const cv = $("photo"), cx = cv.getContext("2d");
  let drag = null;
  function draw() {
    if (!img) return;
    const maxW = cv.parentElement.clientWidth || 600, k = Math.min(1, maxW / img.naturalWidth);
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k); cv.dataset.k = k;
    cx.drawImage(img, 0, 0, cv.width, cv.height);
    if (crop) {
      cx.fillStyle = "rgba(0,0,0,.45)"; cx.fillRect(0, 0, cv.width, cv.height);
      cx.drawImage(img, crop.x, crop.y, crop.w, crop.h, crop.x * k, crop.y * k, crop.w * k, crop.h * k);
      cx.strokeStyle = "#2dd4bf"; cx.lineWidth = 2; cx.strokeRect(crop.x * k, crop.y * k, crop.w * k, crop.h * k);
    }
    $("cropInfo").textContent = crop ? `Using the selected area (${Math.round(crop.w)}×${Math.round(crop.h)} px).` : "Using the whole photo.";
  }
  function at(e) { const r = cv.getBoundingClientRect(), k = +cv.dataset.k; return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k }; }
  cv.addEventListener("pointerdown", (e) => { if (!img) return; cv.setPointerCapture(e.pointerId); drag = at(e); });
  cv.addEventListener("pointermove", (e) => {
    if (!drag) return; const p = at(e);
    const x = Math.max(0, Math.min(drag.x, p.x)), y = Math.max(0, Math.min(drag.y, p.y));
    crop = { x, y, w: Math.min(img.naturalWidth, Math.max(drag.x, p.x)) - x, h: Math.min(img.naturalHeight, Math.max(drag.y, p.y)) - y }; draw();
  });
  cv.addEventListener("pointerup", () => { drag = null; if (crop && (crop.w < 16 || crop.h < 16)) crop = null; draw(); $("resetCrop").disabled = !crop; });

  function open(file) {
    if (!file || !/^image\//.test(file.type)) { status("That isn't an image file.", "err"); return; }
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => { img = im; crop = null; $("stage").hidden = false; draw(); $("go").disabled = !session; $("resetCrop").disabled = true;
      status(session ? "Photo ready. Drag a box around the aircraft if it is small, then press Suggest types." : "Load the model first.", "ok"); };
    im.onerror = () => status("Couldn't open this image.", "err");
    im.src = u;
  }

  const TABLES = { TEXT, Q, SCALE }, rank = (q) => AS.rank(D, q, TABLES);   // scoring lives in embed.js

  async function suggest() {
    if (!session || !img) return;
    $("go").disabled = true; status("Comparing…");
    try {
      let src = img;
      if (crop) { const c = document.createElement("canvas"); c.width = Math.round(crop.w); c.height = Math.round(crop.h); c.getContext("2d").drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, c.width, c.height); src = c; }
      const q = await AS.embedImage(session, src), r = rank(q), top = r.slice(0, 5);
      const close = top[0].score - top[1].score < D.params.close_gap;
      $("verdict").innerHTML = (close
        ? `<b>Close call.</b> The first two candidates scored almost the same. In testing, the first pick was wrong ${pct(D.eval.close_err)} of the time in cases like this: compare the candidates feature by feature. `
        : `The first candidate is ahead of the others. In testing, the first pick was still wrong ${pct(D.eval.clear_err)} of the time in cases like this. `) +
        "The tool always lists its nearest matches, even when the aircraft is a type it doesn't know. Bars compare the candidates with each other; they are not probabilities.";
      const max = top[0].score, min = r[r.length - 1].score;
      $("cands").innerHTML = top.map((x, i) => card(D.types[x.c], (x.score - min) / (max - min || 1), i)).join("");
      $("out").hidden = false; $("out").scrollIntoView({ behavior: "smooth", block: "start" });
      status("Done. Your photo was compared in this browser and not uploaded.", "ok");
    } catch (e) { status("Something went wrong: " + e.message, "err"); }
    finally { $("go").disabled = false; }
  }

  function card(t, rel, i) {
    const m = t.manual, p = t.photo;
    const lic = p.license_url ? `<a href="${esc(p.license_url)}" target="_blank" rel="noopener">${esc(p.license)}</a>` : esc(p.license);
    const notes = !m ? `<p class="note">Not in the 2017 recognition manual: compare with the reference photo and other published photos.</p>`
      : m.withheld ? `<p class="note">${esc(m.withheld)}</p>`
      : `<dl class="weft">${[["Wings", m.wings], ["Engines", m.engines], ["Fuselage", m.fuselage], ["Tail", m.tail]].filter(([, v]) => v).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;
    return `<li class="cand">
      <figure><img src="${p.src}" alt="Reference photo: ${esc(t.name)}"><figcaption><a href="${esc(p.page)}" target="_blank" rel="noopener">${esc(p.title || "Wikimedia Commons")}</a> · ${esc(p.author)} · ${lic} · resized</figcaption></figure>
      <div class="info">
        <h3><span class="rank">${i + 1}</span> ${esc(t.name)} <span class="role">${esc(t.role)}</span></h3>
        <div class="bar" role="img" aria-label="Relative similarity ${Math.round(rel * 100)} out of 100"><span style="width:${Math.max(4, rel * 100)}%"></span></div>
        ${m && m.country ? `<p class="meta">Origin: ${esc(m.country_fix || m.country)}${m.country_fix ? ` (the manual says: ${esc(m.country)})` : ""}${m.similar && !/^none$/i.test(m.similar.trim()) ? ` · Look-alikes: ${esc(m.similar)}` : ""}</p>`
          : t.origin ? `<p class="meta">Origin: ${esc(t.origin)}</p>` : ""}
        ${t.note ? `<p class="note">${esc(t.note)}</p>` : ""}
        ${notes}
        ${m ? `<p class="src">Notes: US Army TC 3-01.80 (2017), manual figure ${esc(m.figure)}.</p>` : ""}
      </div></li>`;
  }

  $("loadModel").onclick = loadModel;
  $("file").addEventListener("change", (e) => open(e.target.files[0]));
  const drop = $("drop");
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => { if (!$("file").disabled) open(e.dataTransfer.files[0]); });
  $("go").onclick = suggest;
  $("resetCrop").onclick = () => { crop = null; draw(); $("resetCrop").disabled = true; };
  window.addEventListener("resize", draw);
  window.__AS_TEST = { rank, get session() { return session; } };   // used by the tests
})();
