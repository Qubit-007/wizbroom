# wizbroom

> Sweeps your 8 GB Cargo `target/` folders, forgotten `pip` wheels, 2019 NVIDIA shader caches, and uninstalled Steam leftovers using **WizTree** — right from `/clean` in **Antigravity**, **Claude Code**, **OpenAI Codex**, and **GitHub Copilot**.

Built with **Antigravity**.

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

## Quickstart (Windows)

```powershell
git clone https://github.com/<your-username>/wizbroom.git
cd wizbroom

# Build the MCP server, install the /clean skill, and optionally install WizTree
.\scripts\install.ps1 -InstallWizTree
```

Or install for a single agent:

```powershell
.\scripts\install.ps1 -Target antigravity   # or claude | codex | copilot
```

---

## Agent Setup

### Antigravity
- Ships with `plugin.json`, `mcp_config.json`, `AGENTS.md`, and `skills/clean/SKILL.md`.
- Or add globally to `~/.gemini/config/mcp_config.json` (see [configs/antigravity.mcp.json](./configs/antigravity.mcp.json)).

### Claude Code
- Ships with `.claude-plugin/plugin.json`, `.mcp.json`, and `.claude/commands/clean.md` (`/clean`).
- Register globally with:
  ```powershell
  claude mcp add wizbroom -- node "C:/path/to/wizbroom/mcp-server/dist/index.js"
  ```

### OpenAI Codex CLI
- Reads `AGENTS.md` and `skills/clean/SKILL.md` (copied to `~/.agents/skills/clean` by `install.ps1`).
- Add `[mcp_servers.wizbroom]` to `~/.codex/config.toml` (see [configs/codex.config.toml](./configs/codex.config.toml)).

### GitHub Copilot (VS Code)
- Ships with `.github/copilot-instructions.md` and [configs/copilot.mcp.json](./configs/copilot.mcp.json) for `.vscode/mcp.json`.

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
