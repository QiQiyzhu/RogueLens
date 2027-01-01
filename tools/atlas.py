"""Generate compact factual stage schedules and walking estimates.

Inputs stay in a separate, caller-supplied directory. The output contains
only tactical facts needed for an offline reader. No client, script payload,
original level JSON, player record, game image, or executable is bundled.
"""
import argparse
import base64
import gzip
import hashlib
import json
import re
from pathlib import Path

from paths import DEVICES, barriers, grid, lane, layout, num, point


ROOT = Path(__file__).resolve().parents[1]
EDITION = "rogue_4"
KARMA = {"ro4_b_4_c", "ro4_b_4_d", "ro4_b_5_c", "ro4_b_5_d"}
MODE = ["NORMAL", "FOUR_STAR"]
TYPES = {"NORMAL": 0, "ELITE": 1, "BOSS": 2}
MULT = {"max_hp": "hp", "atk": "atk", "def": "def", "magic_resistance": "res",
        "move_speed": "speed", "attack_speed": "aspd"}


def read(file):
    return json.loads(Path(file).read_bytes())


def compact(v):
    return json.dumps(v, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def delays(file):
    # Only the non-zero appearance offsets, measured in thousandths of a frame.
    # Read as data. Do not run remote JS.
    source = Path(file).read_bytes()
    if source.startswith(b"{"):
        catalog = json.loads(source)
    else:
        match = re.fullmatch(rb'window\.__SPAWN_WAVES_GZ="([a-zA-Z0-9+/=]+)";\s*', source)
        if not match:
            raise ValueError("Unrecognized timing data")
        catalog = json.loads(gzip.decompress(base64.b64decode(match[1], validate=True)))
    return {key: row.get("d", {}) for key, row in catalog.items() if key.startswith("rogue4_")}


def resolve(key, refs, db):
    ref = refs.get(key, {"id": key, "level": 0, "useDb": True})
    stats = {}
    parts = []
    if ref["useDb"]:
        parts.extend(rec["enemyData"] for rec in db[key] if rec["level"] <= ref["level"])
    parts.append(ref.get("overwrittenData"))
    for part in parts:
        if part:
            for attr, field in {**part, **(part.get("attributes") or {})}.items():
                if isinstance(field, dict) and field.get("m_defined"):
                    stats[attr] = field["m_value"]
    if not stats.get("name"):
        raise ValueError(f"no name for {key}")
    return stats, ref["level"]


def enemy(key, refs, db, birth):
    raw, level = resolve(key, refs, db)
    pre = birth.get(key)
    if pre is None:
        pre = birth.get(raw.get("prefabKey"))
    if pre is None:
        pre = birth.get("_".join(key.split("_")[:3]), 0)
    attr = dict(name=raw["name"], id=key.removeprefix("enemy_"), level=level,
                rank=TYPES[raw.get("levelType", "NORMAL")],
                hp=raw.get("maxHp"), atk=raw.get("atk"), defense=raw.get("def"),
                res=raw.get("magicResistance", 0), speed=raw.get("moveSpeed", 0),
                interval=raw.get("baseAttackTime"), aspd=raw.get("attackSpeed", 100),
                radius=raw.get("rangeRadius", 0), cost=raw.get("lifePointReduce", 1),
                block=raw.get("blockVolume", 1))
    for key, value in {
        "air": raw.get("motion") == "FLY", "sarkaz": "sarkaz" in (raw.get("enemyTags") or []),
        "hiddenCount": raw.get("notCountInTotal"), "early": pre,
        "regen": raw.get("hpRecoveryPerSec"), "ranged": raw.get("applyWay") == "RANGED",
        "stun": raw.get("stunImmune"),
    }.items():
        if value:
            attr[key] = value
    return {k: num(v) if type(v) is float else v for k, v in attr.items()}


def derive_rules(source, difficulty, lookup):
    flags, swaps, modifiers, devices = set(), {}, [], {}
    meta = {}
    for rule in source.get("runes") or []:
        if rule["difficultyMask"] not in ("ALL", difficulty):
            continue
        kind = rule["key"]
        args = {t["key"]: t["valueStr"] if t["valueStr"] is not None else num(t["value"])
                for t in rule["blackboard"]}
        if kind == "level_hidden_group_enable":
            flags.add(args["key"])
        elif kind == "level_hidden_group_disable":
            flags.discard(args["key"])
        elif kind == "level_enemy_replace":
            swaps[lookup(args["key"])] = lookup(args["value"])
        elif kind == "level_predefines_enable":
            devices.update(args)
        elif kind in ("enemy_attribute_mul", "enemy_attribute_add"):
            op = "+" if kind.endswith("_add") else "*"
            target = args.pop("enemy", None)
            if any(field not in MULT and value != 1 for field, value in args.items()):
                meta["other"] = True
            factors = {MULT[k]: v for k, v in args.items()
                       if k in MULT and v != (0 if op == "+" else 1)}
            if factors:
                modifiers.append([op, lookup(target) if target else -1, factors])
        elif kind == "char_respawntime_mul":
            meta["redeploy"] = args["scale"]
        elif kind == "cbuff_max_cost":
            meta["dpLimit"] = args["max_cost"]
        elif kind in ("enemy_talent_blackb_mul", "enemy_talent_blackb_add",
                      "enemy_skill_cd_mul", "enemy_skill_init_cd_mul", "enemy_dynamic_ability_new"):
            meta["other"] = True
    return dict(groups=sorted(flags), swaps=swaps, factors=modifiers, **meta), devices


def stage(key, row, b, db, birth):
    board = grid(b)
    refs = {v["id"]: v for v in b["enemyDbRefs"] or []}
    # Each stage has its own enemy levels and overrides. Sharing by name would
    # collapse the weak and strong forms of the same enemy.
    foes, ids, paths, indices = [], {}, [], {}

    def lookup(code):
        if code not in ids:
            ids[code] = len(foes)
            foes.append(enemy(code, refs, db, birth))
        return ids[code]

    pre = b.get("predefines") or {}
    devices_on_path = barriers(board, pre.get("tokenInsts") or [])
    terrain = layout(board, devices_on_path)

    def track(raw):
        line = lane(terrain, raw)
        # Keep actual move/wait directives separate from inferred bends.
        # Opening a corridor must not skip a scheduled stop or a portal.
        if devices_on_path and not line["air"]:
            line["via"] = lane(board, raw, direct=True)["steps"]
        end = point(board, raw["endPosition"])
        line["goal"] = board[end[1]][end[0]] == "G"
        if key.startswith("ro4_duel_") and board[end[1]][end[0]] == "#":
            # The isolated cells on the left are a selection display. There
            # is no physical walk across the gap to the player's objective.
            line["pen"] = True
            line["steps"] = line["steps"][:1]
        code = compact(line)
        if code not in indices:
            indices[code] = len(paths)
            paths.append(line)
        return indices[code]

    device_map = {}
    thorn_aliases = set()
    barrier_aliases = set()
    for t in (pre.get("tokenInsts") or []) + (pre.get("characterInsts") or []):
        alias = t.get("alias") or t["inst"]["characterKey"]
        where = point(board, t["position"])
        device_map[alias] = [*where, not t["hidden"]]
        if t['inst']['characterKey'] in DEVICES and any(a["pos"] == where for a in devices_on_path):
            barrier_aliases.add(alias)
        if t['inst']['characterKey'] == 'trap_760_skztzs':
            assert t['inst']['level'] == 1
            thorn_aliases.add(alias)

    def fragment(f, source):
        events = []
        for action in f["actions"]:
            # Only timing occupancy is needed for non-spawn queue entries.
            cls = action["actionType"]
            code = action["key"]
            is_spawn = cls == "SPAWN" and bool(code)
            kind = lookup(code) if is_spawn else -2 if cls == "PREVIEW_CURSOR" else -1
            if not code and action["randomSpawnGroupKey"]:
                kind = -3
            route = track(source[action["routeIndex"]]) if is_spawn else -1
            bit = (int(action["autoPreviewRoute"]) + 2*int(action["autoDisplayEnemyInfo"])
                   + 4*int(action["dontBlockWave"]) + 8*int(action["blockFragment"])
                   + 16*int(action["isUnharmfulAndAlwaysCountAsKilled"]) + 32*int(cls == "SPAWN"))
            cell = None
            if cls == "ACTIVATE_PREDEFINED" and code in device_map:
                cell = device_map[code][:2]
            # id, path, count, delay and gap in milli-frames, occupancy flags,
            # optional visibility name, choice, bundle, weight, device cell, thorn marker and route modifier.
            event = [kind, route, action["count"] if is_spawn else 1, round(action["preDelay"]*30000),
                     round(action["interval"]*30000) if is_spawn and action["count"] > 1 else 0, bit,
                     action["hiddenGroup"], action["randomSpawnGroupKey"], action["randomSpawnGroupPackKey"],
                     action["weight"] if action["randomSpawnGroupKey"] else None, cell,
                     1 if cell is not None and code in thorn_aliases else None,
                     1 if cell is not None and code in barrier_aliases else None]
            while event[-1] is None:
                event.pop()
            events.append(event)
        return [round(f["preDelay"]*30000), events]

    waves = [[round(w["preDelay"]*30), num(w["maxTimeWaitingForNextWave"]),
              [fragment(f, b["routes"]) for f in w["fragments"]]] for w in b["waves"]]
    extra = []
    for code, branch in (b["branches"] or {}).items():
        for i, f in enumerate(branch["phases"]):
            if any(a["actionType"] == "SPAWN" and a["key"] for a in f["actions"]):
                extra.append([code, i, fragment(f, b["extraRoutes"])])
    modes = []
    for mode in MODE:
        rules, devices = derive_rules(b, mode, lookup)
        rules["occupied"] = [d[:2] for n, d in device_map.items() if devices.get(n, d[2])]
        initial = [d[:2] for n, d in device_map.items() if n in thorn_aliases and devices.get(n, d[2])]
        if initial:
            rules['spines'] = initial
        modes.append(rules)
    opt = b["options"]
    result = dict(id=key, title=row["name"].strip() or "「」", karma=key in KARMA,
                grid=board, move=opt["moveMultiplier"], dp=opt["initialCost"],
                cap=opt["characterLimit"], units=foes, paths=paths, modes=modes, waves=waves, extra=extra)
    if devices_on_path:
        result["barriers"] = devices_on_path
        for a in devices_on_path:
            assert all((a["pos"] in mode["occupied"]) == a["initial"] for mode in modes)
    if key.startswith("ro4_duel_"):
        control, = [t for t in pre["tokenInsts"] if t["inst"]["characterKey"] == "trap_767_duelcdt"]
        flags = {e["key"]: e["value"] for e in control["overrideSkillBlackboard"]}
        size = 2 if flags["is_duel_2v2"] else 1
        if size != len(extra):
            raise ValueError(f"{key}: declaration limit disagrees with duel lanes")
        result["duel"] = dict(size=size, limit=int(opt["maxPlayTime"]))
    return result


def generate(dir_path, topic, enemies, offsets, handbook):
    manual = read(handbook)['enemyData']
    db = {v["Key"]: v["Value"] for v in read(enemies)["enemies"]}
    stages = read(topic)["details"][EDITION]["stages"]
    clocks = delays(offsets)
    result = {}
    sources = []
    for key, row in sorted(stages.items()):
        if row["isElite"]:
            base = stages[row["linkedStageId"]]
            assert row["levelId"] == base["levelId"] and row["levelReplaceIds"] == base["levelReplaceIds"]
            continue
        src = (row["levelReplaceIds"] or [row["levelId"]])[-1].lower()+".json"
        local = dir_path / (key+".json")
        path = local if local.is_file() else dir_path / src
        raw = path.read_bytes()
        source_id = Path(src).stem.removeprefix("level_")
        board = stage(key, row, json.loads(raw), db, clocks[source_id])
        board["version"] = source_id
        for foe in board["units"]:
            code = "enemy_"+foe["id"]
            entry = manual.get(code) or manual.get("_".join(code.split("_")[:3])) or {}
            types = entry.get("damageType") or []
            if types == ["MAGIC"]:
                foe["damage"] = "arts"
            elif types == ["NO_DAMAGE"]:
                foe["damage"] = "none"
            elif len(types) > 1:
                foe["damage"] = "mixed"
            elif not types:
                foe["damage"] = "unknown"
        result[key] = board
        sources.append([key, src, digest(raw)])
    fingerprints = {"levels": sources, "enemies": digest(enemies.read_bytes()), "topic": digest(topic.read_bytes()),
                    "timing": digest(offsets.read_bytes()), "handbook": digest(handbook.read_bytes())}
    return result, fingerprints


def main():
    p = argparse.ArgumentParser()
    for arg in ("levels", "topic", "enemy", "timing", "handbook"):
        p.add_argument(arg, type=Path)
    p.add_argument("--out", type=Path, default=ROOT / "docs" / "atlas.js")
    p.add_argument("--sources", type=Path, default=ROOT / "data" / "atlas_sources.json")
    args = p.parse_args()
    result, hashes = generate(args.levels, args.topic, args.enemy, args.timing, args.handbook)
    script = ("(function(data){if(typeof module==='object'&&module.exports)module.exports=data;"
              "if(typeof window!=='undefined')window.RLAtlas=data;})("+compact(result)+");\n")
    args.out.write_bytes(script.encode("utf-8"))
    args.sources.write_bytes((json.dumps(hashes, indent=2, ensure_ascii=False)+"\n").encode("utf-8"))
    print(len(result), "boards", sum(len(t["paths"]) for t in result.values()), "distinct lanes",
          sum(len(t["extra"]) for t in result.values()), "triggered phases", args.out.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
