$n = 'C:\Users\thisi\AppData\Local\node-portable\node-v26.13.1-win-x64\node.exe'
$H = 'C:\Users\thisi\Downloads\PROjects\aidens-birthday-royale\_dev\harness'
$R = @('--import', './register.mjs')
Set-Location $H
$tests = @(
  @{ name = 'editTest';      args = @('editTest.mjs');                          to = 240; exp = 45 },
  @{ name = 'editClient';    args = $R + @('editClientTest.mjs', '3754');       to = 600; exp = 82 },
  @{ name = 'tilesTest';     args = @('tilesTest.mjs');                         to = 300; exp = 37 },
  @{ name = 'tilesTest2';    args = @('tilesTest2.mjs');                        to = 420; exp = 30 },
  @{ name = 'lootTest';      args = @('lootTest.mjs');                          to = 180; exp = 21 },
  @{ name = 'lagTest';       args = @('lagTest.mjs');                           to = 180; exp = 11 },
  @{ name = 'botsTest';      args = @('botsTest.mjs');                          to = 600; exp = 23 },
  @{ name = 'buildTest';     args = @('buildTest.mjs');                         to = 300; exp = 46 },
  @{ name = 'moveJitter';    args = @('moveJitterTest.mjs');                    to = 300; exp = 13 },
  @{ name = 'orderCheck';    args = @('orderCheck.mjs');                        to = 600; exp = 6 },
  @{ name = 'buildClient';   args = $R + @('buildClientTest.mjs', '3764');      to = 420; exp = 54 },
  @{ name = 'clientTiles';   args = $R + @('clientTiles.mjs', '3762');          to = 300; exp = 37 },
  @{ name = 'features';      args = $R + @('featuresTest.mjs', '3761');         to = 300; exp = 156 },
  @{ name = 'runAround';     args = $R + @('runAroundTest.mjs', '3740');        to = 420; exp = 44 }
)
if ($args.Count -gt 0) { $want = $args; $tests = $tests | Where-Object { $want -contains $_.name } }
$sumFile = Join-Path (Split-Path (Split-Path $H -Parent) -Parent) '_dev\results\z3-suites.txt'
foreach ($t in $tests) {
  $out = Join-Path (Split-Path $H -Parent) "results\z3-$($t.name).txt"
  $t0 = Get-Date
  $p = Start-Process -FilePath $n -ArgumentList $t.args -RedirectStandardOutput $out -RedirectStandardError "$out.err" -PassThru -NoNewWindow
  if (-not $p.WaitForExit($t.to * 1000)) { Stop-Process -Id $p.Id -Force; "$($t.name): TIMEOUT" | Add-Content $sumFile }
  $l = @(Get-Content $out -ErrorAction SilentlyContinue)
  $pass = @($l | Where-Object { $_ -match '^\s*PASS' }).Count
  $fails = @($l | Where-Object { $_ -match '^\s*FAIL' })
  ("{0,-13} pass {1,3}/{2,3}  fail {3}  ({4}s)" -f $t.name, $pass, $t.exp, $fails.Count, [int]((Get-Date) - $t0).TotalSeconds) | Add-Content $sumFile
  $fails | Select-Object -First 6 | ForEach-Object { '    ' + $_.Substring(0, [Math]::Min(230, $_.Length)) } | Add-Content $sumFile
}
'DONE' | Add-Content $sumFile
