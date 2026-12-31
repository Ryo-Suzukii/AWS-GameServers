"""CloudFront + S3 の配信をまねる静的サーバー（テスト用）。

- template.yaml の CloudFront Function と同じ規則で、拡張子の無いパスを <dir>/index.html に読み替える
- 無いパスは 404.html を 404 で返す（CustomErrorResponses と同じ）
- 読み込まれたパスを記録し、/__log で返す（計測用の画像が読まれたかを確かめるため）
"""

import json
import mimetypes
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

LOG = []


def rewrite(uri):
    if uri.endswith("/"):
        return uri + "index.html"
    if uri.rfind(".") < uri.rfind("/"):
        return uri + "/index.html"
    return uri


def make_handler(root):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            parts = urlsplit(self.path)
            if parts.path == "/__log":
                body = json.dumps(LOG).encode()
                self.send_response(200)
                self.send_header("content-type", "application/json")
                self.send_header("content-length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            LOG.append(self.path)
            path = (root / rewrite(parts.path).lstrip("/")).resolve()
            status = 200
            if root not in path.parents or not path.is_file():
                path = root / "404.html"
                status = 404
            body = path.read_bytes()
            ctype = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
            if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
                ctype += "; charset=utf-8"
            self.send_response(status)
            self.send_header("content-type", ctype)
            self.send_header("content-length", str(len(body)))
            self.send_header("cache-control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        do_HEAD = do_GET

    return Handler


def start(root, port=0):
    server = ThreadingHTTPServer(("127.0.0.1", port), make_handler(Path(root).resolve()))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


if __name__ == "__main__":
    srv = start(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 8765)
    print(f"serving {sys.argv[1]} at http://127.0.0.1:{srv.server_address[1]}", flush=True)
    threading.Event().wait()
