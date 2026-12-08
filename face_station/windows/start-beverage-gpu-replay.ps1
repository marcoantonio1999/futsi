# Register a bounded GPU replay of an existing capture.
param(
    [ValidatePattern('^\d{4}-\d{2}-\d{2}$')][string]$RunDate = '2026-11-09',
    [ValidateRange(1, 3)][int]$Nights = 3,
    [switch]$Now
)
$ErrorActionPreference = 'Stop'
$repoPath = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$trialBase = 'F:\FaceGuardData\experiments\beverages'
$runPath = Join-Path $trialBase $RunDate
$modelsPath = Join-Path $trialBase 'models'
$scriptPath = Join-Path $repoPath 'face_station\experiments\beverage_gpu_replay.py'
$consolePython = Join-Path $trialBase 'venv\Scripts\python.exe'
$interpreter = Join-Path $trialBase 'venv\Scripts\pythonw.exe'
if ((Get-TimeZone).Id -ne 'Central Standard Time (Mexico)') { throw 'Expected the PC to use Mexico City time.' }
if (-not (Test-Path -LiteralPath $interpreter -PathType Leaf)) { throw 'Missing experiment interpreter.' }
if (Test-Path -LiteralPath (Join-Path $runPath 'STOP')) { throw 'This trial was stopped.' }
$planOutput = & $consolePython $scriptPath plan --run-dir $runPath --models-dir $modelsPath
if ($LASTEXITCODE -ne 0) { throw 'Saved capture preflight failed.' }
$plan = $planOutput | ConvertFrom-Json
if ($plan.remaining -le 0) { throw 'The saved capture already has results for all images.' }
$startTime = [TimeSpan]::Parse($plan.start, [Globalization.CultureInfo]::InvariantCulture)
$endTime = [TimeSpan]::Parse($plan.end, [Globalization.CultureInfo]::InvariantCulture)
$scheduleClock = Get-Date
$firstDay = $scheduleClock.Date
if ($scheduleClock.TimeOfDay -ge $startTime) { $firstDay = $firstDay.AddDays(1) }
$immediateEnd = $scheduleClock.AddMinutes(90)
if ($Now -and (($scheduleClock.TimeOfDay -ge $startTime -and $scheduleClock.TimeOfDay -lt $endTime) -or
              $immediateEnd -ge $firstDay.Add($startTime))) {
    throw 'An immediate replay would overlap the nightly window.'
}

$taskService = New-Object -ComObject 'Schedule.Service'
$taskService.Connect()
$taskRoot = $taskService.GetFolder('\')
$taskName = "FaceGuard-BeverageGPU-$RunDate"
if ($Now) { $taskName += '-Now' }
$taskUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$definition = $taskService.NewTask(0)
$definition.RegistrationInfo.Description = 'Finish one saved beverage trial using CUDA only after FaceGuard is idle. Resume the same capture on up to two following nights.'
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
$definition.Settings.ExecutionTimeLimit = if ($Now) { 'PT1H35M' } else { 'PT9H' }
$definition.Settings.DeleteExpiredTaskAfter = 'PT30M'
if ($Now) {
    $trigger = $definition.Triggers.Create(1)
    $trigger.StartBoundary = $scheduleClock.AddSeconds(5).ToString("yyyy-MM-dd'T'HH:mm:ss")
    $trigger.EndBoundary = $immediateEnd.ToString("yyyy-MM-dd'T'HH:mm:ss")
} else {
    for ($index = 0; $index -lt $Nights; $index++) {
        $day = $firstDay.AddDays($index)
        $trigger = $definition.Triggers.Create(1)
        $trigger.StartBoundary = $day.Add($startTime).ToString("yyyy-MM-dd'T'HH:mm:ss")
        $trigger.EndBoundary = $day.Add($endTime).ToString("yyyy-MM-dd'T'HH:mm:ss")
    }
}
$action = $definition.Actions.Create(0)
$action.Path = $interpreter
$action.WorkingDirectory = $repoPath
$action.Arguments = ('"{0}" night --run-dir "{1}" --models-dir "{2}"' -f $scriptPath, $runPath, $modelsPath)
if ($Now) { $action.Arguments += (' --until "{0}"' -f $immediateEnd.ToString("yyyy-MM-dd'T'HH:mm:sszzz")) }
# TASK_CREATE refuses to replace an existing task.
$registeredTask = $taskRoot.RegisterTaskDefinition($taskName, $definition, 2, $taskUser, $null, 3)
[pscustomobject]@{
    Task = $taskName
    State = $registeredTask.State
    NextRun = $registeredTask.NextRunTime
    Until = $trigger.EndBoundary
    Captured = $plan.captured
    Reused = $plan.cpu_reused
    Remaining = $plan.remaining
}
