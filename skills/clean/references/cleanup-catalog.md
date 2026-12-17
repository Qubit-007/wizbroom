# Cleanup Catalog & Safety Reference

## Safe Caches (`safe_cache`)
These regenerate automatically when needed (first game launch or next package install may be slightly slower):

| Category | Typical Windows Path | Notes |
| :--- | :--- | :--- |
| Python `pip` cache | `%LOCALAPPDATA%\pip` | Downloaded wheels & HTTP cache (`pip cache purge`). |
| `uv` cache | `%LOCALAPPDATA%\uv\cache` | Python `uv` package cache. |
| `npm` cache | `%LOCALAPPDATA%\npm-cache` | Tarball/integrity cache. |
| `pnpm` store | `%LOCALAPPDATA%\pnpm\store` | Content-addressable store (re-downloads if deleted). |
| `yarn` cache | `%LOCALAPPDATA%\Yarn\Cache` | Yarn v1/berry cache. |
| NuGet cache | `%USERPROFILE%\.nuget\packages` | .NET restored packages. |
| Gradle cache | `%USERPROFILE%\.gradle\caches` | Java/Android build cache. |
| NVIDIA DX/GL/Compute | `%LOCALAPPDATA%\NVIDIA\DXCache`, `GLCache`, `%APPDATA%\NVIDIA\ComputeCache`, `%USERPROFILE%\AppData\LocalLow\NVIDIA\DXCache` | Compiled GPU shaders; in-use files are locked & skipped. |
| AMD shader cache | `%LOCALAPPDATA%\AMD\DxCache` | Compiled AMD GPU shaders. |
| DirectX shader cache | `%LOCALAPPDATA%\D3DSCache` | Windows D3D shader cache. |
| User Temp | `%LOCALAPPDATA%\Temp` | Temporary installer/app files (locked files skipped). |
| Crash Dumps | `%LOCALAPPDATA%\CrashDumps` | `.dmp` crash dumps from crashed apps/games. |
| HuggingFace cache | `%USERPROFILE%\.cache\huggingface` | Downloaded ML model weights (large!). |

## Dev Build Artifacts (`dev_build_artifact`)
- **Rust `target/`**: Identified only when a sibling `Cargo.toml` exists. Safe to remove if you are not actively compiling that project; rebuilds on next `cargo build`/`cargo test`.
- **Node `node_modules/`**: Identified only when a sibling `package.json` exists. Safe to remove on dormant projects; restores via `npm install`.

## Uninstalled Game Leftovers (`uninstalled_game_leftover`)
- Detected by reading `steamapps\libraryfolders.vdf` and checking `steamapps\appmanifest_*.acf`.
- A folder in `steamapps\common\*` with **no** matching `installdir` in any `appmanifest_*.acf` is flagged as a candidate, then verified with `inspect_path` before deletion so personal saves or screenshots are never removed.

## Strictly Protected Paths (Never Deleted by `wizbroom`)
- Drive roots (`C:\`, `D:\`, etc.)
- `C:\Windows`, `System Volume Information`, `$Recycle.Bin`, `Recovery`, `Boot`, `PerfLogs`
- `pagefile.sys`, `hiberfil.sys`, `swapfile.sys`, `bootmgr`
- `C:\ProgramData\Microsoft`, `C:\ProgramData\Package Cache`
- `C:\Program Files\WindowsApps`, `Windows Defender`, `WindowsPowerShell`, etc.
- `%USERPROFILE%` root and top-level `Documents` / `Documentos` / `Desktop` / `Downloads` / `Pictures` / `Music` / `Videos` / `OneDrive`
- `.git`, `.ssh`, `.gnupg`, `.aws`, `.cargo\bin`, `.rustup\toolchains`
