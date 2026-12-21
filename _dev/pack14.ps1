$P = 'C:\Users\thisi\Downloads\PROjects\aidens-birthday-royale'
$D = "$P\dist\AidensBirthdayRoyale"
$U = 'C:\Users\thisi\Downloads\PROjects\aidens-birthday-royale-UPLOAD'
$T = Join-Path $PSScriptRoot 'packtmp'; New-Item -ItemType Directory -Force $T | Out-Null
$XF = @('*.bak', '*.before-*', '*_g2old.js', '*.noH.js', '*.orig')
# public\heroes must hold no test models
"heroes folder: " + ((Get-ChildItem "$P\public\heroes" -File -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name) -join ', ')
# 1. checkpoint (copy only)
robocopy $P "$P\.checkpoints\30-style8" /E /XD "$P\dist" "$P\.checkpoints" "$P\node_modules" /XF $XF /NFL /NDL /NJH /NP | Select-Object -Last 4
# 2. package folder + upload folder (copy + overwrite, never mirror)
foreach ($dst in @($D, $U)) {
  robocopy "$P\public" "$dst\public" /E /XF $XF /NFL /NDL /NJH /NP | Select-Object -Last 3
  Copy-Item "$P\server.js" "$dst\server.js" -Force
  "synced -> $dst  server.js same: " + ((Get-FileHash "$P\server.js").Hash -eq (Get-FileHash "$dst\server.js").Hash)
}
# 3. zip: keep the round-4 zip under a new name, build the new one in tmp, then copy in
if ((Test-Path "$P\dist\AidensBirthdayRoyale.zip") -and -not (Test-Path "$P\dist\AidensBirthdayRoyale.v13-style7.zip")) { Rename-Item "$P\dist\AidensBirthdayRoyale.zip" 'AidensBirthdayRoyale.v13-style7.zip' }
$z = "$T\AidensBirthdayRoyale.zip"; if (Test-Path $z) { Remove-Item $z }
& "$env:SystemRoot\System32\tar.exe" -a -c -f $z --exclude 'AidensBirthdayRoyale/AidensBirthdayRoyale' --exclude Knight.glb --exclude Barbarian.glb --exclude Mage.glb --exclude Rogue.glb -C "$P\dist" AidensBirthdayRoyale
Copy-Item $z "$P\dist\AidensBirthdayRoyale.zip" -Force
"zip MiB: " + [math]::Round((Get-Item "$P\dist\AidensBirthdayRoyale.zip").Length / 1MB, 1)
# 4. boot test from a fresh unzip with the bundled node
$X = "$T\unzip8"; if (Test-Path $X) { Remove-Item $X -Recurse -Force }; New-Item -ItemType Directory $X | Out-Null
& "$env:SystemRoot\System32\tar.exe" -x -f "$P\dist\AidensBirthdayRoyale.zip" -C $X
$R = "$X\AidensBirthdayRoyale"
"unzipped server.js same: " + ((Get-FileHash "$P\server.js").Hash -eq (Get-FileHash "$R\server.js").Hash) + "  visuals.js same: " + ((Get-FileHash "$P\public\visuals.js").Hash -eq (Get-FileHash "$R\public\visuals.js").Hash)
$env:PORT = '3955'
$s = Start-Process -FilePath "$R\runtime\node.exe" -ArgumentList 'server.js' -WorkingDirectory $R -RedirectStandardOutput "$T\boot8.out" -RedirectStandardError "$T\boot8.err" -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 4
foreach ($u in '/', '/game.js', '/visuals.js', '/sfx.js', '/real.js', '/r3.js', '/r3guns.js', '/r1glider.js', '/paint.js', '/r3stage.js', '/r3bus.js', '/r3props.js', '/r3build.js', '/heroAnim.js', '/anim/ual-pack.bin', '/textures/Rock061_color_512.jpg', '/textures/world.json', '/audio/theme.mp3', '/img/hero_nova_0.webp', '/health') {
  try { $r = Invoke-WebRequest "http://localhost:3955$u" -UseBasicParsing -TimeoutSec 10; "$u $($r.StatusCode) $($r.RawContentLength)" } catch { "$u FAILED $($_.Exception.Message)" }
}
Stop-Process -Id $s.Id -Force
"stderr: [" + ((Get-Content "$T\boot8.err" -ErrorAction SilentlyContinue) -join ' | ') + "]"
"DONE"


