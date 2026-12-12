// free signals: https://194-242-56-10.sslip.io/m/gh
// End-to-end check of the dashboard in a real Chrome, driven over the DevTools protocol. No packages needed.
//   python3 gelert.py --no-open &
//   node tests/e2e.cdp.js [base-url] [folder-for-screenshots] [--models]
// Needs Node 22+ (or Node 20 with --experimental-websocket) and Chrome; set CHROME to its path if it isn't found.
// --models also downloads the 149 MB ship model and runs ship-spotter through the hand-off, which takes a few minutes.
const { spawn } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
const args = process.argv.slice(2), flags = args.filter((a) => a.startsWith("--")), pos = args.filter((a) => !a.startsWith("--"));
const BASE = pos[0] || "http://127.0.0.1:8642/", OUT = pos[1] || os.tmpdir(), MODELS = flags.includes("--models");
const CHROME = process.env.CHROME || (process.platform === "win32" ? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" : process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
const port = 9400 + Math.floor(Math.random() * 400), profile = fs.mkdtempSync(path.join(os.tmpdir(), "gelert-e2e-"));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "--disable-renderer-backgrounding",
  "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--autoplay-policy=no-user-gesture-required", "--window-size=1440,900", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, seq = 0; const pending = new Map(), problems = [], results = [];
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++seq; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result.value; };
const waitFor = async (expr, ms = 15000) => { const t = Date.now(); for (;;) { if (await ev(`(()=>{try{return !!(${expr})}catch(e){return false}})()`)) return; if (Date.now() - t > ms) throw new Error("timed out waiting for: " + expr); await sleep(200); } };
const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(path.join(OUT, name + ".png"), Buffer.from(r.data, "base64")); };
const check = (ok, label, detail) => { results.push({ ok: !!ok, label }); console.log(`${ok ? "ok  " : "FAIL"} ${label}${ok || detail === undefined ? "" : "\n       got: " + JSON.stringify(detail)}`); };
const HELPERS = `window.T = {
  doc: (id) => { const f = document.querySelector('iframe[data-tool="' + id + '"]'); return f && f.dataset.loaded ? f.contentDocument : null; },
  q: (id, sel) => { const d = T.doc(id); return d && d.querySelector(sel); },
  type: (text) => { const q = document.getElementById("q"); q.focus(); q.value = text; q.dispatchEvent(new Event("input", { bubbles: true })); },
  key: (k) => document.getElementById("q").dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })),
  sugg: () => [...document.querySelectorAll("#sugg [role=option]")].map((li) => li.querySelector(".s-tool").textContent + " | " + li.querySelector(".s-label").textContent),
  entries: () => [...document.querySelectorAll("#entries .entry")].map((e) => ({ tool: e.querySelector(".e-tool").textContent, input: (e.querySelector(".e-input") || {}).textContent || "", title: (e.querySelector(".e-input") || { title: "" }).title, text: (e.querySelector(".e-text") || {}).textContent || "", imgs: e.querySelectorAll(".e-imgs img").length })),
  pickFile: async (url, name, type) => { const b = await (await fetch(url)).blob(), f = new File([b], name, { type }), dt = new DataTransfer(); dt.items.add(f); const i = document.getElementById("file"); i.files = dt.files; i.dispatchEvent(new Event("change", { bubbles: true })); },
  count: () => Number(document.getElementById("caseCount").textContent), toast: () => document.getElementById("toast").hidden ? "" : document.getElementById("toast").textContent,
  save: async () => { const n = T.count(); document.getElementById("toast").hidden = true; document.getElementById("save").click(); for (let i = 0; i < 100 && T.count() === n && !/Nothing|Couldn/.test(T.toast()); i++) await new Promise((r) => setTimeout(r, 100)); return T.count() - n; },
  blobs: [], hook: () => { const o = URL.createObjectURL; URL.createObjectURL = (b) => { T.blobs.push(b); return o.call(URL, b); }; },
};`;
const goto = async (hash) => { await ev(`location.hash = ${JSON.stringify(hash)}`); await sleep(150); };

