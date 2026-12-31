# Windows x64, .NET Framework 4.8, Microsoft YaHei, zh-Hans-CN OCR, Node 18+.
# Run from any directory: powershell -NoProfile -File tests/ocr-bench.ps1
# -Examples controls the number of missed examples per metric per style.
[CmdletBinding()]
param([ValidateRange(0,1000)][int]$Examples = 5)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$fx = Join-Path $env:windir 'Microsoft.NET\Framework64\v4.0.30319'
$node = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$build = Join-Path $root 'build'
New-Item -ItemType Directory -Path $build -Force | Out-Null
$exe = Join-Path $build ("OcrBench-{0}.exe" -f $PID)
$meta = Get-ChildItem -Path "$([Environment]::GetFolderPath('ProgramFilesX86'))\Windows Kits\10\UnionMetadata\*\Windows.winmd" -ErrorAction SilentlyContinue |
    Sort-Object FullName | Select-Object -Last 1
$refs = @("$fx\System.Runtime.dll", "$fx\System.Runtime.InteropServices.WindowsRuntime.dll",
    "$fx\System.Runtime.WindowsRuntime.dll", 'System.dll', 'System.Core.dll',
    'System.Drawing.dll', 'System.Web.Extensions.dll')
if ($meta) {
    $refs += $meta.FullName
} else {
    foreach ($part in 'Foundation','Globalization','Media','Graphics','Storage') {
        $refs += "$env:windir\System32\WinMetadata\Windows.$part.winmd"
    }
}
$compile = @('/nologo','/platform:x64','/target:exe','/optimize+','/codepage:65001',"/out:$exe")
$compile += $refs | ForEach-Object { "/r:$_" }
$compile += @("$root\desktop\Reader.cs","$PSScriptRoot\OcrBench.cs")

# The child processes exchange synthetic text only over stdin/stdout.
# Inline JS uses the very same ranking and normalization as the desktop UI.
$score = @'
'use strict';
const {spawnSync} = require('node:child_process');
const {detect,normalize} = require('./docs/engine.js');
const db = { stages: require('./data/sarkaz.json'), relics: require('./data/relics.json') };
const [, ,exe,limit] = process.argv;
const normal = '\u666e\u901a\u4f5c\u6218', urgent = '\u7d27\u6025\u4f5c\u6218';
const stages = db.stages.filter(s => normalize(s.name));
const cases = [];
for (const s of stages) {
    for (const mode of s.hasEmergency ? [normal,urgent] : [normal])
        cases.push({mode,name:s.name,relics:[]});
}
if (stages.length !== 73 || cases.length !== 122 || db.relics.length !== 350)
    throw Error('Unexpected benchmark data revision. Review the corpus before comparing scores.');
// Every relic appears exactly once per style, always on its own line.
db.relics.forEach((r,i) => cases[i % cases.length].relics.push(r.name));
const input = cases.map(c => [c.mode,c.name,...c.relics]);
// A negative control and a two-title panel should both avoid automatic switching.
input.push([normal,'\u6218\u6597\u51c6\u5907'],[normal,stages[0].name,stages[1].name]);
const start = Date.now();
const run = spawnSync(exe, [], {input:JSON.stringify(input),encoding:'utf8',
    windowsHide:true,maxBuffer:8*1024*1024});
if (run.error) throw run.error;
if (run.status !== 0) throw Error(run.stderr || 'Reader benchmark failed');
const observations = JSON.parse(run.stdout);
if (observations.length !== 3 * input.length) throw Error('Missing OCR observations');
function track() {
    return {hits:0,n:0,miss:[]};
}
function add(metric,ok,detail) {
    metric.n++;
    if (ok) metric.hits++;
    else if (metric.miss.length < +limit) metric.miss.push(detail);
}
function score(rows,style) {
    const metrics = {stage:track(),normal:track(),urgent:track(),relic:track(),noSwitch:track()};
    const unique = new Set(), times = [], missedStages = {};
    let wrongUnique = 0, ambiguous = 0, extraRelics = 0, wrongMode = 0;
    const extras = [];
    rows.forEach((row,index) => {
        const i = index % input.length, c = cases[i];
        const hit = detect(row.text,db);
        const single = hit.stages.length === 1;
        const seen = row.text.split('\n');
        const example = (label,expected) => [label,expected,hit[label],seen].filter(Boolean);
        times.push(row.ms);
        if (!c) {
            add(metrics.noSwitch,!single,example('stages',input[i]));
            return;
        }
        const ok = single && hit.stages[0] === c.name;
        add(metrics.stage,ok,example('stages',c.name));
        if (ok) unique.add(c.name);
        else missedStages[c.name] = (missedStages[c.name] || 0) + 1;
        if (single && !ok) wrongUnique++;
        if (hit.stages.length > 1) ambiguous++;
        const hard = c.mode === urgent;
        const expected = hard ? 'urgent' : 'normal';
        if (hard ? hit.normal : hit.hard) wrongMode++;
        add(metrics[expected],hard ? hit.hard && !hit.normal : hit.normal && !hit.hard,
            [c.name,c.mode,seen]);
        for (const r of c.relics) add(metrics.relic,hit.relics.includes(r),example('relics',r));
        for (const r of hit.relics) if (!c.relics.includes(r)) {
            extraRelics++;
            if (extras.length < +limit) extras.push([c.name,r,seen]);
        }
    });
    times.sort((a,b)=>a-b);
    const pct = n => +times[Math.ceil(n*times.length)-1].toFixed(1);
    const report = {style,panels:rows.length,distinctNamesHit:unique.size,wrongUnique,ambiguous,
        wrongMode,extraRelics,ocrMs:Math.round(times.reduce((s,v)=>s+v,0)),p50ms:pct(.5),p95ms:pct(.95)};
    for (const [key,t] of Object.entries(metrics))
        report[key] = [t.hits,t.n,+(100*t.hits/t.n).toFixed(2)];
    // Ratios are [correct, expected, percent]. A missing mode cue is counted
    // as a miss even if the app would use normal as a fallback when switching.
    report.missedStages = missedStages;
    report.neverHit = stages.filter(s => !unique.has(s.name)).map(s => s.name);
    console.log(JSON.stringify(report));
    if (style === 'all') return;
    for (const [key,t] of Object.entries(metrics))
        if (t.miss.length) console.log(JSON.stringify({style,metric:key,miss:t.miss}));
    if (extras.length) console.log(JSON.stringify({style,extraRelics:extras}));
}
for (let offset=0; offset<observations.length; offset+=input.length) {
    const panel = observations[offset];
    score(observations.slice(offset,offset+input.length),panel.title+'/'+panel.body+'px');
}
score(observations,'all');
console.log(JSON.stringify({elapsedMs:Date.now()-start}));
'@
$oldEncoding = [Console]::OutputEncoding
Push-Location -LiteralPath $root
try {
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    & "$fx\csc.exe" @compile
    if ($LASTEXITCODE -ne 0) {throw 'OcrBench compilation failed.'}
    $score | & $node --input-type=commonjs - $exe $Examples
    if ($LASTEXITCODE -ne 0) {throw 'OcrBench execution failed.'}
} finally {
    [Console]::OutputEncoding = $oldEncoding
    Pop-Location
    if (Test-Path -LiteralPath $exe) {Remove-Item -LiteralPath $exe -Force}
}
