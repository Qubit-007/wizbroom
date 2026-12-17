import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { checkPathSafety, formatBytes, normalizeWinPath } from './safety.js';

const execFileAsync = promisify(execFile);

export type CleanupSafety =
  | 'safe_cache'
  | 'dev_build_artifact'
  | 'uninstalled_game_leftover'
  | 'review_required';

export interface CleanupCandidate {
  path: string;
  category: string;
  safety: CleanupSafety;
  sizeBytes: number;
  sizeHuman: string;
  fileCount: number;
  reason: string;
  sampleFiles?: string[];
}

export interface DriveSpaceInfo {
  drive: string;
  totalBytes: number;
  totalHuman: string;
  freeBytes: number;
  freeHuman: string;
  usedBytes: number;
  usedHuman: string;
}

export interface PathInspection {
  path: string;
  exists: boolean;
  isDirectory: boolean;
  safetyCheck: { allowed: boolean; reason?: string };
  sizeBytes: number;
  sizeHuman: string;
  fileCount: number;
  topFiles: { path: string; sizeBytes: number; sizeHuman: string }[];
  containsSaveLikeFiles: boolean;
}

export interface DeleteResultItem {
  path: string;
  status: 'deleted' | 'dry_run' | 'blocked' | 'missing' | 'partial_or_locked' | 'error';
  freedBytes: number;
  freedHuman: string;
  message: string;
}

export interface DeleteSummary {
  confirm: boolean;
  useRecycleBin: boolean;
  totalFreedBytes: number;
  totalFreedHuman: string;
  results: DeleteResultItem[];
  driveSpaceAfter?: DriveSpaceInfo | null;
}

export async function getDriveSpace(driveLetter = 'C'): Promise<DriveSpaceInfo | null> {
  const cleanLetter = driveLetter.replace(/[^a-zA-Z]/g, '').slice(0, 1).toUpperCase() || 'C';
  try {
    const stats = await fs.promises.statfs(`${cleanLetter}:\\`);
    const totalBytes = stats.bsize * stats.blocks;
    const freeBytes = stats.bsize * stats.bavail;
    const usedBytes = Math.max(0, totalBytes - freeBytes);
    return {
      drive: `${cleanLetter}:`,
      totalBytes,
      totalHuman: formatBytes(totalBytes),
      freeBytes,
      freeHuman: formatBytes(freeBytes),
      usedBytes,
      usedHuman: formatBytes(usedBytes),
    };
  } catch {
    return null;
  }
}

interface DirStats {
  sizeBytes: number;
  fileCount: number;
  topFiles: { path: string; sizeBytes: number }[];
}

async function collectDirStats(targetPath: string, topN = 10): Promise<DirStats> {
  let sizeBytes = 0;
  let fileCount = 0;
  const topFiles: { path: string; sizeBytes: number }[] = [];

  async function walk(current: string): Promise<void> {
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const full = path.win32.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile()) {
        try {
          const st = await fs.promises.stat(full);
          sizeBytes += st.size;
          fileCount++;
          if (topN > 0) {
            if (topFiles.length < topN) {
              topFiles.push({ path: full, sizeBytes: st.size });
              topFiles.sort((a, b) => b.sizeBytes - a.sizeBytes);
            } else if (st.size > topFiles[topFiles.length - 1].sizeBytes) {
              topFiles[topFiles.length - 1] = { path: full, sizeBytes: st.size };
              topFiles.sort((a, b) => b.sizeBytes - a.sizeBytes);
            }
          }
        } catch {
          // Ignore inaccessible files
        }
      }
    }
  }

  try {
    const st = await fs.promises.stat(targetPath);
    if (st.isFile()) {
      return {
        sizeBytes: st.size,
        fileCount: 1,
        topFiles: [{ path: targetPath, sizeBytes: st.size }],
      };
    }
    if (st.isDirectory()) {
      await walk(targetPath);
    }
  } catch {
    // Missing or inaccessible
  }

  return { sizeBytes, fileCount, topFiles };
}

export function dedupePathsCaseInsensitive(paths: string[]): string[] {
  const byLower = new Map<string, string>();
  for (const p of paths) {
    const normalized = normalizeWinPath(p);
    byLower.set(normalized.toLowerCase(), normalized);
  }
  return [...byLower.values()];
}

