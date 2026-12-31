"""Small synthetic records only. No local gameplay backup or network required."""

import io
import json
import math
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
import sys
import unittest
from unittest.mock import mock_open, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import evaluate as ev


def row(when, win, **changes):
    return dict({
        "when": when, "name": "坏邻居", "d": 15, "depth": 1, "hard": False,
        "cost": 10, "roles": {"对空": 1, "清杂": -1}, "relics": ["人偶之家"],
        "ore": 12, "win": win, "reason": "" if win else "费用不够", "note": "构造样本",
    }, **changes)


def backup(*records):
    return {"rogueLens": 1, "records": list(records)}


def predict(*records, warmup=0):
    return list(ev.forward(ev.parse_backup(backup(*records)), warmup))


class ForwardTests(unittest.TestCase):
    def test_reverse_order_and_future_do_not_affect_earlier_predictions(self):
        first, second, last = row(10, True), row(20, False), row(30, True)
        expected = predict(first, second)
        self.assertEqual(predict(last, second, first)[:2], expected)
        self.assertEqual(predict(dict(last, win=False), second, first)[:2], expected)
        self.assertEqual(set(expected[0][2].values()), {0.5})
        self.assertAlmostEqual(expected[1][2]["global"], 2 / 3)
        self.assertAlmostEqual(expected[1][2]["condition"], (1 + 8 * 2 / 3) / 9)

    def test_same_timestamp_is_one_prediction_batch(self):
        first, tied, next_row = row(1, True), row(1, False), row(2, True)
        data = backup(first, tied, next_row)
        self.assertEqual(ev.evaluate(data, 0), ev.evaluate(backup(tied, next_row, first), 0))
        forecasts = predict(*data["records"])
        self.assertEqual(forecasts[0][2], forecasts[1][2])
        self.assertEqual(forecasts[2][1], 2)
        self.assertEqual(set(forecasts[2][2].values()), {0.5})
        report = ev.evaluate(data, 1)
        self.assertEqual((report["tied_timestamps"], report["excluded"], report["scored"]), (1, 2, 1))

    def test_current_label_and_post_battle_fields_are_not_predictors(self):
        current = row(2, False)
        changed = dict(current, note="future", reason="技能时机", outcome=True, score=100)
        self.assertEqual(ev.parse_record(current), ev.parse_record(changed))
        history = row(1, True)
        self.assertEqual(predict(history, current)[-1][2],
                         predict(history, dict(changed, win=True))[-1][2])
        self.assertEqual(predict(current, row(3, True)), predict(changed, row(3, True)))

    def test_stage_difficulty_mode_and_depth_define_the_condition(self):
        prior = row(1, True)
        for changed in ({"name": "公害"}, {"d": 14}, {"hard": True}, {"depth": 2}):
            with self.subTest(changed=changed):
                _, n, estimates = predict(prior, row(2, True, **changed))[-1]
                self.assertEqual(n, 0)
                self.assertEqual(estimates["condition"], estimates["global"])
        self.assertEqual(predict(prior, row(2, False, roles={}, cost=99))[-1][1], 1)

    def test_logistic_update_uses_only_pre_battle_inputs(self):
        first, second = row(1, True), row(2, False)
        scores = predict(first, second)[-1][2]
        x = ev.parse_record(first).features
        self.assertEqual(len(x), len(ev.FEATURES))
        self.assertTrue(all(0 <= v <= 1 for v in x))
        offset = math.log(scores["condition"] / (1 - scores["condition"]))
        expected = 1 / (1 + math.exp(-offset - 0.08 * 0.5 * sum(v * v for v in x)))
        self.assertAlmostEqual(scores["logistic"], expected)
        different = predict(first, dict(second, roles={}))[-1][2]
        self.assertEqual(scores["condition"], different["condition"])
        self.assertGreater(scores["logistic"], different["logistic"])

    def test_all_three_methods_are_scored_on_the_same_rows(self):
        report = ev.evaluate(backup(*(row(i, i % 2 == 0) for i in range(25))))
        self.assertEqual((report["records"], report["scored"], report["scored_wins"]), (25, 5, 3))
        self.assertEqual(report["seen_condition"], 5)
        for result in report["models"].values():
            self.assertEqual(result["n"], 5)
            self.assertEqual(sum(b["n"] for b in result["calibration"]), 5)
            self.assertTrue(0 <= result["brier"] <= 1)
            self.assertTrue(0 <= result["ece"] <= 1)


