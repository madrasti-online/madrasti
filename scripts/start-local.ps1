#Requires -Version 5.1
<#
.SYNOPSIS
  Start Madrasti local services (API + Hub + Classroom web + Mobile Expo).
.DESCRIPTION
  MariaDB must already be running as a Windows service.
  Opens API :8000 (all interfaces for phone), Hub :5173, Classroom web :3000, Mobile Metro :8081.
#>
param(
  [switch]$SkipHub,
  [switch]$SkipWeb,
  [switch]$SkipApi,
  [switch]$SkipMobile
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $Root "apps\api"))) {
  $Root = "C:\Madrasti"
}
$Logs = Join-Path $Root "scripts\.local-logs"
$PidsFile = Join-Path $Logs "pids.txt"
New-Item -ItemType Directory -Force -Path $Logs | Out-Null

function Write-Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }

# Ensure MariaDB is up
$maria = Get-Service -Name "MariaDB" -ErrorAction SilentlyContinue
if ($null -eq $maria) {
  Write-Host "WARNING: MariaDB Windows service not found. API will fail if DB is down." -ForegroundColor Yellow
} elseif ($maria.Status -ne "Running") {
  Write-Step "Starting MariaDB service"
  Start-Service MariaDB
} else {
  Write-Host "MariaDB: Running" -ForegroundColor Green
}

# Clear old pid file
if (Test-Path $PidsFile) { Remove-Item $PidsFile -Force }

function Start-LoggedProcess {
  param(
    [string]$Name,
    [string]$WorkDir,
    [string]$FilePath,
    [string[]]$ArgumentList
  )
  $outLog = Join-Path $Logs "$Name.out.log"
  $errLog = Join-Path $Logs "$Name.err.log"
  Write-Step "Starting $Name"
  $p = Start-Process -FilePath $FilePath `
    -ArgumentList $ArgumentList `
    -WorkingDirectory $WorkDir `
    -RedirectStandardOutput $outLog `
    -RedirectStandardError $errLog `
    -PassThru `
    -WindowStyle Hidden
  Add-Content -Path $PidsFile -Value "$Name=$($p.Id)"
  Write-Host "  PID $($p.Id)  logs: $outLog"
  return $p
}

# Detect LAN IP for phone / Expo
# Prefer Windows Mobile Hotspot (192.168.137.1) when active — phone on laptop hotspot cannot reach Wi‑Fi LAN IPs
$LanCandidates = @(
  Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -like "192.168.*" -and $_.PrefixOrigin -ne "WellKnown" }
)
$LanIp = (
  $LanCandidates |
  Where-Object { $_.IPAddress -eq "192.168.137.1" } |
  Select-Object -First 1 -ExpandProperty IPAddress
)
if (-not $LanIp) {
  $LanIp = (
    $LanCandidates |
    Sort-Object { if ($_.InterfaceAlias -match "Wi-?Fi") { 0 } else { 1 } } |
    Select-Object -First 1 -ExpandProperty IPAddress
  )
}
if (-not $LanIp) { $LanIp = "127.0.0.1" }
Write-Host "Phone LAN IP: $LanIp" -ForegroundColor Green

# Allow phone → API (needs Admin the first time)
$fw = Get-NetFirewallRule -DisplayName "Madrasti API 8000" -ErrorAction SilentlyContinue
if ($null -eq $fw) {
  try {
    New-NetFirewallRule -DisplayName "Madrasti API 8000" -Direction Inbound -Protocol TCP -LocalPort 8000 -Action Allow -Profile Any -ErrorAction Stop | Out-Null
    Write-Host "Firewall: allowed TCP 8000 for phone access" -ForegroundColor Green
  } catch {
    Write-Host "WARNING: Windows Firewall may block phone login." -ForegroundColor Yellow
    Write-Host "  Run once in Admin PowerShell:" -ForegroundColor Yellow
    Write-Host '  New-NetFirewallRule -DisplayName "Madrasti API 8000" -Direction Inbound -Protocol TCP -LocalPort 8000 -Action Allow -Profile Any' -ForegroundColor Yellow
  }
}

