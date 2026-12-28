"""Local helper for the shapes editor (tools/shapes/editor.html). Dev-only, Python standard library only.

Run (from anywhere; on Windows use `py` instead of `python3`):
    python3 tools/shapes_server.py            # then open http://127.0.0.1:8001/tools/shapes/editor.html
    python3 tools/shapes_server.py --port 8002

It serves the repository (so the editor and the game modules load) and adds a small API:
    GET  /api/status                      maps that have a shapes_src.json, with their scenarios
    POST /api/shapes/<mapId>/rebuild      body {"src": {...}}: check the source, save map/<mapId>/shapes_src.json,
                                          run tools/build_shapes.py, build_ways.py and build_shores.py <mapId> --write, then tools/validate_map.py
    POST /api/docs                        run tools/build_docs.py (do this before committing a map edit)

It listens on 127.0.0.1 only and refuses requests from other web pages (Host and Origin checks), so a
website can't use it to write files. The save checks mirror tools/shapes/editModel.js (checkSrc).
Saved files are ordinary repo files: review them with git and commit as usual.

Test mode (used by tests/tools/shapesServer.test.js):
    python3 tools/shapes_server.py --check <file.json> --map <mapId>   prints the problems as JSON, exit 1 if any
"""
import argparse, json, math, os, re, subprocess, sys, tempfile
from http.server import HTTPServer, SimpleHTTPRequestHandler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MAP_DIR = os.path.join(ROOT, "map")
NAME_RE = re.compile(r"^[a-z0-9_]{1,40}$")  # map ids, land polygon names, off-map group names
TOP_KEYS = ["schemaVersion", "notes", "coastSource", "frame", "channels", "land", "extraSeeds", "offMap"]
FRAME_KEYS = ["lonMin", "lonMax", "latMin", "latMax", "pixelDeg"]
LIMITS = {"landPolygons": 200, "coastPoints": 20000, "seedsPerOwner": 50, "offMapGroups": 50, "notes": 2000, "coastSource": 1000}
MIN_COAST_POINTS, MIN_OFFMAP_SEEDS = 3, 1
MAX_BODY = 4 * 1024 * 1024
LOG_TAIL = 8000
TOOL_TIMEOUT_S = 300


# ---------- save checks (mirror of tools/shapes/editModel.js checkSrc) ----------

def is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def check_points(lst, tag, frame, lo, hi, err):
    if not isinstance(lst, list):
        return err(f"{tag}: must be a list of [lon, lat] points")
    if len(lst) < lo: err(f"{tag}: needs at least {lo} point(s)")
    if len(lst) > hi: err(f"{tag}: more than {hi} points")
    for i, p in enumerate(lst):
        if not (isinstance(p, list) and len(p) == 2 and is_num(p[0]) and is_num(p[1])):
            err(f"{tag}[{i}]: not a [lon, lat] pair"); continue
        if not (frame["lonMin"] <= p[0] <= frame["lonMax"] and frame["latMin"] <= p[1] <= frame["latMax"]):
            err(f"{tag}[{i}]: outside the map frame")


def check_groups(obj, tag, name_ok, frame, lo, hi, err):
    if not isinstance(obj, dict):
        return err(f"{tag}: must be an object")
    for name, lst in obj.items():
        if not name_ok(name): err(f"{tag}: bad name {json.dumps(name)}")
        check_points(lst, f"{tag}.{name}", frame, lo, hi, err)


