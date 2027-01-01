"""Build the numeric talent and skill inputs for the two-seat calculation.

Read only the version-pinned offline tables. The selected columns drive
specific calculation paths in docs/lotus.js, never generic skill guesses.
"""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SPECS = {
    "能天使": {
        0: "attack_speed def_penetrate_fixed max_stack_cnt duration",
        1: "atk max_hp",
        "gear": "atk_scale attack_speed cnt",
    },
    "夜莺": {
        0: "magic_resistance heal_scale",
        "gear": "attack@max_target skill@max_target",
    },
    "伊桑": {
        0: "prob frozen_duration",
        "gear": "move_speed",
    },
    # Healing, avoidance and critical hits in the caster trials.
    "山": {
        0: "atk_scale prob atk duration",
        1: "def prob",
    },
    "斑点": {
        0: "prob duration",
    },
    "安赛尔": {
        0: "attack@prob",
    },
    # Defensive talents used for the timed first-board hold test.
    "煌": {
        0: "hp_ratio huang_t_1[heal].hp_ratio huang_t_1[lock].min_hp_ratio huang_t_1[lock].duration",
        "gear": "hp_ratio damage_resistance huang_e_003[lock].check_hp_ratio huang_e_003[lock].duration huang_e_003[lock].hp_ratio",
    },
    "史尔特尔": {
        1: "surtr_t_2[withdraw].interval",
    },
    "泥岩": {
        0: "interval times max_times hp_ratio",
        1: "damage_resistance",
        "gear": "damage_scale",
    },
    "年": {
        0: "max_hp",
        1: "times def max_stack_cnt",
        "gear": "def",
    },
    "斥罪": {
        0: "born_hp_ratio",
        "gear": "damage_scale",
    },
    "幽灵鲨": {
        0: "max_hp hp_recovery_per_sec_by_max_hp_ratio",
    },
    "归溟幽灵鲨": {
        1: "max_hp sp_recovery_per_sec",
    },
    "黍": {
        0: "damage_resistance hp_recovery_per_sec born_range_id",
        1: "max_hp",
        "gear": "damage_resistance",
    },
    "塞雷娅": {
        0: "interval max_stack_cnt def",
        "gear": "damage_resistance",
    },
    "森蚺": {
        0: "hp_ratio damage_resistance",
    },
    "蕾缪安": {
        0: "interval damage_scale damage_scale_add",
        1: "interval atk add_count ex_add_count",
        "gear": "sp max_dist min_dist damage_scale",
    },
    "提丰": {
        0: "max_stack_cnt def_penetrate duration",
        1: "atk_scale max_stack_cnt sluggish",
        "gear": "max_dist min_dist damage_scale atk_scale value",
    },
    "维什戴尔": {
        0: "attack@main_atk_scale attack@bomb_atk_scale attack@range_radius attack@stun attack@prob",
        "gear": "attack@append_atk_scale attack@enable_third_attack",
    },
    "玛恩纳": {0: "atk_scale_base cnt atk_scale_up damage_resistance", 1: "taunt_level atk_scale", "gear": "init_atk"},
    "伊内丝": {0: "steal_atk duration", 1: "move_speed"},
    "Mon3tr": {0: "atk attack@chain.extra_cnt", 1: "attack_speed buff_duration",
              "gear": "attack@chain.atk_scale attack@chain.max_target"},
    "阿米娅": {0: "amiya_t_1[atk].sp amiya_t_1[kill].sp", "gear": "sp"},
    "维娜·维多利亚": {0: "atk damage_resistance", 1: "not_combat", "gear": "attack_speed"},
    "安洁莉娜": {0: "attack_speed", 1: "hp_recovery_per_sec"},
    "歌蕾蒂娅": {0: "hp_recovery_per_sec_by_max_hp_ratio damage_resistance"},
    "逻各斯": {
        0: "prob atk_scale emit_count element_atk_scale sluggish",
        1: "duration magic_resistance atk_addition",
        "gear": "ep_damage_ratio sp",
    },
}
SKILLS = {
    "夜莺3": "atk magic_resistance prob",
    "伊桑2": "atk talent_scale",
    "蕾缪安3": "attack@trigger_time attack@aim_interval attack@emit_offset attack@proj_atk_scale_1 "
             "attack@proj_atk_scale_2 attack@dist_1 attack@dist_2",
    "提丰3": "base_attack_time attack@s3_atk_scale attack@s3_trigger_time attack@s3_max_hit_num",
    "维什戴尔3": "attack@trigger_time max_cnt attack@prob sp",
    "玛恩纳3": "atk_scale per_kill_reduce",
    "阿米娅3": "atk max_hp",
    "维娜·维多利亚3": "atk base_attack_time attack@max_target",
    "伊内丝2": "attack@steal_atk_speed attack@steal_atk_speed_max",
    "Mon3tr3": "atk damage_per_second max_hp base_attack_time attack@heal_scale block_cnt",
}


