Unicode true
SetCompressor /SOLID lzma
CRCCheck force
Name "Quercus Prueba"
Caption "Instalar Quercus Prueba"
OutFile "C:\Users\Lukas\Documents\ChatGPT\app_quercus_gastronomica\dist-electron\Quercus-Prueba-Setup-1.1.0.exe"
Icon "C:\Users\Lukas\Documents\ChatGPT\app_quercus_gastronomica\dist-electron\.icon-ico\icon.ico"
VIProductVersion "1.1.0.0"
VIAddVersionKey "ProductName" "Quercus Prueba"
VIAddVersionKey "FileDescription" "Instalador aislado de prueba de Quercus"
VIAddVersionKey "FileVersion" "1.1.0"
VIAddVersionKey "ProductVersion" "1.1.0"
VIAddVersionKey "CompanyName" "Quercus"
RequestExecutionLevel user
ShowInstDetails show
AutoCloseWindow false
InstallDir "$LOCALAPPDATA\Programs\Quercus-Prueba"

Page instfiles

Section "Instalar"
  SetOutPath "$TEMP\QuercusTestSetup"
  File /oname=payload-test.zip "C:\Users\Lukas\Documents\ChatGPT\app_quercus_gastronomica\electron\test-installer\payload-test.zip"
  File /oname=install-test.cmd "C:\Users\Lukas\Documents\ChatGPT\app_quercus_gastronomica\electron\test-installer\install-test.cmd"

  DetailPrint "Configurando la edicion aislada de prueba..."
  ExecWait '"$SYSDIR\cmd.exe" /D /C ""$TEMP\QuercusTestSetup\install-test.cmd""' $0

  Delete "$TEMP\QuercusTestSetup\payload-test.zip"
  Delete "$TEMP\QuercusTestSetup\install-test.cmd"
  RMDir "$TEMP\QuercusTestSetup"

  StrCmp $0 0 install_ok
  MessageBox MB_ICONSTOP "La instalacion de prueba no pudo completarse. Codigo: $0"
  SetErrorLevel $0
  Abort

install_ok:
  DetailPrint "Quercus Prueba quedo instalado sin modificar la version principal."
SectionEnd
