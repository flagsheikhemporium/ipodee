#!/usr/bin/env node
// Gelert MCP server: gives an AI agent the same checks the Gelert dashboard runs, as tools it can call.
// Everything here runs on this computer with no network use. The answers come from the same code and tables as the
// dashboard (lib/ is copied in by sync_tools.py), so an agent can't make them up: it can only ask and report.
// One tool writes a file: case_add keeps a case log, in the working folder, in the format the dashboard imports.
// No packages needed. Start it from an MCP client:  node agent/mcp/server.mjs
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import readline from "node:readline";
import { callsignIndex, decodeAny } from "./lib/decoder.mjs";

const G = createRequire(import.meta.url)("./lib/core.cjs");
const HERE = path.dirname(fileURLToPath(import.meta.url));
const load = (f) => JSON.parse(readFileSync(path.join(HERE, "lib", "data", f), "utf8"));
const NAME = "gelert", PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const reg = load("tools.json"), lock = load("tools.lock.json"), vessels = load("vessels.json"), countries = load("countries.json").countries;
const rs = load("registration_squawk.json"), callsigns = load("callsign_series.json"), tlds = new Set(load("tlds.json").tlds);
const tables = { mid: load("mid.json"), mmsi: load("mmsi_rules.json"), callsigns, callsignIdx: callsignIndex(callsigns.series), icao: load("icao24.json"), marks: rs.marks, squawks: rs.squawks };
const DASHBOARD = reg.site;
const KINDS = ["MMSI", "IMO", "CALLSIGN", "ICAO24", "NNUMBER", "REGISTRATION", "SQUAWK"];

class ToolError extends Error {}
const text = (v, max = 2048) => { if (typeof v !== "string" || !v.trim()) throw new ToolError("This input must be text and can't be empty."); if (v.length > max) throw new ToolError(`This input is too long (over ${max} characters).`); return v.trim(); };
const LEAD = "This is a lead to confirm against other evidence, not a conclusion.";

// ---------------------------------------------------------------- the checks
function decode_identifier({ value, kind }) {
  const v = text(value, 64);
  if (kind != null && !KINDS.includes(kind)) throw new ToolError(`kind must be one of: ${KINDS.join(", ")}.`);
  const res = decodeAny(v, tables, kind || null);
  if (!res.length) return `Not recognised: "${v}" doesn't match the format of an MMSI, IMO number, call sign, ICAO hex address, aircraft registration or squawk code${kind ? ` (read as ${kind})` : ""}. Check for typing errors.`;
  return res.map((r) => [`${r.title}: ${r.input}`, ...r.facts.map((f) => `- ${f.label}: ${f.value}${f.source ? ` (source: ${f.source})` : ""}`),
    ...r.cautions.map((c) => `Caution: ${c.text}${c.source ? ` (${c.source})` : ""}`)].join("\n")).join("\n\n")
    + (res.length > 1 ? `\n\nThis could be read ${res.length} ways; each is shown.` : "") + "\n\nAn identifier shows how a number was formed and which State it was allocated to. It does not show which ship or aircraft is using it: identities are copied and spoofed.";
}

function read_indicator({ value }) {
  const v = text(value), res = G.parseIndicator(v);
  if (!res.length) return `Not recognised: "${v.slice(0, 120)}" doesn't match the format of an IP address, domain, URL, file hash, CVE, ATT&CK ID, AS number or coordinates. For a ship or aircraft code, use decode_identifier.`;
  return res.map((r) => [`${r.title}: ${r.value}`, ...(r.wasDefanged ? ["- It was written defanged; this is what it means."] : []), ...r.facts.map((f) => `- ${f.label}: ${f.value}${f.source ? ` (source: ${f.source})` : ""}`),
    ...(r.defanged !== r.value ? [`- Safe to share as: ${r.defanged}`] : []), ...r.cautions.map((c) => `Caution: ${c}`),
    ...(r.pivots.length ? ["Where it can be looked up (this tool opened none of them; opening one sends the indicator to that site, so ask the user first):", ...r.pivots.map((p) => `- ${p.name}: ${p.url} (${p.shows})`)] : [])].join("\n")).join("\n\n")
    + "\n\nThis reads the format only. It did not check whether the address is live, the domain registered, the hash malicious or the CVE real.";
}

