[CmdletBinding()]
param(
  [ValidateSet('all', 'antigravity', 'claude', 'codex', 'copilot')]
  [string]$Target = 'all',
  [switch]$InstallWizTree,
  [switch]$SkipWizTree,
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$McpDir = Join-Path $RepoRoot 'mcp-server'
$DistIndex = (Join-Path $McpDir 'dist\index.js') -replace '\\', '/'
$SkillSource = Join-Path $RepoRoot 'skills\clean'

function Ensure-Command([string]$Name, [string]$Hint) {
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    throw "Required command '$Name' was not found on PATH. $Hint"
  }
}

function Copy-SkillFolder([string]$Destination) {
  if ($DryRun) {
    Write-Host "[DryRun] Would copy /clean skill -> $Destination" -ForegroundColor DarkGray
    return
  }
  if (Test-Path -LiteralPath $Destination) {
    Remove-Item -LiteralPath $Destination -Recurse -Force
  }
  New-Item -ItemType Directory -Path (Split-Path $Destination -Parent) -Force | Out-Null
  Copy-Item -LiteralPath $SkillSource -Destination $Destination -Recurse -Force
  Write-Host "Installed /clean skill -> $Destination" -ForegroundColor Green
}

function Set-JsonMember([psobject]$Obj, [string]$Name, $Value) {
  if ($Obj.PSObject.Properties[$Name]) {
    $Obj.$Name = $Value
  } else {
    $Obj | Add-Member -NotePropertyName $Name -NotePropertyValue $Value
  }
}

