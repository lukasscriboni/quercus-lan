param(
    [Parameter(Mandatory = $true)]
    [string]$RutaInstalacion,
    [int]$PuertoBase = 55432,
    [int]$PuertoAplicacion = 3210
)

$ErrorActionPreference = "Stop"
$bytes = New-Object byte[] 48
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$rng.Dispose()
$secret = [Convert]::ToBase64String($bytes)
$envPath = Join-Path $RutaInstalacion "resources\app\.env"

@(
    "DATABASE_URL=`"postgresql://quercus@127.0.0.1:$PuertoBase/quercus`""
    "SESSION_SECRET=`"$secret`""
    'APP_NAME="Quercus"'
    "PORT=$PuertoAplicacion"
    'SESSION_HOURS=12'
) | Set-Content -LiteralPath $envPath -Encoding UTF8

Write-Host "Configuración privada creada."