def check_src(src, province_ids, frame):
    """Problems with a shapes source; empty when it may be saved. `frame` is the saved file's frame."""
    errors = []
    err = errors.append
    if not isinstance(src, dict):
        return ["not an object"]
    for k in src:
        if k not in TOP_KEYS: err(f"unknown key {k}")
    if src.get("schemaVersion") != 1 or isinstance(src.get("schemaVersion"), bool): err("schemaVersion must be 1")
    if "notes" in src and (not isinstance(src["notes"], str) or len(src["notes"]) > LIMITS["notes"]):
        err("notes must be a short text")
    cs = src.get("coastSource")
    if "coastSource" in src and (not isinstance(cs, dict) or len(json.dumps(cs, ensure_ascii=False, separators=(",", ":"))) > LIMITS["coastSource"]
                                 or any(not isinstance(v, str) and not is_num(v) for v in cs.values())):
        err("coastSource must be a short object of texts and numbers")
    f = src.get("frame")
    if not isinstance(f, dict) or any(f.get(k) != frame[k] or not is_num(f.get(k)) for k in FRAME_KEYS):
        err("frame must not change")
    ids = set(province_ids)
    check_groups(src.get("land"), "land", lambda n: bool(NAME_RE.match(n)), frame, MIN_COAST_POINTS, LIMITS["coastPoints"], err)
    if isinstance(src.get("land"), dict) and len(src["land"]) > LIMITS["landPolygons"]: err("land: too many polygons")
    if "channels" in src: check_groups(src["channels"], "channels", lambda n: bool(NAME_RE.match(n)), frame, 2, LIMITS["seedsPerOwner"], err)
    check_groups(src.get("extraSeeds"), "extraSeeds", lambda n: n in ids, frame, 0, LIMITS["seedsPerOwner"], err)
    check_groups(src.get("offMap"), "offMap", lambda n: bool(NAME_RE.match(n)), frame, MIN_OFFMAP_SEEDS, LIMITS["seedsPerOwner"], err)
    if isinstance(src.get("offMap"), dict) and len(src["offMap"]) > LIMITS["offMapGroups"]: err("offMap: too many areas")
    return errors


# ---------- files ----------

def read_json(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def map_paths(mid):
    d = os.path.join(MAP_DIR, mid)
    return os.path.join(d, "map.json"), os.path.join(d, "shapes_src.json")


def map_ids():
    out = []
    for mid in sorted(os.listdir(MAP_DIR)):
        mp, sp = map_paths(mid)
        if NAME_RE.match(mid) and os.path.isfile(mp) and os.path.isfile(sp):
            scen = sorted(f[len("scenario-"):-len(".json")] for f in os.listdir(os.path.join(MAP_DIR, mid))
                          if f.startswith("scenario-") and f.endswith(".json"))
            out.append({"id": mid, "scenarios": scen})
    return out


def src_text(src):
    """The file text for a (checked) source, written like the existing files: indent 1, no trailing newline,
    top-level keys in the usual order, and every coordinate and frame value as a float (49.0, not 49:
    JSON from the browser loses the .0, and the diff would show every whole number)."""
    ordered = {k: src[k] for k in TOP_KEYS if k in src}
    ordered["frame"] = {k: float(v) for k, v in ordered["frame"].items()}
    for sec in ("channels", "land", "extraSeeds", "offMap"):
        if sec not in ordered: continue
        ordered[sec] = {name: [[float(c) for c in p] for p in pts] for name, pts in ordered[sec].items()}
    return json.dumps(ordered, ensure_ascii=False, indent=1)


def save_src(path, src):
    text = src_text(src)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)
    os.replace(tmp, path)


def run_tool(args):
    r = subprocess.run([sys.executable, *args], cwd=ROOT, capture_output=True, text=True, timeout=TOOL_TIMEOUT_S)
    return r.returncode, (r.stdout + r.stderr)[-LOG_TAIL:]


def rebuild(mid, src):
    mp, sp = map_paths(mid)
    province_ids = [p["id"] for p in read_json(mp)["provinces"]]
    problems = check_src(src, province_ids, read_json(sp)["frame"])
    if problems:
        return 400, {"ok": False, "stage": "check", "errors": problems}
    save_src(sp, src)
    fd, report_path = tempfile.mkstemp(suffix=".json")
    os.close(fd)
    try:
        rc, build_log = run_tool([os.path.join("tools", "build_shapes.py"), mid, "--write", "--report-json", report_path])
        if rc != 0:
            return 200, {"ok": False, "stage": "build", "saved": True, "log": build_log}
        report = read_json(report_path)
        for tool in ["build_ways.py"] + (["build_shores.py"] if "seas" in read_json(os.path.join(MAP_DIR, mid, "map.json")) else []):
            rc, tool_log = run_tool([os.path.join("tools", tool), mid, "--write"])
            build_log += tool_log
            if rc != 0:
                return 200, {"ok": False, "stage": "build", "saved": True, "log": build_log}
    finally:
        os.remove(report_path)
    vrc, vlog = run_tool([os.path.join("tools", "validate_map.py")])
    return 200, {"ok": True, "saved": True, "report": report, "buildLog": build_log, "validate": {"ok": vrc == 0, "log": vlog}}


