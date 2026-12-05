"""Send bounded, fixed-content family assistant help requests to the owner."""
from __future__ import annotations
import datetime
import fcntl
import json
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

MESSAGES = {
    'light_target': 'Jeeves needs help: I could not identify the light someone asked about. Please check its Home Assistant name or teach me a clearer name.',
    'device_failure': 'Jeeves needs help: I could not reach or verify a family light. Please check the dashboard and Home Assistant connection.',
    'chore_context': 'Jeeves needs help: I could not find or understand the requested chore information. Please check the family chore chart or add context.',
    'clarification': 'Jeeves needs help: I could not understand a family request. Please check with the family and teach me the missing context.',
    'knowledge': 'Jeeves needs help: I could not answer a family question with confidence. Please check with the family and add useful context to my memory.',
    'assistant_failure': 'Jeeves needs help: the family assistant encountered a technical problem. Please check the dashboard and Hermes connection.',
}
COOLDOWN_SECONDS = 1800
DAILY_LIMIT = 8


def notify(kind: str, state_dir: Path, hermes: str, *, now: float | None = None, runner=subprocess.run) -> bool:
    """Attempt one notification; persist timestamps only, never household content."""
    if kind not in MESSAGES:
        return False
    now = time.time() if now is None else now
    day = datetime.datetime.fromtimestamp(now, datetime.timezone.utc).date().isoformat()
    state_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    lock_path = state_dir / 'help-notifications.lock'
    fd = os.open(lock_path, os.O_CREAT | os.O_RDWR, 0o600)
    with os.fdopen(fd, 'r+') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        state_path = state_dir / 'help-notifications.json'
        try:
            state = json.loads(state_path.read_text())
            if not isinstance(state, dict): state = {}
        except (OSError, ValueError):
            state = {}
        if state.get('day') != day:
            state = {'day': day, 'count': 0, 'last': {}}
        last = state.get('last') if isinstance(state.get('last'), dict) else {}
        if int(state.get('count', 0)) >= DAILY_LIMIT or now - float(last.get(kind, 0)) < COOLDOWN_SECONDS:
            return False
        last[kind] = now
        state.update({'last': last, 'count': int(state.get('count', 0)) + 1})
        # Save before sending, so failures or restarts do not cause a message storm.
        tmp = state_path.with_name(f'.{state_path.name}.{os.getpid()}.tmp')
        output = os.open(tmp, os.O_CREAT | os.O_WRONLY | os.O_TRUNC, 0o600)
        with os.fdopen(output, 'w') as stream:
            json.dump(state, stream)
        os.replace(tmp, state_path)
        try:
            result = runner([hermes, 'send', '--to', 'telegram', '--file', '-', '--quiet'],
                            input=MESSAGES[kind] + '\n\nYou can tell Jeeves to remember the missing context on the family display.',
                            text=True, capture_output=True, timeout=25, cwd=str(Path.home()))
            delivered = result.returncode == 0
        except (OSError, subprocess.TimeoutExpired):
            delivered = False
        if not delivered:
            print('Jeeves help notification could not be delivered to Telegram.', file=sys.stderr, flush=True)
        state['last_delivery'] = 'sent' if delivered else 'failed'
        state['last_delivery_at'] = now
        output = os.open(tmp, os.O_CREAT | os.O_WRONLY | os.O_TRUNC, 0o600)
        with os.fdopen(output, 'w') as stream:
            json.dump(state, stream)
        os.replace(tmp, state_path)
        return delivered


def notify_async(kind: str, state_dir: Path, hermes: str) -> None:
    threading.Thread(target=notify, args=(kind, state_dir, hermes), daemon=True).start()


def classify_model_help(question: str, answer: str) -> tuple[str, str | None]:
    """Strip the model's marker; never ask for help with deferred/restricted actions."""
    import re
    marker = re.search(r'\s*\[\[JEEVES_HELP:(clarification|knowledge|chore_context|device_failure)\]\]\s*$', answer)
    clean = answer[:marker.start()].strip() if marker else answer
    clean = clean or 'I need a little help with that.'
    # These are deliberately not capabilities of the shared assistant.
    if re.search(r'\b(?:calendar|appointment|event|garage|lock|locks|camera|cameras|television|tv)\b', question, re.I):
        return clean, None
    if marker:
        return clean, marker.group(1)
    # Some models omit a requested marker. Recognize a narrow set of explicit
    # admission phrases without forwarding what anyone said to Telegram.
    if re.search(r"\b(?:i (?:cannot|can't) (?:tell|find|understand|answer|check)|i (?:do not|don't) (?:know|understand)|i(?: am|'m) not sure)\b", clean, re.I):
        return clean, 'clarification'
    return clean, None
