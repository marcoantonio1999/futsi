# One-off experiment tasks, owned by Windows rather than a terminal session.
# Does not touch the FaceGuard service, cameras, configuration, or database.
param(
    [string]$RunDate = '2026-11-09',
    [string]$CaptureUntil = '2026-11-10T00:30:00-06:00'
)
$ErrorActionPreference = 'Stop'
$repoPath = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$trialBase = 'F:\FaceGuardData\experiments\beverages'
$runPath = Join-Path $trialBase $RunDate
$captureEnd = [DateTimeOffset]::Parse($CaptureUntil)
if ($captureEnd -le [DateTimeOffset]::Now -or $captureEnd -gt [DateTimeOffset]::Now.AddHours(26)) {
    throw 'The one-off capture window must end within 26 hours.'
}
$nightDate = $captureEnd.ToString('yyyy-MM-dd')
$taskExpiry = $captureEnd.AddHours(8.5).LocalDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss")
$trialSpecs = @(
    @{
        Name = "FaceGuard-BeverageCapture-$RunDate"
        Python = Join-Path $repoPath 'face_station\.venv\Scripts\pythonw.exe'
        Arguments = ('"{0}" --run-dir "{1}" --config "{2}" --until {3}' -f
            (Join-Path $repoPath 'face_station\experiments\beverage_capture.py'), $runPath,
            'C:\Users\user\Documents\marco\futsi-face-station-data\config.json', $CaptureUntil)
    },
    @{
        Name = "FaceGuard-BeverageAnalysis-$RunDate"
        Python = Join-Path $trialBase 'venv\Scripts\pythonw.exe'
        Arguments = ('"{0}" run --models-dir "{1}" --run-dir "{2}" --night-date {3} --limit 100' -f
            (Join-Path $repoPath 'face_station\experiments\beverage_trial.py'),
            (Join-Path $trialBase 'models'), $runPath, $nightDate)
    }
)
$taskService = New-Object -ComObject 'Schedule.Service'
$taskService.Connect()
$taskRoot = $taskService.GetFolder('\')
$taskUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
foreach ($trialSpec in $trialSpecs) {
    if (-not (Test-Path -LiteralPath $trialSpec.Python -PathType Leaf)) {
        throw "Missing experiment interpreter: $($trialSpec.Python)"
    }
    $existingTask = $null
    try { $existingTask = $taskRoot.GetTask($trialSpec.Name) } catch {
        $taskLookupError = $_.Exception
        while ($taskLookupError.InnerException) { $taskLookupError = $taskLookupError.InnerException }
        if ($taskLookupError.HResult -ne -2147024894) { throw }
    }
    if ($null -ne $existingTask) {
        $existingAction = $existingTask.Definition.Actions.Item(1)
        if ($existingAction.Path -ne $trialSpec.Python -or $existingAction.Arguments -ne $trialSpec.Arguments) {
            throw "An unrelated task already uses the name $($trialSpec.Name); not overwriting it."
        }
        if ($existingTask.State -ne 4) { $null = $existingTask.Run($null) }
        [pscustomobject]@{Task = $trialSpec.Name; Existing = $true; State = $existingTask.State}
        continue
    }
    $definition = $taskService.NewTask(0)
    $definition.RegistrationInfo.Description = 'Temporary one-evening beverage experiment. No production controls. Auto-expires tomorrow.'
    $definition.Principal.UserId = $taskUser
    $definition.Principal.LogonType = 3 # current interactive token; no passwords or elevation
    $definition.Principal.RunLevel = 0
    $definition.Settings.Enabled = $true
    $definition.Settings.Hidden = $true
    $definition.Settings.StartWhenAvailable = $true
    $definition.Settings.DisallowStartIfOnBatteries = $false
    $definition.Settings.StopIfGoingOnBatteries = $false
    $definition.Settings.MultipleInstances = 2 # ignore a duplicate launch
    $definition.Settings.ExecutionTimeLimit = 'PT14H'
    $definition.Settings.DeleteExpiredTaskAfter = 'PT1H'
    $trigger = $definition.Triggers.Create(1)
    $trigger.StartBoundary = [DateTime]::Now.AddSeconds(5).ToString("yyyy-MM-dd'T'HH:mm:ss")
    $trigger.EndBoundary = $taskExpiry
    $action = $definition.Actions.Create(0)
    $action.Path = $trialSpec.Python
    $action.Arguments = $trialSpec.Arguments
    $action.WorkingDirectory = $repoPath
    # TASK_CREATE (not update): existing user tasks can never be replaced here.
    $registeredTask = $taskRoot.RegisterTaskDefinition($trialSpec.Name, $definition, 2, $taskUser, $null, 3)
    # The one-time trigger starts it in five seconds. Do not also call Run:
    # that would create a duplicate request and a misleading LastTaskResult.
    [pscustomobject]@{Task = $trialSpec.Name; Existing = $false; State = $registeredTask.State}
}
