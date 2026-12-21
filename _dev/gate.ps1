# One-command gate: syntax -> 27 suites -> real-browser E2E (solo fast, solo balanced, 3 easy bots fast) -> summary.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File _dev\gate.ps1 [-SkipLadder] [-SkipE2E]
param([switch]$SkipLadder, [switch]$SkipE2E)
$ErrorActionPreference = 'Continue'
$n = 'C:\Users\thisi\AppData\Local\node-portable\node-v26.13.1-win-x64\node.exe'
$P = Split-Path $PSScriptRoot -Parent
$R = Join-Path $PSScriptRoot 'results'; New-Item -ItemType Directory -Force $R | Out-Null
$sum = New-Object System.Collections.Generic.List[string]
# 1. syntax
& $n --check (Join-Path $P 'server.js'); $sum.Add("syntax server.js: " + $(if ($LASTEXITCODE) { 'FAIL' } else { 'ok' }))
Get-ChildItem (Join-Path $P 'public') -Filter *.js | ForEach-Object { Get-Content $_.FullName -Raw | & $n --input-type=module --check; if ($LASTEXITCODE) { $sum.Add("syntax $($_.Name): FAIL") } }
$sum.Add('syntax public/*.js: checked')
# 2. ladder
if (-not $SkipLadder) {
  $lad = & (Join-Path $PSScriptRoot 'runall5.ps1')
  $lad | ForEach-Object { $sum.Add('  ' + $_) }
}
# 3. real-browser E2E runs (one at a time)
if (-not $SkipE2E) {
  $E = Join-Path $PSScriptRoot 'e2e'
  $runs = @(
    @{ tag = 'solo-fast'; tier = 'fast'; env = @{ E2E_BOTS = '0'; E2E_STORM = '1'; E2E_GROUND = '50'; E2E_DIFF = '' } },
    @{ tag = 'solo-balanced'; tier = 'balanced'; env = @{ E2E_BOTS = '0'; E2E_STORM = '1'; E2E_GROUND = '50'; E2E_DIFF = '' } },
    @{ tag = 'bots-fast'; tier = 'fast'; env = @{ E2E_BOTS = '3'; E2E_STORM = '1'; E2E_GROUND = '90'; E2E_DIFF = 'easy' } }
  )
  foreach ($run in $runs) {
    foreach ($k in $run.env.Keys) { if ($run.env[$k]) { Set-Item "env:$k" $run.env[$k] } else { Remove-Item "env:$k" -ErrorAction SilentlyContinue } }
    $out = Join-Path $R "e2e-$($run.tag).txt"
    $p = Start-Process -FilePath $n -ArgumentList 'e2eFull.mjs', $run.tier -WorkingDirectory $E -RedirectStandardOutput $out -RedirectStandardError "$out.err" -PassThru -WindowStyle Hidden
    if (-not $p.WaitForExit(780000)) { Stop-Process -Id $p.Id -Force; $sum.Add("e2e $($run.tag): TIMEOUT") }
    $l = @(Get-Content $out -ErrorAction SilentlyContinue)
    $sum.Add("e2e $($run.tag): " + (($l | Where-Object { $_ -match 'DONE:' }) -join ' '))
    $l | Where-Object { $_ -match 'CHECK FAIL|Ground frame time|Console warnings|CPU load before' } | ForEach-Object { $sum.Add('    ' + $_.Substring(0, [Math]::Min(220, $_.Length))) }
  }
}
$sum | Set-Content (Join-Path $R 'gate-summary.txt') -Encoding utf8
$sum
'GATE DONE'
