@echo off
setlocal EnableExtensions
title Instalador Quercus Prueba
set "ROOT=%LOCALAPPDATA%\Programs\Quercus-Prueba"
set "DATA_ROOT=%LOCALAPPDATA%\Quercus-Prueba"
set "PGDATA=%DATA_ROOT%\postgres-data"
set "PGPORT=55433"
set "PAYLOAD=%~dp0payload-test.zip"

echo.
echo Instalando Quercus Prueba en forma paralela...
echo.

if not exist "%PAYLOAD%" (
  echo ERROR: no se encontro el paquete interno de prueba.
  pause
  exit /b 1
)

if not exist "%ROOT%" mkdir "%ROOT%"
if not exist "%DATA_ROOT%" mkdir "%DATA_ROOT%"
tar -xf "%PAYLOAD%" -C "%ROOT%"
if errorlevel 1 goto :error_extract

PowerShell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%\setup\Configurar-Entorno.ps1" -RutaInstalacion "%ROOT%" -PuertoBase %PGPORT% -PuertoAplicacion 3211
if errorlevel 1 goto :error_environment

if not exist "%PGDATA%\PG_VERSION" (
  echo Creando la base de datos de prueba...
  "%ROOT%\postgres\bin\initdb.exe" -D "%PGDATA%" -U quercus -A trust --encoding=UTF8
  if errorlevel 1 goto :error_database
  "%ROOT%\postgres\bin\pg_ctl.exe" -D "%PGDATA%" -l "%DATA_ROOT%\postgres.log" -o "-p %PGPORT%" start
  if errorlevel 1 goto :error_database
  "%ROOT%\postgres\bin\createdb.exe" -h 127.0.0.1 -p %PGPORT% -U quercus quercus
  if errorlevel 1 goto :error_database
  for %%F in ("%ROOT%\migrations\*.sql") do "%ROOT%\postgres\bin\psql.exe" -h 127.0.0.1 -p %PGPORT% -U quercus -d quercus -v ON_ERROR_STOP=1 -f "%%F" || goto :error_database
  set "DATABASE_URL=postgresql://quercus@127.0.0.1:%PGPORT%/quercus"
  set "ELECTRON_RUN_AS_NODE=1"
  PowerShell -NoProfile -ExecutionPolicy Bypass -Command "$process = Start-Process -FilePath '%ROOT%\Quercus.exe' -ArgumentList '""%ROOT%\setup\initialize.js""' -Wait -PassThru -NoNewWindow; exit $process.ExitCode"
  if errorlevel 1 goto :error_database
  set "ELECTRON_RUN_AS_NODE="
) else (
  "%ROOT%\postgres\bin\pg_isready.exe" -h 127.0.0.1 -p %PGPORT% >nul 2>&1
  if errorlevel 1 "%ROOT%\postgres\bin\pg_ctl.exe" -D "%PGDATA%" -l "%DATA_ROOT%\postgres.log" -o "-p %PGPORT%" start
)

PowerShell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%\setup\Configurar-Acceso-Prueba.ps1"
if errorlevel 1 goto :error_shortcut

call "%ROOT%\Abrir-Quercus-Prueba.cmd"
echo.
echo Quercus Prueba se instalo sin modificar la version principal.
echo Usuario: admin
echo Clave: admin123
timeout /t 6 >nul
exit /b 0

:error_extract
echo ERROR: no se pudieron extraer los archivos de prueba.
goto :error
:error_environment
echo ERROR: no se pudo crear la configuracion aislada.
goto :error
:error_database
echo ERROR: no se pudo inicializar la base de prueba.
goto :error
:error_shortcut
echo ERROR: no se pudo crear el acceso directo de prueba.
:error
pause
exit /b 1