async function findSteamRoots(): Promise<string[]> {
  const rawRoots: string[] = [];
  const defaultSteam = 'C:\\Program Files (x86)\\Steam';

  try {
    const { stdout } = await execFileAsync(
      'reg.exe',
      ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'],
      { timeout: 4000 },
    );
    const match = stdout.match(/SteamPath\s+REG_SZ\s+(.+)/i);
    if (match?.[1]) {
      const p = match[1].trim().replace(/\//g, '\\');
      if (fs.existsSync(p)) rawRoots.push(p);
    }
  } catch {
    // Fall back to default Steam path
  }

  if (fs.existsSync(defaultSteam)) {
    rawRoots.push(defaultSteam);
  }

  const roots = dedupePathsCaseInsensitive(rawRoots);
  const rawLibs: string[] = [...roots];
  for (const root of roots) {
    const vdfPath = path.win32.join(root, 'steamapps', 'libraryfolders.vdf');
    if (fs.existsSync(vdfPath)) {
      try {
        const text = await fs.promises.readFile(vdfPath, 'utf8');
        for (const line of text.split(/\r?\n/)) {
          const m = line.match(/"path"\s+"([^"]+)"/i);
          if (m?.[1]) {
            const libPath = m[1].replace(/\\\\/g, '\\');
            if (fs.existsSync(libPath)) rawLibs.push(libPath);
          }
        }
      } catch {
        // Ignore unreadable VDF
      }
    }
  }

  return dedupePathsCaseInsensitive(rawLibs);
}

export async function findSteamLeftovers(minSizeBytes: number): Promise<CleanupCandidate[]> {
  const candidates: CleanupCandidate[] = [];
  const libs = await findSteamRoots();

  for (const lib of libs) {
    const steamApps = path.win32.join(lib, 'steamapps');
    const commonDir = path.win32.join(steamApps, 'common');
    if (!fs.existsSync(commonDir)) continue;

    const installedDirs = new Set<string>(['steamworks shared']);
    try {
      const entries = await fs.promises.readdir(steamApps);
      for (const file of entries) {
        if (/^appmanifest_\d+\.acf$/i.test(file)) {
          const content = await fs.promises.readFile(
            path.win32.join(steamApps, file),
            'utf8',
          );
          const dirMatch = content.match(/"installdir"\s+"([^"]+)"/i);
          if (dirMatch?.[1]) {
            installedDirs.add(dirMatch[1].trim().toLowerCase());
          }
        }
      }
    } catch {
      continue;
    }

    try {
      const commonEntries = await fs.promises.readdir(commonDir, { withFileTypes: true });
      for (const entry of commonEntries) {
        if (!entry.isDirectory()) continue;
        if (installedDirs.has(entry.name.toLowerCase())) continue;

        const fullPath = path.win32.join(commonDir, entry.name);
        const stats = await collectDirStats(fullPath, 5);
        if (stats.sizeBytes < minSizeBytes) continue;

        candidates.push({
          path: fullPath,
          category: 'Steam Uninstalled Leftover',
          safety: 'uninstalled_game_leftover',
          sizeBytes: stats.sizeBytes,
          sizeHuman: formatBytes(stats.sizeBytes),
          fileCount: stats.fileCount,
          reason: `No active appmanifest_*.acf references "${entry.name}". Inspect files before deleting to confirm no saves remain.`,
          sampleFiles: stats.topFiles.map(
            (f) => `${path.win32.basename(f.path)} (${formatBytes(f.sizeBytes)})`,
          ),
        });
      }
    } catch {
      // Ignore unreadable Steam common dir
    }
  }

  return candidates;
}

