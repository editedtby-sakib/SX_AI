# One-time setup (and re-run after updates). Installs everything INSIDE the project folder:
#   backend\.venv (Python packages) and frontend\node_modules (UI packages), then builds the UI.
# No administrator rights and no system-wide installs. Needs internet only while it runs.
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

function Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }

Step "Checking Python and Node.js"
$pyVersion = (& python -c "import sys; print('%d.%d' % sys.version_info[:2])").Trim()
if ([version]$pyVersion -lt [version]"3.11") { throw "Python 3.11 or newer is required (found $pyVersion)." }
Write-Host "Python $pyVersion"
Write-Host ("Node.js " + (& node --version))

Step "Python environment (backend\.venv)"
$Venv = Join-Path $Root "backend\.venv"
if (-not (Test-Path (Join-Path $Venv "Scripts\python.exe"))) { & python -m venv $Venv }
& (Join-Path $Venv "Scripts\python.exe") -m pip install --disable-pip-version-check -q -r (Join-Path $Root "backend\requirements.txt")
if ($LASTEXITCODE -ne 0) { throw "Installing Python packages failed." }

Step "Interface packages (frontend\node_modules)"
Push-Location (Join-Path $Root "frontend")
try {
    & npm.cmd install --no-fund --no-audit
    if ($LASTEXITCODE -ne 0) { throw "npm install failed." }
    Step "Building the interface"
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "Building the interface failed." }
} finally { Pop-Location }

Write-Host "`nSetup complete. Double-click run.bat to start SX AI." -ForegroundColor Green
