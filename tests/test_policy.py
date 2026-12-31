"""External accounting checks for synthetic placement comparisons."""
import json
import math
from pathlib import Path
import random
import shutil
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from policy import report


def case():
    def row(n):
        return dict(handled=10-n, left=0, leaks=n, threats=10, short=0, critical=0,
                    first=10 if n else None, life=n)
    base = dict(base=row(3), control=row(2), new=row(0))
    return dict(base, i=0, name="fixture", seed=11, salt=42, ml=row(0), wide=row(2),
                source="ml", nominalPass=True, adopted=True, adoptedWide=True,
                tests=[dict(base=row(2), control=row(1), new=row(3)) for _ in range(3)])


class PolicyReport(unittest.TestCase):
    def test_external_regressions_visible(self):
        val = report.summarize([case()])["totals"]
        self.assertEqual(val["vs_control"]["fewer"], 1)
        self.assertEqual(val["shifted_vs_control"]["more"], 3)

    def test_reject_bad_cases(self):
        for k, v in [("nominalPass", False), ("i", 1), ("source", "base"),
                     ("tests", []), ("adoptedWide", False)]:
            with self.subTest(k=k), self.assertRaises(ValueError):
                report.check([dict(case(), **{k: v})])
        for k, v in [("handled", 11), ("life", -1), ("critical", 3), ("first", None)]:
            row = case()
            row["tests"][1]["control"][k] = v
            with self.subTest(k=k), self.assertRaises(ValueError):
                report.check([row])
        with self.assertRaises(ValueError):
            report.check([case(), case()])

    @unittest.skipUnless(shutil.which("node"), "requires Node.js")
    def test_js_matches_independent_portable_inference(self):
        js = """const data=require('./docs/policy-weights');
const model=require('./docs/policy').compile(data);
const x=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
console.log(JSON.stringify({data,y:x.map(model.predict)}));"""
        rng = random.Random(3407)
        batch = [[rng.uniform(-width, width) for _ in range(52)]
                 for width in (0, .1, 1, 8, 10000) for _ in range(20)]
        out = json.loads(subprocess.check_output(["node", "-e", js], cwd=ROOT,
                                               input=json.dumps(batch).encode("utf-8")))
        data = out["data"]
        for x, want in zip(batch, out["y"], strict=True):
            z = [min(5, max(-5, (t-c)/s)) for t, c, s in zip(x, data["center"], data["std"], strict=True)]
            for i, layer in enumerate(data["layers"]):
                z = [b + math.fsum(k*t for k, t in zip(row, z, strict=True))
                     for b, row in zip(layer["bias"], layer["weights"], strict=True)]
                if i < len(data["layers"])-1:
                    z = [max(0, t) for t in z]
            self.assertAlmostEqual(z[0], want, places=10)
