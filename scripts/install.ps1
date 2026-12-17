[CmdletBinding()]
param(
  [ValidateSet('all', 'antigravity', 'claude', 'codex', 'copilot')]
  [string]$Target = 'all',
  [switch]$InstallWizTree
)

$ErrorActionPreference = 'Stop'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$McpDir = Join-Path $RepoRoot 'mcp-server'
$DistIndex = (Join-Path $McpDir 'dist\index.js') -replace '\\', '/'
$SkillSource = Join-Path $RepoRoot 'skills\clean'

Write-Host "=== Building wizbroom MCP server ===" -ForegroundColor Cyan
Push-Location $McpDir
try {
  npm install
  npm run build
} finally {
  Pop-Location
}

if ($InstallWizTree) {
  $wizCandidates = @(
    "$env:ProgramFiles\WizTree\WizTree64.exe",
    "${env:ProgramFiles(x86)}\WizTree\WizTree64.exe",
    "$env:LOCALAPPDATA\Programs\WizTree\WizTree64.exe"
  )
  $foundWiz = $wizCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
  if ($foundWiz) {
    Write-Host "WizTree already installed at: $foundWiz" -ForegroundColor Green
  } else {
    Write-Host "Installing WizTree via winget..." -ForegroundColor Cyan
    winget install --id AntibodySoftware.WizTree -e --accept-source-agreements --accept-package-agreements
  }
}

function Copy-SkillFolder([string]$Destination) {
  if (Test-Path $Destination) {
    Remove-Item -Path $Destination -Recurse -Force
  }
  New-Item -ItemType Directory -Path (Split-Path $Destination -Parent) -Force | Out-Null
  Copy-Item -Path $SkillSource -Destination $Destination -Recurse -Force
  Write-Host "Installed /clean skill -> $Destination" -ForegroundColor Green
}

if ($Target -in @('all', 'antigravity')) {
  Copy-SkillFolder (Join-Path $env:USERPROFILE '.gemini\antigravity\skills\clean')
  Write-Host "`n[Antigravity] Add this to $env:USERPROFILE\.gemini\config\mcp_config.json:" -ForegroundColor Yellow
  Write-Host @"
{
  "mcpServers": {
    "wizbroom": {
      "command": "node",
      "args": ["$DistIndex"]
    }
  }
}
"@
}

if ($Target -in @('all', 'claude')) {
  Copy-SkillFolder (Join-Path $env:USERPROFILE '.claude\skills\clean')
  $claudeCmdDir = Join-Path $env:USERPROFILE '.claude\commands'
  New-Item -ItemType Directory -Path $claudeCmdDir -Force | Out-Null
  Copy-Item -Path (Join-Path $RepoRoot '.claude\commands\clean.md') -Destination (Join-Path $claudeCmdDir 'clean.md') -Force
  Write-Host "Installed Claude Code /clean command -> $claudeCmdDir\clean.md" -ForegroundColor Green
  Write-Host "[Claude Code] Run: claude mcp add wizbroom -- node `"$DistIndex`"" -ForegroundColor Yellow
}

if ($Target -in @('all', 'codex')) {
  Copy-SkillFolder (Join-Path $env:USERPROFILE '.agents\skills\clean')
  Write-Host "`n[Codex CLI] Add this to $env:USERPROFILE\.codex\config.toml:" -ForegroundColor Yellow
  Write-Host @"
[mcp_servers.wizbroom]
command = "node"
args = ["$DistIndex"]
"@
}

if ($Target -in @('all', 'copilot')) {
  Write-Host "`n[GitHub Copilot] Add this to .vscode\mcp.json in any workspace:" -ForegroundColor Yellow
  Write-Host @"
{
  "servers": {
    "wizbroom": {
      "type": "stdio",
      "command": "node",
      "args": ["$DistIndex"]
    }
  }
}
"@
}

Write-Host "`nwizbroom setup complete! Type /clean in your AI agent to sweep your drive." -ForegroundColor Cyan
