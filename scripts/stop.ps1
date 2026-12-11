# Stops the SX AI backend. Only stops the process recorded in data\sx_ai.pid,
# and only after checking that it really is SX AI (python running run.py).
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$PidFile = Join-Path $Root "data\sx_ai.pid"

if (-not (Test-Path $PidFile)) {
    Write-Host "SX AI is not running."
    exit 0
}

$procId = [int](Get-Content $PidFile -Raw).Trim()
$proc = Get-CimInstance Win32_Process -Filter "ProcessId = $procId" -ErrorAction SilentlyContinue
if ($proc -and $proc.Name -like "python*.exe" -and ($proc.CommandLine -like "*run.py*" -or $proc.CommandLine -like "*desktop.py*")) {
    Stop-Process -Id $procId -Force
    # The venv launcher (parent) exits by itself once its child stops.
    Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
    Write-Host "SX AI stopped." -ForegroundColor Green
} else {
    Remove-Item $PidFile -Force -ErrorAction SilentlyContinue
    Write-Host "SX AI was not running (removed an old PID file)."
}
