// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Run: node tests/mcp.test.js
// Starts the agent pack's two MCP servers the way a client would and talks to them over stdio.
const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const root = path.join(__dirname, ".."), G = require("../core.js");

function client(cmd, args, opts) {
  const p = spawn(cmd, args, { stdio: ["pipe", "pipe", "inherit"], ...opts }); let buf = "", id = 0; const waiting = new Map();
  p.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (!line.trim()) continue; const m = JSON.parse(line); const w = waiting.get(m.id); if (w) { waiting.delete(m.id); w(m); } } });
  const send = (method, params) => new Promise((res) => { const n = ++id; waiting.set(n, res); p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n"); });
  return { send, raw: (line) => p.stdin.write(line + "\n"), call: async (name, args) => { const r = (await send("tools/call", { name, arguments: args })).result; return { text: r.content[0].text, isError: r.isError }; }, close: () => p.stdin.end() };
}

(async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "gelert-mcp-"));
  fs.writeFileSync(path.join(work, "empty.bin"), ""); fs.writeFileSync(path.join(work, "other.json"), '{"mine": true}');
  const c = client(process.execPath, [path.join(root, "agent/mcp/server.mjs")], { cwd: work });
  let n = 0; const ok = (cond, label) => { assert.ok(cond, label); n++; };

  const init = (await c.send("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } })).result;
  ok(init.protocolVersion === "2025-06-18" && init.serverInfo.name === "gelert" && init.capabilities.tools, "initialize");
  ok(/private person/.test(init.instructions), "the server's instructions carry the rule about people");
  c.raw(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }));          // a notification gets no reply
  ok((await c.send("initialize", { protocolVersion: "1999-01-01" })).result.protocolVersion === "2025-06-18", "an unknown protocol version falls back to the newest");
  const tools = (await c.send("tools/list")).result.tools;
  ok(tools.map((t) => t.name).join(",") === "decode_identifier,read_indicator,extract_indicators,search_vessels,country_sources,list_checks,hash_file,case_add,case_report", "the nine tools");
  ok(tools.every((t) => t.description.length > 40 && t.inputSchema.type === "object") && tools.filter((t) => !t.annotations.readOnlyHint).map((t) => t.name).join() === "case_add", "only case_add is marked as writing");
  ok((await c.send("nope/nope")).error.code === -32601, "unknown method");

  let r = await c.call("decode_identifier", { value: "413212230" });
  ok(!r.isError && /MMSI/.test(r.text) && /413: China/.test(r.text) && /source: /.test(r.text) && /copied and spoofed/.test(r.text), "an MMSI is decoded with its source and its limit");
  ok(/A835AF|N628TS/.test((await c.call("decode_identifier", { value: "N628TS" })).text), "an N-number");
  ok(/Not recognised/.test((await c.call("decode_identifier", { value: "!!" })).text), "nonsense is not recognised");
  ok((await c.call("decode_identifier", { value: "7700", kind: "BANANA" })).isError, "a bad kind is refused");
  ok((await c.call("decode_identifier", {})).isError, "a missing input is refused");

  r = await c.call("read_indicator", { value: "hxxps://login.example[.]com/a?x=1" });
  ok(/Web address \(URL\): https:\/\/login\.example\.com\/a\?x=1/.test(r.text) && /written defanged/.test(r.text) && /ask the user first/.test(r.text) && /web\.archive\.org/.test(r.text), "a defanged URL is read, and the lookups are offered, not run");
  r = await c.call("read_indicator", { value: "192.168.1.10" });
  ok(/Private network/.test(r.text) && !/Where it can be looked up/.test(r.text), "a private address gets no lookup pages");
  ok(/Coordinates: 48\.8584, 2\.2945/.test((await c.call("read_indicator", { value: "48.8584, 2.2945" })).text), "coordinates");

  r = await c.call("extract_indicators", { text: "C2 at 198.51.100[.]23 and hxxps://login.example[.]com/a; see report.pdf, CVE-2021-44228." });
  ok(/4 indicators in \d+ characters: 1 IPv4 address, 1 domain, 1 link and 1 CVE\./.test(r.text) && /198\.51\.100\.23 {2}\[share as: 198\[\.\]51\[\.\]100\[\.\]23\]/.test(r.text) && /written defanged/.test(r.text) && /host of a link/.test(r.text) && !/report\.pdf/.test(r.text) && /Nothing was looked up/.test(r.text), "indicators are pulled out of a text, defanged, without the file name");
  ok(/No indicators found/.test((await c.call("extract_indicators", { text: "nothing to see here" })).text), "a text with none");
  r = await c.call("search_vessels", { query: "413212230" });
  ok(/Da Yang Hao/.test(r.text) && /matched on an identifier/.test(r.text) && /Sources: /.test(r.text) && /Confidence: /.test(r.text), "a vessel is found by MMSI with its sources and confidence");
  ok(/Not on the list/.test((await c.call("search_vessels", { query: "999999999" })).text) && /may still be state-linked/.test((await c.call("search_vessels", { query: "999999999" })).text), "absence from the list is reported as meaning nothing");
  r = await c.call("country_sources", { country: "India" });
  ok(/India: \d+ public-record/.test(r.text) && /github\.com\/Ghongha007\/india-osint/.test(r.text) && /last checked \d{4}-/.test(r.text), "a country with a list");
  ok(/no list yet/.test((await c.call("country_sources", { country: "KE" })).text), "a country without one");
  r = await c.call("list_checks", {});
  ok((r.text.match(/- Question: /g) || []).length === 15 && /call the read_indicator tool/.test(r.text) && /call the extract_indicators tool/.test(r.text) && /in the dashboard only/.test(r.text) && /python3 -m aitrace/.test(r.text), "every check is listed with how to run it");

  r = await c.call("hash_file", { path: "empty.bin" });
  ok(/e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855/.test(r.text), "hash of an empty file");
  ok((await c.call("hash_file", { path: "../../etc/passwd" })).isError && (await c.call("hash_file", { path: "/etc/passwd" })).isError, "files outside the working folder are refused");
  ok((await c.call("hash_file", { path: "missing.bin" })).isError, "a missing file is refused");

  r = await c.call("case_add", { case_file: "case.json", title: "Port visit", tool: "decode_identifier", input_text: "413212230", result: "MMSI: 413212230\n- MID: 413: China" });
  ok(!r.isError && /entry 1 in case\.json/.test(r.text), "the case log is created");
  r = await c.call("case_add", { case_file: "case.json", tool: "reverse image search", input_file: "empty.bin", result: "No earlier copies found.", note: "Searched two engines.", limit: "An engine's index is not the whole web." });
  ok(/entry 2/.test(r.text) && /SHA-256: e3b0c442/.test(r.text), "a second entry, with its file hashed");
  const saved = G.cleanCase(JSON.parse(fs.readFileSync(path.join(work, "case.json"), "utf8")));
  ok(saved.case.title === "Port visit" && saved.entries.length === 2 && saved.entries[0].tool.id === "id-decoder" && /id-decoder [0-9a-f]{7}, run by an AI agent/.test(saved.entries[0].tool.version)
    && /copied and spoofed/.test(saved.entries[0].limit) && saved.entries[1].input.sha256.startsWith("e3b0c442") && saved.entries[1].tool.name === "reverse image search", "the file is a case the dashboard can import");
  ok((await c.call("case_add", { case_file: "other.json", tool: "x", result: "y" })).isError && fs.readFileSync(path.join(work, "other.json"), "utf8") === '{"mine": true}', "a file that isn't a case log is never overwritten");
  ok((await c.call("case_add", { case_file: "../escape.json", tool: "x", result: "y" })).isError && (await c.call("case_add", { case_file: "case.txt", tool: "x", result: "y" })).isError, "the case log must be a .json inside the working folder");
  r = await c.call("case_report", { case_file: "case.json" });
  ok(r.text.startsWith("# Port visit") && /## 2\. reverse image search/.test(r.text) && /Method note/.test(r.text), "the report");
  c.raw("{not json"); ok((await c.send("ping")).result, "a broken line doesn't stop the server");
  c.close();

  // the bundled verify server (Python, standard library only): it must start and list its tools from the copy in the pack
  if (spawnSync("python3", ["--version"]).status === 0) {
    const v = client("python3", ["-m", "verify_mcp"], { env: { ...process.env, PYTHONPATH: path.join(root, "agent/vendor") }, cwd: work });
    ok((await v.send("initialize", { protocolVersion: "2025-06-18" })).result.serverInfo.name === "verify-mcp", "verify-mcp starts from the pack");
    const vt = (await v.send("tools/list")).result.tools.map((t) => t.name);
    ok(vt.includes("wayback_history") && vt.includes("sun_position") && vt.length >= 8, "and lists its lookups");
    v.close();
  }

  // the plugin's own files
  const plugin = JSON.parse(fs.readFileSync(path.join(root, "agent/.claude-plugin/plugin.json"), "utf8")), mcp = JSON.parse(fs.readFileSync(path.join(root, "agent/.mcp.json"), "utf8"));
  const market = JSON.parse(fs.readFileSync(path.join(root, ".claude-plugin/marketplace.json"), "utf8"));
  ok(plugin.name === "gelert" && plugin.version === G.VERSION && Object.keys(mcp.mcpServers).join() === "gelert,verify" && mcp.mcpServers.gelert.args[0] === "${CLAUDE_PLUGIN_ROOT}/mcp/server.mjs", "plugin manifest and server config");
  ok(market.plugins.find((p) => p.name === "gelert").source === "./agent" && market.plugins.length === 3, "marketplace lists the pack and the two skill sets");
  for (const f of ["agent/skills/check/SKILL.md", "agent/agents/verifier.md"]) {
    const t = fs.readFileSync(path.join(root, f), "utf8"), fm = /^---\n([\s\S]*?)\n---\n/.exec(t);
    ok(fm && /^name: [a-z-]+$/m.test(fm[1]) && /^description: .{60,}$/m.test(fm[1]), `${f} has a name and a description`);
    ok(/private (person|people|individual)/i.test(t) && /case_add/.test(t) && /lead/.test(t), `${f} carries the rules`);
  }
  fs.rmSync(work, { recursive: true, force: true });
  console.log(`${n} checks passed`);
})().catch((e) => { console.error("FAIL " + e.message); process.exit(1); });
