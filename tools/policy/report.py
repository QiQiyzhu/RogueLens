"""Summarize deterministic pressure benchmarks, excluding runtime and identities."""
import argparse
import json
from pathlib import Path


def metrics(rows, key, other='base'):
    def total(metric):
        return sum(r[key][metric] for r in rows)
    return dict(leaks=total("leaks"), critical=total("critical"), not_paid=total("short"),
                handled=total("handled"), left=total("left"), targets=total("threats"),
                zero_leaks=sum(not r[key]["leaks"] for r in rows),
                fewer=sum(r[key]["leaks"] < r[other]["leaks"] for r in rows),
                more=sum(r[key]["leaks"] > r[other]["leaks"] for r in rows))


def check(rows):
    if not rows or set(r["i"] for r in rows) != set(range(len(rows))):
        raise ValueError("Missing cases or repeated identifiers")
    if len({r["salt"] for r in rows}) != 1 or len({r["seed"] for r in rows}) != len(rows):
        raise ValueError("Mixed batches or repeated seeds")
    for row in rows:
        if len(row["tests"]) != 3:
            raise ValueError("Missing stress conditions")
        for key in ("critical", "short", "leaks", "life"):
            if not row["new"][key] <= row["control"][key] <= row["base"][key]:
                raise ValueError("Nominal loss guard failed")
        first = [row[k]["first"] for k in ("base", "control", "new")]
        first = [float("inf") if x is None else x for x in first]
        if first != sorted(first):
            raise ValueError("Earlier first arrival")
        if row["control"] != (row["wide"] if row["adoptedWide"] else row["base"]):
            raise ValueError("Wrong control branch")
        if row["new"] != (row["ml"] if row["adopted"] else row["control"]):
            raise ValueError("Wrong final branch")
        source = "ml" if row["adopted"] else "wide" if row["adoptedWide"] else "base"
        if row["source"] != source or row["adopted"] and not row["nominalPass"]:
            raise ValueError("Bad selection label")
        for r in [row, *row["tests"]]:
            if not row["adopted"] and r["new"] != r["control"]:
                raise ValueError("Selected plan changed under stress")
            if not row["adoptedWide"] and r["control"] != r["base"]:
                raise ValueError("Control plan changed under stress")
            for key in ("new", "base", "control") + (("ml", "wide") if r is row else ()):
                m = r[key]
                for k in ("handled", "left", "leaks", "threats", "short", "critical", "life"):
                    if type(m[k]) is not int or m[k] < 0:
                        raise ValueError("Invalid count")
                if (m["handled"] + m["left"] + m["leaks"] != m["threats"]
                        or m["threats"] != r["base"]["threats"]
                        or m["critical"] > m["leaks"] or (not m["leaks"]) != (m["first"] is None)):
                    raise ValueError("Incomplete accounting")


def stats(rows):
    changes = [r["new"]["leaks"] - r["base"]["leaks"] for r in rows]
    stress = [s for r in rows for s in r["tests"]]
    return dict(cases=len(rows), selected=sum(r["adopted"] for r in rows),
                sources={key: sum(r["source"] == key for r in rows) for key in ("base", "wide", "ml")},
                vs_control=metrics(rows, "new", "control"),
                shifted_vs_control=metrics(stress, "new", "control"),
                per_case_change=dict(minimum=min(changes), maximum=max(changes)),
                nominal={key: metrics(rows, key) for key in ["base", "ml", "new", "wide", "control"]},
                shifted={key: metrics(stress, key) for key in ["base", "new", "control"]})


def summarize(rows):
    check(rows)
    names = list(dict.fromkeys(r["name"] for r in rows))
    return dict(synthetic=True, totals=stats(rows),
                by_stage={name: stats([r for r in rows if r["name"] == name]) for name in names})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()
    result = summarize(json.loads(args.file.read_text(encoding="utf-8")))
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print("关卡 | 场景 | 采用模型 | 原漏怪 | 扩搜复核 | 新漏怪 | 少漏场景 | 额外扰动下变差次数")
        for name, table in [*result["by_stage"].items(), ("总计", result["totals"])]:
            scores = table["nominal"]
            print(name, table["cases"], table["selected"], scores["base"]["leaks"],
                  scores["control"]["leaks"], scores["new"]["leaks"], scores["new"]["fewer"],
                  table["shifted"]["new"]["more"], sep=" | ")
