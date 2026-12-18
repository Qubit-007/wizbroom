# wizbroom — Agent Instructions

`wizbroom` is a WizTree-powered MCP server and universal `/clean` skill for safely reclaiming disk space on Windows across **Antigravity**, **Claude Code**, **OpenAI Codex**, and **GitHub Copilot**.

## Agent Self-Install Protocol
If a user asks you to install `wizbroom` from `https://github.com/Qubit-007/wizbroom` (or if you are setting it up on a new machine):
1. Clone `https://github.com/Qubit-007/wizbroom.git` into `%USERPROFILE%\.wizbroom` (if not already cloned locally).
2. Run `powershell -ExecutionPolicy Bypass -File "%USERPROFILE%\.wizbroom\scripts\install.ps1" -Target <agent>` where `<agent>` is `antigravity`, `claude`, `codex`, `copilot`, or `all`.
   - This automatically builds `mcp-server`, installs **WizTree** via `winget` (`AntibodySoftware.WizTree`, pass `-SkipWizTree` to skip), installs the `/clean` skill, and registers the `wizbroom` MCP server globally for the target agent.
3. Tell the user to reload/restart their agent session (or enable `[wizbroom](customization://wizbroom)` in Antigravity) so the new MCP tools and `/clean` command load cleanly.

## Core Safety Rules
- **Never delete without user confirmation.** Always preview candidates first (`delete_paths` defaults to `confirm: false`).
- **Inspect before removing game or project folders.** Call `inspect_path` on `uninstalled_game_leftover` or `review_required` items to confirm they do not contain saves or personal projects.
- **Respect protected paths.** Never attempt to delete Windows OS folders, restore points, `Downloads`, `Documents`, `OneDrive` roots, `.git`, `.ssh`, or active toolchains (`.cargo/bin`, `.rustup/toolchains`).
- **Use the skill playbook.** When the user runs `/clean` or asks to free disk space, read and follow `skills/clean/SKILL.md`.
