# Builds frontend\public\sxai.ico (the SX AI app icon) from the SX Core character image.
# Re-run after replacing frontend\src\assets\characters\sx-core.png with a better picture.
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
$Root = Split-Path -Parent $PSScriptRoot
$src = [System.Drawing.Image]::FromFile((Join-Path $Root "frontend\src\assets\characters\sx-core.png"))
$out = Join-Path $Root "frontend\public\sxai.ico"

function New-IconPng([int]$size) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = "AntiAlias"; $g.InterpolationMode = "HighQualityBicubic"; $g.PixelOffsetMode = "HighQuality"
    $g.Clear([System.Drawing.Color]::Transparent)
    $pad = [math]::Max(1, [int]($size * 0.04))
    $ring = [math]::Max(1.5, $size * 0.06)
    $rect = New-Object System.Drawing.RectangleF $pad, $pad, ($size - 2 * $pad), ($size - 2 * $pad)
    # dark disc
    $g.FillEllipse((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 7, 8, 24))), $rect)
    # face, clipped to a circle
    $clip = New-Object System.Drawing.Drawing2D.GraphicsPath
    $inner = [System.Drawing.RectangleF]::Inflate($rect, -$ring / 2, -$ring / 2)
    $clip.AddEllipse($inner)
    $g.SetClip($clip)
    $side = [math]::Min($src.Width, $src.Height)
    $srcRect = New-Object System.Drawing.Rectangle ([int](($src.Width - $side) / 2)), 0, $side, $side
    $g.DrawImage($src, $inner, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
    $g.ResetClip()
    # neon blue → violet ring
    $grad = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, ([System.Drawing.Color]::FromArgb(255, 96, 165, 250)), ([System.Drawing.Color]::FromArgb(255, 168, 85, 247)), 45.0
    $g.DrawEllipse((New-Object System.Drawing.Pen $grad, $ring), [System.Drawing.RectangleF]::Inflate($rect, -$ring / 2, -$ring / 2))
    $g.Dispose()
    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    return ,$ms.ToArray()
}

$sizes = 256, 64, 48, 32, 24, 16
$images = foreach ($s in $sizes) { ,(New-IconPng $s) }
$fs = [System.IO.File]::Create($out)
$w = New-Object System.IO.BinaryWriter $fs
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
    $s = $sizes[$i]; $data = $images[$i]
    $dim = if ($s -ge 256) { 0 } else { $s }
    $w.Write([byte]$dim); $w.Write([byte]$dim); $w.Write([byte]0); $w.Write([byte]0)
    $w.Write([uint16]1); $w.Write([uint16]32); $w.Write([uint32]$data.Length); $w.Write([uint32]$offset)
    $offset += $data.Length
}
foreach ($data in $images) { $w.Write($data) }
$w.Close(); $src.Dispose()
Write-Host "Icon written: $out"
