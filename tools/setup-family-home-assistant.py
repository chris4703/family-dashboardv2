#!/usr/bin/env python3
"""Connect the preview to Home Assistant without displaying its access token."""
import getpass
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parent.parent
DESTINATION = ROOT / 'var/family-migration/home-assistant.env'

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

print('Family dashboard: Home Assistant setup (read-only)')
url = input('Home Assistant address (example http://192.168.1.182:8123): ').strip().rstrip('/')
parsed = urlsplit(url)
if parsed.scheme not in ('http', 'https') or not parsed.hostname or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment:
    sys.exit('Enter only the Home Assistant origin, including http:// and the port.')
token = getpass.getpass('Paste your long-lived access token (it will not be displayed): ').strip()
if not re.fullmatch(r'[A-Za-z0-9_.-]{20,4096}', token):
    sys.exit('Token format is not valid. Nothing was saved.')
try:
    req = Request(url + '/api/', headers={'Authorization': 'Bearer ' + token})
    with build_opener(NoRedirect).open(req, timeout=8) as response:
        if response.status != 200:
            raise RuntimeError('Unexpected response')
except HTTPError as err:
    sys.exit(f'Home Assistant did not accept the request (HTTP {err.code}). Nothing was saved.')
except (URLError, OSError, RuntimeError):
    sys.exit('Could not connect to Home Assistant. Check the address and try again. Nothing was saved.')
DESTINATION.parent.mkdir(parents=True, exist_ok=True)
fd, temporary = tempfile.mkstemp(prefix='.ha-', dir=DESTINATION.parent)
try:
    os.fchmod(fd, 0o600)
    with os.fdopen(fd, 'w') as stream:
        stream.write(f'BURROW_HASS_URL={url}\nBURROW_HASS_TOKEN={token}\n')
    os.replace(temporary, DESTINATION)
except BaseException:
    try: os.unlink(temporary)
    except FileNotFoundError: pass
    raise
print('Token accepted and saved privately. Restarting the read-only preview...')
result = subprocess.run(['docker', 'compose', '-p', 'family-dashboardv2-preview', '-f', str(ROOT / 'compose.preview.yml'), 'up', '-d', '--force-recreate'], cwd=ROOT)
if result.returncode:
    sys.exit('Saved, but Docker did not restart. Check Docker Desktop and try again.')
print('Home Assistant settings saved. Tell Codex you have completed setup so it can verify the connection.')