class ReportTests(unittest.TestCase):
    def test_small_sample_display_keeps_counts_and_warns(self):
        report = ev.evaluate(backup(row(1, False), row(2, True)), warmup=1)
        output = io.StringIO()
        with redirect_stdout(output):
            ev.display(report)
        text = output.getvalue()
        self.assertIn("不足 10 场", text)
        self.assertIn("回测不足 50 场", text)
        self.assertEqual(text.count("实际通过 1/1  样本少"), 3)
        self.assertEqual(text.count("Brier="), 3)

    def test_metrics_include_endpoints_and_weight_bins_by_sample_count(self):
        m = ev.metrics([(True, 0.0), (False, 0.2), (False, 0.3), (True, 1.0)])
        self.assertEqual([b["n"] for b in m["calibration"]], [1, 2, 0, 0, 1])
        self.assertAlmostEqual(m["brier"], (1 + 0.04 + 0.09) / 4)
        self.assertAlmostEqual(m["ece"], (1 + 0.2 + 0.3) / 4)
        self.assertEqual(m["calibration"][1]["mean_prediction"], 0.25)
        self.assertIsNone(m["calibration"][2]["observed_rate"])

    def test_insufficient_history_has_no_fabricated_score(self):
        for data in (backup(), backup(row(1, True))):
            report = ev.evaluate(data)
            self.assertIsNone(report["observed_rate"])
            self.assertEqual(report["scored"], 0)
            for result in report["models"].values():
                self.assertIsNone(result["brier"])
                self.assertIsNone(result["ece"])
            output = io.StringIO()
            with redirect_stdout(output):
                ev.display(report)
            self.assertIn("没有可评分", output.getvalue())

    def test_bad_input_fails_instead_of_silently_dropping_battles(self):
        for data in (None, {"rogueLens": True, "records": []}, {"rogueLens": 2, "records": []},
                     backup(None), backup(row(True, False)), backup(row(1, 1)),
                     backup(row(1, True, d=19)), backup(row(1, True, hard=1)),
                     backup(row(1, False, depth=-1)), backup(row(1, False, relics="bad")),
                     backup(row(1, False, roles={"阻挡": True}))):
            with self.subTest(data=data), self.assertRaises(ValueError):
                ev.evaluate(data)
        with self.assertRaises(ValueError):
            ev.evaluate(backup(), -1)

    def test_cli_outputs_only_aggregate_json_from_explicit_backup(self):
        sample = backup(row(2, False, note="private-note"), row(1, True))
        output = io.StringIO()
        with patch.object(Path, "open", mock_open(read_data=json.dumps(sample))) as opened:
            with redirect_stdout(output):
                ev.main(["fixture.json", "--json", "--warmup", "1"])
            opened.assert_called_once_with(encoding="utf-8-sig")
        self.assertEqual(json.loads(output.getvalue()), ev.evaluate(sample, 1))
        self.assertNotIn("private-note", output.getvalue())
        self.assertNotIn("reason", output.getvalue())

    def test_invalid_json_prints_no_private_text(self):
        error = io.StringIO()
        with patch.object(Path, "open", mock_open(read_data="private-broken-json")):
            with redirect_stderr(error), self.assertRaises(SystemExit) as caught:
                ev.main(["fixture.json"])
        self.assertEqual(caught.exception.code, 2)
        self.assertNotIn("private-broken-json", error.getvalue())


if __name__ == "__main__":
    unittest.main()
