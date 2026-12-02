# Genera los iconos PNG de la app (Windows PowerShell, sin dependencias).
# Uso: powershell -File scripts/make-icons.ps1
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\src\icons'
New-Item -ItemType Directory -Force $out | Out-Null

function New-Icon([int]$size, [string]$file, [bool]$maskable) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'AntiAliasGridFit'
  $g.Clear([System.Drawing.Color]::Transparent)
  $rect = New-Object System.Drawing.Rectangle 0, 0, $size, $size
  $navy = [System.Drawing.ColorTranslator]::FromHtml('#1c4a68')
  $teal = [System.Drawing.ColorTranslator]::FromHtml('#2a9d8f')
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, $navy, $teal, 45
  if ($maskable) {
    $g.FillRectangle($brush, $rect)
  } else {
    $r = [int]($size * 0.22); $d = $r * 2
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $p.AddArc(0, 0, $d, $d, 180, 90); $p.AddArc($size - $d, 0, $d, $d, 270, 90)
    $p.AddArc($size - $d, $size - $d, $d, $d, 0, 90); $p.AddArc(0, $size - $d, $d, $d, 90, 90)
    $p.CloseFigure(); $g.FillPath($brush, $p)
  }
  # Zona segura del icono maskable: círculo central del 80 %
  $scale = 1.0; if ($maskable) { $scale = 0.8 }
  $font = New-Object System.Drawing.Font 'Segoe UI', ([single]($size * 0.5 * $scale)), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = 'Center'; $sf.LineAlignment = 'Center'
  $txt = New-Object System.Drawing.RectangleF 0, ([single]($size * 0.02)), $size, $size
  $g.DrawString('P', $font, [System.Drawing.Brushes]::White, $txt, $sf)
  # punto verde claro, como el "·" de puntos
  $dot = [single]($size * 0.11 * $scale)
  $dx = [single]($size / 2 + $size * 0.2 * $scale); $dy = [single]($size / 2 + $size * 0.17 * $scale)
  $g.FillEllipse((New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#9be3d8'))), $dx, $dy, $dot, $dot)
  $bmp.Save((Join-Path $out $file), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

New-Icon 192 'icon-192.png' $false
New-Icon 512 'icon-512.png' $false
New-Icon 512 'maskable-512.png' $true
Write-Output "Iconos generados en $out"
