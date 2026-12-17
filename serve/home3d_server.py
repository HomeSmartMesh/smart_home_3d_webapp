#!/usr/bin/env python3
"""Serve the Home 3D viewer and proxy a read-mostly subset of the Home API.

The browser loads the page and calls /api/home/v1/* on the same origin, so it
needs no Hue bridge pairing, MQTT broker or CORS. Only the routes the viewer
uses are forwarded; everything else under /api/ is refused.
"""
import argparse
import http.client
import re
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

API_PREFIX = "/api/home/v1"
ROUTES = {
    "GET": re.compile(r"^/api/home/v1/(state|events|commands/[A-Za-z0-9_-]+)$"),
    "POST": re.compile(r"^/api/home/v1/lighting/commands$"),
}
FORWARDED_HEADERS = ("Content-Type", "Content-Length", "Accept", "Authorization", "Sec-Fetch-Site")
MAX_BODY = 4096


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".gltf": "model/gltf+json",
        ".glb": "model/gltf-binary",
        ".json": "application/json",
    }

    def end_headers(self):
        if not self.path.startswith("/api/"):
            # Keep redeployed viewer files visible without a hard refresh.
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def do_GET(self):
        if self.path.startswith("/api/"):
            self.proxy("GET")
        else:
            super().do_GET()

    def do_HEAD(self):
        if self.path.startswith("/api/"):
            self.send_error(405)
        else:
            super().do_HEAD()

    def do_POST(self):
        self.proxy("POST")

    def refuse(self, status, message):
        body = ('{"error": "%s"}' % message).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def proxy(self, method):
        path = self.path.split("?", 1)[0]
        route = ROUTES.get(method)
        if not route or not route.match(path):
            return self.refuse(404, "Not available through Home 3D")
        origin = self.headers.get("Origin")
        if origin is not None and origin not in self.server.origins:
            return self.refuse(403, "Unexpected origin")
        if self.headers.get("Sec-Fetch-Site") == "cross-site":
            return self.refuse(403, "Cross-site request")
        body = None
        if method == "POST":
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                length = -1
            if not 0 < length <= MAX_BODY:
                return self.refuse(400, "Invalid command body length")
            body = self.rfile.read(length)
        headers = {name: self.headers[name] for name in FORWARDED_HEADERS if self.headers.get(name)}
        events = path.endswith("/events")
        upstream = http.client.HTTPConnection(*self.server.api, timeout=None if events else 30)
        try:
            # The Home API accepts requests without an Origin; this proxy has already
            # checked the browser's Origin against its own.
            upstream.request(method, self.path, body=body, headers=headers)
            response = upstream.getresponse()
            self.send_response(response.status)
            for name, value in response.getheaders():
                if name.lower() not in ("connection", "transfer-encoding", "keep-alive", "server", "date"):
                    self.send_header(name, value)
            self.send_header("Connection", "close")
            self.close_connection = True
            self.end_headers()
            while True:
                chunk = response.read1(65536)
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass
        except OSError as error:
            self.log_error("Home API unreachable: %s", error)
            try:
                self.refuse(502, "Home API unreachable")
            except OSError:
                pass
        finally:
            upstream.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bind", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8093)
    parser.add_argument("--site", required=True, help="Directory holding the viewer files")
    parser.add_argument("--api", default="127.0.0.1:8077", help="Home API host:port")
    parser.add_argument("--origin", action="append", default=[],
                        help="Browser origin allowed to send commands; repeatable")
    args = parser.parse_args()
    host, _, port = args.api.rpartition(":")
    server = ThreadingHTTPServer((args.bind, args.port), partial(Handler, directory=args.site))
    server.daemon_threads = True
    server.api = (host, int(port))
    server.origins = set(args.origin) or {f"http://{args.bind}:{args.port}"}
    print(f"Home 3D on http://{args.bind}:{args.port}/ -> API {args.api}", file=sys.stderr, flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
