param(
    [string]$SupervisorTaskName = "Futsi Face Station Local",
    [string]$PanelTaskName = "Futsi Face Station Local - Panel"
)

$ErrorActionPreference = "Stop"

$SupervisorScript = Join-Path $PSScriptRoot "run-local-dev.ps1"
$PanelScript = Join-Path $PSScriptRoot "open-dashboard.ps1"
$CurrentIdentity = [Security.Principal.WindowsIdentity]::GetCurrent().Name

foreach ($RequiredPath in @($SupervisorScript, $PanelScript)) {
    if (-not (Test-Path -LiteralPath $RequiredPath)) {
        throw "No se encontro el archivo requerido: $RequiredPath"
    }
}

$SupervisorAction = New-ScheduledTaskAction `
    -Execute "powershell.exe" `
    -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$SupervisorScript`""
$SupervisorTrigger = New-ScheduledTaskTrigger -AtLogOn -User $CurrentIdentity
$SupervisorSettings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -RestartCount 999 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -MultipleInstances IgnoreNew

Register-ScheduledTask `
    -TaskName $SupervisorTaskName `
    -Action $SupervisorAction `
    -Trigger $SupervisorTrigger `
    -Settings $SupervisorSettings `
    -User $CurrentIdentity `
    -RunLevel Limited `
    -Force | Out-Null

$PanelAction = New-ScheduledTaskAction `
    -Execute "powershell.exe" `
    -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PanelScript`""
$PanelTrigger = New-ScheduledTaskTrigger -AtLogOn -User $CurrentIdentity
$PanelSettings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 5) `
    -MultipleInstances IgnoreNew

Register-ScheduledTask `
    -TaskName $PanelTaskName `
    -Action $PanelAction `
    -Trigger $PanelTrigger `
    -Settings $PanelSettings `
    -User $CurrentIdentity `
    -RunLevel Limited `
    -Force | Out-Null

[pscustomobject]@{
    SupervisorTask = $SupervisorTaskName
    PanelTask = $PanelTaskName
    User = $CurrentIdentity
    Dashboard = "http://127.0.0.1:8765/"
}
