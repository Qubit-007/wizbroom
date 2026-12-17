---
description: Sweep bloated dev caches, GPU shader caches, temp files, and uninstalled game leftovers using WizTree.
---

Follow the `/clean` playbook in `skills/clean/SKILL.md`:
1. Call `check_wiztree` to verify if WizTree is installed (ask before calling `install_wiztree` if missing).
2. Run `find_cleanup_candidates` (and optionally `scan_disk_wiztree` on `C:\` for a full drive breakdown).
3. Inspect any unfamiliar or uninstalled game folder with `inspect_path` so game saves or personal files are never deleted.
4. Present a grouped summary table and wait for user approval before calling `delete_paths` with `confirm: true`.
