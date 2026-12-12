// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// aircraft-shortlist: turn a photo into SigLIP image numbers in the browser (ONNX Runtime Web, classic script).
// Used by the page and by the offline build, so references and visitors' photos go through the same code.
(function (root) {
  "use strict";
  const SIZE = 224;                                   // SigLIP base: 224x224, resized without cropping
  async function createSession(modelUrl, onProgress) {
    ort.env.wasm.numThreads = 1;                      // no cross-origin isolation here, so one thread
    ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
    const res = await fetch(modelUrl);
    if (!res.ok) throw new Error("model download failed: " + res.status);
    const total = +res.headers.get("content-length") || 0, reader = res.body.getReader(), parts = [];
    let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; if (onProgress) onProgress(got, total); }
    const buf = new Uint8Array(got); let p = 0; for (const x of parts) { buf.set(x, p); p += x.length; }
    return ort.InferenceSession.create(buf, { executionProviders: ["wasm"] });
  }
  // image (HTMLImageElement / ImageBitmap / canvas) -> Float32Array(768), unit length
  async function embedImage(session, image) {
    const c = document.createElement("canvas"); c.width = SIZE; c.height = SIZE;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, SIZE, SIZE);
    const px = ctx.getImageData(0, 0, SIZE, SIZE).data, n = SIZE * SIZE, data = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) { for (let ch = 0; ch < 3; ch++) data[ch * n + i] = px[i * 4 + ch] / 255 * 2 - 1; }   // (x/255 - 0.5) / 0.5
    const out = await session.run({ pixel_values: new ort.Tensor("float32", data, [1, 3, SIZE, SIZE]) });
    const v = out.pooler_output.data; let s = 0; for (let i = 0; i < v.length; i++) s += v[i] * v[i];
    const r = new Float32Array(v.length), k = 1 / Math.sqrt(s); for (let i = 0; i < v.length; i++) r[i] = v[i] * k;
    return r;
  }
  // Score every type for one photo: mean similarity of the type's k closest reference photos, plus w times the
  // similarity to the type's name. Reference vectors are int8 with one scale per vector. Highest score first.
  function rank(D, q, T) {
    const DIM = D.dim, L = D.refs.label, N = D.types.length, per = Array.from({ length: N }, () => []);
    for (let r = 0; r < L.length; r++) { let s = 0; const o = r * DIM; for (let d = 0; d < DIM; d++) s += T.Q[o + d] * q[d]; per[L[r]].push(s * T.SCALE[r]); }
    return per.map((sims, c) => {
      const top = sims.sort((a, b) => b - a).slice(0, D.params.k), img = top.reduce((a, b) => a + b, 0) / top.length;
      let txt = 0; for (let d = 0; d < DIM; d++) txt += T.TEXT[c * DIM + d] * q[d];
      return { c, score: img + D.params.w * txt };
    }).sort((a, b) => b.score - a.score);
  }
  root.AS = Object.assign(root.AS || {}, { createSession, embedImage, rank, SIZE });
})(typeof window !== "undefined" ? window : globalThis);
