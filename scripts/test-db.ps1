param([string]$PgBin = $env:PGBIN)
$ErrorActionPreference = 'Stop'
if (-not $PgBin) { throw 'Indicá -PgBin con la carpeta bin de PostgreSQL 15+.' }
$repo = Split-Path -Parent $PSScriptRoot
$testDir = Join-Path ([IO.Path]::GetTempPath()) ('mc-test-' + [guid]::NewGuid().ToString('N'))
$psql = Join-Path $PgBin 'psql.exe'
$ctl = Join-Path $PgBin 'pg_ctl.exe'
New-Item -ItemType Directory -Path $testDir | Out-Null
& (Join-Path $PgBin 'initdb.exe') -D (Join-Path $testDir 'data') -A trust -U postgres -E UTF8 --locale=C
if ($LASTEXITCODE) { throw 'No se pudo inicializar PostgreSQL de prueba.' }
try {
  & $ctl -D (Join-Path $testDir 'data') -o '-p 5499 -h 127.0.0.1' -l (Join-Path $testDir 'log') -w start
  if ($LASTEXITCODE) { throw 'No se pudo iniciar PostgreSQL de prueba en el puerto 5499.' }
  & $psql -h 127.0.0.1 -p 5499 -U postgres -v ON_ERROR_STOP=1 -q -c 'create database mc'
  $files = @((Join-Path $repo 'supabase/tests/00_supabase_stub.sql'))
  $files += @(Get-ChildItem -LiteralPath (Join-Path $repo 'supabase/migrations') -Filter '*.sql' | Sort-Object Name | ForEach-Object FullName)
  $files += (Join-Path $repo 'supabase/tests/10_rls_and_rpc.sql')
  $files += @(Get-ChildItem -LiteralPath (Join-Path $repo 'supabase/pendientes') -Filter '*.sql' | Sort-Object Name | ForEach-Object FullName)
  $files += @(Get-ChildItem -LiteralPath (Join-Path $repo 'supabase/tests') -Filter '*.sql' | Where-Object Name -Match '^[2-9]' | Sort-Object Name | ForEach-Object FullName)
  foreach ($file in $files) {
    Write-Output ([IO.Path]::GetFileName($file))
    & $psql -h 127.0.0.1 -p 5499 -U postgres -v ON_ERROR_STOP=1 -q -d mc -f $file
    if ($LASTEXITCODE) { throw "Falló $file" }
  }
} finally {
  & $ctl -D (Join-Path $testDir 'data') -m fast -w stop
  # Validar el destino descartable antes de borrar en forma recursiva.
  $resolved = [IO.Path]::GetFullPath($testDir)
  $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
  if ($resolved.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase) -and (Split-Path -Leaf $resolved) -like 'mc-test-*') {
    Remove-Item -LiteralPath $resolved -Recurse -Force
  }
}