function extract_indicators({ text: t }) {
  const r = G.extractIndicators(text(t, 2000000), { tlds });
  if (!r.items.length) return `No indicators found in ${r.chars.toLocaleString("en")} characters.`;
  return `${r.items.length} indicator${r.items.length === 1 ? "" : "s"} in ${r.chars.toLocaleString("en")} characters: ${G.countsText(r.counts)}${r.truncated ? " (the text was too long to read in full)" : ""}.\n\n`
    + G.EXTRACT_ORDER.filter((k) => r.counts[k]).map((k) => `${G.TYPE_NAME[k]} (${r.counts[k]})\n` + r.items.filter((i) => i.type === k).map((i) =>
      `- ${i.value}${i.defanged !== i.value ? `  [share as: ${i.defanged}]` : ""}${i.derived ? "" : `  seen ${i.count}×`}${[i.note, i.wasDefanged ? "written defanged" : ""].filter(Boolean).length ? `  (${[i.note, i.wasDefanged ? "written defanged" : ""].filter(Boolean).join("; ")})` : ""}`).join("\n")).join("\n\n")
    + "\n\nThis lists whatever matches a known format. A version number can pass for an IP address and a file name for a domain, and a report names clean addresses beside bad ones: read each item in its context. Nothing was looked up.";
}

const VESSEL_FIELDS = [["name_zh", "Chinese name"], ["former_names", "Former names"], ["category", "Category"], ["hull_number", "Hull number"], ["imo", "IMO number"], ["mmsi", "MMSI"], ["call_sign", "Call sign"], ["flag", "Flag"],
  ["operator", "Operator"], ["home_port", "Home port"], ["type_or_class", "Type or class"], ["built_year", "Built"], ["notable_activity", "Reported activity"], ["label_source", "Who says so"], ["label_tier", "Kind of label"],
  ["confidence", "Confidence"], ["confidence_reason", "Why that confidence"], ["registry_check", "Register check"], ["sources", "Sources"], ["identifier_sources", "Identifiers from"], ["last_checked", "Last checked"]];
function search_vessels({ query }) {
  const q = text(query, 120), hits = G.matchVessels(q, vessels.vessels);
  const about = `The list is OSINT JOURNO's china-state-vessels dataset (${vessels.vessels.length} vessels, CC BY 4.0, version ${vessels.commit}).`;
  if (!hits.length) return `Not on the list: nothing matches "${q}". ${about} It is short, so a ship that isn't on it may still be state-linked.`;
  return `${hits.length} ${hits.length === 1 ? "vessel matches" : "vessels match"} "${q}"${hits.length > 8 ? " (first 8 shown)" : ""}.\n\n` + hits.slice(0, 8).map(({ vessel: v, exact }) =>
    [`${v.name_en} (dataset row ${v.id})${exact ? ", matched on an identifier" : ", matched on its name"}`, ...VESSEL_FIELDS.filter(([k]) => v[k]).map(([k, label]) => `- ${label}: ${k === "category" ? G.CATEGORY[v[k]] || v[k] : v[k]}`)].join("\n")).join("\n\n")
    + `\n\n${about} A "reported maritime militia" label is the assessment of the organisation named beside it. A matching MMSI or call sign shows what a transponder sends, which can be copied or spoofed.`;
}

