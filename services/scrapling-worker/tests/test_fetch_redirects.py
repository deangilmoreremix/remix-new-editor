import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import crawler as crawler_mod  # noqa: E402
from crawler import CrawlConfig, ScraplingCrawler  # noqa: E402

HITS: list[str] = []


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):  # silence
        pass

    def do_GET(self):
        HITS.append(self.path)
        if self.path == "/redir":
            self.send_response(302)
            self.send_header("Location", "http://169.254.169.254/latest/meta-data/")
            self.end_headers()
        else:
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.end_headers()
            self.wfile.write(b"<html>ok</html>")


def test_redirect_to_metadata_address_is_never_requested(monkeypatch):
    server = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    real = crawler_mod.validate_url_pinned
    # Allow only the loopback fixture itself; every other hop uses the real check.
    monkeypatch.setattr(crawler_mod, "validate_url_pinned",
                        lambda u: (u, "127.0.0.1", "127.0.0.1") if u.startswith("http://127.0.0.1:") else real(u))
    c = ScraplingCrawler(CrawlConfig())
    base = f"http://127.0.0.1:{server.server_port}"
    assert c._fetch_sync(base + "/redir") is None
    assert HITS == ["/redir"]  # the metadata Location was rejected before any request
    assert c._fetch_sync(base + "/ok") == "<html>ok</html>"
    server.shutdown()
