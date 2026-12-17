---
name: clean
description: >-
  Use this skill when the user invokes /clean, asks to free up disk space, or
  wants to find and remove bloated caches (Cargo target/, pip, npm, NVIDIA
  shader caches, Temp, CrashDumps) and uninstalled game leftovers using WizTree.
---

# `/clean` — WizTree Disk Sweeper

Safely locate and sweep multi-gigabyte caches, build artifacts, and uninstalled game leftovers on Windows using the `wizbroom` MCP server.

For a detailed list of recognized caches and strictly protected folders, see [cleanup-catalog.md](./references/cleanup-catalog.md).

## Playbook

### 1. Check WizTree Availability
- Call `check_wiztree`.
- If WizTree is not installed (`installed: false`):
  - Tell the user WizTree is not installed and ask if they want to install it via `winget` (`AntibodySoftware.WizTree`).
  - If they approve, call `install_wiztree` with `confirm: true`.
  - If they decline (or `winget` is unavailable), proceed using `find_cleanup_candidates` directly (it scans known caches and Steam folders using Node.js without WizTree).

### 2. Scan for Bloat & Candidates
- Call `find_cleanup_candidates` (with `include_dev_artifacts: true` and `min_size_mb: 100` by default, or the user's requested threshold).
- If the user asked for a full drive breakdown, top space hogs, or items over a specific size (e.g., `> 2 GB`), also call `scan_disk_wiztree` on the target drive (e.g., `C:\`) with `min_size_mb: 500`.
  - Note: WizTree's fastest MFT mode requires an elevated shell (`isElevated: true`). When running non-elevated, `scan_disk_wiztree` falls back to `/admin=0` or returns a clear note so you can combine it with `find_cleanup_candidates`.

### 3. Inspect Before Recommending Deletion
- Never blindly recommend deleting an unfamiliar folder or an `uninstalled_game_leftover`.
- For every `uninstalled_game_leftover` or `review_required` item you plan to suggest:
  - Call `inspect_path` on it to check its largest files.
  - Verify it contains shader caches, `.pdb` symbols, or leftover binaries—**not** game saves (`.sav`, `.ess`, `.fos`) or personal work.

### 4. Present a Grouped Preview Table
Group findings clearly by safety tier and ask the user which items to remove:
1. **Safe Caches** (`safe_cache`): `pip`, `npm-cache`, `pnpm`, `NVIDIA DXCache/GLCache/ComputeCache`, `Temp`, `CrashDumps`.
2. **Dev Build Artifacts** (`dev_build_artifact`): Rust `target/`, `node_modules/` (rebuilt on next build/install).
3. **Uninstalled Game Leftovers** (`uninstalled_game_leftover`): Steam folders with no active `appmanifest_*.acf`, verified via `inspect_path`.
4. **Large Items for Review** (`review_required`): Anything large that needs explicit user judgment.

### 5. Execute Approved Deletion
- Wait for explicit user confirmation on which paths to remove.
- Call `delete_paths` with `confirm: true` (default `use_recycle_bin: true`; use `use_recycle_bin: false` only when the user asks to bypass the Recycle Bin for multi-GB caches).
- `delete_paths` automatically enforces safety blocks (never deletes Windows OS folders, restore points, `Downloads`, `Documents`, `.git`, `.ssh`, or `.cargo/bin`) and gracefully skips files locked by running apps.

### 6. Report Results
Summarize:
- Exact size freed per item
- Any skipped/locked files
- Updated drive free space (`before` -> `after`)
