"""Offline R2 inventory regression tests. No access to live storage is required."""
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from aio_integrity_audit import load_private_r2_inventory, verification_objects
from aio_private_manifest import inventory


class InventoryTests(unittest.TestCase):
    def test_includes_both_inventories_once(self):
        old = load_private_r2_inventory()
        protected = inventory(ROOT)
        rows = verification_objects(old, protected)
        self.assertEqual(len(rows), len(set(old) | set(protected)))
        checks = {x['key']: x for x in rows}
        self.assertEqual(set(checks), set(old) | set(protected))
        for key, entry in protected.items():
            self.assertEqual(checks[key]['size_bytes'], entry['size'])
            self.assertEqual(checks[key]['sha256'], entry['sha256'])

    def test_duplicate_keys_must_agree(self):
        key = 'pliki/test.zip'
        old = {key: {'key': key, 'sha256': 'a' * 64}}
        new = {key: {'key': key, 'sha256': 'a' * 64, 'size': 42}}
        rows = verification_objects(old, new)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['size_bytes'], 42)
        self.assertNotIn('size_bytes', old[key])
        old[key]['size_bytes'] = 43
        with self.assertRaises(ValueError):
            verification_objects(old, new)
        old[key].update(size_bytes=42, sha256='b' * 64)
        with self.assertRaises(ValueError):
            verification_objects(old, new)


if __name__ == '__main__':
    unittest.main()
