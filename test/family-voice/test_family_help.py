import importlib.util
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest

MODULE = Path(__file__).resolve().parents[2] / 'tools/family-voice/family_help.py'
spec = importlib.util.spec_from_file_location('family_help', MODULE)
family_help = importlib.util.module_from_spec(spec)
spec.loader.exec_module(family_help)

class FamilyHelpTests(unittest.TestCase):
    def test_delivery_and_rate_limits_without_sensitive_text(self):
        calls = []
        def runner(args, **kwargs):
            calls.append((args, kwargs))
            return SimpleNamespace(returncode=0)
        with TemporaryDirectory() as root:
            root = Path(root)
            self.assertTrue(family_help.notify('light_target', root, '/fake/hermes', now=100000, runner=runner))
            self.assertFalse(family_help.notify('light_target', root, '/fake/hermes', now=100001, runner=runner))
            self.assertEqual(len(calls), 1)
            self.assertEqual(calls[0][0], ['/fake/hermes', 'send', '--to', 'telegram', '--file', '-', '--quiet'])
            self.assertNotIn('token', calls[0][1]['input'].lower())
            state = json.loads((root / 'help-notifications.json').read_text())
            self.assertEqual(set(state), {'day', 'count', 'last', 'last_delivery', 'last_delivery_at'})
            self.assertEqual((root / 'help-notifications.json').stat().st_mode & 0o777, 0o600)
            self.assertTrue(family_help.notify('light_target', root, '/fake/hermes', now=102000, runner=runner))
            self.assertFalse(family_help.notify('arbitrary message', root, '/fake/hermes', now=102001, runner=runner))
    def test_markers_and_failures_do_not_notify_for_restricted_actions(self):
        self.assertEqual(family_help.classify_model_help('What does this mean?', 'I am not sure. [[JEEVES_HELP:knowledge]]'), ('I am not sure.', 'knowledge'))
        self.assertEqual(family_help.classify_model_help('Which chore?', 'I cannot find that.'), ('I cannot find that.', 'clarification'))
        self.assertEqual(family_help.classify_model_help('Open the garage', 'I cannot do that. [[JEEVES_HELP:device_failure]]'), ('I cannot do that.', None))
        self.assertEqual(family_help.classify_model_help('Hello', 'Hello there.'), ('Hello there.', None))

    def test_daily_cap(self):
        with TemporaryDirectory() as root:
            runner = lambda *a, **kw: SimpleNamespace(returncode=0)
            for i in range(8):
                self.assertTrue(family_help.notify('knowledge', Path(root), '/fake/hermes', now=100000 + i * 1801, runner=runner))
            self.assertFalse(family_help.notify('knowledge', Path(root), '/fake/hermes', now=100000 + 8 * 1801, runner=runner))

    def test_failed_attempt_is_rate_limited(self):
        with TemporaryDirectory() as root:
            calls=[]
            def failed(*a, **kw):
                calls.append(1)
                return SimpleNamespace(returncode=1)
            self.assertFalse(family_help.notify('device_failure', Path(root), '/fake/hermes', now=100000, runner=failed))
            self.assertFalse(family_help.notify('device_failure', Path(root), '/fake/hermes', now=100001, runner=failed))
            self.assertEqual(len(calls), 1)

if __name__ == '__main__': unittest.main()
