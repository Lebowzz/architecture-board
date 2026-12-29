# Builds release\Architecture-board-Setup.exe from install.ps1, with the C# compiler that is part of Windows.
#   powershell -ExecutionPolicy Bypass -File installer\make-setup.ps1
param([string]$Out = (Join-Path (Split-Path $PSScriptRoot) 'release\Architecture-board-Setup.exe'))
$ErrorActionPreference = 'Stop'
$csc = Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $csc)) { $csc = Join-Path $env:SystemRoot 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
$null = New-Item -ItemType Directory -Force -Path (Split-Path $Out)
& $csc /nologo /target:exe /platform:anycpu /optimize+ "/out:$Out" "/win32icon:$PSScriptRoot\icon.ico" "/win32manifest:$PSScriptRoot\setup.manifest" "/resource:$PSScriptRoot\install.ps1,install.ps1" "$PSScriptRoot\setup.cs"
if ($LASTEXITCODE -ne 0) { exit 1 }
$file = Get-Item -LiteralPath $Out
$hash = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($file.FullName))).Replace('-', '').ToLower()
Write-Host "$($file.FullName)`n$([math]::Round($file.Length / 1KB)) KB, SHA-256 $hash"
