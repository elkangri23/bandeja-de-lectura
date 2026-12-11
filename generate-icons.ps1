$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Drawing

$iconDirectory = Join-Path $PSScriptRoot "icons"
New-Item -ItemType Directory -Path $iconDirectory -Force | Out-Null

foreach ($size in @(16, 32, 48, 128)) {
  $bitmap = [System.Drawing.Bitmap]::new($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $graphics.ScaleTransform($size / 128, $size / 128)

  $background = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(49, 94, 67))
  $bookBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(250, 249, 242))
  $linePen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(184, 207, 187), 3)
  $gutterPen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(49, 94, 67), 4)
  $bookmarkBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(239, 181, 82))
  $backgroundPath = [System.Drawing.Drawing2D.GraphicsPath]::new()

  try {
    $backgroundPath.AddArc(0, 0, 48, 48, 180, 90)
    $backgroundPath.AddArc(80, 0, 48, 48, 270, 90)
    $backgroundPath.AddArc(80, 80, 48, 48, 0, 90)
    $backgroundPath.AddArc(0, 80, 48, 48, 90, 90)
    $backgroundPath.CloseFigure()
    $graphics.FillPath($background, $backgroundPath)

    $leftPage = [System.Drawing.PointF[]]@(
      [System.Drawing.PointF]::new(27, 38),
      [System.Drawing.PointF]::new(50, 38),
      [System.Drawing.PointF]::new(64, 46),
      [System.Drawing.PointF]::new(64, 97),
      [System.Drawing.PointF]::new(51, 89),
      [System.Drawing.PointF]::new(27, 89)
    )
    $rightPage = [System.Drawing.PointF[]]@(
      [System.Drawing.PointF]::new(64, 46),
      [System.Drawing.PointF]::new(78, 38),
      [System.Drawing.PointF]::new(101, 38),
      [System.Drawing.PointF]::new(101, 89),
      [System.Drawing.PointF]::new(77, 89),
      [System.Drawing.PointF]::new(64, 97)
    )
    $bookmark = [System.Drawing.PointF[]]@(
      [System.Drawing.PointF]::new(81, 49),
      [System.Drawing.PointF]::new(94, 49),
      [System.Drawing.PointF]::new(94, 76),
      [System.Drawing.PointF]::new(87.5, 70),
      [System.Drawing.PointF]::new(81, 76)
    )

    $graphics.FillPolygon($bookBrush, $leftPage)
    $graphics.FillPolygon($bookBrush, $rightPage)
    $graphics.DrawLine($linePen, 36, 57, 53, 57)
    $graphics.DrawLine($linePen, 36, 68, 53, 68)
    $graphics.DrawLine($linePen, 36, 79, 53, 79)
    $graphics.DrawLine($gutterPen, 64, 48, 64, 91)
    $graphics.FillPolygon($bookmarkBrush, $bookmark)

    $outputPath = Join-Path $iconDirectory "icon$size.png"
    $bitmap.Save($outputPath, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Output "Icono creado: $outputPath"
  } finally {
    $backgroundPath.Dispose()
    $background.Dispose()
    $bookBrush.Dispose()
    $linePen.Dispose()
    $gutterPen.Dispose()
    $bookmarkBrush.Dispose()
    $graphics.Dispose()
    $bitmap.Dispose()
  }
}
