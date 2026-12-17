"""Offline demo server: Python 3 standard library only; OpenSSL is optional."""

import argparse
import http.server
import pathlib
import ssl
import subprocess
import tempfile


ROOT = pathlib.Path(__file__).resolve().parents[1] / "test-pages"


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_POST(self):
        # Demo forms must never accept or store submitted credentials.
        self.send_error(405, "Demo: no data collection")

    def log_message(self, fmt, *args):
        # Avoid writing requested paths, which could contain sensitive URL data, to logs.
        pass

    def end_headers(self):
        # These headers keep the sample pages local and prevent form submissions.
        self.send_header(
            "Content-Security-Policy",
            "default-src 'none'; style-src 'unsafe-inline'; frame-src about:; "
            "form-action 'none'; base-uri 'none'",
        )
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--https", action="store_true")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()

    # Bind to loopback only; temporary certificate files are removed on exit.
    with tempfile.TemporaryDirectory() as temp_dir, http.server.ThreadingHTTPServer(
        ("127.0.0.1", args.port), Handler
    ) as server:
        scheme = "http"

        if args.https:
            cert = pathlib.Path(temp_dir) / "cert.pem"
            key = pathlib.Path(temp_dir) / "key.pem"
            try:
                subprocess.run(
                    [
                        "openssl",
                        "req",
                        "-x509",
                        "-newkey",
                        "rsa:2048",
                        "-nodes",
                        "-keyout",
                        str(key),
                        "-out",
                        str(cert),
                        "-days",
                        "1",
                        "-subj",
                        "/CN=localhost",
                        "-addext",
                        "subjectAltName=DNS:localhost",
                    ],
                    check=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
            except (FileNotFoundError, subprocess.CalledProcessError):
                parser.error(
                    "HTTPS requer OpenSSL disponível no PATH. "
                    "Use HTTP para a demonstração pública."
                )

            context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            context.load_cert_chain(cert, key)
            server.socket = context.wrap_socket(server.socket, server_side=True)
            scheme = "https"

        base = f"{scheme}://localhost:{args.port}"
        print("Servidor local (Ctrl+C para encerrar):", flush=True)
        print(
            base + "/pagina-publica.html",
            base + "/pagina-phishing-simulada.html",
            sep="\n",
            flush=True,
        )
        if args.https:
            print(
                base + "/pagina-legitima.html "
                "(login legítimo; certificado local autoassinado)",
                flush=True,
            )

        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
