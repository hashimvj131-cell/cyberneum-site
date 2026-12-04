param([string]$AI="E:\Cyberneum-AI\local-ai",[string]$Preview="E:\Cyberneum-Preview")
$ErrorActionPreference="Stop"
$base=Join-Path $AI ".venv\Scripts\python.exe"
if (!(Test-Path $base)) { throw "Existing AI Python environment missing: $base" }
$work=Join-Path $AI "runtime"
if ($env:CYBERNEUM_WORKDIR) { $work=[IO.Path]::GetFullPath($env:CYBERNEUM_WORKDIR) }
$voice=Join-Path $work "voice_env\Scripts\python.exe"
$env:HF_HOME=Join-Path $work "voice_cache"
$env:PIP_CACHE_DIR=Join-Path $work "pip_cache"
$env:PYTHONUTF8="1"
if (!(Test-Path $voice)) {
    & $base -m venv (Join-Path $work "voice_env")
    if ($LASTEXITCODE -ne 0) { throw "Voice venv creation failed" }
}
& $voice -c "import kokoro, soundfile, torch"
if ($LASTEXITCODE -ne 0) {
    & $voice -m pip install torch --index-url https://download.pytorch.org/whl/cpu
    if ($LASTEXITCODE -ne 0) { throw "CPU torch installation failed" }
    & $voice -m pip install "kokoro==0.9.4" soundfile
    if ($LASTEXITCODE -ne 0) { throw "Kokoro installation failed" }
}
& $base -c "import PIL"
if ($LASTEXITCODE -ne 0) {
    & $base -m pip install Pillow
    if ($LASTEXITCODE -ne 0) { throw "Pillow installation failed" }
}
if (!(Test-Path (Join-Path $Preview "plus\index.html"))) { throw "Website preview missing" }
& $base (Join-Path $PSScriptRoot "shopping_tutorial.py") --output (Join-Path $Preview "plus\media") --work $work --voice-python $voice
if ($LASTEXITCODE -ne 0) { throw "Tutorial generation failed" }
Write-Host "Tutorial ready in Smart Shopping. Refresh the local preview." -ForegroundColor Green
Start-Process "http://127.0.0.1:8095/plus/#shopping-tutorial"
