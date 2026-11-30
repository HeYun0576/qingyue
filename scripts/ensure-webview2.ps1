$ErrorActionPreference = 'Stop'
$client = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
$keys = @("HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\$client", "HKCU:\Software\Microsoft\EdgeUpdate\Clients\$client")
function Get-RuntimeVersion {
  foreach ($key in $keys) {
    $pv = (Get-ItemProperty -LiteralPath $key -Name pv -ErrorAction SilentlyContinue).pv
    if ($pv) { try { [version]$pv } catch {} }
  }
}
$minimum = [version]'140.0.0.0'
$installed = Get-RuntimeVersion | Sort-Object -Descending | Select-Object -First 1
Write-Host "Detected WebView2 Runtime: $installed"
if (-not $installed -or $installed -lt $minimum) {
  $installer = Join-Path $env:RUNNER_TEMP 'MicrosoftEdgeWebview2Setup.exe'
  Invoke-WebRequest 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $installer
  $signature = Get-AuthenticodeSignature -LiteralPath $installer
  if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Microsoft Corporation') {
    throw 'WebView2 bootstrapper signature is invalid'
  }
  $process = Start-Process -FilePath $installer -ArgumentList '/silent','/install' -Wait -PassThru
  Write-Host "WebView2 installer exit code: $($process.ExitCode)"
  for ($i=0; $i -lt 30; $i++) {
    $installed = Get-RuntimeVersion | Sort-Object -Descending | Select-Object -First 1
    if ($installed -and $installed -ge $minimum) { break }
    Start-Sleep -Seconds 2
  }
}
if (-not $installed -or $installed -lt $minimum) { throw "WebView2 Runtime $minimum or newer is required, found $installed" }
Write-Host "WebView2 Runtime ready: $installed"
