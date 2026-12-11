$ErrorActionPreference = "Stop"

$projectRoot = $PSScriptRoot
$manifestPath = Join-Path $projectRoot "manifest.json"
$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json

$fileNames = @(
  "manifest.json",
  "icons/icon16.png",
  "icons/icon32.png",
  "icons/icon48.png",
  "icons/icon128.png",
  "storage-limits.js",
  "export-utils.js",
  "background.js",
  "popup.html",
  "popup.css",
  "popup.js",
  "inbox.html",
  "inbox.css",
  "options.html",
  "options.css",
  "options.js",
  "README.md"
)

$packageFiles = foreach ($fileName in $fileNames) {
  $filePath = Join-Path $projectRoot $fileName
  if (-not (Test-Path -LiteralPath $filePath -PathType Leaf)) {
    throw "Falta un archivo necesario para el paquete: $fileName"
  }
  $filePath
}

$outputDirectory = Join-Path $projectRoot "dist"
New-Item -ItemType Directory -Path $outputDirectory -Force | Out-Null
$archiveName = "bandeja-de-lectura-v$($manifest.version).zip"
$archivePath = Join-Path $outputDirectory $archiveName

Compress-Archive `
  -LiteralPath $packageFiles `
  -DestinationPath $archivePath `
  -CompressionLevel Optimal `
  -Force

Write-Output "Paquete creado: $archivePath"
