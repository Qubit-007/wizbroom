# GitHub Copilot Instructions — wizbroom

## Self-Install Protocol
If the user asks you to install `wizbroom` from `https://github.com/Qubit-007/wizbroom`:
1. Clone `https://github.com/Qubit-007/wizbroom.git` into `%USERPROFILE%\.wizbroom` (or run inside the existing clone).
2. Run `powershell -ExecutionPolicy Bypass -File "scripts\install.ps1" -Target copilot` (builds `mcp-server`, installs WizTree via `winget`, installs `.github\prompts\clean.prompt.md` + `~/.copilot/skills/clean`, and registers `wizbroom` in `%APPDATA%\Code\User\mcp.json`).
3. Ask the user to reload VS Code / restart Copilot Chat so the `wizbroom` MCP tools and `/clean` prompt become active.

## Cleanup Workflow (`/clean`)
When the user asks to clean disk space, run `/clean`, or find large caches:
1. Read `skills/clean/SKILL.md` and `skills/clean/references/cleanup-catalog.md`.
2. Use the `wizbroom` MCP tools (`check_wiztree`, `install_wiztree`, `scan_disk_wiztree`, `find_cleanup_candidates`, `inspect_path`, `delete_paths`).
3. Always verify uninstalled game folders or unfamiliar directories with `inspect_path` before recommending deletion.
4. Never call `delete_paths` with `confirm: true` until the user explicitly approves the exact list of paths.
