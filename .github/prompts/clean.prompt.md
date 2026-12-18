---
description: Sweep bloated dev caches, GPU shader caches, temp files, and uninstalled game leftovers using WizTree.
agent: agent
---

Follow the `/clean` playbook using the `wizbroom` MCP tools (and read `~/.copilot/skills/clean/SKILL.md` if available):

1. Call `check_wiztree`. If WizTree is not installed (`installed: false`), ask the user if they want to install it via `install_wiztree` (`confirm: true`), or proceed with `find_cleanup_candidates`.
2. Call `find_cleanup_candidates` (`include_dev_artifacts: true`, `min_size_mb: 100`). If the user asked for a full drive breakdown, also call `scan_disk_wiztree`.
3. Before recommending any `uninstalled_game_leftover` or unfamiliar folder, call `inspect_path` to confirm it contains caches/debug symbols rather than game saves (`.sav`, `.ess`, `.fos`) or personal work.
4. Present a grouped preview table (**Safe Caches**, **Dev Build Artifacts**, **Uninstalled Game Leftovers**, **Large Items for Review**) and ask the user which paths to remove.
5. Wait for explicit confirmation before calling `delete_paths` with `confirm: true` (default `use_recycle_bin: true` unless permanent deletion is requested).
6. Summarize freed space per item, skipped/locked files, and updated drive free space.