async function scanDevArtifacts(
  roots: string[],
  minSizeBytes: number,
  maxDepth = 2,
): Promise<CleanupCandidate[]> {
  const results: CleanupCandidate[] = [];
  const visited = new Set<string>();

  async function walk(dir: string, depth: number): Promise<void> {
    const key = dir.toLowerCase();
    if (visited.has(key) || depth > maxDepth) return;
    visited.add(key);

    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    const fileNames = new Set(
      entries.filter((e) => e.isFile()).map((e) => e.name.toLowerCase()),
    );

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
      const lower = entry.name.toLowerCase();
      if (lower === '.git') continue;

      const full = path.win32.join(dir, entry.name);
      if (lower === 'target' && fileNames.has('cargo.toml')) {
        const stats = await collectDirStats(full, 0);
        if (stats.sizeBytes >= minSizeBytes) {
          results.push({
            path: full,
            category: 'Rust Cargo Build Cache',
            safety: 'dev_build_artifact',
            sizeBytes: stats.sizeBytes,
            sizeHuman: formatBytes(stats.sizeBytes),
            fileCount: stats.fileCount,
            reason: 'Cargo build output folder (rebuilds on next `cargo build`/`cargo test`).',
          });
        }
        continue;
      }

      if (lower === 'node_modules' && fileNames.has('package.json')) {
        const stats = await collectDirStats(full, 0);
        if (stats.sizeBytes >= minSizeBytes) {
          results.push({
            path: full,
            category: 'Node.js Dependencies',
            safety: 'dev_build_artifact',
            sizeBytes: stats.sizeBytes,
            sizeHuman: formatBytes(stats.sizeBytes),
            fileCount: stats.fileCount,
            reason: 'npm/pnpm dependency folder (restorable with `npm install`).',
          });
        }
        continue;
      }

      if (depth < maxDepth) {
        await walk(full, depth + 1);
      }
    }
  }

  for (const root of roots) {
    if (fs.existsSync(root)) {
      await walk(normalizeWinPath(root), 0);
    }
  }

  return results;
}

export async function findCleanupCandidates(options: {
  minSizeMb?: number;
  includeDevArtifacts?: boolean;
  projectRoots?: string[];
}): Promise<{
  driveSpace: DriveSpaceInfo | null;
  candidates: CleanupCandidate[];
  totalReclaimableBytes: number;
  totalReclaimableHuman: string;
}> {
  const minBytes = Math.max(0, (options.minSizeMb ?? 100) * 1024 * 1024);
  const home = os.homedir();
  const localAppData =
    process.env.LOCALAPPDATA ?? path.win32.join(home, 'AppData', 'Local');
  const roamingAppData =
    process.env.APPDATA ?? path.win32.join(home, 'AppData', 'Roaming');
  const localLow = path.win32.join(home, 'AppData', 'LocalLow');

  const knownCacheSpecs: {
    path: string;
    category: string;
    reason: string;
  }[] = [
    {
      path: path.win32.join(localAppData, 'pip'),
      category: 'Python pip Cache',
      reason: 'Downloaded Python wheels and HTTP cache; regenerates automatically.',
    },
    {
      path: path.win32.join(localAppData, 'uv', 'cache'),
      category: 'Python uv Cache',
      reason: 'uv package download cache; regenerates automatically.',
    },
    {
      path: path.win32.join(localAppData, 'npm-cache'),
      category: 'npm Cache',
      reason: 'npm download tarball cache; regenerates automatically.',
    },
    {
      path: path.win32.join(localAppData, 'pnpm', 'store'),
      category: 'pnpm Store',
      reason: 'Global pnpm package store (unused packages can be pruned).',
    },
    {
      path: path.win32.join(localAppData, 'Yarn', 'Cache'),
      category: 'Yarn Cache',
      reason: 'Yarn package download cache.',
    },
    {
      path: path.win32.join(home, '.nuget', 'packages'),
      category: 'NuGet Package Cache',
      reason: '.NET NuGet global package cache.',
    },
    {
      path: path.win32.join(home, '.gradle', 'caches'),
      category: 'Gradle Build Cache',
      reason: 'Gradle downloaded dependencies & build cache.',
    },
    {
      path: path.win32.join(home, '.m2', 'repository'),
      category: 'Maven Repository Cache',
      reason: 'Maven local dependency cache.',
    },
    {
      path: path.win32.join(home, '.cache', 'huggingface'),
      category: 'HuggingFace Model Cache',
      reason: 'Cached ML model weights; re-downloads if needed.',
    },
    {
      path: path.win32.join(localAppData, 'NVIDIA', 'DXCache'),
      category: 'NVIDIA DirectX Shader Cache',
      reason: 'Compiled GPU shaders; in-use files are locked & skipped.',
    },
    {
      path: path.win32.join(localAppData, 'NVIDIA', 'GLCache'),
      category: 'NVIDIA OpenGL Shader Cache',
      reason: 'Compiled OpenGL GPU shaders.',
    },
    {
      path: path.win32.join(roamingAppData, 'NVIDIA', 'ComputeCache'),
      category: 'NVIDIA Compute Cache',
      reason: 'Compiled CUDA/compute shader cache.',
    },
    {
      path: path.win32.join(localLow, 'NVIDIA', 'DXCache'),
      category: 'NVIDIA LocalLow Shader Cache',
      reason: 'Compiled NVIDIA DX shader cache.',
    },
    {
      path: path.win32.join(localAppData, 'AMD', 'DxCache'),
      category: 'AMD Shader Cache',
      reason: 'Compiled AMD GPU shader cache.',
    },
    {
      path: path.win32.join(localAppData, 'D3DSCache'),
      category: 'Windows Direct3D Shader Cache',
      reason: 'System Direct3D shader cache.',
    },
    {
      path: path.win32.join(localAppData, 'CrashDumps'),
      category: 'Windows App Crash Dumps',
      reason: 'Old .dmp crash dump files from crashed apps/games.',
    },
    {
      path: path.win32.join(localAppData, 'Temp'),
      category: 'User Temp Files',
      reason: 'Temporary files; anything open in running apps is skipped.',
    },
  ];

  const candidates: CleanupCandidate[] = [];

  for (const spec of knownCacheSpecs) {
    if (!fs.existsSync(spec.path)) continue;
    const stats = await collectDirStats(spec.path, 0);
    if (stats.sizeBytes < minBytes) continue;
    candidates.push({
      path: spec.path,
      category: spec.category,
      safety: 'safe_cache',
      sizeBytes: stats.sizeBytes,
      sizeHuman: formatBytes(stats.sizeBytes),
      fileCount: stats.fileCount,
      reason: spec.reason,
    });
  }

  const steamLeftovers = await findSteamLeftovers(minBytes);
  candidates.push(...steamLeftovers);

  if (options.includeDevArtifacts ?? true) {
    const defaultRoots = [
      path.win32.join(home, 'Documents'),
      path.win32.join(home, 'OneDrive', 'Documentos'),
      path.win32.join(home, 'OneDrive', 'Documents'),
      path.win32.join(home, 'Projects'),
      path.win32.join(home, 'source', 'repos'),
      path.win32.join(home, 'dev'),
    ];
    const roots = options.projectRoots?.length ? options.projectRoots : defaultRoots;
    const devArtifacts = await scanDevArtifacts(roots, minBytes, 2);
    candidates.push(...devArtifacts);
  }

  candidates.sort((a, b) => b.sizeBytes - a.sizeBytes);
  const totalReclaimableBytes = candidates.reduce((sum, c) => sum + c.sizeBytes, 0);
  const driveSpace = await getDriveSpace('C');

  return {
    driveSpace,
    candidates,
    totalReclaimableBytes,
    totalReclaimableHuman: formatBytes(totalReclaimableBytes),
  };
}

