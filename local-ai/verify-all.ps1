param([string]$Python="E:\Cyberneum-AI\local-ai\.venv\Scripts\python.exe")
$ErrorActionPreference="Continue"
$root=Split-Path $PSScriptRoot -Parent
$failed=0
$node=Get-Command node -ErrorAction SilentlyContinue
if ($node) {
    foreach ($file in (Get-ChildItem (Join-Path $root "tests") -Filter "verify-*.cjs" | Sort-Object Name)) {
        Write-Host ("TEST " + $file.Name)
        & $node.Source $file.FullName
        if ($LASTEXITCODE -ne 0) { $failed++; Write-Host "FAIL" -ForegroundColor Red } else { Write-Host "PASS" -ForegroundColor Green }
    }
} else { Write-Warning "Node.js not installed: JS suite NOT RUN"; $failed++ }
if (Test-Path $Python) {
    Push-Location $PSScriptRoot
    try {
        & $Python -m unittest discover -v -p "test_*.py"
        if ($LASTEXITCODE -ne 0) { $failed++ }
    } finally { Pop-Location }
} else { Write-Warning "Python environment missing: Python suite NOT RUN"; $failed++ }
if ($failed -ne 0) { Write-Host ("FAILED OR SKIPPED SUITES: " + $failed) -ForegroundColor Red; exit 1 }
Write-Host "ALL DISCOVERED REGRESSION SUITES PASSED (not browser or live model tests)" -ForegroundColor Green
exit 0
