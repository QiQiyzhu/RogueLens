"""Bundle local facts for offline and Pages builds. No network."""
from pathlib import Path
import json
ROOT=Path(__file__).resolve().parents[1]
def read(name):
    return json.loads((ROOT/"data"/(name+".json")).read_text("utf8"))
def optional(name):
    return read(name) if (ROOT/"data"/(name+".json")).exists() else []
stages=read("sarkaz")
cards=read("early")+read("late")+optional("end")
assert len({c["name"] for c in cards})==len(cards)
names={s["name"] for s in stages}
assert len(names)==len(stages)
assert names=={c['name'] for c in cards}
for c in cards:
    assert c["name"] in names, c
    assert all(k in ("对空","阻挡","清杂","爆发","生存","控场","法伤","快活","回费") for k in c["tags"]), c
for s in stages:
    assert s['prts'].startswith('https://prts.wiki/') and s['tomimi'].startswith('https://tomimi.dev/')
    if s.get("karmaPrts"):assert s["karmaPrts"].startswith("https://prts.wiki/")
facts=dict(stages=stages,cards=cards,relics=read("relics"),roster=optional("roster"),waves=optional("waves"),source=read("sarkaz_sources")["snapshot"])
assert len(facts["roster"])==len({x["name"] for x in facts["roster"]})
for x in facts["roster"]:
    assert x["url"].startswith("https://prts.wiki/w/") and x["tags"] and x["when"]
assert set(facts["waves"]).issubset(names)
for w in facts["waves"].values():
    assert len(w["bins"]) == 18 and sum(w["bins"]) == w["opening"]
    assert [sum(x.values()) for x in w['groups']] == w['bins']
file=ROOT/"docs"/"facts.js"
file.write_bytes(("window.FACTS="+json.dumps(facts,ensure_ascii=False,separators=(',',':'))+";\n").encode('utf8'))
print(len(stages),"stages,",len(cards),"cards,",len(facts["relics"]),"relics.")