export async function inspectPath(
  targetPath: string,
  topFilesLimit = 15,
): Promise<PathInspection> {
  const safety = checkPathSafety(targetPath);
  const normalized = safety.normalizedPath || targetPath;

  if (!fs.existsSync(normalized)) {
    return {
      path: normalized,
      exists: false,
      isDirectory: false,
      safetyCheck: { allowed: safety.allowed, reason: safety.reason },
      sizeBytes: 0,
      sizeHuman: '0 B',
      fileCount: 0,
      topFiles: [],
      containsSaveLikeFiles: false,
    };
  }

  const st = await fs.promises.stat(normalized);
  const stats = await collectDirStats(normalized, topFilesLimit);
  const savePattern = /\.(sav|ess|fos|skse|f4se|sl2|vdf|save|bak)$/i;
  const containsSaveLikeFiles = stats.topFiles.some(
    (f) => savePattern.test(f.path) || /save/i.test(f.path),
  );

  return {
    path: normalized,
    exists: true,
    isDirectory: st.isDirectory(),
    safetyCheck: { allowed: safety.allowed, reason: safety.reason },
    sizeBytes: stats.sizeBytes,
    sizeHuman: formatBytes(stats.sizeBytes),
    fileCount: stats.fileCount,
    topFiles: stats.topFiles.map((f) => ({
      path: f.path,
      sizeBytes: f.sizeBytes,
      sizeHuman: formatBytes(f.sizeBytes),
    })),
    containsSaveLikeFiles,
  };
}

