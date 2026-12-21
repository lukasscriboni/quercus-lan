$ErrorActionPreference = "Stop"
$root = "$env:LOCALAPPDATA\Programs\Quercus-Prueba"
$launchApp = @"
Set sh = CreateObject("WScript.Shell")
sh.Run """$(Join-Path $root 'Abrir-Quercus-Prueba.cmd')""", 0, False
"@
$launcher = Join-Path $root 'Abrir-Quercus-Prueba.vbs'
Set-Content -LiteralPath $launcher -Value $launchApp -Encoding ASCII

$shortcutPath = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Quercus Prueba.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = "$env:WINDIR\System32\wscript.exe"
$shortcut.Arguments = '"' + $launcher + '"'
$shortcut.WorkingDirectory = $root
$shortcut.IconLocation = "$(Join-Path $root 'Quercus.exe'),0"
$shortcut.Description = 'Abrir Quercus Prueba'
$shortcut.Save()

Write-Host 'Acceso directo Quercus Prueba creado.'
