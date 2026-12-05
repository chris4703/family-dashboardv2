#!/usr/bin/env python3
"""Expose the configured LAN Home Assistant TCP endpoint on this Mac's loopback.

Docker Desktop's host.docker.internal reaches loopback even when a container
cannot route to a LAN device. This relay does not receive or store credentials.
"""
import os
import select
import socket
import socketserver
from pathlib import Path
from urllib.parse import urlsplit

settings = Path(os.environ['FAMILY_HOME_ASSISTANT_ENV'])

def destination():
    with settings.open() as file:
        url = next(line.partition('=')[2].strip() for line in file if line.startswith('BURROW_HASS_URL='))
    address = urlsplit(url)
    if address.scheme != 'http' or not address.hostname or address.username or address.password:
        raise ValueError('relay supports the configured HTTP address only')
    return address.hostname, address.port or 80

class Relay(socketserver.BaseRequestHandler):
    def handle(self):
        try:
            with socket.create_connection(destination(), timeout=8) as remote:
                remote.settimeout(None)
                self.request.settimeout(None)
                sockets = [self.request, remote]
                while True:
                    ready, _, errors = select.select(sockets, [], sockets, 120)
                    if errors or not ready:
                        return
                    for source in ready:
                        data = source.recv(65536)
                        if not data:
                            return
                        (remote if source is self.request else self.request).sendall(data)
        except (OSError, KeyError, ValueError, StopIteration):
            return

class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True

Server(('127.0.0.1', 18774), Relay).serve_forever()