async function moveToRecycleBin(targetPath: string, isDirectory: boolean): Promise<void> {
  const escaped = targetPath.replace(/'/g, "''");
  const method = isDirectory ? 'DeleteDirectory' : 'DeleteFile';
  const script = `Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::${method}('${escaped}', 'OnlyErrorDialogs', 'SendToRecycleBin')`;
  await execFileAsync('powershell.exe', ['-NoProfile', '-Command', script], {
    timeout: 60_000,
  });
}

async function deleteContentsToleratingLocks(targetPath: string): Promise<void> {
  const st = await fs.promises.stat(targetPath);
  if (!st.isDirectory()) {
    await fs.promises.rm(targetPath, { force: true });
    return;
  }

  const entries = await fs.promises.readdir(targetPath, { withFileTypes: true });
  for (const entry of entries) {
    const child = path.win32.join(targetPath, entry.name);
    try {
      await fs.promises.rm(child, { recursive: true, force: true });
    } catch {
      if (entry.isDirectory()) {
        await deleteContentsToleratingLocks(child).catch(() => {});
      }
    }
  }
  await fs.promises.rmdir(targetPath).catch(() => {});
}

export async function deletePaths(
  paths: string[],
  options: { confirm?: boolean; useRecycleBin?: boolean },
): Promise<DeleteSummary> {
  const confirm = options.confirm ?? false;
  const useRecycleBin = options.useRecycleBin ?? true;
  const results: DeleteResultItem[] = [];
  let totalFreedBytes = 0;

  for (const rawPath of paths) {
    const safety = checkPathSafety(rawPath);
    if (!safety.allowed) {
      results.push({
        path: safety.normalizedPath || rawPath,
        status: 'blocked',
        freedBytes: 0,
        freedHuman: '0 B',
        message: safety.reason ?? 'Blocked by safety policy.',
      });
      continue;
    }

    const target = safety.normalizedPath;
    if (!fs.existsSync(target)) {
      results.push({
        path: target,
        status: 'missing',
        freedBytes: 0,
        freedHuman: '0 B',
        message: 'Path does not exist.',
      });
      continue;
    }

    const before = await collectDirStats(target, 0);

    if (!confirm) {
      results.push({
        path: target,
        status: 'dry_run',
        freedBytes: before.sizeBytes,
        freedHuman: formatBytes(before.sizeBytes),
        message: `Dry run: would remove ${before.fileCount} files (${formatBytes(before.sizeBytes)}) ${useRecycleBin ? 'to Recycle Bin' : 'permanently'}.`,
      });
      continue;
    }

    try {
      const st = await fs.promises.stat(target);
      if (useRecycleBin) {
        await moveToRecycleBin(target, st.isDirectory());
      } else {
        await deleteContentsToleratingLocks(target);
      }

      const after = fs.existsSync(target)
        ? await collectDirStats(target, 0)
        : { sizeBytes: 0, fileCount: 0, topFiles: [] };
      const freed = Math.max(0, before.sizeBytes - after.sizeBytes);
      totalFreedBytes += freed;

      results.push({
        path: target,
        status: after.sizeBytes > 0 ? 'partial_or_locked' : 'deleted',
        freedBytes: freed,
        freedHuman: formatBytes(freed),
        message:
          after.sizeBytes > 0
            ? `Freed ${formatBytes(freed)}; ${formatBytes(after.sizeBytes)} remains locked by running apps.`
            : `Freed ${formatBytes(freed)}.`,
      });
    } catch (err) {
      // Fallback for locked Temp/DXCache folders if Recycle Bin fails on partial locks
      if (useRecycleBin) {
        try {
          await deleteContentsToleratingLocks(target);
          const after = fs.existsSync(target)
            ? await collectDirStats(target, 0)
            : { sizeBytes: 0, fileCount: 0, topFiles: [] };
          const freed = Math.max(0, before.sizeBytes - after.sizeBytes);
          totalFreedBytes += freed;
          results.push({
            path: target,
            status: after.sizeBytes > 0 ? 'partial_or_locked' : 'deleted',
            freedBytes: freed,
            freedHuman: formatBytes(freed),
            message: `Freed ${formatBytes(freed)} (skipped locked files).`,
          });
          continue;
        } catch {
          // Fall through to error
        }
      }

      results.push({
        path: target,
        status: 'error',
        freedBytes: 0,
        freedHuman: '0 B',
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const driveSpaceAfter = confirm ? await getDriveSpace('C') : null;
  return {
    confirm,
    useRecycleBin,
    totalFreedBytes,
    totalFreedHuman: formatBytes(totalFreedBytes),
    results,
    driveSpaceAfter,
  };
}
