param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("Servidor", "Cliente")]
    [string]$Modo,

    [string]$ServidorIp,
    [string]$RedPermitida = "192.168.1.0/24",
    [string]$RutaInstalacion = "$env:LOCALAPPDATA\Programs\Quercus"
)

$ErrorActionPreference = "Stop"

function Assert-Administrador {
    $usuario = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($usuario)
    if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
        throw "Abrí PowerShell como administrador y volvé a ejecutar el script."
    }
}

function Crear-Respaldo([string]$Ruta) {
    $marca = Get-Date -Format "yyyyMMdd-HHmmss"
    $destino = "$Ruta.quercus-backup-$marca"
    Copy-Item -LiteralPath $Ruta -Destination $destino
    Write-Host "Respaldo creado: $destino"
}

if ($Modo -eq "Servidor") {
    Assert-Administrador

    $carpetaPostgres = Get-ChildItem "$env:ProgramFiles\PostgreSQL" -Directory -ErrorAction SilentlyContinue |
        Sort-Object Name -Descending |
        Select-Object -First 1

    if (-not $carpetaPostgres) {
        throw "No encontré PostgreSQL en esta PC. Instalalo primero en la computadora que tendrá la base de datos."
    }

    $carpetaDatos = Join-Path $carpetaPostgres.FullName "data"
    $postgresqlConf = Join-Path $carpetaDatos "postgresql.conf"
    $pgHbaConf = Join-Path $carpetaDatos "pg_hba.conf"

    if (-not (Test-Path $postgresqlConf) -or -not (Test-Path $pgHbaConf)) {
        throw "No encontré los archivos de configuración de PostgreSQL en $carpetaDatos."
    }

    Crear-Respaldo $postgresqlConf
    Crear-Respaldo $pgHbaConf

    $postgresqlTexto = Get-Content -LiteralPath $postgresqlConf -Raw
    if ($postgresqlTexto -match '(?m)^\s*#?\s*listen_addresses\s*=') {
        $postgresqlTexto = [regex]::Replace($postgresqlTexto, '(?m)^\s*#?\s*listen_addresses\s*=.*$', "listen_addresses = '*'")
    } else {
        $postgresqlTexto += "`r`nlisten_addresses = '*'`r`n"
    }
    Set-Content -LiteralPath $postgresqlConf -Value $postgresqlTexto -Encoding UTF8

    $reglaHba = "host    quercus    all    $RedPermitida    scram-sha-256"
    $hbaTexto = Get-Content -LiteralPath $pgHbaConf -Raw
    if ($hbaTexto -notmatch [regex]::Escape("host    quercus    all    $RedPermitida")) {
        Add-Content -LiteralPath $pgHbaConf -Value "`r`n# Acceso LAN para Quercus`r`n$reglaHba"
    }

    $nombreRegla = "Quercus PostgreSQL LAN"
    if (-not (Get-NetFirewallRule -DisplayName $nombreRegla -ErrorAction SilentlyContinue)) {
        New-NetFirewallRule -DisplayName $nombreRegla -Direction Inbound -Action Allow -Protocol TCP -LocalPort 5432 | Out-Null
    }

    $servicios = Get-Service | Where-Object { $_.Name -like "postgresql*" }
    if (-not $servicios) {
        throw "No encontré el servicio de PostgreSQL para reiniciarlo."
    }
    $servicios | Restart-Service -Force

    $ip = Get-NetIPAddress -AddressFamily IPv4 |
        Where-Object { $_.IPAddress -notlike "127.*" -and $_.PrefixOrigin -ne "WellKnown" } |
        Select-Object -First 1 -ExpandProperty IPAddress

    Write-Host "Listo. Usá esta IP en las PC cliente: $ip"
    Write-Host "Después, en cada cliente: .\Configurar-Quercus-Red.ps1 -Modo Cliente -ServidorIp $ip"
}

if ($Modo -eq "Cliente") {
    if (-not $ServidorIp) {
        throw "Indicá la IP de la PC que tiene PostgreSQL. Ejemplo: -ServidorIp 192.168.1.50"
    }

    $archivoEnv = Join-Path $RutaInstalacion "resources\app\.env"
    if (-not (Test-Path $archivoEnv)) {
        throw "No encontré Quercus en $RutaInstalacion. Instalá Quercus primero."
    }

    Crear-Respaldo $archivoEnv
    $texto = Get-Content -LiteralPath $archivoEnv -Raw
    $coincidencia = [regex]::Match($texto, '(?m)^DATABASE_URL=(?<valor>.+)$')
    if (-not $coincidencia.Success) {
        throw "No encontré DATABASE_URL en el archivo .env."
    }

    $valorOriginal = $coincidencia.Groups['valor'].Value.Trim()
    $comilla = if ($valorOriginal.StartsWith('"')) { '"' } else { '' }
    $url = $valorOriginal.Trim('"', "'")
    $urlNueva = [regex]::Replace($url, '@[^:/;]+[:;](\d+)', {
        param($m)
        "@${ServidorIp}:$($m.Groups[1].Value)"
    })

    if ($urlNueva -eq $url) {
        throw "No pude reconocer el servidor en DATABASE_URL. No se modificó el archivo."
    }

    $nuevaLinea = "DATABASE_URL=$comilla$urlNueva$comilla"
    $textoNuevo = [regex]::Replace($texto, '(?m)^DATABASE_URL=.+$', $nuevaLinea)
    Set-Content -LiteralPath $archivoEnv -Value $textoNuevo -Encoding UTF8

    Write-Host "Listo. Quercus ahora usará PostgreSQL en $ServidorIp. Cerrá y abrí Quercus."
    Test-NetConnection -ComputerName $ServidorIp -Port 5432 | Select-Object ComputerName, RemotePort, TcpTestSucceeded
}
