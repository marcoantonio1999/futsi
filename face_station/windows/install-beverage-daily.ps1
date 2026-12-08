# Persistent local beverage jobs. This does not stop or restart FaceGuard.
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$base = 'F:\FaceGuardData\experiments\beverages'
$python = Join-Path $base 'venv\Scripts\pythonw.exe'
$script = Join-Path $repo 'face_station\experiments\beverage_daily.py'
$source = 'FaceGuard/Beverages/Daily/v1'
if ((Get-TimeZone).Id -ne 'Central Standard Time (Mexico)') { throw 'Expected Mexico City time.' }
foreach ($required in @($python, $script, (Join-Path $base 'models\manifest.json'))) {
    if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw "Missing file: $required" }
}

$service = New-Object -ComObject 'Schedule.Service'
$service.Connect()
$folder = $service.GetFolder('\')
$user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$clock = Get-Date
$nightStart = $clock.Date.AddMinutes(30).AddSeconds(30)
if ($clock -ge $nightStart) { $nightStart = $nightStart.AddDays(1) }
$tasks = @(
    @{ Name = 'FaceGuard-Beverage-DailyCapture'; Mode = 'capture'; Start = $clock.AddMinutes(1); Interval = 'PT10M'; Duration = 'P1D' },
    @{ Name = 'FaceGuard-Beverage-NightGPU'; Mode = 'night'; Start = $nightStart; Interval = 'PT15M'; Duration = 'PT8H' }
)

foreach ($task in $tasks) {
    $arguments = '"{0}" {1}' -f $script, $task.Mode
    $existing = $null
    try { $existing = $folder.GetTask($task.Name) } catch {
        $failure = $_.Exception
        while ($failure.InnerException) { $failure = $failure.InnerException }
        if ($failure.HResult -ne -2147024894) { throw }
    }
    if ($null -ne $existing) {
        $action = $existing.Definition.Actions.Item(1)
        if ($existing.Definition.RegistrationInfo.Source -ne $source -or $action.Path -ne $python -or $action.Arguments -ne $arguments) {
            throw "Unrelated scheduled task already uses $($task.Name)."
        }
        continue
    }

    $definition = $service.NewTask(0)
    $definition.RegistrationInfo.Source = $source
    $definition.RegistrationInfo.Description = if ($task.Mode -eq 'capture') {
        'Capture one photo per recording camera every 30 seconds, to a separate FaceGuard data folder.'
    } else {
        'Analyze saved beverage photos on CUDA only after the local FaceGuard night queue and GPU are free.'
    }
    $definition.Principal.UserId = $user
    $definition.Principal.LogonType = 3 # Same interactive account as FaceGuard; no stored password.
    $definition.Principal.RunLevel = 0
    $definition.Settings.Hidden = $true
    $definition.Settings.Enabled = $true
    $definition.Settings.StartWhenAvailable = $true
    $definition.Settings.DisallowStartIfOnBatteries = $false
    $definition.Settings.StopIfGoingOnBatteries = $false
    $definition.Settings.MultipleInstances = 2 # Ignore a trigger while this same job is running.
    $definition.Settings.Priority = 7
    $definition.Settings.RestartInterval = 'PT1M'
    $definition.Settings.RestartCount = 3
    $definition.Settings.ExecutionTimeLimit = if ($task.Mode -eq 'capture') { 'PT0S' } else { 'PT9H' }

    $trigger = $definition.Triggers.Create(2) # Daily, with recovery attempts inside the window.
    $trigger.StartBoundary = $task.Start.ToString("yyyy-MM-dd'T'HH:mm:ss")
    $trigger.DaysInterval = 1
    $trigger.Repetition.Interval = $task.Interval
    $trigger.Repetition.Duration = $task.Duration
    $logon = $definition.Triggers.Create(9)
    $logon.UserId = $user
    $logon.Delay = 'PT20S'

    $action = $definition.Actions.Create(0)
    $action.Path = $python
    $action.Arguments = $arguments
    $action.WorkingDirectory = $repo
    $null = $folder.RegisterTaskDefinition($task.Name, $definition, 2, $user, $null, 3) # Create only.
}

$capture = $folder.GetTask($tasks[0].Name)
if ($capture.State -ne 4) { $null = $capture.Run($null) }
foreach ($task in $tasks) {
    $registered = $folder.GetTask($task.Name)
    [PSCustomObject]@{ Task = $task.Name; State = $registered.State; NextRun = $registered.NextRunTime }
}
