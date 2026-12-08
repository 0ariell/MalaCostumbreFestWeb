# Pruebas de base en Windows con el PostgreSQL portátil (%LOCALAPPDATA%\mc-tools\pg). Uso: scripts/test-db-local.ps1 -Repo .
# Igual que scripts/test-db.ps1, pero arranca PostgreSQL en una ventana oculta para que no retenga la salida.
param([Parameter(Mandatory)][string]$Repo, [string]$PgBin = "$env:LOCALAPPDATA\mc-tools\pg\pgsql\bin")
$ErrorActionPreference = 'Stop'
$testDir = Join-Path ([IO.Path]::GetTempPath()) ('mc-test-' + [guid]::NewGuid().ToString('N'))
$psql = Join-Path $PgBin 'psql.exe'; $ctl = Join-Path $PgBin 'pg_ctl.exe'
New-Item -ItemType Directory -Path $testDir | Out-Null
& (Join-Path $PgBin 'initdb.exe') -D (Join-Path $testDir 'data') -A trust -U postgres -E UTF8 --locale=C | Out-Null
if ($LASTEXITCODE) { throw 'initdb fallo' }
$p = Start-Process -FilePath $ctl -ArgumentList @('-D', "`"$(Join-Path $testDir 'data')`"", '-o', '"-p 5499 -h 127.0.0.1"', '-l', "`"$(Join-Path $testDir 'log')`"", '-w', 'start') -WindowStyle Hidden -PassThru; $p.WaitForExit()
if ($p.ExitCode) { throw 'No arranco PostgreSQL' }
Push-Location -LiteralPath $Repo  # las pruebas usan rutas relativas al repo (i supabase/...)
$failed = $null; $env:PGOPTIONS = '-c client_min_messages=warning'
try {
  & $psql -h 127.0.0.1 -p 5499 -U postgres -v ON_ERROR_STOP=1 -q -c 'create database mc'
  $files = @((Join-Path $Repo 'supabase/tests/00_supabase_stub.sql'))
  $files += @(Get-ChildItem -LiteralPath (Join-Path $Repo 'supabase/migrations') -Filter '*.sql' | Sort-Object Name | ForEach-Object FullName)
  $files += (Join-Path $Repo 'supabase/tests/10_rls_and_rpc.sql')
  $files += @(Get-ChildItem -LiteralPath (Join-Path $Repo 'supabase/pendientes') -Filter '*.sql' | Sort-Object Name | ForEach-Object FullName)
  $files += @(Get-ChildItem -LiteralPath (Join-Path $Repo 'supabase/tests') -Filter '*.sql' | Where-Object Name -Match '^[2-9]' | Sort-Object Name | ForEach-Object FullName)
  $ErrorActionPreference = 'Continue'
  foreach ($file in $files) {
    $out = & $psql -h 127.0.0.1 -p 5499 -U postgres -v ON_ERROR_STOP=1 -q -d mc -f $file 2>&1
    if ($LASTEXITCODE) { $failed = $file; Write-Output "FALLO $([IO.Path]::GetFileName($file))"; $out | Select-Object -Last 15 | ForEach-Object { "$_" }; break }
  }
  if (-not $failed) { Write-Output "OK: $($files.Count) archivos sin errores" }
} finally {
  Pop-Location
  Start-Process -FilePath $ctl -ArgumentList @('-D', "`"$(Join-Path $testDir 'data')`"", '-m', 'fast', '-w', 'stop') -WindowStyle Hidden -PassThru | ForEach-Object { $_.WaitForExit() }
  $r = [IO.Path]::GetFullPath($testDir)
  if ((Split-Path -Leaf $r) -like 'mc-test-*' -and $r.StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath()), 'OrdinalIgnoreCase')) { Remove-Item -Recurse -Force -LiteralPath $r }
}
if ($failed) { exit 1 }