function Merge-JsonMcpServer {
  param(
    [string]$ConfigPath,
    [string]$RootKey,
    [string]$ServerName,
    [psobject]$ServerEntry
  )

  if ($DryRun) {
    Write-Host "[DryRun] Would merge '$RootKey.$ServerName' into $ConfigPath" -ForegroundColor DarkGray
    return
  }

  $parent = Split-Path $ConfigPath -Parent
  if ($parent -and -not (Test-Path -LiteralPath $parent)) {
    New-Item -ItemType Directory -Path $parent -Force | Out-Null
  }

  $rootObj = $null
  if (Test-Path -LiteralPath $ConfigPath) {
    $raw = Get-Content -LiteralPath $ConfigPath -Raw -Encoding UTF8
    if ($raw -and $raw.Trim().Length -gt 0) {
      try {
        $rootObj = $raw | ConvertFrom-Json
      } catch {
        $backupPath = "$ConfigPath.bak.$(Get-Date -Format 'yyyyMMddHHmmss')"
        Copy-Item -LiteralPath $ConfigPath -Destination $backupPath -Force
        Write-Warning "Existing JSON at $ConfigPath was invalid; backed up to $backupPath before recreating."
        $rootObj = [pscustomobject]@{}
      }
    }
  }
  if (-not $rootObj) {
    $rootObj = [pscustomobject]@{}
  }

  if (-not $rootObj.PSObject.Properties[$RootKey] -or -not $rootObj.$RootKey) {
    Set-JsonMember -Obj $rootObj -Name $RootKey -Value ([pscustomobject]@{})
  }

  Set-JsonMember -Obj $rootObj.$RootKey -Name $ServerName -Value $ServerEntry
  $jsonOut = $rootObj | ConvertTo-Json -Depth 12
  [System.IO.File]::WriteAllText($ConfigPath, $jsonOut + "`n", (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "Registered MCP server '$ServerName' -> $ConfigPath" -ForegroundColor Green
}

function Upsert-CodexTomlServer {
  param(
    [string]$ConfigPath,
    [string]$DistPath
  )

  $block = @"
[mcp_servers.wizbroom]
command = "node"
args = ["$DistPath"]
"@.TrimEnd()

  if ($DryRun) {
    Write-Host "[DryRun] Would upsert [mcp_servers.wizbroom] in $ConfigPath" -ForegroundColor DarkGray
    return
  }

  $parent = Split-Path $ConfigPath -Parent
  if ($parent -and -not (Test-Path -LiteralPath $parent)) {
    New-Item -ItemType Directory -Path $parent -Force | Out-Null
  }

  $existing = ''
  if (Test-Path -LiteralPath $ConfigPath) {
    $existing = Get-Content -LiteralPath $ConfigPath -Raw -Encoding UTF8
    if (-not $existing) { $existing = '' }
  }

  $pattern = '(?ms)^\[mcp_servers\.wizbroom\]\r?\n.*?(?=^\[|\z)'
  if ([regex]::IsMatch($existing, $pattern)) {
    $updated = [regex]::Replace($existing, $pattern, ($block + "`r`n`r`n"))
  } else {
    $sep = if ($existing.Trim().Length -gt 0) { "`r`n`r`n" } else { '' }
    $updated = $existing.TrimEnd() + $sep + $block + "`r`n"
  }

  [System.IO.File]::WriteAllText($ConfigPath, $updated, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "Registered Codex MCP server -> $ConfigPath" -ForegroundColor Green
}

Ensure-Command -Name 'node' -Hint 'Install Node.js 20+ from https://nodejs.org/.'
Ensure-Command -Name 'npm' -Hint 'Install Node.js 20+ from https://nodejs.org/.'

Write-Host '=== 1. Building wizbroom MCP server ===' -ForegroundColor Cyan
if ($DryRun) {
  Write-Host "[DryRun] Would run 'npm install' and 'npm run build' in $McpDir" -ForegroundColor DarkGray
} else {
  Push-Location $McpDir
  try {
    & npm install
    if ($LASTEXITCODE -ne 0) { throw "npm install failed with exit code $LASTEXITCODE" }
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw "npm run build failed with exit code $LASTEXITCODE" }
  } finally {
    Pop-Location
  }
  if (-not (Test-Path -LiteralPath $DistIndex)) {
    throw "Expected compiled MCP server at $DistIndex, but it was not produced."
  }
}

Write-Host '=== 2. Checking / Installing WizTree ===' -ForegroundColor Cyan
$shouldInstallWizTree = (-not $SkipWizTree) -or $InstallWizTree
if (-not $shouldInstallWizTree) {
  Write-Host 'Skipping WizTree installation (-SkipWizTree specified).' -ForegroundColor DarkGray
} else {
  $wizCandidates = @(
    "$env:ProgramFiles\WizTree\WizTree64.exe",
    "$env:ProgramFiles\WizTree\WizTree.exe",
    "${env:ProgramFiles(x86)}\WizTree\WizTree64.exe",
    "${env:ProgramFiles(x86)}\WizTree\WizTree.exe",
    "$env:LOCALAPPDATA\Programs\WizTree\WizTree64.exe",
    "$env:LOCALAPPDATA\Programs\WizTree\WizTree.exe"
  )
  $foundWiz = $wizCandidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1
  if ($foundWiz) {
    Write-Host "WizTree already installed: $foundWiz" -ForegroundColor Green
  } elseif ($DryRun) {
    Write-Host '[DryRun] Would install WizTree via winget (AntibodySoftware.WizTree)' -ForegroundColor DarkGray
  } elseif (Get-Command 'winget' -ErrorAction SilentlyContinue) {
    Write-Host 'Installing WizTree via winget (AntibodySoftware.WizTree)...' -ForegroundColor Cyan
    & winget install --id AntibodySoftware.WizTree -e --accept-source-agreements --accept-package-agreements
    if ($LASTEXITCODE -ne 0) {
      Write-Warning "winget exited with $LASTEXITCODE. You can install WizTree manually from https://diskanalyzer.com/ or retry via the install_wiztree MCP tool."
    }
  } else {
    Write-Warning 'winget was not found on PATH. Install WizTree manually from https://diskanalyzer.com/ (wizbroom still works in fallback mode without WizTree).'
  }
}

Write-Host "=== 3. Installing skill & MCP server for target '$Target' ===" -ForegroundColor Cyan

if ($Target -in @('all', 'antigravity')) {
  $agyPluginDir = Join-Path $env:USERPROFILE '.gemini\config\plugins\wizbroom'
  if ($DryRun) {
    Write-Host "[DryRun] Would install Antigravity plugin bundle -> $agyPluginDir" -ForegroundColor DarkGray
  } else {
    New-Item -ItemType Directory -Path $agyPluginDir -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $RepoRoot 'plugin.json') -Destination (Join-Path $agyPluginDir 'plugin.json') -Force
    Copy-Item -LiteralPath (Join-Path $RepoRoot 'README.md') -Destination (Join-Path $agyPluginDir 'README.md') -Force
    Copy-SkillFolder (Join-Path $agyPluginDir 'skills\clean')

    $agyPluginMcp = [pscustomobject]@{
      mcpServers = [pscustomobject]@{
        wizbroom = [pscustomobject]@{
          command = 'node'
          args    = @($DistIndex)
        }
      }
    }
    $agyMcpPath = Join-Path $agyPluginDir 'mcp_config.json'
    [System.IO.File]::WriteAllText(
      $agyMcpPath,
      (($agyPluginMcp | ConvertTo-Json -Depth 8) + "`n"),
      (New-Object System.Text.UTF8Encoding($false))
    )
    Write-Host "Installed Antigravity plugin -> $agyPluginDir" -ForegroundColor Green
    Write-Host '  Note: Open Customizations -> wizbroom (customization://wizbroom) or restart Antigravity to enable the plugin.' -ForegroundColor Yellow
  }
}

if ($Target -in @('all', 'claude')) {
  Copy-SkillFolder (Join-Path $env:USERPROFILE '.claude\skills\clean')
  $claudeCmdDir = Join-Path $env:USERPROFILE '.claude\commands'
  $claudeCmdDst = Join-Path $claudeCmdDir 'clean.md'
  if ($DryRun) {
    Write-Host "[DryRun] Would copy /clean command -> $claudeCmdDst" -ForegroundColor DarkGray
  } else {
    New-Item -ItemType Directory -Path $claudeCmdDir -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $RepoRoot '.claude\commands\clean.md') -Destination $claudeCmdDst -Force
    Write-Host "Installed Claude Code /clean command -> $claudeCmdDst" -ForegroundColor Green
  }

  if (Get-Command 'claude' -ErrorAction SilentlyContinue) {
    if ($DryRun) {
      Write-Host "[DryRun] Would register Claude MCP server via 'claude mcp add -s user wizbroom -- node $DistIndex'" -ForegroundColor DarkGray
    } else {
      try { & claude mcp remove -s user wizbroom 2>$null | Out-Null } catch {}
      & claude mcp add -s user wizbroom -- node $DistIndex
      if ($LASTEXITCODE -eq 0) {
        Write-Host 'Registered Claude Code MCP server via claude CLI.' -ForegroundColor Green
      } else {
        Write-Warning 'claude mcp add failed; falling back to ~/.claude.json.'
        $claudeEntry = [pscustomobject]@{ type = 'stdio'; command = 'node'; args = @($DistIndex) }
        Merge-JsonMcpServer -ConfigPath (Join-Path $env:USERPROFILE '.claude.json') -RootKey 'mcpServers' -ServerName 'wizbroom' -ServerEntry $claudeEntry
      }
    }
  } else {
    $claudeEntry = [pscustomobject]@{ type = 'stdio'; command = 'node'; args = @($DistIndex) }
    Merge-JsonMcpServer -ConfigPath (Join-Path $env:USERPROFILE '.claude.json') -RootKey 'mcpServers' -ServerName 'wizbroom' -ServerEntry $claudeEntry
  }
}

