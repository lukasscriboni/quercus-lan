$root = "$env:LOCALAPPDATA\Programs\Quercus"
$shortcutPath = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Quercus.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = Join-Path $root 'Abrir-Quercus.cmd'
$shortcut.WorkingDirectory = $root
$shortcut.IconLocation = "$(Join-Path $root 'Quercus.exe'),0"
$shortcut.Description = 'Abrir Quercus'
$shortcut.Save()
