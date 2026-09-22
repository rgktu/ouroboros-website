$ErrorActionPreference = 'Stop'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$runtime = Join-Path $root '.runtime'
$pgBin = Join-Path $root '.tools\postgres-win\pgsql\bin'
$pgData = Join-Path $runtime 'pgdata'
if (-not $pgData.StartsWith($root + '\')) { throw 'Database path outside workspace' }
New-Item -ItemType Directory -Force -Path $runtime | Out-Null
function New-Secret {
  $bytes = New-Object byte[] 32
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($bytes)
  $rng.Dispose()
  return [System.BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
}
$envFile = Join-Path $root '.env'
if (-not (Test-Path -LiteralPath $envFile)) {
  $dbPassword = New-Secret
  $sessionSecret = New-Secret
  $content = @"
DATABASE_URL=postgresql://ouroboros:$dbPassword@127.0.0.1:55432/ouroboros?schema=public
TEST_DATABASE_URL=postgresql://ouroboros:$dbPassword@127.0.0.1:55432/ouroboros_test?schema=public
SESSION_SECRET=$sessionSecret
CLIENT_URL=http://localhost:5173
PORT=3001
NODE_ENV=development
INITIAL_ADMIN_NAME=
INITIAL_ADMIN_PASSWORD=
UPLOAD_DIR=server/uploads
TRUST_PROXY=0
"@
  [System.IO.File]::WriteAllText($envFile, $content, (New-Object System.Text.UTF8Encoding $false))
}
$config = @{}
Get-Content -LiteralPath $envFile | ForEach-Object { if ($_ -match '^([^#=]+)=(.*)$') { $config[$matches[1]] = $matches[2] } }
$dbUri = [Uri]$config['DATABASE_URL']
$dbPassword = $dbUri.UserInfo.Split(':')[1]
if (-not (Test-Path -LiteralPath (Join-Path $pgData 'PG_VERSION'))) {
  $pwFile = Join-Path $runtime 'init-password.txt'
  [System.IO.File]::WriteAllText($pwFile, $dbPassword)
  try {
    & (Join-Path $pgBin 'initdb.exe') -D $pgData -U ouroboros --auth=scram-sha-256 --encoding=UTF8 --locale=C --pwfile=$pwFile
    if ($LASTEXITCODE -ne 0) { throw 'initdb failed' }
  } finally { Remove-Item -LiteralPath $pwFile -Force }
}
& (Join-Path $pgBin 'pg_ctl.exe') -D $pgData status 2>$null
if ($LASTEXITCODE -ne 0) {
  & (Join-Path $pgBin 'pg_ctl.exe') -D $pgData -l (Join-Path $runtime 'postgres.log') -o '-p 55432 -h 127.0.0.1' -w start
  if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL start failed' }
}
$env:PGPASSWORD = $dbPassword
try {
  foreach ($dbName in @('ouroboros', 'ouroboros_test')) {
    $exists = & (Join-Path $pgBin 'psql.exe') -h 127.0.0.1 -p 55432 -U ouroboros -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='$dbName'"
    if ($exists -ne '1') {
      & (Join-Path $pgBin 'createdb.exe') -h 127.0.0.1 -p 55432 -U ouroboros $dbName
      if ($LASTEXITCODE -ne 0) { throw 'Database creation failed' }
    }
  }
} finally { Remove-Item Env:PGPASSWORD }
Write-Output 'Local PostgreSQL ready on 127.0.0.1:55432. Secrets remain in .env.'
