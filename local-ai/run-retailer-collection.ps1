# Register an independent, six-hour local collector. Run only under the current user.
param([switch]$Register)
$ErrorActionPreference="Stop"
Set-Location $PSScriptRoot
$python=Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
$collector=Join-Path $PSScriptRoot "collect_retailers.py"
if (!(Test-Path $python) -or !(Test-Path $collector)) { throw "Missing local Python environment or collector" }
& $python -m unittest -v test_collect_retailers
if ($LASTEXITCODE -ne 0) { throw "Collector tests failed" }
& $python $collector
if ($LASTEXITCODE -ne 0) { throw "Collector failed" }
if ($Register) {
    $action=New-ScheduledTaskAction -Execute $python -Argument ('"'+$collector+'"') -WorkingDirectory $PSScriptRoot
    $trigger=New-ScheduledTaskTrigger -Daily -At 12:00am
    $repeat=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(5) -RepetitionInterval (New-TimeSpan -Hours 6)
    $settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 45) -StartWhenAvailable
    Register-ScheduledTask -TaskName "Cyberneum Retailer Collection" -Action $action -Trigger $repeat -Settings $settings -Description "Collect authorized retailer candidate prices every six hours; no publication" -Force
}
