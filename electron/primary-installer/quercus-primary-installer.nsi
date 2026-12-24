Unicode true
SetCompress off
CRCCheck force
Name "Quercus - Servidor principal"
Caption "Instalar Quercus - Servidor principal"
OutFile "Quercus-Setup.exe"
VIProductVersion "1.1.0.0"
VIAddVersionKey "ProductName" "Quercus - Servidor principal"
VIAddVersionKey "FileDescription" "Instalador completo de Quercus con base de datos PostgreSQL"
VIAddVersionKey "FileVersion" "1.1.0"
VIAddVersionKey "ProductVersion" "1.1.0"
VIAddVersionKey "CompanyName" "Quercus"
RequestExecutionLevel user
ShowInstDetails show
AutoCloseWindow false
InstallDir "$LOCALAPPDATA\Programs\Quercus"

Page instfiles

Section "Instalar"
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File /oname=payload.zip "payload.zip"
  File /oname=install.cmd "install.cmd"

  DetailPrint "Configurando la aplicacion y la base de datos principal..."
  ExecWait '"$SYSDIR\cmd.exe" /D /C ""$PLUGINSDIR\install.cmd""' $0

  Delete "$PLUGINSDIR\payload.zip"
  Delete "$PLUGINSDIR\install.cmd"

  StrCmp $0 0 install_ok
  MessageBox MB_ICONSTOP "La instalacion no pudo completarse. Codigo: $0"
  SetErrorLevel $0
  Abort

install_ok:
  DetailPrint "Quercus y la base de datos principal quedaron instalados."
SectionEnd
