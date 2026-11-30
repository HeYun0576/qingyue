$ErrorActionPreference = 'Stop'
$root = Join-Path $env:RUNNER_TEMP 'qy-upgrade-regression'
New-Item -ItemType Directory -Force $root | Out-Null
$new = (Get-ChildItem 'src-tauri/target/release/bundle/nsis' -Filter '*0.3.0-alpha.3*x64-setup.exe' | Select-Object -First 1).FullName
if (-not $new) { throw 'New installer missing' }
$uninst = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall'
$classes = 'HKCU:\Software\Classes'
$profile = Join-Path $env:APPDATA 'QingYueLite-Tauri-Data'
New-Item -ItemType Directory -Force $profile | Out-Null
$sentinel = Join-Path $profile 'upgrade-test-preserve.txt'
Set-Content $sentinel 'preserve user data'
function Invoke-Setup([string]$file,[string]$arguments) {
  $proc = Start-Process -FilePath $file -ArgumentList $arguments -PassThru -Wait
  if ($proc.ExitCode -ne 0) { throw "Installer operation failed ($($proc.ExitCode)): $file $arguments" }
}
function Assert-Exists([string]$file) {
  if (-not (Test-Path -LiteralPath $file)) { throw "Missing: $file" }
}
function Assert-Absent([string]$file) {
  if (Test-Path -LiteralPath $file) { throw "Unexpected residual: $file" }
}
$cases = @(
  @{ Run='46366903220'; Version='0.3.0-alpha.1'; Product='QingYue Lite Tauri'; Binary='qingyue-lite-tauri.exe' },
  @{ Run='46373144829'; Version='0.3.0-alpha.2'; Product='QingYue Lite'; Binary='QingYue-Lite.exe' }
)
foreach ($case in $cases) {
  $download = Join-Path $root $case.Version
  gh run download $case.Run --pattern "QingYue-Lite*$($case.Version)*Windows-x64" --dir $download
  if ($LASTEXITCODE -ne 0) { throw "Old installer artifact unavailable: $($case.Version)" }
  $old = Get-ChildItem $download -Recurse -Filter '*setup*.exe' | Select-Object -First 1
  if (-not $old) { throw "Old installer missing: $($case.Version)" }
  $dir = Join-Path $root ("custom path " + $case.Version)
  Invoke-Setup $old.FullName "/S /D=$dir"
  Assert-Exists (Join-Path $dir $case.Binary)
  Assert-Exists (Join-Path $dir 'uninstall.exe')
  # Seed an actual obsolete Open With entry, plus an unrelated valid one.
  $dead = Join-Path $root 'deleted old\QingYueLiteTauri.exe'
  $staleKey = "$classes\Applications\QingYueLiteTauri.exe"
  New-Item -Path "$staleKey\shell\open\command" -Force | Out-Null
  Set-Item -Path "$staleKey\shell\open\command" -Value ('"' + $dead + '" "%1"')
  $live = Join-Path $root 'Notion.exe'
  Set-Content $live 'unrelated sentinel'
  $otherKey = "$classes\Applications\QY-Unrelated-Test.exe"
  New-Item -Path "$otherKey\shell\open\command" -Force | Out-Null
  Set-Item -Path "$otherKey\shell\open\command" -Value ('"' + $live + '" "%1"')
  Set-Content (Join-Path $dir 'preserve-document.md') '# Preserve document'
  # No /D on upgrade: the installer must find and reuse the original path.
  Invoke-Setup $new '/S'
  Assert-Exists (Join-Path $dir 'QingYue-Lite.exe')
  Assert-Exists (Join-Path $dir 'preserve-document.md')
  Assert-Exists $sentinel
  $record = Get-ItemProperty -LiteralPath "$uninst\QingYue Lite"
  if ($record.InstallLocation.Trim('"') -ne $dir) { throw 'Upgrade did not retain original install directory' }
  if ($record.DisplayVersion -ne '0.3.0-alpha.3') { throw 'Wrong installed version' }
  if ($case.Product -ne 'QingYue Lite') {
    Assert-Absent "$uninst\$($case.Product)"
    Assert-Absent (Join-Path $dir $case.Binary)
  }
  Assert-Absent $staleKey
  Assert-Exists $otherKey
  $command = (Get-Item -LiteralPath "$classes\QingYueLiteTauri.TextFile\shell\open\command").GetValue('')
  if ($command -ne ('"' + (Join-Path $dir 'QingYue-Lite.exe') + '" "%1"')) { throw 'File association not registered to upgraded executable' }
  Invoke-Setup (Join-Path $dir 'uninstall.exe') '/S'
  Assert-Absent (Join-Path $dir 'QingYue-Lite.exe')
  Assert-Absent (Join-Path $dir 'uninstall.exe')
  Assert-Absent "$uninst\QingYue Lite"
  Assert-Absent "$classes\QingYueLiteTauri.TextFile"
  Assert-Absent "$classes\Applications\QingYue-Lite.exe"
  Assert-Exists (Join-Path $dir 'preserve-document.md')
  Assert-Exists $sentinel
  Assert-Exists $otherKey
  Remove-Item -LiteralPath $otherKey -Recurse -Force
  Write-Host "Verified actual $($case.Version) -> alpha.3: original path, old app removal, stale association cleanup, data preserved, clean uninstall"
}
