$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$node = Join-Path $root '.tools\node-v22.23.2-win-x64\node.exe'
if (-not (Test-Path -LiteralPath $node)) { $node = (Get-Command node -ErrorAction Stop).Source }
$runtime = Join-Path $root '.runtime'
New-Item -ItemType Directory -Force -Path $runtime | Out-Null
if (-not (Test-Path -LiteralPath (Join-Path $root 'server\dist\server\src\index.js'))) { throw 'Run npm run build first.' }
if (-not (Test-Path -LiteralPath (Join-Path $root '.env'))) { throw 'Configure .env first.' }
& (Join-Path $PSScriptRoot 'setup-local.ps1')
foreach ($service in @(
  @{ Name = 'server'; Script = 'server\dist\server\src\index.js'; Directory = $root; Arguments = ''; Port = 3001 },
  @{ Name = 'client'; Script = 'node_modules\vite\bin\vite.js'; Directory = (Join-Path $root 'client'); Arguments = '--host 127.0.0.1 --port 5173 --strictPort'; Port = 5173 }
)) {
  $pidFile = Join-Path $runtime ($service.Name + '.pid')
  if (Test-Path -LiteralPath $pidFile) {
    $savedPid = [int](Get-Content -LiteralPath $pidFile)
    $existing = Get-CimInstance Win32_Process -Filter "ProcessId=$savedPid" -ErrorAction SilentlyContinue
    if ($existing -and $existing.ExecutablePath -eq $node -and $existing.CommandLine.Contains((Join-Path $root $service.Script))) {
      Write-Output ($service.Name + ' already running.')
      continue
    }
  }
  $listener = Get-NetTCPConnection -LocalPort $service.Port -State Listen -ErrorAction SilentlyContinue
  if ($listener) { throw ('Port ' + $service.Port + ' is already in use by another process.') }
  $arguments = '"' + (Join-Path $root $service.Script) + '" ' + $service.Arguments
  $process = Start-Process -FilePath $node -ArgumentList $arguments -WorkingDirectory $service.Directory -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtime ($service.Name + '.out.log')) -RedirectStandardError (Join-Path $runtime ($service.Name + '.err.log'))
  [System.IO.File]::WriteAllText($pidFile, [string]$process.Id)
}
Write-Output 'Ouroboros: http://localhost:5173'