async function run() {
  let targets; for (let i = 0; i < 60; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (targets.length) break; } catch (_) { /* starting */ } await sleep(200); }
  ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); if (p) (m.error ? p.rej(new Error(m.error.message)) : p.res(m.result)); return; }
    if (m.method === "Runtime.exceptionThrown") problems.push("exception: " + ((m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description) || m.params.exceptionDetails.text));
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") problems.push("console.error: " + m.params.args.map((a) => a.value || a.description).join(" "));
    if (m.method === "Log.entryAdded" && m.params.entry.level === "error") problems.push(`log: ${m.params.entry.text} ${m.params.entry.url || ""}`);
  };
  await new Promise((r) => { ws.onopen = r; });
  await send("Runtime.enable"); await send("Log.enable"); await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
  const open = async () => { await send("Page.navigate", { url: BASE }); await waitFor(`document.querySelectorAll("#groups .card").length > 0 && document.getElementById("caseSel").options.length > 0`); await ev(HELPERS); };

  // ---- home
  await open();
  check(await ev(`document.querySelectorAll("#groups a.card").length`) === 13, "home lists the thirteen tools");
  check(await ev(`document.querySelectorAll("#nav a").length`) === 14, "side list has every tool and a home link");
  check(await ev(`document.querySelectorAll("#elsewhere a.card").length`) >= 8, "tools that run elsewhere are listed");
  await ev(`document.querySelector('#filters [data-group="code"]').click()`);
  check(await ev(`[...document.querySelectorAll("#groups a.card")].filter((c) => !c.hidden).map((c) => c.querySelector(".c-title").textContent).join(",")`) === "ID decoder,Vessel list,Pivot,Extract", "a filter button leaves only that kind of tool");
  await ev(`document.querySelector('#filters [data-group=""]').click()`);
  check(await ev(`[...document.querySelectorAll("#groups a.card")].every((c) => !c.hidden) && [...document.querySelectorAll("#groups .c-title")].every((n) => n.textContent.length <= 16)`), "All shows every tool again, and every title is short");
  check(await ev(`T.count()`) === 0, "a new browser starts with an empty case");
  await shot("01-home");

  // ---- search box: a number that is both a known ship and a decodable identifier
  await ev(`T.type("413212230")`);
  const s1 = await ev(`T.sugg()`);
  check(/^Vessel list \| On the vessel list: Da Yang Hao/.test(s1[0]) && s1.some((x) => x.startsWith("ID decoder")), "413212230 offers the vessel list first, then the ID decoder", s1);
  await shot("02-search");
  await ev(`T.key("Enter")`);
  await waitFor(`T.q("vessels", "#results .card")`);
  check(/Da Yang Hao/.test(await ev(`T.q("vessels", "#results .card .v-title").textContent`)), "Enter opens the vessel list with the ship found");
  check(await ev(`location.hash`) === "#/t/vessels?q=413212230", "the address names the tool and the value");
  check(await ev(`document.getElementById("tTitle").textContent + "|" + document.getElementById("tName").textContent`) === "Vessel list|vessel-list" && (await ev(`document.querySelectorAll("#tIcon svg path").length`)) === 1, "the toolbar shows the tool's short title, name and icon");
  check(await ev(`T.q("vessels", ".eyebrow") && getComputedStyle(T.q("vessels", ".eyebrow")).display`) === "none", "the tool's own eyebrow line is hidden inside the frame");
  check(await ev(`T.save()`) === 1, "Save result to case adds an entry");
  let en = await ev(`T.entries()`);
  check(en[0].tool === "vessel-list" && en[0].input === "413212230" && /Da Yang Hao/.test(en[0].text) && /9861342/.test(en[0].text), "the entry has the tool, what was typed and the result text", en[0]);
  check(await ev(`!document.getElementById("drawer").hidden && document.getElementById("layout").classList.contains("with-drawer")`), "the case file opens beside the tool, not over it");
  await shot("03-vessel-saved");

  // ---- a link inside one tool that points at another stays inside Gelert
  await ev(`[...T.doc("vessels").querySelectorAll("a")].find((a) => /id-decoder/.test(a.getAttribute("href")) && /413212230/.test(a.getAttribute("href"))).click()`);
  await waitFor(`location.hash.startsWith("#/t/id-decoder") && T.q("id-decoder", "#results .card")`);
  check(/413: China/.test(await ev(`T.q("id-decoder", "#results").innerText`)), "a tool-to-tool link opens the other tool in the dashboard with the value");
  check(await ev(`T.save()`) === 1, "id-decoder result saved");

  // ---- nothing to save yet
  await goto("#/t/aitrace"); await waitFor(`T.doc("aitrace")`);
  check(await ev(`T.save()`) === 0 && /Nothing to save yet/.test(await ev(`T.toast()`)), "saving before a tool has run is refused with a plain message");

  // ---- pivot: indicators
  await goto("#/t/pivot?q=" + encodeURIComponent("hxxps://login.example[.]com/a?x=1"));
  await waitFor(`T.q("pivot", "#results .card")`);
  const pv = await ev(`T.q("pivot", "#results").innerText`);
  check(/Web address \(URL\)/.test(pv) && /login\.example\.com/.test(pv) && /written defanged/.test(pv) && /hxxps:\/\/login\[\.\]example\[\.\]com/.test(pv), "pivot reads a defanged URL", pv.slice(0, 300));
  check(await ev(`[...T.doc("pivot").querySelectorAll(".pivots a")].every((a) => a.target === "_blank" && /noreferrer/.test(a.rel) && a.href.startsWith("https://"))`), "lookup links open outside, with no referrer");
  await goto("#/t/pivot?q=192.168.1.10"); await waitFor(`/Private network/.test(T.q("pivot", "#results").innerText)`);
  check(await ev(`T.doc("pivot").querySelectorAll(".pivots a").length`) === 0, "a private address gets no lookup links");
  await goto("#/t/pivot?q=8.8.8.8"); await waitFor(`/Public/.test(T.q("pivot", "#results").innerText)`);
  check(await ev(`T.save()`) === 1, "pivot result saved");
  await shot("04-pivot");

  // ---- a file dropped on the home page, passed to two tools
  await goto("#/"); await ev(`T.pickFile("tools/aitrace/examples/sample_with_ai_settings.png", "sample_with_ai_settings.png", "image/png")`);
  await waitFor(`/^[0-9a-f]{64}$/.test((document.querySelector("#picked .mono") || {}).textContent || "")`);
  const sha = await ev(`document.querySelector("#picked .mono").textContent`);
  const qs = await ev(`[...document.querySelectorAll("#picked .p-qs button")].map((b) => b.textContent)`);
  check(qs.length === 5 && qs[0] === "What does this photo's metadata say?" && qs[1] === "Does this file say it was made with AI?", "an image offers the five image questions", qs);
  await shot("05-file-picked");
  await ev(`[...document.querySelectorAll("#picked .p-qs button")].find((b) => /made with AI/.test(b.textContent)).click()`);
  await waitFor(`/DECLARED AI-GENERATED/.test((T.q("aitrace", "#result") || {}).innerText || "")`, 120000);
  check(true, "aitrace received the file from the dashboard and read it");
  check(await ev(`T.save()`) === 1, "aitrace result saved");
  en = await ev(`T.entries()`); const ai = en[en.length - 1];
  check(ai.title === "SHA-256 " + sha && /sample_with_ai_settings\.png/.test(ai.input) && /Stable Diffusion/.test(ai.text), "the entry carries the file name and the same SHA-256 the home page showed", ai);
  await shot("06-aitrace-saved");
  await goto("#/t/photo-time-check"); await waitFor(`T.doc("photo-time-check")`);
  check(await ev(`!document.getElementById("useFile").hidden && /Use sample_with_ai_settings/.test(document.getElementById("useFile").textContent)`), "another image tool offers to use the same file");
  await ev(`document.getElementById("useFile").click()`);
  await waitFor(`T.q("photo-time-check", "#file").files.length === 1 && document.getElementById("useFile").hidden`);
  check(true, "photo-time-check received the same file");

  // ---- photo-time-check: coordinates from the search box, its own example, and charts saved as images
  await ev(`T.type("-1.2864, 36.8172")`);
  const s2 = await ev(`T.sugg()`);
  check(s2.length === 2 && s2[0].startsWith("Pivot | Coordinates") && s2[1].startsWith("Photo time"), "coordinates offer pivot and photo-time-check", s2);
  await ev(`T.key("ArrowDown"); T.key("Enter")`);
  await waitFor(`T.q("photo-time-check", "#lat").value === "-1.2864" && T.q("photo-time-check", "#lon").value === "36.8172"`);
  check(true, "the coordinates were filled into photo-time-check");
  await ev(`T.q("photo-time-check", "a[data-demo=direction]").click()`);
  await waitFor(`!T.q("photo-time-check", "#out").hidden && T.q("photo-time-check", "#day svg")`);
  check(await ev(`T.save()`) === 1, "photo-time-check result saved");
  en = await ev(`T.entries()`); const pt = en[en.length - 1];
  check(pt.imgs === 2 && /doesn't fit/.test(pt.text), "its two charts were saved as images with the verdict", pt);

  // ---- the globe
  await ev(`T.type("India")`); const s3 = await ev(`T.sugg()`);
  check(/^Country sources \| India/.test(s3[0]), "a country name offers its list", s3);
  await ev(`T.key("Enter")`);
  await waitFor(`/India/.test((T.q("osint-globe", "#card") || {}).innerText || "")`, 20000);
  check(await ev(`T.save()`) === 1, "globe card saved");
  await goto("#/t/osint-globe?iso=JP"); await waitFor(`/Japan/.test(T.q("osint-globe", "#card").innerText)`);
  check(true, "a second country opens in the same frame without a reload");

  // ---- a video
  await goto("#/"); await ev(`T.pickFile("tools/video-keyframes/examples/expo-sample.mp4", "expo-sample.mp4", "video/mp4")`);
  await waitFor(`document.querySelectorAll("#picked .p-qs button").length === 2`);
  check((await ev(`document.querySelector("#picked .p-qs button").textContent`)) === "Has this video appeared before?", "a video offers video-keyframes first");
  await ev(`document.querySelector("#picked .p-qs button").click()`);
  await waitFor(`T.q("video-keyframes", "#file").files.length === 1 && !T.q("video-keyframes", "#go").disabled && T.q("video-keyframes", "#video").readyState >= 1`, 20000);
  await ev(`T.q("video-keyframes", "#go").click()`);
  await waitFor(`/Done/.test(T.q("video-keyframes", "#status").textContent)`, 90000);
  check(await ev(`T.save()`) === 1, "video-keyframes result saved");
  en = await ev(`T.entries()`); const vk = en[en.length - 1];
  check(vk.imgs >= 2 && /expo-sample\.mp4/.test(vk.input) && /00:00/.test(vk.text), "keyframes were saved as images with their timestamps", vk);

  // ---- a document: it becomes a source in Groundline, and the note says what to do next
  await goto("#/"); await ev(`T.pickFile("tools/groundline/examples/audit_report.txt", "audit_report.txt", "text/plain")`);
  await waitFor(`document.querySelectorAll("#picked .p-qs button").length === 2`);
  check((await ev(`[...document.querySelectorAll("#picked .p-qs button")].map((b) => b.textContent).join("|")`)) === "Does this draft say what its sources say?|Which indicators are in this text?", "a document offers Groundline and the extractor");
  await ev(`document.querySelector("#picked .p-qs button").click()`);
  await waitFor(`T.q("groundline", "#files").files.length === 1 && /added as a source/.test(document.getElementById("handoff").textContent)`, 120000);
  await ev(`(async () => { T.q("groundline", "#draft").value = await (await fetch("tools/groundline/examples/ai_summary.md")).text(); T.q("groundline", "#go").click(); })()`);
  await waitFor(`/sentences checked/.test(T.q("groundline", "#result").innerText)`, 60000);
  check(await ev(`T.save()`) === 1, "Groundline result saved");
  en = await ev(`T.entries()`); const gl = en[en.length - 1];
  check(/audit_report\.txt/.test(gl.input) && /NO MATCH/.test(gl.text) && /146/.test(gl.text), "the Groundline entry names the source file and keeps the flags", { input: gl.input, text: gl.text.slice(0, 160) });

  // ---- photo details: metadata from a file with known fields, and the picture ready for a search
  await goto("#/"); await ev(`T.pickFile("tests/files/exif.jpg", "exif.jpg", "image/jpeg")`);
  await waitFor(`document.querySelectorAll("#picked .p-qs button").length === 5`);
  await ev(`document.querySelector("#picked .p-qs button").click()`);
  await waitFor(`!T.q("photo-details", "#out").hidden && !T.q("photo-details", "#search").hidden`, 20000);
  const pd = await ev(`T.q("photo-details", "#out").innerText`);
  check(/TestCam/.test(pd) && /2026-08-10 16:31:05\.42 \+03:00/.test(pd) && /-1\.286400, 36\.817200/.test(pd) && /Metadata found\s+Exif/.test(pd) && /[0-9a-f]{64}/.test(pd), "photo details shows the camera, time, place and hash", pd.slice(0, 300));
  await ev(`T.q("photo-details", "#flip").click()`);
  check(await ev(`T.q("photo-details", "#flip").getAttribute("aria-pressed")`) === "true" && (await ev(`T.q("photo-details", "#photo").width`)) > 0, "the picture can be mirrored for a second search");
  check(await ev(`T.save()`) === 1, "photo details saved");
  en = await ev(`T.entries()`); const ph = en[en.length - 1];
  check(ph.imgs === 1 && /Make: TestCam/.test(ph.text) && /Position: -1\.286400/.test(ph.text) && /exif\.jpg/.test(ph.input) && !/Look at this place/.test(ph.text), "its entry has the fields as label: value lines and the picture", { text: ph.text.slice(0, 200), imgs: ph.imgs });
  await ev(`[...T.doc("photo-details").querySelectorAll("a")].find((a) => /Look at this place/.test(a.textContent)).click()`);
  await waitFor(`location.hash.startsWith("#/t/pivot") && /Coordinates/.test(T.q("pivot", "#results").innerText) && /-1\.2864, 36\.8172/.test(T.q("pivot", "#results").innerText)`);
  check(true, "the place in the metadata opens in pivot");

  // ---- the extractor: from the search box, and from its own example
  await ev(`T.type("seen 203.0.113.7 and evil.example.com today")`);
  const s4 = await ev(`T.sugg()`);
  check(/^Extract \| Pull 2 indicators out of this text/.test(s4[0]), "a pasted sentence with indicators offers the extractor", s4);
  await ev(`T.key("Enter")`);
  await waitFor(`!T.q("extract", "#out").hidden && /2 indicators/.test(T.q("extract", "#summary").textContent)`);
  await ev(`T.q("extract", "#example").click()`);
  await waitFor(`/1[0-9] indicators/.test(T.q("extract", "#summary").textContent)`);
  const ex = await ev(`T.q("extract", "#results").innerText`);
  check(/203\.0\.113\.47/.test(ex) && /203\[\.\]0\[\.\]113\[\.\]47/.test(ex) && /written defanged/.test(ex) && /private network/.test(ex) && /CVE-2021-44228/.test(ex) && /T1059\.001/.test(ex) && /host of a link/.test(ex), "the example lists plain and defanged values with notes", ex.slice(0, 300));
  check(await ev(`T.save()`) === 1, "extract result saved");

  // ---- the guide: fixed answers, shown as a conversation
  await ev(`document.getElementById("askBtn").click()`);
  await waitFor(`!document.getElementById("guide").hidden && document.getElementById("drawer").hidden && document.querySelectorAll("#chat .bot").length === 1`);
  check(/not an AI/.test(await ev(`document.querySelector("#chat .bot").innerText`)) && (await ev(`document.activeElement.id`)) === "ask", "the guide opens in place of the case file, says what it is, and is ready to type in");
  const askIt = async (q) => { await ev(`(() => { const i = document.getElementById("ask"); i.value = ${JSON.stringify(q)}; document.getElementById("askForm").dispatchEvent(new Event("submit", { cancelable: true, bubbles: true })); })()`); return ev(`(() => { const b = [...document.querySelectorAll("#chat .bot")].pop(); return { text: b.innerText, actions: [...b.querySelectorAll(".g-actions button, .g-actions a")].map((x) => x.textContent) }; })()`); };
  let ga = await askIt("is this photo AI generated?");
  check(/No tool can prove/.test(ga.text) && ga.actions.join("|") === "Open AI traces|Open Photo details|Open Video frames" && (await ev(`document.getElementById("ask").value`)) === "", "a question gets its fixed answer and the tools that fit", ga);
  ga = await askIt("who is the man in this photo?");
  check(/doesn't identify, locate or look up people/.test(ga.text), "it won't help identify a person");
  ga = await askIt("what does MMSI 413212230 mean?");
  check(/^On the vessel list: Da Yang Hao/.test(ga.actions[0]) && /Decode 413212230/.test(ga.actions[1]), "a code inside a question is picked out", ga.actions);
  await ev(`[...document.querySelectorAll("#chat .bot")].pop().querySelector(".g-actions button").click()`);
  await waitFor(`location.hash === "#/t/vessels?q=413212230" && !document.getElementById("guide").hidden`);
  check(true, "its button opens the tool with the value, and the guide stays open beside it");
  await ev(`document.querySelector("#starters button").click()`);
  check((await ev(`document.querySelectorAll("#chat .me").length`)) === 4 && (await ev(`document.getElementById("chat").innerHTML.includes("<script")`)) === false, "a starter question asks itself");
  await askIt("<img src=x onerror=window.__pwned=1>"); 
  check((await ev(`window.__pwned`)) === undefined && /<img src=x/.test(await ev(`[...document.querySelectorAll("#chat .me")].pop().textContent`)), "what is typed is shown as text, never run");
  await shot("07b-guide");
  await ev(`document.getElementById("caseBtn").click()`);
  check(await ev(`!document.getElementById("drawer").hidden && document.getElementById("guide").hidden`), "opening the case file closes the guide");

  // ---- the network map: built from the case, edited, saved
  await goto("#/t/network"); await waitFor(`T.doc("network") && T.q("network", "#graph canvas")`);
  await ev(`T.doc("network").defaultView.confirm = () => true`);
  await ev(`T.q("network", "#fromCase").click()`);
  await waitFor(`/Added \\d+ entit/.test(T.q("network", "#status").textContent)`, 15000);
  const nt = await ev(`T.q("network", "#linkTable").innerText`), ns = await ev(`T.q("network", "#summary").textContent`);
  check(/Ministry of Natural Resources\s+operates or manages\s+Da Yang Hao/.test(nt) && /sample_with_ai_settings\.png|exif\.jpg/.test(await ev(`[...T.q("network", "#eFrom").options].map((o) => o.text).join("|")`)), "Add from this case builds the vessel, its operator and the case's files", { ns, nt: nt.slice(0, 200) });
  const before = await ev(`T.q("network", "#linkTable tbody").children.length`);
  await ev(`(() => { const d = T.doc("network"), set = (id, v) => { d.getElementById(id).value = v; }; set("nType", "organisation"); d.getElementById("nType").dispatchEvent(new Event("change")); set("nLabel", "Test Holding Co"); d.getElementById("nodeForm").dispatchEvent(new Event("submit", { cancelable: true })); })()`);
  await ev(`(() => { const d = T.doc("network"), from = [...d.getElementById("eFrom").options].find((o) => /Test Holding Co/.test(o.text)).value, to = [...d.getElementById("eTo").options].find((o) => /Da Yang Hao/.test(o.text)).value;
    d.getElementById("eFrom").value = from; d.getElementById("eTo").value = to; d.getElementById("eRel").value = "owns"; d.getElementById("eConf").value = "reported"; d.getElementById("eSrc").value = ""; d.getElementById("edgeForm").dispatchEvent(new Event("submit", { cancelable: true })); })()`);
  check(/needs a source/.test(await ev(`T.q("network", "#status").textContent`)), "a link without a source is refused unless marked unverified");
  await ev(`(() => { const d = T.doc("network"); d.getElementById("eSrc").value = "Invented register"; d.getElementById("eHref").value = "javascript:alert(1)"; d.getElementById("edgeForm").dispatchEvent(new Event("submit", { cancelable: true })); })()`);
  await waitFor(`T.q("network", "#linkTable tbody").children.length === ${before} + 1`);
  check((await ev(`[...T.q("network", "#linkTable").querySelectorAll("a")].every((a) => a.href.startsWith("https://"))`)) && /Test Holding Co\s+owns\s+Da Yang Hao/.test(await ev(`T.q("network", "#linkTable").innerText`)), "the link is added, and a script address is dropped from its source");
  check(await ev(`T.save()`) === 1, "network map saved to the case");
  en = await ev(`T.entries()`); const nw = en[en.length - 1];
  check(nw.imgs === 1 && /entities and \d+ links/.test(nw.text) && /Test Holding Co/.test(nw.text), "its entry has the summary, the links and a picture of the map", { imgs: nw.imgs, text: nw.text.slice(0, 160) });
  await shot("07c-network");

  // ---- going back to an earlier tool keeps its result
  await goto("#/t/id-decoder"); await sleep(400);
  check(/413: China/.test(await ev(`T.q("id-decoder", "#results").innerText`)), "returning to a tool finds its earlier result still there");

  // ---- the case file: notes, export, persistence, import
  await ev(`document.getElementById("caseTitle").value = "Test <case>"; document.getElementById("caseTitle").dispatchEvent(new Event("input", { bubbles: true }))`);
  await ev(`document.getElementById("addNote").click()`); await waitFor(`document.activeElement.tagName === "TEXTAREA"`);
  await ev(`document.activeElement.value = "Checked against the port authority notice. <b>bold</b>"; document.activeElement.dispatchEvent(new Event("input", { bubbles: true }))`);
  await sleep(700);
  const total = await ev(`T.count()`);
  check(total === 12, "twelve entries in the case", total);
  await ev(`T.hook(); document.getElementById("expHtml").click(); document.getElementById("expMd").click(); document.getElementById("expJson").click()`);
  const [html, md, json] = await ev(`Promise.all(T.blobs.map((b) => b.text()))`);
  check(html.includes("Test &lt;case&gt;") && !html.includes("<b>bold</b>") && html.includes(sha) && (html.match(/<section class="entry">/g) || []).length === 12 && (html.match(/<img /g) || []).length >= 4, "the HTML report has every entry, the hash and the images, with text escaped");
  check(md.startsWith("# Test <case>") && md.includes("`" + sha + "`") && md.includes("Method note"), "the Markdown report has the hash and the method note");
  fs.writeFileSync(path.join(OUT, "report.html"), html); fs.writeFileSync(path.join(OUT, "report.md"), md);
  await shot("07-case-file");
  await open(); await ev(`document.getElementById("caseBtn").click()`);
  check(await ev(`T.count()`) === 12 && (await ev(`document.getElementById("caseTitle").value`)) === "Test <case>", "after a reload the case, its title and its entries are still there");
  check((await ev(`[...document.querySelectorAll("#entries textarea")].pop().value`)).startsWith("Checked against"), "the note was kept");
  await goto("#/t/network"); await waitFor(`T.doc("network") && T.q("network", "#linkTable tbody").children.length > 0`);
  check(/Test Holding Co/.test(await ev(`T.q("network", "#linkTable").innerText`)), "the network map is still there after a reload");
  await ev(`(() => { const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(json)}], "case.json", { type: "application/json" })); const i = document.getElementById("impJson"); i.files = dt.files; i.dispatchEvent(new Event("change", { bubbles: true })); })()`);
  await waitFor(`document.getElementById("caseSel").options.length === 2 && T.count() === 12`);
  check(true, "an exported case file imports as a second case with the same entries");
  await ev(`(() => { const dt = new DataTransfer(); dt.items.add(new File(["{not json"], "x.json")); const i = document.getElementById("impJson"); i.files = dt.files; i.dispatchEvent(new Event("change", { bubbles: true })); })()`);
  await waitFor(`/isn't a Gelert case/.test(T.toast())`); check(true, "a file that isn't a case is refused");

  // ---- the ship model (slow: only with --models)
  if (MODELS) {
    await goto("#/"); await ev(`T.pickFile("tools/ship-spotter/examples/norfolk-2025-naip.jpg", "norfolk-2025-naip.jpg", "image/jpeg")`);
    await waitFor(`document.querySelectorAll("#picked .p-qs button").length === 5`);
    await ev(`[...document.querySelectorAll("#picked .p-qs button")].find((b) => /ships/.test(b.textContent)).click()`);
    await waitFor(`/is waiting\\. Load the model/.test(document.getElementById("handoff").textContent)`, 20000);
    check(true, "ship-spotter says the file is waiting for the model");
    await shot("08-ship-waiting");
    await ev(`T.q("ship-spotter", "#loadModel").click()`);
    await waitFor(`T.q("ship-spotter", "#file").files.length === 1`, 600000);
    check(true, "once the model loaded, the file was added by itself");
    await waitFor(`!T.q("ship-spotter", "#out").hidden && /Done/.test(T.q("ship-spotter", "#status").textContent)`, 300000);   // the tool starts scanning as soon as it has a file
    check(await ev(`T.save()`) === 1, "ship-spotter result saved");
    en = await ev(`T.entries()`); const sp = en[en.length - 1];
    check(sp.imgs === 1 && /Arleigh Burke/.test(sp.text) && /norfolk-2025-naip\.jpg/.test(sp.input), "the boxed image and the list of types were saved", { input: sp.input, imgs: sp.imgs, text: sp.text.slice(0, 120) });
    await shot("09-ship-saved");
  }

  // ---- a phone-sized screen, and the light theme
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await open();
  check(await ev(`document.documentElement.scrollWidth <= innerWidth && getComputedStyle(document.getElementById("menu")).display !== "none"`), "on a phone nothing overflows sideways and the menu button shows");
  await shot("10-phone-home");
  await goto("#/t/pivot?q=CVE-2021-44228"); await waitFor(`T.q("pivot", "#results .card")`); await shot("11-phone-tool");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
  await open(); await shot("12-home-light");

  const mine = problems.filter((p) => !/favicon|cdn\.jsdelivr|huggingface|raw\.githubusercontent/.test(p));
  check(mine.length === 0, "no script errors or blocked requests on the dashboard", mine.slice(0, 6));
}
run().catch((e) => { check(false, "run stopped: " + e.message); }).finally(() => {
  const bad = results.filter((r) => !r.ok).length; console.log(`\n${results.length - bad} of ${results.length} checks passed`);
  try { ws.close(); } catch (_) { /* closed */ } chrome.kill(); setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (_) { /* in use */ } process.exit(bad ? 1 : 0); }, 800);
});
