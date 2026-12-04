param([string]$Python="E:\Cyberneum-AI\local-ai\.venv\Scripts\python.exe",[string]$Model="gemma4:12b")
$ErrorActionPreference="Stop"
if (!(Test-Path $Python)) { throw "Existing local Python environment not found" }
$env:OLLAMA_MODEL=$Model
$env:PYTHONUTF8="1"
try {
    $tags=Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -TimeoutSec 10
} catch { throw "Start your existing Ollama server first on 127.0.0.1:11434." }
if (!($tags.models | Where-Object { $_.name -eq $Model -or $_.model -eq $Model })) { throw "Configured model not found in Ollama. No download started." }
& $Python (Join-Path $PSScriptRoot "assistant_bridge.py")
if ($LASTEXITCODE -ne 0) { throw "Assistant bridge stopped with an error" }
