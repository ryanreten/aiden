New-Item -ItemType Directory -Force (Join-Path $PSScriptRoot 'results') | Out-Null
$n = 'C:\Users\thisi\AppData\Local\node-portable\node-v26.13.1-win-x64\node.exe'
Set-Location (Join-Path $PSScriptRoot 'harness')
$R = @('--import', './sessShim.mjs', '--import', './register.mjs')
$tests = @(
  @{ name = 'tilesTest';     args = @('tilesTest.mjs');                          to = 300; exp = 37 },
  @{ name = 'tilesTest2';    args = @('tilesTest2.mjs');                         to = 420; exp = 30 },
  @{ name = 'lootTest';      args = @('lootTest.mjs');                           to = 180; exp = 21 },
  @{ name = 'lagTest';       args = @('lagTest.mjs');                            to = 180; exp = 11 },
  @{ name = 'botsTest';      args = @('botsTest.mjs');                           to = 300; exp = 23 },
  @{ name = 'buildTest';     args = @('buildTest.mjs');                          to = 300; exp = 46 },
  @{ name = 'moveJitter';    args = @('moveJitterTest.mjs');                     to = 300; exp = 13 },
  @{ name = 'lobbyRoam';     args = @('lobbyRoamTest.mjs');                      to = 180; exp = 16 },
  @{ name = 'arcLos';        args = @('arcLosTest.mjs');                         to = 180; exp = 9 },
  @{ name = 'walkTest';      args = @('walkTest.mjs');                           to = 420; exp = 3 },
  @{ name = 'orderCheck';    args = @('orderCheck.mjs');                         to = 240; exp = 6 },
  @{ name = 'difficulty';    args = @('difficultyTest.mjs');                     to = 600; exp = 39 },
  @{ name = 'awards';        args = @('awardsTest.mjs');                         to = 420; exp = 69 },
  @{ name = 'arenaVisuals';  args = $R + @('arenaVisualsTest.mjs');              to = 180; exp = 55 },
  @{ name = 'gfxAFx';        args = $R + @('gfxAFxTest.mjs');                    to = 180; exp = 11 },
  @{ name = 'governor';      args = $R + @('governorTest.mjs');                  to = 120; exp = 55 },
  @{ name = 'heroGlb';       args = $R + @('heroGlbTest.mjs');                   to = 300; exp = 67 },
  @{ name = 'features';      args = $R + @('featuresTest.mjs', '3860');          to = 300; exp = 156 },
  @{ name = 'cameraStab';    args = $R + @('cameraStab.mjs', '3861');            to = 300; exp = 15 },
  @{ name = 'jitterDet';     args = $R + @('jitterDeterministic.mjs', '3862');   to = 300; exp = 7 },
  @{ name = 'clientTiles';   args = $R + @('clientTiles.mjs', '3596');           to = 300; exp = 37 },
  @{ name = 'glider';        args = $R + @('gliderTest.mjs', '3598');            to = 300; exp = 12 },
  @{ name = 'runAround';     args = $R + @('runAroundTest.mjs', '3740');         to = 420; exp = 44 },
  @{ name = 'buildClient';   args = $R + @('buildClientTest.mjs', '3745');       to = 420; exp = 54 },
  @{ name = 'clientNet';     args = $R + @('clientNetTest.mjs', '3750');         to = 300; exp = 39 },
  @{ name = 'dropTest';      args = $R + @('dropTest.mjs', '3807');              to = 420; exp = 34 },
  @{ name = 'y2Perf';        args = $R + @('y2PerfTest.mjs');                    to = 300; exp = 29 },
  @{ name = 'reconnect';     args = @('reconnectTest.mjs');                      to = 300; exp = 64 },
  @{ name = 'netResume';     args = $R + @('netResumeTest.mjs', '3957');         to = 300; exp = 22 },
  @{ name = 'edit';          args = @('editTest.mjs');                           to = 300; exp = 46 },
  @{ name = 'editClient';    args = $R + @('editClientTest.mjs', '3754');        to = 420; exp = 82 }
)
foreach ($t in $tests) {
  $out = (Join-Path $PSScriptRoot "results\r9-$($t.name).txt")
  $t0 = Get-Date
  $p = Start-Process -FilePath $n -ArgumentList $t.args -RedirectStandardOutput $out -RedirectStandardError "$out.err" -PassThru -NoNewWindow
  if (-not $p.WaitForExit($t.to * 1000)) { Stop-Process -Id $p.Id -Force; "$($t.name): TIMEOUT (killed pid $($p.Id))" }
  $l = @(Get-Content $out -ErrorAction SilentlyContinue)
  $pass = @($l | Where-Object { $_ -match '^\s*PASS' }).Count
  $fails = @($l | Where-Object { $_ -match '^\s*FAIL' })
  "{0,-13} pass {1,3}/{2,3}  fail {3}  ({4}s)" -f $t.name, $pass, $t.exp, $fails.Count, [int]((Get-Date) - $t0).TotalSeconds
  $fails | Select-Object -First 6 | ForEach-Object { '    ' + $_.Substring(0, [Math]::Min(230, $_.Length)) }
  $e = @(Get-Content "$out.err" -ErrorAction SilentlyContinue | Where-Object { $_ -notmatch 'Deprecation|trace-deprecation' })
  if ($e.Count -and $pass -eq 0) { $s = ($e | Select-Object -First 3) -join ' | '; '    ERR: ' + $s.Substring(0, [Math]::Min(300, $s.Length)) }
}
"DONE"

