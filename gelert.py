#!/usr/bin/env python3
# 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"""Run Gelert on your own computer:  python3 gelert.py

Serves this folder to your own browser only (127.0.0.1), so the dashboard and its tools work without the public
site. The tools still fetch their model or runtime the first time you use them. Nothing is installed.

  python3 gelert.py            start it and open the browser
  python3 gelert.py --no-open  start it and print the address
  python3 gelert.py --port N   use another port (default 8642)
  python3 gelert.py list       list the tools"""
import argparse, functools, http.server, json, os, socketserver, sys, threading, webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm",
                      ".webmanifest": "application/manifest+json", ".json": "application/json", ".svg": "image/svg+xml"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        super().end_headers()

    def log_message(self, *args):
        pass


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def list_tools():
    reg = json.load(open(os.path.join(HERE, "tools.json"), encoding="utf-8"))
    lock = json.load(open(os.path.join(HERE, "tools.lock.json"), encoding="utf-8"))
    groups = {g["id"]: g["title"] for g in reg["groups"]}
    for t in reg["tools"]:
        version = lock.get(t["id"], {}).get("commit", "built in")
        print(f"{t['name']:<20} {t['question']}\n{'':<20} {groups[t['group']]} · {version}\n")
    for g in reg.get("elsewhere", []):
        print(g["title"].upper())
        for it in g["items"]:
            print(f"  {it['name']:<24} {it['url']}" + (f"\n  {'':<24} $ {it['run']}" if it.get("run") else ""))
        print()


def main():
    ap = argparse.ArgumentParser(prog="gelert", description="Run the Gelert dashboard on this computer.")
    ap.add_argument("command", nargs="?", default="open", choices=["open", "list"])
    ap.add_argument("--port", type=int, default=8642)
    ap.add_argument("--no-open", action="store_true", help="don't open the browser")
    a = ap.parse_args()
    if a.command == "list":
        return list_tools()
    if not os.path.exists(os.path.join(HERE, "tools.lock.json")):
        sys.exit("The tools haven't been copied in yet. Run: python3 sync_tools.py")
    try:
        srv = Server(("127.0.0.1", a.port), functools.partial(Handler, directory=HERE))
    except OSError as e:
        sys.exit(f"Couldn't use port {a.port} ({e.strerror}). Try: python3 gelert.py --port {a.port + 1}")
    url = f"http://127.0.0.1:{a.port}/"
    print(f"Gelert is running at {url}\nOnly this computer can reach it. Press Ctrl+C to stop.")
    if not a.no_open:
        threading.Timer(0.4, webbrowser.open, [url]).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
