# wizbroom — Agent Instructions

`wizbroom` is a WizTree-powered MCP server and universal `/clean` skill for safely reclaiming disk space on Windows across **Antigravity**, **Claude Code**, **OpenAI Codex**, and **GitHub Copilot**.

## Core Safety Rules
- **Never delete without user confirmation.** Always preview candidates first (`delete_paths` defaults to `confirm: false`).
- **Inspect before removing game or project folders.** Call `inspect_path` on `uninstalled_game_leftover` or `review_required` items to confirm they do not contain saves or personal projects.
- **Respect protected paths.** Never attempt to delete Windows OS folders, restore points, `Downloads`, `Documents`, `OneDrive` roots, `.git`, `.ssh`, or active toolchains (`.cargo/bin`, `.rustup/toolchains`).
- **Use the skill playbook.** When the user runs `/clean` or asks to free disk space, read and follow `skills/clean/SKILL.md`.