if ($Target -in @('all', 'codex')) {
  Copy-SkillFolder (Join-Path $env:USERPROFILE '.agents\skills\clean')
  Upsert-CodexTomlServer -ConfigPath (Join-Path $env:USERPROFILE '.codex\config.toml') -DistPath $DistIndex
}

if ($Target -in @('all', 'copilot')) {
  Copy-SkillFolder (Join-Path $env:USERPROFILE '.copilot\skills\clean')

  $vsCodeUserDirs = @(
    (Join-Path $env:APPDATA 'Code\User'),
    (Join-Path $env:APPDATA 'Code - Insiders\User')
  )
  $promptSrc = Join-Path $RepoRoot '.github\prompts\clean.prompt.md'
  $copilotEntry = [pscustomobject]@{ type = 'stdio'; command = 'node'; args = @($DistIndex) }

  for ($i = 0; $i -lt $vsCodeUserDirs.Count; $i++) {
    $userDir = $vsCodeUserDirs[$i]
    # Always write standard VS Code User config; only write Insiders if it exists
    if ($i -eq 1 -and -not (Test-Path -LiteralPath $userDir)) {
      continue
    }
    $promptsDir = Join-Path $userDir 'prompts'
    $promptDst = Join-Path $promptsDir 'clean.prompt.md'
    if ($DryRun) {
      Write-Host "[DryRun] Would copy Copilot prompt -> $promptDst" -ForegroundColor DarkGray
    } else {
      New-Item -ItemType Directory -Path $promptsDir -Force | Out-Null
      Copy-Item -LiteralPath $promptSrc -Destination $promptDst -Force
      Write-Host "Installed Copilot /clean prompt -> $promptDst" -ForegroundColor Green
    }
    Merge-JsonMcpServer -ConfigPath (Join-Path $userDir 'mcp.json') -RootKey 'servers' -ServerName 'wizbroom' -ServerEntry $copilotEntry
  }
}

Write-Host "`nwizbroom setup complete! Type /clean in your agent chat to sweep your drive." -ForegroundColor Cyan
