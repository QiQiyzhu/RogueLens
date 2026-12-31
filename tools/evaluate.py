"""Forward-only evaluation of an explicitly supplied RogueLens JSON backup."""

import argparse
import json
import math
from collections import Counter
from itertools import groupby
from pathlib import Path
from typing import NamedTuple


ROLES = ("阻挡", "清杂", "对空", "爆发", "生存", "控场", "法伤", "快活", "回费")
FEATURES = ("难度", "紧急", "层数", "层数未知", "费用", "费用未知", "藏品数", "锭数") + tuple(
    role + tag for role in ROLES for tag in ("有", "缺")
)
MODELS = {"global": "总体平滑", "condition": "同条件收缩", "logistic": "逻辑回归修正"}
WARMUP = 20
SHRINKAGE = 8
STEP = 0.08
L2 = 0.02
BINS = 5


class Record(NamedTuple):
    when: int
    condition: tuple
    features: tuple
    win: bool


def parse_record(row):
    def integer(key, maximum, default=None):
        value = row.get(key, default)
        if type(value) is not int or not 0 <= value <= maximum:
            raise ValueError(key)
        return value

    if not isinstance(row, dict):
        raise ValueError("record")
    name = row.get("name")
    if not isinstance(name, str) or not name.strip():
        raise ValueError("name")
    for field in ("win", "hard"):
        if type(row.get(field)) is not bool:
            raise ValueError(field)
    when = integer("when", 8640000000000000)
    difficulty, depth = integer("d", 18), integer("depth", 7)
    cost, ore = integer("cost", 99, 0), integer("ore", 999, 0)
    relics, roles = row.get("relics"), row.get("roles", {})
    if not isinstance(relics, list) or not all(isinstance(r, str) and r for r in relics):
        raise ValueError("relics")
    if not isinstance(roles, dict):
        raise ValueError("roles")
    flags = []
    for role in ROLES:
        value = roles.get(role, 0)
        if type(value) is not int or value not in (-1, 0, 1):
            raise ValueError("roles")
        flags.extend((int(value == 1), int(value == -1)))

    # Explicit pre-battle allowlist. Never pass a raw record to a predictor.
    condition = (name, difficulty, row["hard"], depth)
    features = (difficulty / 18, int(row["hard"]), depth / 7, int(depth == 0),
                cost / 99, int(cost == 0), min(len(set(relics)), 20) / 20,
                min(ore, 100) / 100, *flags)
    return Record(when, condition, features, row["win"])


def parse_backup(data):
    if (not isinstance(data, dict) or type(data.get("rogueLens")) is not int
            or data["rogueLens"] != 1 or not isinstance(data.get("records"), list)):
        raise ValueError("请选择 RogueLens 导出的第 1 版 JSON 备份")
    rows = []
    for number, row in enumerate(data["records"], 1):
        try:
            rows.append(parse_record(row))
        except ValueError as exc:
            raise ValueError(f"第 {number} 条记录的 {exc} 字段无效") from exc
    return rows


def forward(rows, warmup):
    """Yield (label, previous condition count, probabilities) for each scored row."""
    counts, wins = Counter(), Counter()
    total = passed = 0
    weights = [0.0] * len(FEATURES)
    for _, group in groupby(sorted(rows, key=lambda r: r.when), key=lambda r: r.when):
        batch = list(group)
        prior = (passed + 1) / (total + 2)
        predictions = []
        for row in batch:
            n = counts[row.condition]
            pooled = (wins[row.condition] + SHRINKAGE * prior) / (n + SHRINKAGE)
            offset = math.log(pooled / (1 - pooled))
            logit = offset + math.fsum(w * x for w, x in zip(weights, row.features))
            adjusted = 1 / (1 + math.exp(-logit))
            predictions.append(adjusted)
            if total >= warmup:
                yield row.win, n, {"global": prior, "condition": pooled, "logistic": adjusted}

        # No row may learn a label saved at the same millisecond before predicting.
        for j, weight in enumerate(weights):
            gradient = math.fsum(
                (row.win - p) * row.features[j] for row, p in zip(batch, predictions)
            ) / len(batch)
            weights[j] = weight + STEP * (gradient - L2 * weight)
        for row in batch:
            total += 1
            passed += row.win
            counts[row.condition] += 1
            wins[row.condition] += row.win


