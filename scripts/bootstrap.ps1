[CmdletBinding()]
param(
  [ValidateSet('all', 'antigravity', 'claude', 'codex', 'copilot')]
  [string]$Target = 'all',
  [string]$InstallDir = (Join-Path $env:USERPROFILE '.wizbroom'),
  [string]$RepoUrl = 'https://github.com/Qubit-007/wizbroom.git',
  [switch]$SkipWizTree,
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

if (-not (Get-Command 'git' -ErrorAction SilentlyContinue)) {
  throw 'Git is required to clone wizbroom. Install Git from https://git-scm.com/.'
}

if (Test-Path -LiteralPath (Join-Path $InstallDir '.git')) {
  Write-Host "Updating existing wizbroom clone in $InstallDir..." -ForegroundColor Cyan
  if (-not $DryRun) {
    & git -C $InstallDir pull --ff-only
    if ($LASTEXITCODE -ne 0) {
      Write-Warning "git pull returned exit code $LASTEXITCODE; continuing with existing local checkout."
    }
  }
} else {
  if (Test-Path -LiteralPath $InstallDir) {
    throw "InstallDir '$InstallDir' already exists and is not a git repository. Pass a different -InstallDir or remove it first."
  }
  Write-Host "Cloning $RepoUrl -> $InstallDir..." -ForegroundColor Cyan
  if (-not $DryRun) {
    & git clone $RepoUrl $InstallDir
    if ($LASTEXITCODE -ne 0) {
      throw "git clone failed with exit code $LASTEXITCODE"
    }
  }
}

$installScript = Join-Path $InstallDir 'scripts\install.ps1'
if ($DryRun -and -not (Test-Path -LiteralPath $installScript)) {
  Write-Host "[DryRun] Would invoke $installScript -Target $Target" -ForegroundColor DarkGray
  return
}

$params = @{ Target = $Target }
if ($SkipWizTree) { $params['SkipWizTree'] = $true }
if ($DryRun) { $params['DryRun'] = $true }

& $installScript @params
