#Requires -RunAsAdministrator
# One-time: allow phones on Wi‑Fi / laptop hotspot to reach the local API.
$ErrorActionPreference = "Stop"
$name = "Madrasti API 8000"
$existing = Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue
if ($existing) {
  Enable-NetFirewallRule -DisplayName $name
  Write-Host "Firewall rule already present — enabled: $name" -ForegroundColor Green
} else {
  New-NetFirewallRule -DisplayName $name -Direction Inbound -Protocol TCP -LocalPort 8000 -Action Allow -Profile Any | Out-Null
  Write-Host "Firewall rule added: allow TCP 8000 inbound" -ForegroundColor Green
}
Write-Host "On phone (hotspot), open: http://192.168.137.1:8000/api/v1/health"
Write-Host "Expected JSON: {`"status`":`"ok`", ...}"
pause
