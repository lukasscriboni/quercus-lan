@echo off
setlocal
set "ROOT=%LOCALAPPDATA%\Programs\Quercus"
set "PGDATA=%LOCALAPPDATA%\Quercus\postgres-data"
if not exist "%~dp0payload-autonomo.zip" (
  echo No se encontro el paquete de Quercus.
  pause
  exit /b 1
)
mkdir "%ROOT%" 2>nul
tar -xf "%~dp0payload-autonomo.zip" -C "%ROOT%"
if errorlevel 1 (
  echo No se pudieron extraer los archivos.
  pause
  exit /b 1
)
if not exist "%PGDATA%\PG_VERSION" (
  mkdir "%LOCALAPPDATA%\Quercus" 2>nul
  "%ROOT%\postgres\bin\initdb.exe" -D "%PGDATA%" -U quercus -A trust
  if errorlevel 1 goto :error
  "%ROOT%\postgres\bin\pg_ctl.exe" -D "%PGDATA%" -l "%LOCALAPPDATA%\Quercus\postgres.log" start
  if errorlevel 1 goto :error
  "%ROOT%\postgres\bin\createdb.exe" -h 127.0.0.1 -U quercus quercus
  if errorlevel 1 goto :error
  for %%F in ("%ROOT%\migrations-v3\*.sql") do "%ROOT%\postgres\bin\psql.exe" -h 127.0.0.1 -U quercus -d quercus -v ON_ERROR_STOP=1 -f "%%F" || goto :error
  set DATABASE_URL=postgresql://quercus@localhost:5432/quercus
  set ELECTRON_RUN_AS_NODE=1
  "%ROOT%\Quercus.exe" "%ROOT%\setup\initialize.js"
  if errorlevel 1 goto :error
)
PowerShell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%\setup\Crear-Acceso-Directo.ps1"
PowerShell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%\setup\Configurar-Inicio-Silencioso.ps1"
call "%ROOT%\Abrir-Quercus.cmd"
echo Quercus se instalo correctamente.
timeout /t 3 >nul
exit /b 0
:error
echo La base de datos no pudo inicializarse. Revisar la ventana anterior.
pause
exit /b 1
