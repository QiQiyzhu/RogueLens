# Windows 10/11 x64, Windows 10 SDK (or OS metadata), .NET Framework 4.8
[CmdletBinding()]
param([string]$Cache = "$PSScriptRoot\..\build", [string]$Out = "$PSScriptRoot\..\dist\RogueLens")
$ErrorActionPreference="Stop"
$root = Split-Path -Parent $PSScriptRoot
$fx = "$env:windir\Microsoft.NET\Framework64\v4.0.30319"
New-Item -ItemType Directory -Path $Cache,$Out,"$Out\docs" -Force | Out-Null
$zip = "$Cache\webview.zip"
$version = '1.0.2903.40'
if (!(Test-Path -LiteralPath $zip)) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  Invoke-WebRequest -UseBasicParsing "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $zip
}
if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74') { throw 'Unexpected WebView2 package hash' }
$pkg="$Cache\webview"
Expand-Archive -LiteralPath $zip -DestinationPath $pkg -Force
$meta = Get-ChildItem -Path "C:\Program Files (x86)\Windows Kits\10\UnionMetadata\*\Windows.winmd" -ErrorAction SilentlyContinue | Sort-Object FullName | Select-Object -Last 1
$refs=@("$fx\System.Runtime.dll","$fx\System.Runtime.InteropServices.WindowsRuntime.dll","$fx\System.Runtime.WindowsRuntime.dll","System.dll","System.Core.dll","System.Drawing.dll","System.Windows.Forms.dll","System.Web.Extensions.dll")
if ($meta) { $refs += $meta.FullName } else {
  foreach ($part in 'Foundation','Globalization','Media','Graphics','Storage') { $refs += "$env:windir\System32\WinMetadata\Windows.$part.winmd" }
}
foreach ($name in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll') {
  Copy-Item -LiteralPath "$pkg\lib\net462\$name" -Destination $Out -Force
  $refs += "$Out\$name"
}
Copy-Item -LiteralPath "$pkg\build\native\x64\WebView2Loader.dll" -Destination $Out -Force
foreach ($name in 'LICENSE','NOTICE') {Copy-Item -LiteralPath "$pkg\$name.txt" -Destination "$Out\WebView2-$name.txt" -Force}
$compileArgs=@('/nologo','/platform:x64','/target:winexe','/optimize+','/codepage:65001',"/win32manifest:$PSScriptRoot\RogueLens.manifest","/out:$Out\RogueLens.exe")
if(Test-Path "$PSScriptRoot\app.ico"){$compileArgs+="/win32icon:$PSScriptRoot\app.ico"}
$compileArgs += $refs | ForEach-Object {"/r:$_"}
$compileArgs += Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*.cs' | ForEach-Object {$_.FullName}
& "$fx\csc.exe" @compileArgs
if($LASTEXITCODE -ne 0){throw 'Compile failed'}
Get-ChildItem -LiteralPath "$root\docs" -File | Where-Object { $_.Extension -in '.html','.js','.css','.svg' } | Copy-Item -Destination "$Out\docs" -Force
foreach ($name in 'README.md','DATA.md','VISION.md','METHODS.md','EVALUATION.md','LICENSE') {if (Test-Path "$root\$name"){Copy-Item -LiteralPath "$root\$name" -Destination $Out -Force}}
Write-Host "Built $Out\RogueLens.exe"
