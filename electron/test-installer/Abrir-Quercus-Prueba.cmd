@echo off
setlocal
set "ROOT=%~dp0"
set "PGDATA=%LOCALAPPDATA%\Quercus-Prueba\postgres-data"
set "PGPORT=55433"
set "ELECTRON_RUN_AS_NODE="
set "QUERCUS_PROFILE=Prueba"
set "QUERCUS_SERVER_PORT=3211"
"%ROOT%postgres\bin\pg_isready.exe" -h 127.0.0.1 -p %PGPORT% >nul 2>&1
if errorlevel 1 "%ROOT%postgres\bin\pg_ctl.exe" -D "%PGDATA%" -l "%LOCALAPPDATA%\Quercus-Prueba\postgres.log" -o "-p %PGPORT%" start >nul
for /L %%I in (1,1,60) do (
  "%ROOT%postgres\bin\pg_isready.exe" -h 127.0.0.1 -p %PGPORT% >nul 2>&1 && goto :database_ready
  timeout /t 1 >nul
)
exit /b 1
:database_ready
start "" "%ROOT%Quercus.exe"
endlocal