function country_sources({ country }) {
  const q = text(country, 80), f = G.fold(q);
  const found = countries.filter((c) => G.fold(c.name) === f || (q.length === 2 && c.iso === q.toUpperCase()));
  const loose = found.length ? found : countries.filter((c) => f.length >= 3 && G.fold(c.name).includes(f)).slice(0, 5);
  if (!loose.length) return `No country matches "${q}". Give its English name or two-letter ISO code.`;
  return loose.map((c) => (c.sources
    ? `${c.name}: ${c.sources} public-record and open-data sources, links last checked ${c.checked}.\n- List: ${c.repo}\n- Topics: ${c.topics.join("; ")}\n- On the globe: ${DASHBOARD}#/t/osint-globe?iso=${c.iso}`
    : `${c.name}: no list yet. One can be requested at https://github.com/Ghongha007/osint-globe/issues/new?template=country-request.yml`)).join("\n\n")
    + "\n\nLinks rot and registers change: check that a source still works before relying on it.";
}

function list_checks() {
  const groups = Object.fromEntries(reg.groups.map((g) => [g.id, g.title]));
  const here = { "id-decoder": "decode_identifier", pivot: "read_indicator", extract: "extract_indicators", vessels: "search_vessels", "osint-globe": "country_sources" };
  const cli = { aitrace: "python3 -m aitrace <file>   (github.com/Ghongha007/aitrace)", groundline: "groundline check -s <source> -d <draft>   (github.com/Ghongha007/groundline)" };
  return "Gelert's checks. Each answers one question and has a stated limit; give the limit whenever you report a result.\n\n" + reg.tools.map((t) =>
    [`${t.title} (${t.name}) · ${groups[t.group]}`, `- Question: ${t.question}`, `- Limit: ${t.limit}`,
      `- How to run it: ${here[t.id] ? `call the ${here[t.id]} tool` : cli[t.id] ? `in the dashboard, or on this computer with: ${cli[t.id]}` : "in the dashboard only (it needs the user's browser)"}: ${DASHBOARD}#/t/${t.id}`].join("\n")).join("\n\n");
}

// ---------------------------------------------------------------- files: a hash, and the case log
// Paths are kept inside the folder the agent is working in, so a tool call can't be steered at files elsewhere.
function inside(p, what) {
  const full = path.resolve(process.cwd(), text(p, 1024)), rel = path.relative(process.cwd(), full);
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw new ToolError(`${what} must be inside the working folder (${process.cwd()}).`);
  return full;
}
function sha256(full) {
  return new Promise((resolve, reject) => { const h = createHash("sha256"); createReadStream(full).on("data", (d) => h.update(d)).on("end", () => resolve(h.digest("hex"))).on("error", reject); });
}
async function fileFacts(p) {
  const full = inside(p, "The file");
  if (!existsSync(full) || !statSync(full).isFile()) throw new ToolError(`There is no file at ${p}.`);
  return { full, name: path.basename(full), size: statSync(full).size, sha256: await sha256(full) };
}
async function hash_file({ path: p }) {
  const f = await fileFacts(p);
  return `${f.name}\n- Size: ${G.fmtBytes(f.size)} (${f.size} bytes)\n- SHA-256: ${f.sha256}\n\nA hash identifies this exact file. Any change to the file, including re-saving or re-compressing it, gives a different hash.`;
}
function readCase(full) {
  if (!existsSync(full)) return null;
  let obj; try { obj = JSON.parse(readFileSync(full, "utf8")); } catch (_) { throw new ToolError("That file exists and is not a Gelert case file. Choose another name."); }
  if (!obj || obj.format !== "gelert-case") throw new ToolError("That file exists and is not a Gelert case file. Choose another name.");
  return G.cleanCase(obj);
}
async function case_add(a) {
  const file = text(a.case_file, 1024);
  if (!/\.json$/i.test(file)) throw new ToolError("case_file must end in .json");
  const full = inside(file, "The case file"), existing = readCase(full);
  const called = { decode_identifier: "id-decoder", read_indicator: "pivot", extract_indicators: "extract", search_vessels: "vessels", country_sources: "osint-globe" }[a.tool];   // an agent usually gives the name of the tool it called
  const known = reg.tools.find((t) => t.id === (called || a.tool) || t.name === a.tool || t.title === a.tool);
  const toolName = text(a.tool, 60), result = text(a.result, 20000);
  let input = { kind: "none" };
  if (a.input_file) { const f = await fileFacts(a.input_file); input = { kind: "file", name: f.name, size: f.size, sha256: f.sha256 }; }
  else if (a.input_text) input = { kind: "text", text: text(a.input_text) };
  const entry = G.cleanEntry({ id: "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), at: new Date().toISOString(),
    tool: { id: known ? known.id : toolName.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "other", name: known ? known.name : toolName, question: a.question ? text(a.question, 200) : known ? known.question : "",
      version: `${known && lock[known.id] ? `${known.name} ${lock[known.id].commit}, ` : ""}run by an AI agent through gelert-mcp ${G.VERSION}` },
    input, text: result, images: [], note: a.note ? text(a.note, 20000) : "", limit: a.limit ? text(a.limit, 600) : known ? known.limit : "" });
  const c = existing ? existing.case : { id: "c" + Date.now().toString(36), title: a.title ? text(a.title, 200) : "Untitled case", created: new Date().toISOString() };
  const entries = [...(existing ? existing.entries : []), entry];
  writeFileSync(full + ".tmp", G.caseJSON(c, entries)); renameSync(full + ".tmp", full);
  return `Logged as entry ${entries.length} in ${path.relative(process.cwd(), full)} (“${c.title}”).${input.sha256 ? ` Input SHA-256: ${input.sha256}.` : ""}\nThe user can open this file in the Gelert dashboard (Case file, then Import) to read it, add notes and export a report.`;
}
function case_report({ case_file }) {
  const full = inside(case_file, "The case file"), c = readCase(full);
  if (!c) throw new ToolError(`There is no case file at ${case_file}.`);
  return G.reportMarkdown(c.case, c.entries);
}

