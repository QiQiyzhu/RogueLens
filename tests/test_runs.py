"""Synthetic audit fixtures. No game sessions, screenshots or user records."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import run_eval as ev


def row(i, outcome, target="24", mode="live"):
    start = 2000 * i
    result = dict(mode=mode, id=f"{i:032x}", started=start, target=target, d=18, build="0.5.0",
                  floor=5, thought=None, box=False, crown=True, events=[])
    if outcome != "open":
        result.update(end=start+1500, result=outcome)
    if outcome in ("two", "four", "loss"):
        result["events"].append(dict(at=start+200, name="朝谒", hard=False, win=True,
                                     items=["巴别塔誓言"], crew=6, planned=False, reason=""))
    if outcome in ("four", "loss"):
        result["events"].append(dict(at=start+1200, name="授法", hard=False, win=outcome == "four",
                                     items=["阿纳萨羯磨"], crew=6, planned=True,
                                     reason="" if outcome == "four" else "主力倒下"))
    return result


class Audit(unittest.TestCase):
    def test_only_consecutive_starts(self):
        records = [row(1, "four"), row(2, "loss"), row(3, "quit"), row(4, "two"),
                   row(5, "four", "4", "practice"), row(6, "unknown")]
        obj = dict(rogueLensTrips=1, trips=[*records, records[0]], active=row(7, "open"))
        a = ev.audit(obj)
        self.assertEqual((a["starts"], a["practice"]), (6, 1))
        r = a["versions"]["0.5.0"]["24"]
        self.assertEqual(r["rate"], 1/6)
        self.assertEqual(r["best_case"], .5)
        self.assertEqual(r["last_lost_battle"], {"主力倒下": 1})
        self.assertEqual(r["with_plan"], 2)
        self.assertIsNone(r["first100"])
        self.assertIsNone(a["versions"]["0.5.0"]["4"]["rate"])
        self.assertEqual(ev.audit(dict(rogueLensTrips=1, trips=[]))["versions"], {})

    def test_first_100_fixed_before_any_later_records(self):
        records = [row(i, "four" if i <= 61 or i > 100 else "loss") for i in range(1, 150)]
        def check():
            a = ev.audit(dict(rogueLensTrips=1, trips=records[::-1]))
            return a["versions"]["0.5.0"]["24"]["first100"]
        self.assertEqual(check()["hits"], 61)
        self.assertFalse(check()["crosses_three_target_threshold"])
        records[61] = row(62, "four")
        self.assertTrue(check()["crosses_three_target_threshold"])
        self.assertAlmostEqual(check()["upper_tail_if_half"], .010489, places=6)
        records[9] = row(10, "unknown")
        self.assertIsNone(check())

    def test_invalid(self):
        for change in (dict(d=17), dict(mode="sim"), dict(floor=True), dict(started=1000),
                       dict(end=10), dict(box=1), dict(events=[{}]), dict(result="won")):
            with self.assertRaises((KeyError, ValueError, TypeError)):
                ev.audit(dict(rogueLensTrips=1, trips=[row(1, "loss"), {**row(2, "four"), **change}]))
        with self.assertRaises(ValueError):
            ev.audit(dict(rogueLensTrips=1, trips=[row(1, "loss"), row(1, "quit")]))

    @unittest.skipUnless(shutil.which("node"), "Optional JS parity check")
    def test_all_goal_and_receipt_combinations(self):
        js = """
        const V=require('./docs/voyage');
        const items=[],checks=[];
        for(const target of ['2','4','24'])for(const result of Object.keys(V.RESULTS)){
          for(const path of [[],['朝谒'],['魂灵朝谒'],['紧急授课'],['授法'],['授法','朝谒'],
            ['朝谒','授法'],['魂灵朝谒','授法'],['朝谒','授法','授法'],['思维矫正','授法']]){
            for(const bad of [[],['无终之钥'],['阿纳萨羯磨']]){
              const i=items.length+1;
              let run=V.begin(String(i).padStart(32,'0'),i*100,target,'live');
              for(const name of path)run=V.append(run,{name,d:18,hard:false,win:true,when:i*100+run.events.length,relics:bad});
              run={...run,result,end:i*100+99};
              const r=V.assess(run);
              const status=r.unknown?'unknown':r.hit?'hit':['quit','loss'].includes(result)?result:'other';
              items.push(run);checks.push(status);
            }
          }
        }
        console.log(JSON.stringify({rogueLensTrips:1,trips:items,checks}));
        """
        data = json.loads(subprocess.check_output(["node", "-e", js], cwd=ROOT))
        records = ev.read_export(data)
        self.assertEqual(len(records), 540)
        self.assertEqual([ev.score(r) for r in records], data["checks"])


if __name__ == "__main__":
    unittest.main()
