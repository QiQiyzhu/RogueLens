/* Compare with a local copy of SusieGlitter/arknights-timeline spawn-data.js.
 * The catalog is read as data. No script from outside this repository runs.
 * Usage: node tools/check_schedule.cjs /path/to/spawn-data.js
 */
'use strict'
const fs = require('node:fs')
const zlib = require('node:zlib')
const assert = require('node:assert/strict')
const {follow} = require('../docs/schedule.js')
global.window = {}
require('../docs/atlas.js')

function decode(path) {
  const body = fs.readFileSync(path,'utf8').trim()
  if (body.startsWith('{')) return JSON.parse(body)
  const match = /^window\.__SPAWN_DATA_GZ="([A-Za-z0-9+/=]+)";$/.exec(body)
  if (!match) throw new TypeError('Expected the community spawn data file or decoded JSON')
  return JSON.parse(zlib.gunzipSync(Buffer.from(match[1], 'base64'), {maxOutputLength:512*1024**2}))
}

function check(source, atlas) {
  const stats = {version:source.version, boards:0, fragments:0, timedOut:0, singleton:0, simultaneous:0, widest:0}
  for (const stage of Object.values(atlas)) {
    const reference = source.payloads[stage.version + '###0']
    assert(reference, 'Missing version ' + stage.version)
    // The raw reference queue contains every random alternative, but none
    // of the optional hidden groups. It isn't a feasible single game.
    const t = follow({...stage, modes:[{groups:[],swaps:{}}]}, {inspectAll:true})
    const events = new Map(), fragments = new Map()
    for (const row of reference.w) {
      if (row[0] !== 'SPAWN' || !row[1] || !source.keys[row[2]]) continue
      const key = row.slice(3,7).join('-')
      assert(!events.has(key), 'Duplicate key ' + key)
      events.set(key,row)
    }
    for (const row of reference.f) fragments.set(row[0] + '-' + row[1], row[3])
    for (const f of t.fragments) {
      const key = f.wave + '-' + f.frag
      const tag = stage.id + ' fragment ' + key
      if (f.timedOut) {
        assert.equal(fragments.has(key), false, tag)
        stats.timedOut++
      } else {
        assert.equal(fragments.get(key), f.finish, tag)
        fragments.delete(key)
      }
      stats.fragments++
    }
    assert.equal(fragments.size, 0, stage.id)
    for (const event of t.events) {
      const entry = events.get(event.key)
      const tag = stage.id + ' event ' + event.key
      assert(entry, tag)
      assert.equal(source.keys[entry[2]], 'enemy_' + event.unit.id, tag)
      assert(entry[9] >= event.lo && entry[9] <= event.hi, tag + ' frame ' + entry[9])
      events.delete(event.key)
      if (event.lo === event.hi) stats.singleton++
      else stats.simultaneous++
      stats.widest = Math.max(stats.widest, event.hi - event.lo)
    }
    assert.equal(events.size, 0, stage.id)
    stats.boards++
  }
  return stats
}
if (require.main === module) console.log(check(decode(process.argv[2]),window.RLAtlas))
module.exports = {check, decode}
