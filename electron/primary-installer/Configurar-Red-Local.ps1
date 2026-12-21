#Requires -RunAsAdministrator

$ErrorActionPreference = "Stop"
$ruleName = "Quercus Servidor Principal"
$existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
if ($existing) {
    Set-NetFirewallRule -DisplayName $ruleName -Enabled True -Profile Private -Direction Inbound -Action Allow
    Set-NetFirewallAddressFilter -AssociatedNetFirewallRule $existing -RemoteAddress LocalSubnet
    Set-NetFirewallPortFilter -AssociatedNetFirewallRule $existing -Protocol TCP -LocalPort 3210
} else {
    New-NetFirewallRule `
        -DisplayName $ruleName `
        -Description "Permite que las terminales de la red privada accedan a Quercus." `
        -Direction Inbound `
        -Action Allow `
        -Protocol TCP `
        -LocalPort 3210 `
        -Profile Private `
        -RemoteAddress LocalSubnet | Out-Null
}

Write-Host "Acceso de red habilitado solo para la red local privada."