// ---------------------------------------------------------------- what the client is told
const S = (description, extra = {}) => ({ type: "string", description, ...extra });
const TOOLS = [
  [decode_identifier, "Decode a ship or aircraft identifier: MMSI, IMO number, call sign, ICAO 24-bit hex address, aircraft registration or squawk code. Returns what the identifier says (allocating State, kind of station, check digit) with the official source for each fact. Works offline from ITU, ICAO and FAA tables.",
    { value: S("The identifier, e.g. 413212230, 9861342, BQPY, 780A1B, B-18901, 7700"), kind: S("Force one reading instead of detecting it", { enum: KINDS }) }, ["value"], true],
  [read_indicator, "Say what a network indicator or a pair of coordinates is, by its format: IPv4 or IPv6 address (and whether it is public, private or reserved), domain, URL, file hash, CVE, MITRE ATT&CK ID, AS number, or coordinates. Understands defanged forms such as hxxps://example[.]com. Returns cautions and a list of lookup pages. Looks nothing up itself.",
    { value: S("The indicator or coordinates, e.g. 8.8.8.8, example[.]com, CVE-2021-44228, T1566, 48.8584, 2.2945") }, ["value"], true],
  [extract_indicators, "Pull every indicator out of a text: IP addresses, domains, links, email addresses, file hashes, CVEs, MITRE ATT&CK IDs and AS numbers. Reads defanged forms, returns each item plain and defanged with how often it was seen, and flags private addresses and likely file names. Use it on a report, an advisory, email headers or a log. Looks nothing up.",
    { text: S("The text to search, up to about two million characters") }, ["text"], true],
  [search_vessels, "Search OSINT JOURNO's open list of Chinese state-linked vessels (research and survey ships, navy survey, intelligence and space-tracking ships, coast guard cutters, boats reported as maritime militia) by name, IMO, MMSI, call sign or hull number. Returns each match with its sources, who applies the label and the list's confidence.",
    { query: S("A ship's name (English or Chinese) or an identifier") }, ["query"], true],
  [country_sources, "Find OSINT JOURNO's checked list of public records and open-data sources for a country: company registers, courts, procurement, sanctions and more. Returns the list's address, topics and the date its links were last checked.",
    { country: S("The country's English name or two-letter ISO code") }, ["country"], true],
  [list_checks, "List every Gelert check with the question it answers, its limit, and how to run it (a tool here, a command on this computer, or the dashboard in the user's browser). Call this first when unsure which check fits.", {}, [], true],
  [hash_file, "Compute the SHA-256 and size of a file in the working folder, for an evidence log. Reads the file; changes nothing.", { path: S("Path to the file, inside the working folder") }, ["path"], true],
  [case_add, "Append one check to a case log (a JSON file in the working folder, in the format the Gelert dashboard imports). Creates the file if it doesn't exist; never overwrites a file that isn't a case log. Log every check you run, including ones that found nothing.",
    { case_file: S("The case log, e.g. case.json, inside the working folder"), tool: S("Which check was run: the tool you called (e.g. decode_identifier), a Gelert tool's name, or a short name for another method"), result: S("What the check returned, in plain text, as it was returned"),
      input_text: S("What was checked, if it was a typed value"), input_file: S("What was checked, if it was a file in the working folder: it is hashed here"), question: S("The question this check was meant to answer"),
      note: S("What the result was checked against and what it does and doesn't establish"), limit: S("The check's limit, if it isn't a Gelert tool"), title: S("A title for the case, used when the file is created") }, ["case_file", "tool", "result"], false],
  [case_report, "Return a case log as a Markdown report: every entry with its time, input, SHA-256, result, note and limit, and a draft method note.", { case_file: S("The case log, inside the working folder") }, ["case_file"], true],
];
const REGISTRY = new Map(TOOLS.map(([fn, , props, required]) => [fn.name, { fn, allowed: new Set(Object.keys(props)), required }]));
const toolList = () => TOOLS.map(([fn, description, properties, required, readOnly]) => ({ name: fn.name, description, inputSchema: { type: "object", properties, required },
  annotations: readOnly ? { readOnlyHint: true } : { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } }));

