param(
    [string]$DashboardUrl = "http://127.0.0.1:8765",

    [ValidateRange(30, 900)]
    [int]$StartupTimeoutSeconds = 240
)

$ErrorActionPreference = "SilentlyContinue"
$HealthUrl = "$($DashboardUrl.TrimEnd('/'))/health"
$Deadline = [DateTimeOffset]::Now.AddSeconds($StartupTimeoutSeconds)

while ([DateTimeOffset]::Now -lt $Deadline) {
    try {
        Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 2 | Out-Null
        Start-Process $DashboardUrl
        exit 0
    }
    catch {
        Start-Sleep -Seconds 2
    }
}

exit 1