# API — bind 0.0.0.0 so the phone APK can reach it on LAN
if (-not $SkipApi) {
  $apiDir = Join-Path $Root "apps\api"
  $uvicorn = Join-Path $apiDir ".venv\Scripts\uvicorn.exe"
  if (-not (Test-Path $uvicorn)) {
    Write-Step "Creating API venv + installing deps (first run)"
    Set-Location $apiDir
    python -m venv .venv
    & "$apiDir\.venv\Scripts\python.exe" -m pip install -r requirements.txt
    & "$apiDir\.venv\Scripts\python.exe" scripts\seed.py
  }
  Start-LoggedProcess -Name "api" -WorkDir $apiDir -FilePath $uvicorn -ArgumentList @(
    "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"
  ) | Out-Null
}

# Hub
if (-not $SkipHub) {
  $hubDir = Join-Path $Root "apps\hub"
  if (-not (Test-Path (Join-Path $hubDir "node_modules"))) {
    Write-Step "Installing hub npm dependencies (first run)"
    Set-Location $hubDir
    npm install
  }
  $npm = (Get-Command npm.cmd).Source
  Start-LoggedProcess -Name "hub" -WorkDir $hubDir -FilePath $npm -ArgumentList @(
    "run", "dev", "--", "--host", "127.0.0.1", "--port", "5173"
  ) | Out-Null
}

# Classroom web (Next.js)
if (-not $SkipWeb) {
  $webDir = Join-Path $Root "apps\web"
  if (-not (Test-Path (Join-Path $webDir "node_modules"))) {
    Write-Step "Installing web npm dependencies (first run)"
    Set-Location $webDir
    npm install
  }
  $npm = (Get-Command npm.cmd).Source
  Start-LoggedProcess -Name "web" -WorkDir $webDir -FilePath $npm -ArgumentList @(
    "run", "dev", "--", "-H", "127.0.0.1", "-p", "3000"
  ) | Out-Null
}

# Mobile (Expo Metro) — for Expo Go / dev; installed APK only needs the API
if (-not $SkipMobile) {
  $mobileDir = Join-Path $Root "apps\mobile"
  if (-not (Test-Path (Join-Path $mobileDir "node_modules"))) {
    Write-Step "Installing mobile npm dependencies (first run)"
    Set-Location $mobileDir
    npm install
  }
  # Keep .env pointed at this PC's LAN IP for Expo Go / local testing
  $envFile = Join-Path $mobileDir ".env"
  $envLine = "EXPO_PUBLIC_API_URL=http://${LanIp}:8000/api/v1"
  @(
    "# Auto-updated by start-local.ps1",
    "# Production target: https://api.madrasti.online/api/v1",
    $envLine
  ) | Set-Content -Path $envFile -Encoding UTF8
  Write-Host "Mobile .env → $envLine" -ForegroundColor Green

  $npm = (Get-Command npm.cmd).Source
  Start-LoggedProcess -Name "mobile" -WorkDir $mobileDir -FilePath $npm -ArgumentList @(
    "run", "start", "--", "--lan"
  ) | Out-Null
}

Write-Host ""
Write-Host "Madrasti local stack starting..." -ForegroundColor Green
Write-Host "  API:       http://127.0.0.1:8000/docs  (LAN: http://${LanIp}:8000)"
Write-Host "  Hub:       http://127.0.0.1:5173"
Write-Host "  Classroom: http://127.0.0.1:3000"
Write-Host "  Mobile:    Expo Metro on LAN (scan QR with Expo Go)"
Write-Host "  Phone API: http://${LanIp}:8000/api/v1"
Write-Host "  EN home:   http://127.0.0.1:5173/en"
Write-Host "  AR home:   http://127.0.0.1:5173/ar"
Write-Host ""
Write-Host "Installed APK login needs phone on same Wi‑Fi and API on 0.0.0.0 (this script)." -ForegroundColor Yellow
Write-Host "Stop with:  .\scripts\stop-local.ps1"
Write-Host "Logs in:    $Logs"
Start-Sleep -Seconds 2
