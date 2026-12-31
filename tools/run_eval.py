"""Audit a local N18 export independently of the browser. Python 3.9+."""
import argparse
from collections import Counter
import json
from math import comb, sqrt
from pathlib import Path
import re
import sys

MAX_SIZE = 4_000_000
TARGETS = {"2": "二结局", "4": "四结局", "24": "双王转四"}
RESULTS = {"two", "four", "other", "quit", "loss", "unknown"}
DUAL = {"朝谒", "魂灵朝谒"}
FIFTH = DUAL | {"紧急授课", "思维矫正"}
SIXTH = "授法"
ITEMS = ["巴别塔誓言", "十戒", "片瓣", "阿纳萨羯磨", "滚动先祖", "时与光", "无终之钥"]
REASONS = {"费用不够", "早期漏怪", "漏飞行单位", "主力倒下", "输出不足", "技能时机", "部署顺序", "机制没处理", "其他"}
LIMIT = 8640000000000000


def require(condition):
    if not condition:
        raise ValueError("invalid or overlapping entries")


def stages():
    source = (Path(__file__).resolve().parents[1] / "docs/facts.js").read_text(encoding="utf-8").strip()
    data = json.loads(source.removeprefix("window.FACTS=").removesuffix(";"))
    return {s["name"]: s.get("hasEmergency", False) for s in data["stages"]}


def integer(x, lo=1, hi=LIMIT):
    require(type(x) is int and lo <= x <= hi)


def validate(run, catalog, pending):
    require(type(run) is dict and run["mode"] in ("live", "practice"))
    require(re.fullmatch("[0-9a-f]{32}", run["id"]))
    require(re.fullmatch(r"[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}", run["build"]))
    require(run["target"] in TARGETS and run["d"] == 18)
    integer(run["floor"], 1, 6)
    if run["thought"] is not None:
        integer(run["thought"], 0, 999)
    require(type(run["crown"]) is bool and type(run["box"]) is bool)
    integer(run["started"])
    prev = run["started"]
    require(type(run["events"]) is list and len(run["events"]) <= 180)
    for e in run["events"]:
        integer(e["at"], prev)
        prev = e["at"]
        require(e["name"] in catalog and type(e["hard"]) is bool)
        require(not e["hard"] or catalog[e["name"]])
        require(type(e["win"]) is bool and type(e["planned"]) is bool)
        require(e["reason"] == "" if e["win"] else e["reason"] in REASONS)
        require(e["items"] == [n for n in ITEMS if n in e["items"]])
        integer(e["crew"], 0, 100)
    if pending:
        require("result" not in run and "end" not in run)
    else:
        integer(run["end"], prev)
        require(run["result"] in RESULTS)


def read_export(data):
    require(type(data) is dict and type(data["rogueLensTrips"]) is int and data["rogueLensTrips"] == 1)
    require(type(data["trips"]) is list and len(data["trips"]) <= 2000)
    catalog = stages()
    seen, starts = {}, set()
    for row in data["trips"]:
        validate(row, catalog, False)
        if row["id"] in seen:
            require(seen[row["id"]] == row)
            continue
        require(row["started"] not in starts)
        seen[row["id"]] = row
        starts.add(row["started"])
    active = data.get("active")
    if active is not None:
        validate(active, catalog, True)
        require(active["id"] not in seen and active["started"] not in starts)
        seen[active["id"]] = active
    records = sorted(seen.values(), key=lambda r: r["started"])
    last = 0
    for r in records:
        if r["mode"] == "live":
            require(r["started"] >= last)
            last = r.get("end", LIMIT)
    return records


def score(run):
    result, target = run.get("result"), run["target"]
    if result is None:
        return "open"
    if result in {"quit", "loss", "other", "unknown"}:
        return result
    events = run["events"]
    five = [i for i, e in enumerate(events) if e["win"] and e["name"] in FIFTH]
    six = [i for i, e in enumerate(events) if e["win"] and e["name"] == SIXTH]
    if len(five) != 1:
        return "unknown"
    fifth = events[five[0]]
    dual = fifth["name"] in DUAL
    if result == "two":
        if not dual or any(e["name"] == SIXTH for e in events):
            return "unknown"
        if set(fifth["items"]) & {"时与光", "阿纳萨羯磨", "无终之钥"}:
            return "unknown"
        hit = target == "2"
    else:
        if len(six) != 1 or five[0] >= six[0]:
            return "unknown"
        if any("无终之钥" in events[i]["items"] for i in [five[0], six[0]]):
            return "unknown"
        hit = target == "4" or (target == "24" and dual)
    return "hit" if hit else "other"


