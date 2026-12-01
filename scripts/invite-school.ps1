#Requires -Version 5.1
<#
.SYNOPSIS
  Create a school registration invite and print the link (email logged locally).
.EXAMPLE
  .\scripts\invite-school.ps1 -Email school@example.com -SchoolName "Al-Noor Academy" -ContactName "Khadija"
#>
param(
  [Parameter(Mandatory = $true)][string]$Email,
  [string]$SchoolName = "",
  [string]$ContactName = "",
  [string]$Message = "We would love to help you run your school on Madrasti."
)

$ErrorActionPreference = "Stop"
$bodyObj = @{
  email            = $Email
  school_name_hint = $SchoolName
  contact_name     = $ContactName
  message          = $Message
  expires_days     = 14
}
$jsonPath = Join-Path $PSScriptRoot ".local-logs\invite-body.json"
New-Item -ItemType Directory -Force -Path (Split-Path $jsonPath) | Out-Null
$bodyObj | ConvertTo-Json -Compress | Set-Content -Path $jsonPath -Encoding ascii

$res = curl.exe -s -X POST "http://127.0.0.1:8000/api/v1/modules/onboarding/school-invites" `
  -H "Content-Type: application/json" `
  --data-binary "@$jsonPath"

Write-Host $res
Write-Host ""
Write-Host "Email log: C:\Madrasti\scripts\.local-logs\invite-email.log" -ForegroundColor Cyan
