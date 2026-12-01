#Requires -Version 5.1
$ErrorActionPreference = "Continue"
$Root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $Root "apps\api"))) { $Root = "C:\Madrasti" }
$Logs = Join-Path $Root "scripts\.local-logs"
$PidsFile = Join-Path $Logs "pids.txt"

Write-Host "Stopping Madrasti local processes..." -ForegroundColor Cyan

if (Test-Path $PidsFile) {
  Get-Content $PidsFile | ForEach-Object {
    if ($_ -match "^(?<name>[^=]+)=(?<pid>\d+)$") {
      $name = $Matches.name
      $procId = [int]$Matches.pid
      try {
        Stop-Process -Id $procId -Force -ErrorAction Stop
        Write-Host "Stopped $name (PID $procId)" -ForegroundColor Green
      } catch {
        Write-Host "Already stopped: $name (PID $procId)" -ForegroundColor DarkYellow
      }
    }
  }
  Remove-Item $PidsFile -Force -ErrorAction SilentlyContinue
} else {
  Write-Host "No pids file. Trying by port..." -ForegroundColor Yellow
}

# Fallback: free known ports (8081 = Expo Metro)
foreach ($port in 8000, 5173, 3000, 8081) {
  $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  foreach ($c in $conns) {
    try {
      Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
      Write-Host "Freed port $port (PID $($c.OwningProcess))"
    } catch {}
  }
}

Write-Host "Done. MariaDB Windows service was left running." -ForegroundColor Green
