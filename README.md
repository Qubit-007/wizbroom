# wizbroom

> Sweeps your 8 GB Cargo `target/` folders, forgotten `pip` wheels, 2019 NVIDIA shader caches, and uninstalled Steam leftovers using **WizTree** — right from `/clean` in **Antigravity**, **Claude Code**, **OpenAI Codex**, and **GitHub Copilot**.

Built with **Antigravity**.

---

## Install via Your AI Agent (Just Paste This Repo Link)

Anyone can install `wizbroom` (the MCP server, **WizTree**, and the `/clean` skill) simply by pasting this repository link into their AI coding agent and sending:

> **Prompt for your agent:**  
> `Install wizbroom from https://github.com/Qubit-007/wizbroom — clone it to %USERPROFILE%\.wizbroom and run scripts\install.ps1 (building the MCP server, installing WizTree, and adding the /clean skill and MCP server to my agent).`

### What `install.ps1` Automates for Each Agent

| Agent | `/clean` Skill & Command Installed To | MCP Server Registered In |
| :--- | :--- | :--- |
| **Antigravity** | `%USERPROFILE%\.gemini\config\plugins\wizbroom\` (`plugin.json` + `skills/clean/`) | `%USERPROFILE%\.gemini\config\plugins\wizbroom\mcp_config.json` |
| **Claude Code** | `%USERPROFILE%\.claude\skills\clean\` + `%USERPROFILE%\.claude\commands\clean.md` | `claude mcp add -s user wizbroom ...` (or `%USERPROFILE%\.claude.json`) |
| **OpenAI Codex** | `%USERPROFILE%\.agents\skills\clean\` | `%USERPROFILE%\.codex\config.toml` (`[mcp_servers.wizbroom]`) |
| **GitHub Copilot** | `%APPDATA%\Code\User\prompts\clean.prompt.md` + `%USERPROFILE%\.copilot\skills\clean\` | `%APPDATA%\Code\User\mcp.json` (`servers.wizbroom`) |

After installation, reload/restart your agent session (or enable `wizbroom` under **Customizations** in Antigravity), then type `/clean` in chat.

---

## One-Line Manual Install (Windows PowerShell)

```powershell
git clone https://github.com/Qubit-007/wizbroom.git "$env:USERPROFILE\.wizbroom"
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.wizbroom\scripts\install.ps1"
```

Or target a single agent (and pass `-SkipWizTree` if you already manage WizTree yourself or want fallback-only mode):

```powershell
.\scripts\install.ps1 -Target antigravity   # or claude | codex | copilot | all
.\scripts\install.ps1 -Target claude -SkipWizTree
```

You can also use the bootstrapper directly inside an existing script:

```powershell
.\scripts\bootstrap.ps1 -Target all
```

---

## What It Does

- **WizTree MFT Integration (`scan_disk_wiztree`)**: Drives `WizTree64.exe /export=...` to pinpoint the biggest disk hogs on NTFS drives in seconds.
- **Self-Installing (`check_wiztree` / `install_wiztree`)**: Detects whether WizTree is installed, and with your approval installs it automatically via `winget install --id AntibodySoftware.WizTree`.
- **Smart Cache & Leftover Radar (`find_cleanup_candidates`)**: Works even without elevation or WizTree—scans:
  - **Dev caches**: `pip`, `uv`, `npm-cache`, `pnpm`, `Yarn`, `NuGet`, `Gradle`, `Maven`, `HuggingFace`, Cargo `target/`, `node_modules/`
  - **GPU & OS caches**: NVIDIA `DXCache` / `GLCache` / `ComputeCache`, AMD `DxCache`, `D3DSCache`, `CrashDumps`, `AppData\Local\Temp`
  - **Uninstalled Steam leftovers**: Cross-checks `steamapps\libraryfolders.vdf` + `appmanifest_*.acf` against `steamapps\common\*`
- **Look Before You Sweep (`inspect_path`)**: Checks largest files inside any unfamiliar or uninstalled game folder for save files (`.sav`, `.ess`, `.fos`, etc.) before recommending deletion.
- **Hard Guardrails (`delete_paths`)**:
  - Defaults to `confirm: false` (dry run) and `use_recycle_bin: true`.
  - Refuses to delete drive roots, `C:\Windows`, restore points, `pagefile.sys`, `Package Cache`, `%USERPROFILE%`, `Downloads`, `Documents`, `OneDrive` roots, `.git`, `.ssh`, `.cargo\bin`, or `.rustup`.

---

## MCP Tools Exposed

| Tool | Purpose |
| :--- | :--- |
| `check_wiztree` | Checks if WizTree is installed, `winget` availability, and admin elevation. |
| `install_wiztree` | Dry-run or confirmed `winget` installation of `AntibodySoftware.WizTree`. |
| `scan_disk_wiztree` | Runs WizTree CLI CSV export and returns top space consumers sorted by allocated bytes. |
| `find_cleanup_candidates` | Scans known dev/GPU/temp caches, Cargo `target/`, `node_modules/`, and uninstalled Steam folders. |
| `inspect_path` | Lists size, file count, safety status, and largest files inside a path (detects game saves). |
| `delete_paths` | Dry-run (`confirm=false`) or Recycle-Bin/permanent deletion with strict safety guardrails. |

---

## Development & Tests

```powershell
cd mcp-server
npm install
npm run build
npm test
```

License: [MIT](./LICENSE)