def metrics(pairs):
    bins = [[] for _ in range(BINS)]
    for win, p in pairs:
        bins[min(int(p * BINS), BINS - 1)].append((win, p))
    calibration, differences = [], []
    for i, bucket in enumerate(bins):
        n = len(bucket)
        observed = sum(win for win, _ in bucket)
        expected = math.fsum(p for _, p in bucket)
        differences.append(abs(observed - expected))
        calibration.append({
            "low": i / BINS, "high": (i + 1) / BINS, "n": n, "wins": observed,
            "mean_prediction": expected / n if n else None,
            "observed_rate": observed / n if n else None,
        })
    size = len(pairs)
    return {
        "n": size,
        "brier": math.fsum((win - p) ** 2 for win, p in pairs) / size if size else None,
        "ece": math.fsum(differences) / size if size else None,
        "calibration": calibration,
    }


def evaluate(data, warmup=WARMUP):
    if type(warmup) is not int or warmup < 0:
        raise ValueError("预热场数必须是非负整数")
    rows = parse_backup(data)
    predictions = list(forward(rows, warmup))
    n, wins = len(rows), sum(row.win for row in rows)
    return {
        "records": n, "wins": wins, "observed_rate": wins / n if n >= 10 else None,
        "warmup": warmup, "excluded": n - len(predictions), "scored": len(predictions),
        "scored_wins": sum(win for win, _, _ in predictions),
        "seen_condition": sum(count > 0 for _, count, _ in predictions),
        "tied_timestamps": sum(c > 1 for c in Counter(r.when for r in rows).values()),
        "models": {
            name: metrics([(win, probs[name]) for win, _, probs in predictions])
            for name in MODELS
        },
    }


def display(report):
    rate = report["observed_rate"]
    ratio = f"{rate:.1%}" if rate is not None else "不足 10 场，暂不展示比例"
    print(f"全部记录 {report['records']} 场，通过 {report['wins']} 场。个人历史通过率 {ratio}")
    print(f"预热跳过 {report['excluded']} 场，回测 {report['scored']} 场，"
          f"其中通过 {report['scored_wins']} 场、此前有同条件记录 {report['seen_condition']} 场。")
    if report["tied_timestamps"]:
        print(f"有 {report['tied_timestamps']} 组相同保存时间，已同时预测。请检查备份是否有重复记录。")
    if not report["scored"]:
        print("没有可评分的后续战绩。请继续记录真实对局后再评估。")
        return
    if report["scored"] < 50:
        print("回测不足 50 场，分数容易波动，暂不据此作选关判断。")
    print("Brier 和 ECE 越低越好。以下是回测误差，不能保证下一场通关。")
    for key, title in MODELS.items():
        m = report["models"][key]
        print(f"\n{title}   n={m['n']}   Brier={m['brier']:.4f}   ECE={m['ece']:.4f}")
        for b in m["calibration"]:
            if b["n"]:
                observed = f"{b['observed_rate']:.1%}" if b["n"] >= 10 else "样本少"
                print(f"  {b['low']:.0%}–{b['high']:.0%}   平均预测 {b['mean_prediction']:.1%}"
                      f"   实际通过 {b['wins']}/{b['n']}  {observed}")


def main(argv=None):
    parser = argparse.ArgumentParser(description="离线评估 RogueLens 的个人历史战绩")
    parser.add_argument("backup", type=Path, help="复盘页导出的 JSON 文件")
    parser.add_argument("--warmup", type=int, default=WARMUP, help="评分前至少积累的战绩数（默认 20）")
    parser.add_argument("--json", action="store_true", help="输出可复用的汇总 JSON")
    args = parser.parse_args(argv)
    try:
        with args.backup.open(encoding="utf-8-sig") as stream:
            report = evaluate(json.load(stream), args.warmup)
    except OSError:
        parser.error("无法打开本地备份，请检查文件路径和权限")
    except (UnicodeError, json.JSONDecodeError, RecursionError):
        parser.error("无法解析备份，请使用复盘页导出的 UTF-8 JSON")
    except ValueError as exc:
        parser.error(str(exc))
    if args.json:
        print(json.dumps(report, allow_nan=False, indent=2))
    else:
        display(report)


if __name__ == "__main__":
    main()
