@echo off
setlocal
set "ROOT=%LOCALAPPDATA%\Programs\Quercus"
cd /d "%ROOT%" || goto :error
for %%F in (Quercus.exe Abrir-Quercus.cmd Abrir-Quercus.vbs resources\app\.env postgres\bin\psql.exe postgres\bin\pg_dump.exe postgres\bin\pg_restore.exe) do if not exist "%%F" goto :error
findstr /C:":55432/quercus" "resources\app\.env" >nul || goto :error
findstr /I /C:"Abrir-Quercus.cmd" "Abrir-Quercus.vbs" >nul || goto :error
tasklist /FI "IMAGENAME eq Quercus.exe" | findstr /I "Quercus.exe" >nul && goto :error
if not exist "Abrir-Quercus.original.cmd" copy /Y "Abrir-Quercus.cmd" "Abrir-Quercus.original.cmd" >nul || goto :error
copy /Y "%~dp0update.cjs" "update.cjs" >nul || goto :error
copy /Y "%~dp0Abrir-Quercus.cmd" "Abrir-Quercus.cmd" >nul || goto :error
echo Actualizaciones activadas. Abri Quercus normalmente.
pause
exit /b 0
:error
echo Cerra Quercus y verifica que tengas el Servidor Principal 1.1.0 con PostgreSQL en el puerto 55432.
pause
exit /b 1
