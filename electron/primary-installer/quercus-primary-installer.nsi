Unicode true
SetCompressor /SOLID lzma
CRCCheck force
Name "Quercus - Servidor principal"
Caption "Instalar Quercus - Servidor principal"
OutFile "C:\Users\Lukas\Documents\ChatGPT\app_quercus_gastronomica\dist-electron\Quercus-Servidor-Principal-Setup-1.1.0.exe"
Icon "C:\Users\Lukas\Documents\ChatGPT\app_quercus_gastronomica\dist-electron\.icon-ico\icon.ico"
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
  SetOutPath "$TEMP\QuercusPrincipalSetup"
  File /oname=payload.zip "C:\Users\Lukas\Documents\ChatGPT\app_quercus_gastronomica\electron\primary-installer\payload.zip"
  File /oname=install.cmd "C:\Users\Lukas\Documents\ChatGPT\app_quercus_gastronomica\electron\primary-installer\install.cmd"

  DetailPrint "Configurando la aplicacion y la base de datos principal..."
  ExecWait '"$SYSDIR\cmd.exe" /D /C ""$TEMP\QuercusPrincipalSetup\install.cmd""' $0

  Delete "$TEMP\QuercusPrincipalSetup\payload.zip"
  Delete "$TEMP\QuercusPrincipalSetup\install.cmd"
  RMDir "$TEMP\QuercusPrincipalSetup"

  StrCmp $0 0 install_ok
  MessageBox MB_ICONSTOP "La instalacion no pudo completarse. Codigo: $0"
  SetErrorLevel $0
  Abort

install_ok:
  DetailPrint "Quercus y la base de datos principal quedaron instalados."
SectionEnd
