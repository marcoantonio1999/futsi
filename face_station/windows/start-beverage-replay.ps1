# Run the saved-photo sample independently of the terminal, once and in CPU.
param([ValidatePattern('^\d{4}-\d{2}-\d{2}$')][string]$RunDate = '2026-11-09')
$ErrorActionPreference = 'Stop'
$repoPath = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$trialBase = 'F:\FaceGuardData\experiments\beverages'
$runPath = Join-Path $trialBase $RunDate
$captureState = Get-Content -LiteralPath (Join-Path $runPath 'capture.json') -Raw | ConvertFrom-Json
if ($captureState.state -notin @('captured', 'stopped', 'storage_limit')) { throw 'The photo collection has not finished.' }
$progressPath = Join-Path $runPath 'analysis-cpu.json'
if (Test-Path -LiteralPath $progressPath) {
    $progressState = Get-Content -LiteralPath $progressPath -Raw | ConvertFrom-Json
    if ($progressState.state -eq 'analyzing' -and $progressState.worker_pid -and
        (Get-Process -Id $progressState.worker_pid -ErrorAction SilentlyContinue)) {
        throw 'A replay is already running. Do not start a second model.'
    }
}
$interpreter = Join-Path $trialBase 'venv\Scripts\pythonw.exe'
if (-not (Test-Path -LiteralPath $interpreter -PathType Leaf)) { throw 'Missing experiment interpreter.' }
$taskService = New-Object -ComObject 'Schedule.Service'
$taskService.Connect()
$taskRoot = $taskService.GetFolder('\')
$taskName = "FaceGuard-BeverageReplay-$RunDate"
$taskUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$definition = $taskService.NewTask(0)
$definition.RegistrationInfo.Description = 'One-off low-priority CPU replay of the saved beverage sample. Publishes local evidence only.'
$definition.Principal.UserId = $taskUser
$definition.Principal.LogonType = 3
$definition.Principal.RunLevel = 0
$definition.Settings.Enabled = $true
$definition.Settings.Hidden = $true
$definition.Settings.Priority = 7
$definition.Settings.StartWhenAvailable = $true
$definition.Settings.DisallowStartIfOnBatteries = $false
$definition.Settings.StopIfGoingOnBatteries = $false
$definition.Settings.MultipleInstances = 2
$definition.Settings.ExecutionTimeLimit = 'PT3H'
$definition.Settings.DeleteExpiredTaskAfter = 'PT30M'
$trigger = $definition.Triggers.Create(1)
$trigger.StartBoundary = [DateTime]::Now.AddSeconds(5).ToString("yyyy-MM-dd'T'HH:mm:ss")
$trigger.EndBoundary = [DateTime]::Now.AddHours(3).AddMinutes(10).ToString("yyyy-MM-dd'T'HH:mm:ss")
$action = $definition.Actions.Create(0)
$action.Path = $interpreter
$action.WorkingDirectory = $repoPath
$action.Arguments = ('"{0}" replay-cpu --models-dir "{1}" --run-dir "{2}" --limit 100 --publish-progress' -f
    (Join-Path $repoPath 'face_station\experiments\beverage_trial.py'), (Join-Path $trialBase 'models'), $runPath)
# TASK_CREATE refuses to replace any other task with the same name.
$registeredTask = $taskRoot.RegisterTaskDefinition($taskName, $definition, 2, $taskUser, $null, 3)
[pscustomobject]@{Task = $taskName; State = $registeredTask.State; Starts = $trigger.StartBoundary}
