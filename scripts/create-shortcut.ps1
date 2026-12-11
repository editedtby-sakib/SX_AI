# Creates an "SX AI" shortcut on your Desktop that opens the SX AI desktop app.
# Re-run any time; it simply replaces the old shortcut.
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Pythonw = Join-Path $Root "backend\.venv\Scripts\pythonw.exe"
if (-not (Test-Path $Pythonw)) { throw "Run setup.bat first." }

$desktop = [Environment]::GetFolderPath("Desktop")
$lnkPath = Join-Path $desktop "SX AI.lnk"
$shell = New-Object -ComObject WScript.Shell
$lnk = $shell.CreateShortcut($lnkPath)
$lnk.TargetPath = $Pythonw
$lnk.Arguments = "desktop.py"
$lnk.WorkingDirectory = Join-Path $Root "backend"
$lnk.IconLocation = (Join-Path $Root "frontend\public\sxai.ico") + ",0"
$lnk.Description = "SX AI - Personal AI Assistant"
$lnk.Save()
Write-Host "Shortcut created: $lnkPath" -ForegroundColor Green
