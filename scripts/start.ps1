# Starts SX AI (if it is not already running) and opens it in your browser.
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Port = 3000
$Url = "http://127.0.0.1:$Port"

function Test-SxAi {
    try { return (Invoke-RestMethod "$Url/api/health" -TimeoutSec 2).app -eq "SX AI" } catch { return $false }
}

if (Test-SxAi) {
    Write-Host "SX AI is already running - opening $Url"
    Start-Process $Url
    exit 0
}

$busy = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($busy) {
    $name = (Get-Process -Id $busy.OwningProcess -ErrorAction SilentlyContinue).ProcessName
    Write-Host "Port $Port is already used by another program ($name, PID $($busy.OwningProcess))." -ForegroundColor Yellow
    Write-Host "Close that program, or set SX_AI_PORT in the .env file, then try again."
    exit 1
}

$Python = Join-Path $Root "backend\.venv\Scripts\python.exe"
if (-not (Test-Path $Python) -or -not (Test-Path (Join-Path $Root "frontend\dist\index.html"))) {
    Write-Host "SX AI is not set up yet. Double-click setup.bat first (one time only)." -ForegroundColor Yellow
    exit 1
}

New-Item -ItemType Directory -Force (Join-Path $Root "data\logs") | Out-Null
Write-Host "Starting SX AI..."
Start-Process -FilePath $Python -ArgumentList "run.py" -WorkingDirectory (Join-Path $Root "backend") -WindowStyle Hidden

for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    if (Test-SxAi) {
        Write-Host "SX AI is running at $Url" -ForegroundColor Green
        Start-Process $Url
        exit 0
    }
}
Write-Host "SX AI did not start within 20 seconds. See data\logs\sx_ai.log for details." -ForegroundColor Red
exit 1
