# Syncs finished assets from "Resources photo\new\" into "public\assets\".
# Extracts transparent hero portraits (flood-fill exterior #FF00FF chroma key) and copies any textures/sky/HUD files present.
param(
  [string]$SourceDir = 'C:\Users\thisi\Downloads\PROjects\Resources photo\new',
  [string]$TargetDir = (Join-Path $PSScriptRoot 'public\assets')
)
Add-Type -AssemblyName System.Drawing
$code = @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;

public static class AssetUtil {
  static bool IsMagenta(Color p) {
    float mag = ((p.R + p.B) * 0.5f) - p.G;
    return mag > 120 && p.R > 175 && p.B > 175 && p.G < 85;
  }
  public static void ExtractPortrait(string srcPath, string dstPath) {
    using (var src = new Bitmap(srcPath)) {
      int w = (int)(src.Width * 0.37), h = src.Height;
      int minX = w, maxX = 0, minY = h, maxY = 0;
      for (int y = 0; y < h; y += 4) {
        for (int x = 0; x < w; x += 4) {
          Color c = src.GetPixel(x, y);
          if (!(c.R > 170 && c.G < 95 && c.B > 170)) {
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
          }
        }
      }
      int bw = Math.Max(1, maxX - minX), bh = Math.Max(1, maxY - minY);
      int cx = (minX + maxX) / 2;
      int side = (int)Math.Max(bw * 0.90, bh * 0.50);
      int sx = Math.Max(0, cx - side / 2);
      int sy = Math.Max(0, (int)(minY - side * 0.08));
      if (sx + side > w) sx = Math.Max(0, w - side);
      if (sy + side > h) sy = Math.Max(0, h - side);
      const int N = 160;
      using (var outBmp = new Bitmap(N, N, PixelFormat.Format32bppArgb)) {
        using (var g = Graphics.FromImage(outBmp)) {
          g.InterpolationMode = InterpolationMode.HighQualityBicubic;
          g.DrawImage(src, new Rectangle(0, 0, N, N), new Rectangle(sx, sy, side, side), GraphicsUnit.Pixel);
        }
        var vis = new bool[N * N];
        var q = new Queue<int>();
        Action<int, int> tryEnq = (x, y) => {
          int idx = y * N + x;
          if (!vis[idx] && IsMagenta(outBmp.GetPixel(x, y))) { vis[idx] = true; q.Enqueue(idx); }
        };
        for (int i = 0; i < N; i++) {
          tryEnq(i, 0); tryEnq(i, N - 1); tryEnq(0, i); tryEnq(N - 1, i);
        }
        int[] dx = { 1, -1, 0, 0 }, dy = { 0, 0, 1, -1 };
        while (q.Count > 0) {
          int cur = q.Dequeue();
          int px = cur % N, py = cur / N;
          outBmp.SetPixel(px, py, Color.FromArgb(0, 0, 0, 0));
          for (int k = 0; k < 4; k++) {
            int nx = px + dx[k], ny = py + dy[k];
            if (nx >= 0 && nx < N && ny >= 0 && ny < N) tryEnq(nx, ny);
          }
        }
        for (int py = 1; py < N - 1; py++) {
          for (int px = 1; px < N - 1; px++) {
            int idx = py * N + px;
            if (vis[idx]) continue;
            if (vis[idx - 1] || vis[idx + 1] || vis[idx - N] || vis[idx + N]) {
              Color p = outBmp.GetPixel(px, py);
              float mag = ((p.R + p.B) * 0.5f) - p.G;
              if (mag > 28) {
                int cap = Math.Min(255, p.G + 28);
                outBmp.SetPixel(px, py, Color.FromArgb(185, Math.Min((int)p.R, cap), p.G, Math.Min((int)p.B, cap)));
              }
            }
          }
        }
        outBmp.Save(dstPath, ImageFormat.Png);
      }
    }
  }
}
'@
Add-Type -TypeDefinition $code -ReferencedAssemblies System.Drawing
$pDir = Join-Path $TargetDir 'portraits'
New-Item -ItemType Directory -Force -Path $pDir | Out-Null
$heroes = @{
  'hero_captain.png'     = 'captain_0.png'
  'hero_captain_alt.png' = 'captain_1.png'
  'hero_nova.png'        = 'nova_0.png'
  'hero_nova_alt.png'    = 'nova_1.png'
  'hero_bolt.png'        = 'bolt_0.png'
  'hero_bolt_alt.png'    = 'bolt_1.png'
  'hero_chef.png'        = 'chef_0.png'
  'hero_chef_alt.png'    = 'chef_1.png'
  'hero_kai.png'         = 'kai_0.png'
  'hero_kai_alt.png'     = 'kai_1.png'
  'hero_sparkle.png'     = 'sparkle_0.png'
  'hero_sparkle_alt.png' = 'sparkle_1.png'
}
foreach ($kv in $heroes.GetEnumerator()) {
  $sp = Join-Path $SourceDir $kv.Key
  if (Test-Path $sp) {
    [AssetUtil]::ExtractPortrait($sp, (Join-Path $pDir $kv.Value))
    Write-Host "Portrait synced: $($kv.Value)"
  }
}
$texDir = Join-Path $TargetDir 'textures'
New-Item -ItemType Directory -Force -Path $texDir | Out-Null
Get-ChildItem $SourceDir -Filter 'tex_*.png' -ErrorAction SilentlyContinue | ForEach-Object {
  Copy-Item $_.FullName (Join-Path $texDir $_.Name) -Force
  Write-Host "Texture synced: $($_.Name)"
}
