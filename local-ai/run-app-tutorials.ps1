param([string]$AI="E:\Cyberneum-AI\local-ai",[string]$Preview="E:\Cyberneum-Preview",[switch]$Force)
$ErrorActionPreference="Stop"
$base=Join-Path $AI ".venv\Scripts\python.exe"
$work=Join-Path $AI "runtime"
if ($env:CYBERNEUM_WORKDIR) { $work=[IO.Path]::GetFullPath($env:CYBERNEUM_WORKDIR) }
$voice=Join-Path $work "voice_env\Scripts\python.exe"
$env:HF_HOME=Join-Path $work "voice_cache"
$env:PIP_CACHE_DIR=Join-Path $work "pip_cache"
$env:PYTHONUTF8="1"
if (!(Test-Path $base) -or !(Test-Path $voice)) { throw "Existing Python or approved Kokoro environment missing" }
if (!(Test-Path (Join-Path $Preview "plus\index.html"))) { throw "Website preview missing" }
$renderer=Join-Path $PSScriptRoot "render_app_tutorials.py"
$argsList=@($renderer,"--output",(Join-Path $Preview "plus\media"),"--work",$work,"--voice-python",$voice)
& $base @argsList --check
if ($LASTEXITCODE -ne 0) { throw "Storyboard preflight failed" }
if ($Force) { $argsList+="--force" }
& $base @argsList
$code=$LASTEXITCODE
$report=Join-Path $work "app_tutorials_report.json"
if (Test-Path $report) { Get-Content $report }
Start-Process "http://127.0.0.1:8095/plus/"
if ($code -ne 0) { throw "One or more tutorials failed. Review $report; rerun to retry only unfinished outputs." }
Write-Host "ALL NINE TUTORIALS READY" -ForegroundColor Green
