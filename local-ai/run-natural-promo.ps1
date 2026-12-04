param([switch]$FreshImages)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$base = Join-Path $PSScriptRoot ".venv\Scripts\python.exe"
if (!(Test-Path $base)) { throw "Cyberneum Python environment missing" }
$root = if ($env:CYBERNEUM_WORKDIR) { $env:CYBERNEUM_WORKDIR } else { Join-Path $PSScriptRoot "runtime" }
$root = [IO.Path]::GetFullPath($root)
$env:CYBERNEUM_WORKDIR = $root
$voiceEnv = Join-Path $root "voice_env"
$voicePython = Join-Path $voiceEnv "Scripts\python.exe"
$env:HF_HOME = Join-Path $root "voice_cache"
$env:CYBERNEUM_VOICE_PYTHON = $voicePython
$env:PIP_CACHE_DIR = Join-Path $root "pip_cache"
$env:PYTHONUTF8 = "1"
if (!(Test-Path $voicePython)) {
    & $base -m venv $voiceEnv
    if ($LASTEXITCODE -ne 0) { throw "Neural voice environment creation failed" }
}
& $voicePython -c "import kokoro, soundfile, torch"
if ($LASTEXITCODE -ne 0) {
    & $voicePython -m pip install torch --index-url https://download.pytorch.org/whl/cpu
    if ($LASTEXITCODE -ne 0) { throw "CPU PyTorch installation failed" }
    & $voicePython -m pip install "kokoro==0.9.4" soundfile
    if ($LASTEXITCODE -ne 0) { throw "Kokoro installation failed" }
}
$opts = @("promo_factory.py")
if (!$FreshImages) { $opts += "--reuse-images" }
& $base @opts
if ($LASTEXITCODE -ne 0) { throw "Production failed. Inspect latest runtime/ad_runs job.json and production.log." }
$latest = Get-ChildItem (Join-Path $root "ad_runs") -Directory | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($latest) {
    $output = Join-Path $latest.FullName "Cyberneum_Plus_Promo.mp4"
    if (Test-Path $output) { Invoke-Item $output }
}