def wilson(k, n):
    if not n:
        return None
    p, z = k / n, 1.959963984540054
    a = z*z / n
    dist = z * sqrt((p*(1-p) + a / 4) / n)
    return [max(0, (p+a/2-dist)/(1+a)), min(1, (p+a/2+dist)/(1+a))]


def summarize(rows):
    statuses = [score(row) for row in rows]
    counter = Counter(statuses)
    n, k = len(rows), counter["hit"]
    unresolved = counter["open"] + counter["unknown"]
    losses = Counter()
    for row, status in zip(rows, statuses):
        if status == "loss":
            last = row["events"][-1] if row["events"] else None
            losses[last["reason"] if last and not last["win"] else "未记末战失利"] += 1
    # A single, predefined checkpoint. Do not repeat a significance test every run.
    first = statuses[:100]
    checkpoint = None
    if len(first) == 100 and not {"unknown", "open"}.intersection(first):
        hits = first.count("hit")
        tail = sum(comb(100, j) for j in range(hits, 101)) / (2**100)
        checkpoint = dict(n=100, hits=hits, upper_tail_if_half=tail,
                          crosses_three_target_threshold=tail <= .05 / 3)
    return dict(n=n, hits=k, rate=k/n if n else None, wilson95=wilson(k, n),
                best_case=(k+unresolved)/n if n else None,
                loss=counter["loss"], quit=counter["quit"], other=counter["other"],
                unknown=counter["unknown"], open=counter["open"],
                last_lost_battle=dict(losses),
                with_plan=sum(any(e["planned"] for e in r["events"]) and "end" in r for r in rows),
                first100=checkpoint)


def audit(data):
    rows = read_export(data)
    live = [r for r in rows if r["mode"] == "live"]
    results = {}
    for build in sorted({r["build"] for r in live}):
        results[build] = {
            target: summarize([r for r in live if r["build"] == build and r["target"] == target])
            for target in TARGETS
        }
    return dict(self_reported=True, starts=len(live), practice=len(rows)-len(live), versions=results)


def report(a):
    print(f"N18 自报实战 {a['starts']} 局，练习 {a['practice']} 局。不能验证漏记或证明模型真实胜率。")
    for v, results in a["versions"].items():
        print(f"\nv{v}")
        for key, s in results.items():
            if not s["n"]:
                print(f"{TARGETS[key]}　暂无开局")
                continue
            low, high = s["wilson95"]
            print(f"{TARGETS[key]}　{s['hits']}/{s['n']}　{s['rate']:.1%}　Wilson 95% 区间 {low:.1%}–{high:.1%}")
            print(f"　失败 {s['loss']}　放弃 {s['quit']}　其他 {s['other']}　待核 {s['unknown']}　进行中 {s['open']}")
            print(f"　已结算且参考过站位 {s['with_plan']} 局　待核和进行中全达成时上限 {s['best_case']:.1%}")
            if s["last_lost_battle"]:
                print("　失败局末战分类　" + "　".join(f"{k} {v}" for k, v in s["last_lost_battle"].items()))
            q = s["first100"]
            if q:
                print(f"　前 100 局达成 {q['hits']} 次，在独立且同成功率的假设下，50% 基准单侧尾概率 {q['upper_tail_if_half']:.6g}")
            else:
                print("　尚无可完整核对的首 100 局")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    try:
        with args.file.open("rb") as stream:
            raw = stream.read(MAX_SIZE + 1)
        require(len(raw) <= MAX_SIZE)
        result = audit(json.loads(raw.decode("utf-8-sig")))
    except (KeyError, OSError, TypeError, ValueError, RecursionError):
        print("无法核算。请选择完整的整局 JSON，检查时间冲突、字段和 4 MB 上限。", file=sys.stderr)
        return 2
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        report(result)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
