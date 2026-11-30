$ErrorActionPreference = 'Stop'
if ($env:CI -ne 'true') { throw 'Only run on an isolated CI Windows runner' }
$root = Join-Path $env:RUNNER_TEMP 'qy-studio-upgrade'
New-Item -ItemType Directory -Force $root | Out-Null
$install = Join-Path $root 'custom Studio install'
$oldDir = Join-Path $root 'old'
New-Item -ItemType Directory -Force $oldDir | Out-Null
gh run download 46422681401 --name QingYue-Studio-0.8.0-alpha.1-Windows-x64 --dir $oldDir
if ($LASTEXITCODE -ne 0) { throw '0.8 verified installer artifact unavailable' }
$old = (Get-ChildItem -LiteralPath $oldDir -Recurse -Filter '*Setup*x64.exe' | Select-Object -First 1).FullName
$new = (Get-ChildItem 'release/studio' -Filter '*0.9.0-alpha.1*Setup*x64.exe' | Select-Object -First 1).FullName
if (-not $old -or -not $new) { throw 'Studio installer missing' }
$uninstallRoot = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'
$profile = Join-Path $env:APPDATA 'QingYueStudio-Data'
$lite = Join-Path $env:APPDATA 'QingYueLite-Tauri-Data'
New-Item -ItemType Directory -Force $profile,$lite | Out-Null
$studioSentinel = Join-Path $profile 'studio-upgrade-test.txt'
$liteSentinel = Join-Path $lite 'studio-upgrade-test.txt'
$document = Join-Path $root 'user-document.md'
Set-Content -LiteralPath $studioSentinel 'Studio settings must survive'
Set-Content -LiteralPath $liteSentinel 'Lite data must survive'
Set-Content -LiteralPath $document '# User document outside program directory'
function Invoke-Setup([string]$file,[string]$arguments) {
  $proc = Start-Process -FilePath $file -ArgumentList $arguments -Wait -PassThru
  if ($proc.ExitCode -ne 0) { throw "Installer failed ($($proc.ExitCode)): $file" }
}
function Find-Record {
  @(Get-ChildItem -LiteralPath $uninstallRoot -ErrorAction SilentlyContinue | ForEach-Object { Get-ItemProperty -LiteralPath $_.PSPath } | Where-Object { $_.InstallLocation -and $_.InstallLocation.Trim('"').TrimEnd('\') -eq $install.TrimEnd('\') })
}
function Assert-Sentinels {
  foreach ($file in @($studioSentinel,$liteSentinel,$document)) { if (-not (Test-Path -LiteralPath $file)) { throw "User data removed: $file" } }
}
if (@(Find-Record).Count -ne 0) { throw 'Unexpected preexisting install' }
try {
  Invoke-Setup $old "/S /D=$install"
  $exe=Join-Path $install 'QingYueStudio.exe'
  if (-not (Test-Path -LiteralPath $exe)) { throw '0.8 custom directory installation failed' }
  $record=@(Find-Record)
  if ($record.Count -ne 1 -or $record[0].DisplayVersion -notlike '0.8.0*') { throw '0.8 install record missing' }
  Invoke-Setup $new '/S'
  if (-not (Test-Path -LiteralPath $exe)) { throw 'Upgrade did not preserve installation directory' }
  $record=@(Find-Record)
  if ($record.Count -ne 1 -or $record[0].DisplayVersion -notlike '0.9.0*') { throw 'Upgrade record/version incorrect' }
  Assert-Sentinels
  node scripts/studio-package-smoke.cjs "$exe"
  if ($LASTEXITCODE -ne 0) { throw 'Installed Studio runtime verification failed' }
  $uninstaller=(Get-ChildItem -LiteralPath $install -Filter 'Uninstall*.exe' | Select-Object -First 1).FullName
  if (-not $uninstaller) { throw 'Uninstaller missing' }
  Invoke-Setup $uninstaller '/S'
  for ($i=0;$i -lt 60 -and ((Test-Path -LiteralPath $exe) -or @(Find-Record).Count -ne 0);$i++) { Start-Sleep -Milliseconds 250 }
  if ((Test-Path -LiteralPath $exe) -or @(Find-Record).Count -ne 0) { throw 'Uninstall left executable or registry entry' }
  Assert-Sentinels
  Write-Host 'Studio 0.8 -> 0.9 actual custom-path upgrade and uninstall passed; user and Lite data preserved'
} finally {
  $remaining=Get-ChildItem -LiteralPath $install -Filter 'Uninstall*.exe' -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($remaining) { try { Invoke-Setup $remaining.FullName '/S' } catch { Write-Warning $_ } }
}