def extract(raw, allow):
    valid = allow.split()
    return {a["key"].removeprefix("attack@"): round(a["value"], 6)
            for a in raw.get("blackboard") or [] if a["key"] in valid}


def compile_data(cache):
    def table(name):
        return json.loads((cache / (name+"_table.json")).read_bytes())
    chars, skills, gear, catalog = map(table, ("character", "skill", "battle_equip", "uniequip"))
    results, skill_rows, nations = {}, {}, {}
    for char_id, char in chars.items():
        name = char["name"]
        if not char_id.startswith("char_"):
            continue
        # Affiliation talents also recognize a secondary nation. Exusiai's
        # primary nation is Lungmen, yet her Laterano vision must count.
        powers = [char, *(char.get("subPower") or [])]
        relevant = {group.get("nationId") for group in powers} & {"laterano", "kazimierz"}
        if relevant:
            assert len(relevant) == 1, (name, relevant)
            nations[name] = next(iter(relevant))
        if name not in SPECS:
            continue
        assert name not in results
        attributes = SPECS[name]
        rows = []

        def add(key, candidate, code=""):
            values = extract(candidate, attributes.get(key, ""))
            if not values:
                return
            cond = candidate["unlockCondition"]
            rows.append([code, key, int(cond["phase"][-1]), cond["level"],
                         candidate["requiredPotentialRank"]+1, values])

        for i, group in enumerate(char["talents"]):
            for candidate in group.get("candidates") or []:
                add(i, candidate)
        for key in catalog["charEquip"].get(char_id, []):
            if key not in gear:
                continue
            item = catalog["equipDict"][key]
            label = item["typeName1"]+"-"+item["typeName2"]
            for phase in gear[key]["phases"]:
                selector = label + "/" + str(phase["equipLevel"])
                for part in phase["parts"]:
                    if part["isToken"] or part["target"] == "DISPLAY":
                        continue
                    for kind in ("addOrOverrideTalentDataBundle", "overrideTraitDataBundle"):
                        for candidate in part[kind].get("candidates") or []:
                            slot = candidate.get("talentIndex", -1)
                            # SIE-X's additional trait and talent share a table index.
                            if slot == -1 or (label == "SIE-X" and extract(candidate, "value")):
                                slot = "gear"
                            # FGT-X stores the replacement defense in a new slot.
                            if name == "山" and label == "FGT-X" and slot == 2:
                                slot = 1
                            # DEC-X adds a local aura. It does not override the global haste.
                            if label == "DEC-X" and slot == 0:
                                continue
                            if label == "ISW-A" and extract(candidate, "cast_interval"):
                                continue
                            add(slot, candidate, selector)
        results[name] = rows
        for i, s in enumerate(char["skills"], 1):
            label = name+str(i)
            if label in SKILLS:
                skill_rows[label] = [extract(level, SKILLS[label])
                                     for level in skills[s["skillId"]]["levels"]]
                assert all(len(r) == len(SKILLS[label].split()) for r in skill_rows[label])
    assert set(results) == set(SPECS) and set(skill_rows) == set(SKILLS)
    direct = {}
    for kind, token_id in (("core", "token_10050_monstr_prosts"), ("oath", "token_10040_siege2_vlion"),
                           ("shade", "token_10035_wisdel_wward")):
        unit = chars[token_id]
        phase = unit["phases"][2]
        low, high = phase["attributesKeyFrames"]
        a, b = low["data"], high["data"]
        direct[kind] = dict(low=a["maxHp"], high=b["maxHp"], level=high["level"],
                            cost=a["cost"], cool=a["respawnTime"], res=a["magicResistance"],
                            defense=b["def"], block=b["blockCnt"], attack=b["atk"], period=b["baseAttackTime"])
        if kind == "shade":
            skill = skills[unit["skills"][0]["skillId"]]["levels"][-1]
            direct[kind].update(lowAttack=a["atk"], lowDefense=a["def"], need=skill["spData"]["spCost"])
            direct[kind].update(extract(skill, "sluggish sp_min sp_max"))
        if kind == "core":
            direct[kind].update(extract(unit["trait"]["candidates"][-1], "damage_per_second"))
    direct["chain"] = extract(chars["char_4179_monstr"]["trait"]["candidates"][-1],
                              "attack@chain.max_target attack@chain.atk_scale")
    return dict(talents=results, skills=skill_rows, nations=nations, direct=direct)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("cache", type=Path)
    p.add_argument("--out", type=Path, default=ROOT / "docs" / "lotus-data.js")
    args = p.parse_args()
    data = compile_data(args.cache)
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    script = ("(function(d){if(typeof module==='object'&&module.exports)module.exports=d;"
              "else globalThis.RLLotusData=d;})(" + payload + ");\n")
    args.out.write_bytes(script.encode("utf-8"))
    print(len(data["talents"]), "operators", len(data["skills"]), "skill extensions")
