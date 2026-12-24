@echo off
setlocal
set "ROOT=%~dp0"
set "PGDATA=%LOCALAPPDATA%\Quercus\postgres-data"
set "PGPORT=55432"
set "ELECTRON_RUN_AS_NODE="
"%ROOT%postgres\bin\pg_isready.exe" -h 127.0.0.1 -p %PGPORT% >nul 2>&1
if errorlevel 1 "%ROOT%postgres\bin\pg_ctl.exe" -D "%PGDATA%" -l "%LOCALAPPDATA%\Quercus\postgres.log" -o "-p %PGPORT%" start >nul
for /L %%I in (1,1,60) do (
  "%ROOT%postgres\bin\pg_isready.exe" -h 127.0.0.1 -p %PGPORT% >nul 2>&1 && goto :database_ready
  timeout /t 1 >nul
)
exit /b 1
:database_ready
if exist "%ROOT%update.cjs" (
  set "ELECTRON_RUN_AS_NODE=1"
  "%ROOT%Quercus.exe" "%ROOT%update.cjs"
  if not errorlevel 1 exit /b 0
  set "ELECTRON_RUN_AS_NODE="
)
start "" "%ROOT%Quercus.exe"
endlocal
