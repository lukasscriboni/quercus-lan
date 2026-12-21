@echo off
setlocal
set "ROOT=%~dp0"
set "PGDATA=%LOCALAPPDATA%\Quercus\postgres-data"
"%ROOT%postgres\bin\pg_isready.exe" -h 127.0.0.1 -p 5432 >nul 2>&1
if errorlevel 1 "%ROOT%postgres\bin\pg_ctl.exe" -D "%PGDATA%" -l "%LOCALAPPDATA%\Quercus\postgres.log" start >nul
timeout /t 3 >nul
start "" "%ROOT%Quercus.exe"
endlocal
