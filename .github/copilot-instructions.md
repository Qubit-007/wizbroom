# GitHub Copilot Instructions — wizbroom

When the user asks to clean disk space, run `/clean`, or find large caches:
1. Read `skills/clean/SKILL.md` and `skills/clean/references/cleanup-catalog.md`.
2. Use the `wizbroom` MCP tools (`check_wiztree`, `install_wiztree`, `scan_disk_wiztree`, `find_cleanup_candidates`, `inspect_path`, `delete_paths`).
3. Always verify uninstalled game folders or unfamiliar directories with `inspect_path` before recommending deletion.
4. Never call `delete_paths` with `confirm: true` until the user explicitly approves the exact list of paths.
