param([switch]$Live)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$python = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
if (!(Test-Path $python)) { throw "Create the Python environment first; see README.md" }
New-Item -ItemType Directory -Force runtime | Out-Null
$log = Join-Path $PSScriptRoot ("runtime\run-" + (Get-Date -Format "yyyyMMdd-HHmmss") + ".log")
$opts = @("master_controller.py")
if ($Live) { $opts += "--live" }
& $python @opts 2>&1 | Tee-Object -FilePath $log
exit $LASTEXITCODE
