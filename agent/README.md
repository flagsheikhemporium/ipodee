# Gelert agent pack

Gelert's checks, as tools an AI agent can call, with the method it should follow.

An agent is good at deciding what to check next. It is bad at knowing which country an MMSI belongs to or whether an IP address is in a reserved range: it will often make a confident guess. This pack gives the agent the same code and tables the [Gelert dashboard](../README.md) uses, so those answers are looked up, not guessed, and it gives the agent rules for reporting them.

## What's in it

- **`gelert` tools** (run on your computer, no network use):
  - `decode_identifier`: MMSI, IMO number, call sign, ICAO hex, aircraft registration, squawk, each fact with its official source
  - `read_indicator`: what an IP address, domain, URL, hash, CVE, ATT&CK ID, AS number or pair of coordinates is, by its format, with cautions and a list of lookup pages (it opens none)
  - `extract_indicators`: every IP address, domain, link, hash, CVE, ATT&CK ID and AS number in a report or a log, plain and defanged
  - `search_vessels`: OSINT JOURNO's list of Chinese state-linked vessels, with sources and confidence
  - `country_sources`: the checked list of public records for a country
  - `list_checks`: every Gelert check, its limit and how to run it
  - `hash_file`, `case_add`, `case_report`: an evidence log in the format the dashboard imports
- **`verify` tools** ([verify-mcp](https://github.com/Ghongha007/verify-mcp), keyless, read-only lookups): web archive history, domain registration, DNS, certificate names, link expansion, reverse-image search links, sun position and shadow times
- **`check` skill**: which check answers which question, the rules, how to keep the log, how to report
- **`verifier` agent**: a subagent that does a whole verification task this way

## The rules it works under

- A result is a lead, never an identification, and it is reported with its limit.
- It doesn't identify, locate or profile private people.
- It asks before anything leaves your computer: an upload, a link sent to a scanner, a lookup on an outside site.
- It doesn't open suspicious links.
- It attributes claims, and it logs every check, including the ones that found nothing.

These are instructions to the agent. They make good behaviour the default; they don't make bad behaviour impossible. Read what it did before you rely on it: the case log is there for that.

## Install

**Claude Code:**

```
/plugin marketplace add OSINT-JOURNO/gelert
/plugin install gelert@osint-journo
```

The same marketplace has two sets of skills you can add: `osint-skills@osint-journo` (geolocation, chronolocation, image verification, archiving, attribution, network mapping) and `osint-visuals@osint-journo` (evidence graphics).

To try it from a checkout without installing: `claude --plugin-dir /path/to/gelert/agent`

**Any other agent that speaks MCP** (Claude Desktop, Cursor, OpenCode, Goose and others): add the two servers to its MCP settings, with the path to your checkout.

```json
{
  "mcpServers": {
    "gelert": { "command": "node", "args": ["/path/to/gelert/agent/mcp/server.mjs"] },
    "verify": { "command": "python3", "args": ["-m", "verify_mcp"], "env": { "PYTHONPATH": "/path/to/gelert/agent/vendor" } }
  }
}
```

Then copy `skills/check` into the agent's skills folder, if it reads [Agent Skills](https://agentskills.io).

**You need** Node 18 or newer for the `gelert` tools and Python 3.10 or newer for the `verify` tools. Nothing else is installed.

## What reaches the network

The `gelert` tools reach nothing. The `verify` tools contact the service each lookup names: the Internet Archive (`web.archive.org`, `archive.org`), `rdap.org` and the registry it redirects to, `cloudflare-dns.com`, and `crt.sh`. `expand_link` contacts the link you give it, which is why the agent is told to ask first.

`case_add` is the only tool that writes a file: a case log, inside the folder the agent is working in. It never overwrites a file that isn't a case log.

## Where the code comes from

`mcp/lib/` and `vendor/` are copies, made by `sync_tools.py` in the repository root from Gelert's own `core.js`, the [id-decoder](https://github.com/Ghongha007/id-decoder) tables and verify-mcp. Don't edit them here. `node tests/mcp.test.js` (from the root) starts both servers and checks every tool.

MIT. The vessel list is CC BY 4.0, OSINT JOURNO.
