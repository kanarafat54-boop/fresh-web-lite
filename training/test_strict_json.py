import unittest

from training.strict_json import MAX_INTEGER_DIGITS, MAX_JSON_CHARS, strict_json_loads


class StrictJsonHardeningTests(unittest.TestCase):
    def test_accepts_valid_json(self):
        self.assertEqual(strict_json_loads('{"ok":true,"count":3}'), {"ok": True, "count": 3})

    def test_rejects_duplicate_keys_at_any_depth(self):
        with self.assertRaisesRegex(ValueError, "duplicate JSON key"):
            strict_json_loads('{"outer":{"x":1,"x":2}}')

    def test_rejects_nonstandard_constants(self):
        for value in ("NaN", "Infinity", "-Infinity"):
            with self.subTest(value=value), self.assertRaisesRegex(ValueError, "non-standard JSON"):
                strict_json_loads('{"n":' + value + '}')

    def test_rejects_overflowing_exponent(self):
        with self.assertRaisesRegex(ValueError, "non-finite"):
            strict_json_loads('{"n":1e9999}')

    def test_rejects_excessively_long_integer(self):
        with self.assertRaisesRegex(ValueError, "digit limit"):
            strict_json_loads("9" * (MAX_INTEGER_DIGITS + 1))

    def test_rejects_bom(self):
        with self.assertRaisesRegex(ValueError, "BOM"):
            strict_json_loads("\ufeff{}")

    def test_rejects_oversized_input(self):
        with self.assertRaisesRegex(ValueError, "exceeds"):
            strict_json_loads(" " * (MAX_JSON_CHARS + 1))

    def test_rejects_excessive_nesting_as_value_error(self):
        with self.assertRaisesRegex(ValueError, "nested too deeply"):
            strict_json_loads("[" * 2000 + "0" + "]" * 2000)


if __name__ == "__main__":
    unittest.main()
