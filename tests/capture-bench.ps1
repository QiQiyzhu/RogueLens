# Windows x64, .NET Framework 4.8, Microsoft YaHei, zh-Hans-CN OCR.
# Runs a self-owned, off-screen WinForms control only. No image files written.
[CmdletBinding()]
param([string]$BuildDirectory)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (!$BuildDirectory) { $BuildDirectory = Join-Path $root 'build\capture-test' }
$fx = Join-Path $env:windir 'Microsoft.NET\Framework64\v4.0.30319'
New-Item -ItemType Directory -Path $BuildDirectory -Force | Out-Null
$exe = Join-Path $BuildDirectory ("CaptureBench-{0}.exe" -f [Guid]::NewGuid().ToString('N'))
$meta = Get-ChildItem -Path "$([Environment]::GetFolderPath('ProgramFilesX86'))\Windows Kits\10\UnionMetadata\*\Windows.winmd" -ErrorAction SilentlyContinue |
    Sort-Object FullName | Select-Object -Last 1
$refs = @("$fx\System.Runtime.dll", "$fx\System.Runtime.InteropServices.WindowsRuntime.dll",
    "$fx\System.Runtime.WindowsRuntime.dll", 'System.dll', 'System.Core.dll',
    'System.Drawing.dll', 'System.Windows.Forms.dll')
if ($meta) {
    $refs += $meta.FullName
} else {
    foreach ($part in 'Foundation','Globalization','Media','Graphics','Storage') {
        $refs += "$env:windir\System32\WinMetadata\Windows.$part.winmd"
    }
}
$compile = @('/nologo','/platform:x64','/target:exe','/optimize+','/codepage:65001',
    "/win32manifest:$root\desktop\RogueLens.manifest","/out:$exe")
$compile += $refs | ForEach-Object { "/r:$_" }
$compile += @("$root\desktop\Reader.cs","$PSScriptRoot\CaptureBench.cs")
try {
    & "$fx\csc.exe" @compile
    if ($LASTEXITCODE -ne 0) { throw 'CaptureBench compilation failed.' }
    & $exe
    if ($LASTEXITCODE -ne 0) { throw 'CaptureBench execution failed.' }
} finally {
    if (Test-Path -LiteralPath $exe) { Remove-Item -LiteralPath $exe -Force }
}
