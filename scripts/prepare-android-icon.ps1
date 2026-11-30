param(
    [string]$Source = 'assets/app-icon/market-monitor-option-01-radar-v1.png'
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$iconWorkspace = Split-Path -Parent $PSScriptRoot
$iconSourcePath = [IO.Path]::GetFullPath((Join-Path $iconWorkspace $Source))
$iconResources = Join-Path $iconWorkspace 'apps/android/android/app/src/main/res'
$iconMaster = [Drawing.Bitmap]::FromFile($iconSourcePath)

function New-IconCanvas([int]$Size) {
    return New-Object Drawing.Bitmap($Size, $Size, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
}
function Set-IconQuality($Graphics) {
    $Graphics.CompositingQuality = [Drawing.Drawing2D.CompositingQuality]::HighQuality
    $Graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $Graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $Graphics.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
}

try {
    foreach ($iconDensity in @(@('mdpi', 48), @('hdpi', 72), @('xhdpi', 96), @('xxhdpi', 144), @('xxxhdpi', 192))) {
        $iconPixels = [int]$iconDensity[1]
        $iconDirectory = Join-Path $iconResources ('mipmap-' + $iconDensity[0])
        New-Item -ItemType Directory -Path $iconDirectory -Force | Out-Null
        $iconScaled = New-IconCanvas $iconPixels
        $iconGraphics = [Drawing.Graphics]::FromImage($iconScaled)
        try {
            Set-IconQuality $iconGraphics
            $iconGraphics.DrawImage($iconMaster, 0, 0, $iconPixels, $iconPixels)
            $iconScaled.Save((Join-Path $iconDirectory 'ic_market_monitor.png'), [Drawing.Imaging.ImageFormat]::Png)
        } finally { $iconGraphics.Dispose() }
        $iconRound = New-IconCanvas $iconPixels
        $iconRoundGraphics = [Drawing.Graphics]::FromImage($iconRound)
        $iconBrush = New-Object Drawing.TextureBrush($iconScaled)
        try {
            Set-IconQuality $iconRoundGraphics
            $iconRoundGraphics.Clear([Drawing.Color]::Transparent)
            $iconRoundGraphics.FillEllipse($iconBrush, 0, 0, $iconPixels, $iconPixels)
            $iconRound.Save((Join-Path $iconDirectory 'ic_market_monitor_round.png'), [Drawing.Imaging.ImageFormat]::Png)
        } finally { $iconBrush.Dispose(); $iconRoundGraphics.Dispose(); $iconRound.Dispose(); $iconScaled.Dispose() }
    }

    # Android adaptive layers use a 108dp canvas around a 72dp visible viewport.
    # Preserve the selected artwork exactly and pad it for launcher masks.
    $adaptiveDirectory = Join-Path $iconResources 'drawable-nodpi'
    New-Item -ItemType Directory -Path $adaptiveDirectory -Force | Out-Null
    $adaptiveBitmap = New-IconCanvas 432
    $adaptiveGraphics = [Drawing.Graphics]::FromImage($adaptiveBitmap)
    try {
        Set-IconQuality $adaptiveGraphics
        $adaptiveGraphics.Clear([Drawing.Color]::Transparent)
        $adaptiveGraphics.DrawImage($iconMaster, 72, 72, 288, 288)
        $adaptiveBitmap.Save((Join-Path $adaptiveDirectory 'ic_market_monitor_foreground.png'), [Drawing.Imaging.ImageFormat]::Png)
    } finally { $adaptiveGraphics.Dispose(); $adaptiveBitmap.Dispose() }
    $iconBackground = $iconMaster.GetPixel(0, 0)
    $iconBackgroundHex = '#{0:x2}{1:x2}{2:x2}' -f $iconBackground.R, $iconBackground.G, $iconBackground.B
    $iconColorXml = "<resources>`n    <color name=`"market_monitor_icon_background`">$iconBackgroundHex</color>`n</resources>`n"
    [IO.File]::WriteAllText((Join-Path $iconResources 'values/icon_colors.xml'), $iconColorXml, [Text.Encoding]::UTF8)
} finally { $iconMaster.Dispose() }

Copy-Item -LiteralPath $iconSourcePath -Destination (Join-Path $iconWorkspace 'assets/app-icon/market-monitor-icon-selected.png') -Force
Write-Output 'Exported legacy square/round icons at five densities and a padded adaptive foreground.'
