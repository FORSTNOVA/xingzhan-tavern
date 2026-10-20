$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$assets = Join-Path $repo 'app/src/main/assets/tavern.zip'
$slim = Join-Path $repo 'artifacts/tavern-slim.zip'
$debug = Join-Path $repo 'app/build/outputs/apk/debug/app-debug.apk'
$metadata = Join-Path $repo 'app/build/outputs/apk/debug/output-metadata.json'
$output = Join-Path $repo 'artifacts/xingzhan-tavern-v0.2-probe-nosynthesis-slim-local.1.apk'
$assetsBackup = Join-Path $repo 'artifacts/.tavern-before-slim.zip'
$debugBackup = Join-Path $repo 'artifacts/.app-debug-before-slim.apk'
$metadataBackup = Join-Path $repo 'artifacts/.output-metadata-before-slim.json'

if (!(Test-Path -LiteralPath $slim)) { throw "Missing slim archive: $slim" }
if ((Test-Path -LiteralPath $assetsBackup) -or (Test-Path -LiteralPath $debugBackup) -or (Test-Path -LiteralPath $metadataBackup)) {
    throw 'A previous slim-build backup exists; inspect it before building again.'
}

Copy-Item -LiteralPath $assets -Destination $assetsBackup
$hadDebug = Test-Path -LiteralPath $debug
if ($hadDebug) { Copy-Item -LiteralPath $debug -Destination $debugBackup }
$hadMetadata = Test-Path -LiteralPath $metadata
if ($hadMetadata) { Copy-Item -LiteralPath $metadata -Destination $metadataBackup }
try {
    Copy-Item -LiteralPath $slim -Destination $assets -Force
    Push-Location $repo
    try {
        & .\gradlew.bat :app:assembleDebug --offline -x :app:packTavern '-PslimVersionName=0.2-probe-nosynthesis-slim-local.1'
        if ($LASTEXITCODE -ne 0) { throw "Gradle failed with exit code $LASTEXITCODE" }
    } finally { Pop-Location }
    Copy-Item -LiteralPath $debug -Destination $output -Force
    Write-Host "Saved slim APK: $output"
} finally {
    Copy-Item -LiteralPath $assetsBackup -Destination $assets -Force
    Remove-Item -LiteralPath $assetsBackup
    if ($hadDebug) {
        Copy-Item -LiteralPath $debugBackup -Destination $debug -Force
        Remove-Item -LiteralPath $debugBackup
    } elseif (Test-Path -LiteralPath $debug) { Remove-Item -LiteralPath $debug }
    if ($hadMetadata) {
        Copy-Item -LiteralPath $metadataBackup -Destination $metadata -Force
        Remove-Item -LiteralPath $metadataBackup
    } elseif (Test-Path -LiteralPath $metadata) { Remove-Item -LiteralPath $metadata }
}