async function callTool(name, args) {
  const t = REGISTRY.get(name);
  if (!t) return [`Unknown tool '${name}'.`, true];
  const given = Object.fromEntries(Object.entries(args && typeof args === "object" ? args : {}).filter(([k, v]) => t.allowed.has(k) && v != null));
  const missing = t.required.filter((k) => !(k in given));
  if (missing.length) return [`Missing required input: ${missing.join(", ")}.`, true];
  try { return [await t.fn(given), false]; }
  catch (e) { return [e instanceof ToolError ? e.message : `Unexpected error in ${name}: ${e.message}`, true]; }
}

async function handle(msg) {
  const { id, method } = msg, params = msg.params || {};
  if (method == null || id == null) return null;                          // a response or a notification: nothing to send back
  let result;
  if (method === "initialize") result = { protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0], capabilities: { tools: {} }, serverInfo: { name: NAME, version: G.VERSION },
    instructions: `Gelert's verification checks. ${LEAD} Report what each check shows and what it cannot show, give its limit, and log each one with case_add. Never use these tools to identify or locate a private person.` };
  else if (method === "ping") result = {};
  else if (method === "tools/list") result = { tools: toolList() };
  else if (method === "tools/call") { const [out, isError] = await callTool(params.name || "", params.arguments); result = { content: [{ type: "text", text: out }], isError }; }
  else if (method === "resources/list" || method === "prompts/list") result = { [method.split("/")[0]]: [] };
  else return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
  return { jsonrpc: "2.0", id, result };
}

if (process.argv.length > 2) { console.log(`gelert-mcp ${G.VERSION}: an MCP server over stdio. Start it from an MCP client; see agent/README.md.`); process.exit(0); }
let chain = Promise.resolve();
readline.createInterface({ input: process.stdin, terminal: false }).on("line", (line) => {
  if (!line.trim()) return;
  chain = chain.then(async () => {            // one message at a time, answered in order
    let reply;
    try { const msg = JSON.parse(line); reply = msg && typeof msg === "object" && !Array.isArray(msg) ? await handle(msg) : { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } }; }
    catch (_) { reply = { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }; }
    if (reply) process.stdout.write(JSON.stringify(reply) + "\n");
  });
});
