$ErrorActionPreference = "Stop"
$root = "$env:LOCALAPPDATA\Programs\Quercus"
$data = "$env:LOCALAPPDATA\Quercus\postgres-data"
$startup = [Environment]::GetFolderPath('Startup')
$postgres = Join-Path $root 'postgres\bin\pg_ctl.exe'
$pgIsReady = Join-Path $root 'postgres\bin\pg_isready.exe'
$log = "$env:LOCALAPPDATA\Quercus\postgres.log"

$startDatabase = @"
Set sh = CreateObject("WScript.Shell")
sh.Run """$postgres"" -D ""$data"" -l ""$log"" -o ""-p 55432"" start", 0, True
"@
Set-Content -LiteralPath (Join-Path $startup 'Quercus-PostgreSQL.vbs') -Value $startDatabase -Encoding ASCII

$launchApp = @"
Set sh = CreateObject("WScript.Shell")
sh.Run """$(Join-Path $root 'Abrir-Quercus.cmd')""", 0, False
"@
$launcher = Join-Path $root 'Abrir-Quercus.vbs'
Set-Content -LiteralPath $launcher -Value $launchApp -Encoding ASCII

$shortcutPath = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Quercus.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = "$env:WINDIR\System32\wscript.exe"
$shortcut.Arguments = '"' + $launcher + '"'
$shortcut.WorkingDirectory = $root
$shortcut.IconLocation = "$(Join-Path $root 'Quercus.exe'),0"
$shortcut.Description = 'Abrir Quercus'
$shortcut.Save()

Write-Host 'Inicio de la base y acceso directo configurados.'