# ---------- HTTP ----------

class Handler(SimpleHTTPRequestHandler):
    allowed_hosts = set()

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")  # the editor re-reads map.json after each rebuild
        super().end_headers()

    def log_message(self, fmt, *args):
        if self.path.startswith("/api/"):
            sys.stderr.write("%s %s\n" % (self.command, fmt % args))

    def send_json(self, status, body):
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def host_ok(self):
        if self.headers.get("Host") in self.allowed_hosts:
            return True
        self.send_json(403, {"ok": False, "errors": ["Open the editor at http://127.0.0.1:<port>/ (wrong Host)."]})
        return False

    def do_GET(self):
        if not self.host_ok():
            return
        if self.path.split("?")[0] == "/api/status":
            return self.send_json(200, {"ok": True, "maps": map_ids()})
        return super().do_GET()

    def do_HEAD(self):
        if self.host_ok():
            super().do_HEAD()

    def do_POST(self):
        if not self.host_ok():
            return
        origin = self.headers.get("Origin")
        if origin is not None and origin not in {f"http://{h}" for h in self.allowed_hosts}:
            return self.send_json(403, {"ok": False, "errors": ["Requests from other pages are refused."]})
        if not (self.headers.get("Content-Type") or "").startswith("application/json"):
            return self.send_json(415, {"ok": False, "errors": ["Send JSON."]})
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_BODY:
            return self.send_json(413, {"ok": False, "errors": ["Missing or too large body."]})
        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return self.send_json(400, {"ok": False, "errors": ["Body is not valid JSON."]})
        path = self.path.split("?")[0]
        m = re.fullmatch(r"/api/shapes/([a-z0-9_]{1,40})/rebuild", path)
        try:
            if m:
                if m.group(1) not in {x["id"] for x in map_ids()}:
                    return self.send_json(404, {"ok": False, "errors": [f"No map {m.group(1)} with a shapes_src.json."]})
                if not isinstance(body, dict) or "src" not in body:
                    return self.send_json(400, {"ok": False, "errors": ['Send {"src": {...}}.']})
                status, out = rebuild(m.group(1), body["src"])
                return self.send_json(status, out)
            if path == "/api/docs":
                rc, log = run_tool([os.path.join("tools", "build_docs.py")])
                return self.send_json(200, {"ok": rc == 0, "log": log})
        except subprocess.TimeoutExpired:
            return self.send_json(504, {"ok": False, "errors": ["The tool took too long."]})
        return self.send_json(404, {"ok": False, "errors": ["Unknown API path."]})


def main():
    ap = argparse.ArgumentParser(description="Local helper for the shapes editor.")
    ap.add_argument("--port", type=int, default=8001, help="0 picks a free port")
    ap.add_argument("--check", metavar="FILE", help="check a shapes source file and exit")
    ap.add_argument("--map", default="europe_full", help="map id for --check")
    ap.add_argument("--print-file", action="store_true", help="with --check: print the text a save would write")
    a = ap.parse_args()
    if a.check:
        mp, sp = map_paths(a.map)
        src = read_json(a.check)
        problems = check_src(src, [p["id"] for p in read_json(mp)["provinces"]], read_json(sp)["frame"])
        if a.print_file and not problems:
            sys.stdout.buffer.write(src_text(src).encode("utf-8"))
        else:
            print(json.dumps(problems, ensure_ascii=False))
        sys.exit(1 if problems else 0)
    server = HTTPServer(("127.0.0.1", a.port), Handler)
    port = server.server_address[1]
    Handler.allowed_hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
    print(f"Shapes editor: http://127.0.0.1:{port}/tools/shapes/editor.html  (Ctrl+C to stop)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nstopped")


if __name__ == "__main__":
    main()
