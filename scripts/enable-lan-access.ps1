#Requires -RunAsAdministrator

$rules = @(
  @{ Name = "Quercus LAN - Vista previa"; Port = 3000 },
  @{ Name = "Quercus LAN - Aplicacion instalada"; Port = 3210 }
)

foreach ($rule in $rules) {
  $existing = Get-NetFirewallRule -DisplayName $rule.Name -ErrorAction SilentlyContinue
  if ($existing) {
    Set-NetFirewallRule -DisplayName $rule.Name -Enabled True -Profile Private -Direction Inbound -Action Allow
    Set-NetFirewallAddressFilter -AssociatedNetFirewallRule $existing -RemoteAddress LocalSubnet
    Set-NetFirewallPortFilter -AssociatedNetFirewallRule $existing -Protocol TCP -LocalPort $rule.Port
    continue
  }

  New-NetFirewallRule `
    -DisplayName $rule.Name `
    -Description "Permite que celulares y terminales de la red privada accedan a Quercus." `
    -Direction Inbound `
    -Action Allow `
    -Protocol TCP `
    -LocalPort $rule.Port `
    -Profile Private `
    -RemoteAddress LocalSubnet | Out-Null
}
