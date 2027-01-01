"""Independent Python parity for all static masks, including partial removals."""
import json
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from paths import layout, walk, center  # noqa: E402

JS = """
const atlas=require('./docs/atlas'),D=require('./docs/detour');
const results={};
for (const [id,b] of Object.entries(atlas)) {
  if (!b.barriers) continue;
  const masks=[];
  const lanes=b.paths.filter(l=>l.via);
  for(let mask=0;mask<1<<b.barriers.length;mask++){
    const surface=D.layout(b,mask);
    masks.push(lanes.map(l=>D.expand(surface,l).steps));
  }
  results[id]={grid:b.grid,barriers:b.barriers,via:lanes.map(l=>l.via),masks};
}
console.log(JSON.stringify(results));
"""


def expected(grid, via):
    here = via[0]
    points = [here]
    for step in via[1:]:
        if isinstance(step[0], str):
            points.append(step)
            if step[0] in ("A", "?"):
                here = step[1:]
        elif step != here:
            route = walk(grid, center(here), center(step))
            if route is None:
                points.append(["?", *step])
            else:
                points.extend(list(pt) for pt in route[:-1])
                points.append(step)
            here = step
    return points


class TestCorridors(unittest.TestCase):
    def test_terrain_classes(self):
        # A costly route is preferable to a hole, but worse than any
        # ordinary detour on these boards. LOS cannot cut across either.
        ground = ('...', '.!.')
        self.assertEqual(walk(ground, (0, 1), (2, 1)), ((0, 0), (2, 0), (2, 1)))
        self.assertEqual(walk(('.!.',), (0, 0), (2, 0)), ((1, 0), (2, 0)))
        self.assertIsNone(walk(('.#.',), (0, 0), (2, 0)))
        self.assertEqual(walk(('.O.', '.!.'), (0, 0), (2, 0)),
                         ((0, 1), (1, 1), (2, 1), (2, 0)))

    def test_all_javascript_routes_against_python(self):
        tables = json.loads(subprocess.check_output(["node", "-e", JS], cwd=ROOT))
        branches = 0
        for label, data in tables.items():
            for mask, paths in enumerate(data["masks"]):
                devices = [dict(b, initial=bool(mask & (1 << i)))
                           for i, b in enumerate(data["barriers"])]
                grid = layout(data["grid"], devices)
                for idx, (path, via) in enumerate(zip(paths, data["via"], strict=True)):
                    self.assertEqual(expected(grid, via), path, (label, mask, idx))
                    branches += 1
        self.assertEqual(len(tables), 12)
        self.assertEqual(branches, 864)


if __name__ == "__main__":
    unittest.main()
