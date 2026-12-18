---
description: Sweep bloated dev caches, GPU shader caches, temp files, and uninstalled game leftovers using WizTree.
---

Follow the `/clean` playbook (also installed at `~/.claude/skills/clean/SKILL.md`):

1. **Check WizTree Availability**:
   - Call `check_wiztree`.
   - If WizTree is missing (`installed: false`), tell the user and ask if they want to install it via `winget` (`install_wiztree` with `confirm: true`), or proceed directly with `find_cleanup_candidates`.
2. **Scan for Bloat & Candidates**:
   - Call `find_cleanup_candidates` (`include_dev_artifacts: true`, `min_size_mb: 100` by default).
   - If the user asks for a full drive breakdown or top space hogs, also call `scan_disk_wiztree` on the target drive (e.g. `C:\`).
3. **Inspect Before Recommending Deletion**:
   - For every `uninstalled_game_leftover` or `review_required` folder, call `inspect_path` to verify its largest files are caches/symbols/binaries—**never** game saves (`.sav`, `.ess`, `.fos`) or personal projects.
4. **Present a Grouped Preview Table**:
   - Group candidates into **Safe Caches**, **Dev Build Artifacts**, **Uninstalled Game Leftovers**, and **Large Items for Review**, and ask the user which exact paths to delete.
5. **Execute Approved Deletion**:
   - Only after explicit user confirmation, call `delete_paths` with `confirm: true` (`use_recycle_bin: true` by default unless the user asks to permanently delete).
6. **Report Results**:
   - Summarize freed size per item, any locked/skipped files, and updated drive free space.
