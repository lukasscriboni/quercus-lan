$ErrorActionPreference = "Stop"
$root = [System.IO.Path]::GetFullPath("$env:LOCALAPPDATA\Programs\Quercus-Prueba")
$dataRoot = [System.IO.Path]::GetFullPath("$env:LOCALAPPDATA\Quercus-Prueba")
$expectedRoot = [System.IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA "Programs\Quercus-Prueba"))
$expectedData = [System.IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA "Quercus-Prueba"))
if ($root -ne $expectedRoot -or $dataRoot -ne $expectedData) { throw "Las rutas de prueba no son válidas." }

$pgCtl = Join-Path $root "postgres\bin\pg_ctl.exe"
$pgData = Join-Path $dataRoot "postgres-data"
if ((Test-Path -LiteralPath $pgCtl) -and (Test-Path -LiteralPath (Join-Path $pgData "PG_VERSION"))) {
    & $pgCtl -D $pgData -m fast stop 2>$null
}
Get-Process Quercus -ErrorAction SilentlyContinue | Where-Object { try { $_.Path.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) } catch { $false } } | Stop-Process -Force
Remove-Item -LiteralPath (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Quercus Prueba.lnk') -Force -ErrorAction SilentlyContinue
if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
if (Test-Path -LiteralPath $dataRoot) { Remove-Item -LiteralPath $dataRoot -Recurse -Force }
Write-Host "Quercus Prueba fue eliminado. La instalación principal no se modificó."
