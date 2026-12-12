// ship-spotter page. Plain script: labels.js, detect.js, ONNX Runtime Web.
(function () {
  "use strict";
  const L = window.SS_LABELS, M = window.SS_MODEL, $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pct = (x) => `${Math.round(x * 100)}%`;
  let session = null, img = null, imgName = "image", dets = [];

  $("accuracy").textContent = `Measured on the dataset's ${M.test.images} held-back test images: mAP@50 ${M.test.mAP50.toFixed(2)} ` +
    `(roughly, how often a box and its type are right on average across the 50 types, with a loose box match) and COCO mAP ` +
    `${M.test.mAP.toFixed(2)} (strict). Small ships are the weak spot: ${M.test.mAP_small.toFixed(2)}. Your images will ` +
    `often differ from the test set, so expect worse.`;

  function status(t, kind = "") { $("status").textContent = t; $("status").className = "status " + kind; }
  const name = (c) => (L[c].general ? `${L[c].general}, exact type unclear` : L[c].dock ? "dock (not a ship)" : L[c].n);

  // ---- model: download once, keep in the browser's cache where allowed
  async function loadModel() {
    $("loadModel").disabled = true; $("prog").hidden = false;
    try {
      ort.env.wasm.numThreads = 1;   // no cross-origin isolation here, so one thread
      ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
      let cache = null, cached = null;
      try { cache = await caches.open("ship-spotter-" + M.revision); cached = await cache.match(M.url); } catch (_) { cache = null; }
      let buf;
      if (cached) { status("Loading the model from this browser's cache…"); buf = new Uint8Array(await cached.arrayBuffer()); }
      else {
        status("Downloading the model…");
        const res = await fetch(M.url); if (!res.ok) throw new Error("download failed: " + res.status);
        const total = +res.headers.get("content-length") || M.bytes, reader = res.body.getReader(), parts = []; let got = 0;
        for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length;
          $("prog").value = got / total; status(`Downloading the model: ${Math.round(got / 1e6)} of ${Math.round(total / 1e6)} MB…`); }
        buf = new Uint8Array(got); let p = 0; for (const x of parts) { buf.set(x, p); p += x.length; }
        if (cache) { try { await cache.put(M.url, new Response(buf)); } catch (_) { /* storage not allowed here: fine */ } }
      }
      status("Starting the model…");
      session = await ort.InferenceSession.create(buf, { executionProviders: ["wasm"] });
      $("file").disabled = false; $("prog").hidden = true; $("loadModel").textContent = "Model loaded";
      status("Ready. Choose a satellite image.", "ok");
      if (img) $("go").disabled = false;
    } catch (e) { $("loadModel").disabled = false; $("prog").hidden = true; status("Couldn't load the model: " + e.message + ". Check your connection and try again.", "err"); }
  }

  // ---- image and drawing
  const cv = $("photo"), cx = cv.getContext("2d");
  function draw() {
    if (!img) return;
    const maxW = cv.parentElement.clientWidth || 600, k = Math.min(1, maxW / img.naturalWidth);
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    cx.drawImage(img, 0, 0, cv.width, cv.height);
    shown().forEach((d, i) => {
      const col = L[d.top[0].c].dock ? "#94a3b8" : "#fbbf24";
      cx.strokeStyle = col; cx.lineWidth = 2; cx.strokeRect(d.x1 * k, d.y1 * k, (d.x2 - d.x1) * k, (d.y2 - d.y1) * k);
      const t = String(i + 1); cx.font = "bold 13px system-ui"; const w = cx.measureText(t).width + 8;
      cx.fillStyle = col; cx.fillRect(d.x1 * k, d.y1 * k - 17, w, 17); cx.fillStyle = "#111"; cx.fillText(t, d.x1 * k + 4, d.y1 * k - 4);
    });
  }
  const shown = () => dets.filter((d) => d.score >= $("thr").value / 100 && ($("showDocks").checked || !L[d.top[0].c].dock));

  function list() {
    const s = shown(), ships = s.filter((d) => !L[d.top[0].c].dock);
    $("out").hidden = false;
    $("summary").textContent = ships.length ? `${ships.length} possible ship${ships.length > 1 ? "s" : ""} above ${$("thr").value}% confidence. ` +
      `Numbers match the boxes on the image. Lower the slider to see weaker candidates, raise it to see only the surest.`
      : `No ships above ${$("thr").value}%. Try lowering the slider, or a sharper or closer image (about 0.3 to 1 m per pixel).`;
    $("list").innerHTML = s.map((d, i) => `<li><span class="num">${i + 1}</span><div><b>${esc(name(d.top[0].c))}</b> <span class="pct">${pct(d.top[0].p)}</span>` +
      `<div class="alts">Also possible: ${d.top.slice(1).map((t) => `${esc(name(t.c))} ${pct(t.p)}`).join(" · ")}</div>` +
      `<div class="meta">Box ${Math.round(d.x2 - d.x1)} × ${Math.round(d.y2 - d.y1)} px` +
      `${mpp() && !L[d.top[0].c].dock ? ` · ${SS.lengthText(SS.lengthRange(d, mpp()))}` : ""}</div></div></li>`).join("");
    $("dlPng").disabled = $("dlCsv").disabled = $("dlJson").disabled = $("cpMarks").disabled = !s.length;
  }

  const mpp = () => { const v = parseFloat($("mpp").value); return v > 0 && v < 50 ? v : 0; };

  // ---- downloads: only what is shown, so they match the page
  function save(blob, ext) {
    const a = document.createElement("a"), base = imgName.replace(/\.[^.]+$/, "") || "image";
    a.href = URL.createObjectURL(blob); a.download = `${base}-ship-spotter.${ext}`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const rows = () => SS.records(shown(), img.naturalWidth, img.naturalHeight, mpp(), name);
  function pngExport() {
    const k = Math.min(1, 8000 / Math.max(img.naturalWidth, img.naturalHeight)), W = Math.round(img.naturalWidth * k), H = Math.round(img.naturalHeight * k);
    const band = Math.max(22, Math.round(W / 60)), c = document.createElement("canvas"); c.width = W; c.height = H + band;
    const g = c.getContext("2d"); g.drawImage(img, 0, 0, W, H);
    const lw = Math.max(2, Math.round(W / 700)), fs = Math.max(13, Math.round(W / 80));
    shown().forEach((d, i) => {
      const col = L[d.top[0].c].dock ? "#94a3b8" : "#fbbf24";
      g.strokeStyle = col; g.lineWidth = lw; g.strokeRect(d.x1 * k, d.y1 * k, (d.x2 - d.x1) * k, (d.y2 - d.y1) * k);
      const t = String(i + 1); g.font = `bold ${fs}px system-ui, sans-serif`; const w = g.measureText(t).width + fs * 0.6;
      const y = d.y1 * k >= fs * 1.3 ? d.y1 * k - fs * 1.3 : d.y1 * k;
      g.fillStyle = col; g.fillRect(d.x1 * k, y, w, fs * 1.3); g.fillStyle = "#111"; g.fillText(t, d.x1 * k + fs * 0.3, y + fs);
    });
    g.fillStyle = "#111"; g.fillRect(0, H, W, band); g.fillStyle = "#e5e7eb"; g.font = `${Math.round(band * 0.55)}px system-ui, sans-serif`;
    g.fillText("Boxes: ship-spotter by OSINT JOURNO. AI model leads, not identifications. Numbers match the results list.", band * 0.4, H + band * 0.7);
    c.toBlob((b) => save(b, "png"), "image/png");
  }
  function jsonExport() {
    const r = rows(), out = { tool: "ship-spotter (OSINT JOURNO)", model: SS_MODEL.url, model_revision: SS_MODEL.revision,
      made: new Date().toISOString(), image: imgName, image_size_px: [img.naturalWidth, img.naturalHeight],
      shown_above_confidence: +$("thr").value / 100, docks_shown: $("showDocks").checked, resolution_m_per_px: mpp() || null,
      note: "AI model leads, not identifications. Confirm every ship from its size, shape and other sources. Lengths are rough, from the box and the resolution entered.",
      detections: r, osint_visuals_marks: SS.marks(r) };
    save(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }), "json");
  }
  async function copyMarks() {
    const t = SS.marks(rows()).join(" ");
    try { await navigator.clipboard.writeText(t); $("copied").textContent = "Copied. Paste after the osint-visuals command."; }
    catch (_) { $("copied").textContent = t; }
  }

  async function run() {
    if (!session || !img) return;
    $("go").disabled = true;
    const W = img.naturalWidth, H = img.naturalHeight, T = SS.tiles(W, H), c = document.createElement("canvas");
    c.width = SS.SIZE; c.height = SS.SIZE; const g = c.getContext("2d", { willReadFrequently: true });
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    let all = []; const t0 = performance.now();
    try {
      for (let i = 0; i < T.length; i++) {
        const t = T[i];
        status(T.length > 1 ? `Scanning tile ${i + 1} of ${T.length}…` : "Looking for ships…");
        await new Promise((r) => setTimeout(r, 30));   // let the page repaint
        g.drawImage(img, t.x, t.y, t.w, t.h, 0, 0, SS.SIZE, SS.SIZE);
        const data = SS.toTensorData(g.getImageData(0, 0, SS.SIZE, SS.SIZE).data);
        const out = await session.run({ pixel_values: new ort.Tensor("float32", data, [1, 3, SS.SIZE, SS.SIZE]) });
        const [, Q, C] = out.logits.dims;
        all = all.concat(SS.decode(out.logits.data, out.pred_boxes.data, Q, C, t, 0.1));
      }
      dets = SS.merge(all);
      status(`Done in ${((performance.now() - t0) / 1000).toFixed(1)} s${T.length > 1 ? ` (${T.length} tiles)` : ""}.`, "ok");
      draw(); list();
    } catch (e) { status("Something went wrong: " + e.message, "err"); }
    $("go").disabled = false;
  }

  function useFile(f) {
    if (!f || !f.type.startsWith("image/")) return;
    const im = new Image();
    im.onload = () => {
      img = im; imgName = f.name || "image"; dets = []; $("stage").hidden = false; $("out").hidden = true; draw();
      const T = SS.tiles(im.naturalWidth, im.naturalHeight);
      $("info").textContent = `${im.naturalWidth} × ${im.naturalHeight} px${T.length > 1 ? `, scanned in ${T.length} tiles` : ""}.` +
        (T.length > 25 ? " That's a big image: it may take a few minutes. A tighter crop is faster." : "");
      $("go").disabled = !session;
      if (session) run();
    };
    im.onerror = () => status("That file couldn't be read as an image.", "err");
    im.src = URL.createObjectURL(f);
  }

  $("example").addEventListener("click", async () => {
    if (!session) await loadModel();
    if (!session) return;
    if (!$("mpp").value) $("mpp").value = "0.6";   // this file's resolution, from the known lengths of its destroyers and cruisers
    const b = await (await fetch("examples/norfolk-2025-naip.jpg")).blob();
    useFile(new File([b], "norfolk-2025-naip.jpg", { type: "image/jpeg" }));
  });
  $("loadModel").addEventListener("click", loadModel);
  $("go").addEventListener("click", run);
  $("file").addEventListener("change", (e) => useFile(e.target.files[0]));
  const drop = $("drop");
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); if (session) useFile(e.dataTransfer.files[0]); });
  $("thr").addEventListener("input", () => { $("thrOut").textContent = $("thr").value; if (dets.length) { draw(); list(); } });
  $("showDocks").addEventListener("change", () => { if (dets.length) { draw(); list(); } });
  $("mpp").addEventListener("input", () => { if (dets.length) list(); });
  $("dlPng").addEventListener("click", () => img && pngExport());
  $("dlCsv").addEventListener("click", () => img && save(new Blob([SS.toCSV(rows())], { type: "text/csv" }), "csv"));
  $("dlJson").addEventListener("click", () => img && jsonExport());
  $("cpMarks").addEventListener("click", () => img && copyMarks());
  window.addEventListener("resize", draw);
  window.SS_APP = { useFile, run, get dets() { return dets; }, get ready() { return !!session; }, loadModel };   // for tests
})();
