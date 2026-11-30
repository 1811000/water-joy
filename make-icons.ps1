# Draws the Water app icons (blue gradient tile with a white water drop) into .\icons
Add-Type -AssemblyName System.Drawing
$dir = Join-Path $PSScriptRoot 'icons'
New-Item -ItemType Directory -Force $dir | Out-Null

function New-WaterIcon([int]$size, [string]$path) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $rect = New-Object System.Drawing.Rectangle 0, 0, $size, $size
    $c1 = [System.Drawing.ColorTranslator]::FromHtml('#6da7ec')
    $c2 = [System.Drawing.ColorTranslator]::FromHtml('#184f95')
    $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, $c1, $c2, 60
    $g.FillRectangle($brush, $rect)   # full bleed: iOS rounds the corners itself

    $s = [single]$size
    # drop: a circle at the bottom plus a pointed top
    # tip sits above a circle; the straight sides are tangent to the circle
    $cx = $s * .5; $r = $s * .21; $cy = $s * .6; $tipY = $s * .17
    $d = $cy - $tipY
    $a = [math]::Atan2(-$r * $r / $d, $r * [math]::Sqrt(1 - ($r / $d) * ($r / $d))) * 180 / [math]::PI   # right tangent point angle
    $sweep = 180 - 2 * $a
    $path2 = New-Object System.Drawing.Drawing2D.GraphicsPath
    $path2.AddArc([single]($cx - $r), [single]($cy - $r), [single](2 * $r), [single](2 * $r), [single]$a, [single]$sweep)
    $path2.AddLine($path2.GetLastPoint(), (New-Object System.Drawing.PointF ([single]$cx), ([single]$tipY)))
    $path2.CloseFigure()
    $g.FillPath([System.Drawing.Brushes]::White, $path2)

    # small highlight
    $hl = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(120, 109, 167, 236))
    $g.FillEllipse($hl, [single]($cx - $r * .62), [single]($cy - $r * .1), [single]($r * .34), [single]($r * .62))

    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
}

New-WaterIcon 180 (Join-Path $dir 'apple-touch-icon.png')
New-WaterIcon 192 (Join-Path $dir 'icon-192.png')
New-WaterIcon 512 (Join-Path $dir 'icon-512.png')
Write-Output "Icons written to $dir"
