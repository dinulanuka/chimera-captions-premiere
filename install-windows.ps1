param([switch]$EnableDebug)
$ErrorActionPreference = 'Stop'
$pluginSource = $PSScriptRoot
$pluginParent = Join-Path $env:APPDATA 'Adobe\CEP\extensions'
$pluginTarget = Join-Path $pluginParent 'com.chimera.sinhalacaptions'
if (!(Test-Path (Join-Path $pluginSource 'CSXS\manifest.xml'))) { throw 'The extension package is incomplete.' }
if ($pluginSource -eq $pluginTarget) { throw 'This folder is already installed.' }
New-Item -ItemType Directory -Force -Path $pluginParent | Out-Null
$pluginStage = Join-Path $env:TEMP ('chimera-captions-' + [guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $pluginStage | Out-Null
foreach ($pluginEntry in @('CSXS','host','src','ui','index.html','bootstrap.html','LICENSE','UPDATES.md','README.md','INSTALL.md','QUICK_START.md','BETA_TESTING.md','VERIFICATION.md','SECURITY.md','templates','package.json')) {
  Copy-Item -LiteralPath (Join-Path $pluginSource $pluginEntry) -Destination $pluginStage -Recurse
}
if (Test-Path $pluginTarget) {
  $pluginBackupParent = Join-Path $env:LOCALAPPDATA 'ChimeraCaptions\extension-backups'
  New-Item -ItemType Directory -Force -Path $pluginBackupParent | Out-Null
  $pluginBackup = Join-Path $pluginBackupParent ('com.chimera.sinhalacaptions.' + [guid]::NewGuid().ToString())
  Move-Item -LiteralPath $pluginTarget -Destination $pluginBackup
  Write-Host "Previous installation backed up to $pluginBackup"
}
Move-Item -LiteralPath $pluginStage -Destination $pluginTarget
if ($EnableDebug) {
  foreach ($pluginVersion in @(11,12)) {
    $pluginRegistry = "HKCU:\Software\Adobe\CSXS.$pluginVersion"
    New-Item -Path $pluginRegistry -Force | Out-Null
    New-ItemProperty -Path $pluginRegistry -Name 'PlayerDebugMode' -Value '1' -PropertyType String -Force | Out-Null
  }
  Write-Host 'Enabled unsigned CEP extensions for this user.'
}
Write-Host "Installed: $pluginTarget"
Write-Host 'Restart Premiere, then open Window > Extensions > Chimera Captions.'
