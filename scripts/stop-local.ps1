$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
foreach ($service in @(
  @{ Name = 'server'; Script = 'server\dist\server\src\index.js' },
  @{ Name = 'client'; Script = 'node_modules\vite\bin\vite.js' }
)) {
  $pidFile = Join-Path $root ('.runtime\' + $service.Name + '.pid')
  if (-not (Test-Path -LiteralPath $pidFile)) { continue }
  $savedPid = [int](Get-Content -LiteralPath $pidFile)
  $process = Get-CimInstance Win32_Process -Filter "ProcessId=$savedPid" -ErrorAction SilentlyContinue
  if ($process) {
    $expectedScript = Join-Path $root $service.Script
    if ($process.Name -ne 'node.exe' -or -not $process.CommandLine.Contains($expectedScript)) { throw 'Process identity does not match this project. Nothing stopped.' }
    Stop-Process -Id $savedPid
  }
  Remove-Item -LiteralPath $pidFile
}
Write-Output 'Ouroboros application processes stopped. PostgreSQL remains available.'
