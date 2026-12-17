import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { formatBytes } from './safety.js';

const execFileAsync = promisify(execFile);

export interface WizTreeStatus {
  installed: boolean;
  executablePath: string | null;
  wingetAvailable: boolean;
  isElevated: boolean;
  installHint: string;
}

export interface WizTreeEntry {
  path: string;
  sizeBytes: number;
  sizeHuman: string;
  allocatedBytes: number;
  allocatedHuman: string;
  modified: string;
  isFolder: boolean;
  filesCount: number | null;
  foldersCount: number | null;
}

export interface WizTreeScanResult {
  target: string;
  usedAdminMft: boolean;
  totalParsedRows: number;
  returnedEntries: WizTreeEntry[];
  note?: string;
}

function getCandidateWizTreePaths(): string[] {
  const localAppData =
    process.env.LOCALAPPDATA ?? path.win32.join(os.homedir(), 'AppData', 'Local');
  const programFiles = process.env.ProgramFiles ?? 'C:\\Program Files';
  const programFilesX86 =
    process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';

  return [
    path.win32.join(programFiles, 'WizTree', 'WizTree64.exe'),
    path.win32.join(programFiles, 'WizTree', 'WizTree.exe'),
    path.win32.join(programFilesX86, 'WizTree', 'WizTree64.exe'),
    path.win32.join(programFilesX86, 'WizTree', 'WizTree.exe'),
    path.win32.join(localAppData, 'Programs', 'WizTree', 'WizTree64.exe'),
    path.win32.join(localAppData, 'Programs', 'WizTree', 'WizTree.exe'),
  ];
}

export async function findWizTreeExecutable(): Promise<string | null> {
  for (const candidate of getCandidateWizTreePaths()) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  for (const bin of ['WizTree64.exe', 'WizTree.exe']) {
    try {
      const { stdout } = await execFileAsync('where.exe', [bin], { timeout: 5000 });
      const first = stdout
        .split(/\r?\n/)
        .map((s) => s.trim())
        .find((s) => s.length > 0 && fs.existsSync(s));
      if (first) return first;
    } catch {
      // Not on PATH
    }
  }

  return null;
}

export async function isWingetAvailable(): Promise<boolean> {
  try {
    await execFileAsync('where.exe', ['winget.exe'], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

export async function isProcessElevated(): Promise<boolean> {
  try {
    await execFileAsync('net.exe', ['session'], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

export async function checkWizTree(): Promise<WizTreeStatus> {
  const [executablePath, wingetAvailable, isElevated] = await Promise.all([
    findWizTreeExecutable(),
    isWingetAvailable(),
    isProcessElevated(),
  ]);

  return {
    installed: executablePath !== null,
    executablePath,
    wingetAvailable,
    isElevated,
    installHint: wingetAvailable
      ? 'Call install_wiztree with confirm=true, or run: winget install --id AntibodySoftware.WizTree -e'
      : 'Download WizTree from https://diskanalyzer.com/download',
  };
}

export async function installWizTree(confirm: boolean): Promise<{
  status: 'already_installed' | 'dry_run' | 'installed' | 'failed';
  message: string;
  executablePath?: string | null;
}> {
  const existing = await findWizTreeExecutable();
  if (existing) {
    return {
      status: 'already_installed',
      message: `WizTree is already installed at ${existing}.`,
      executablePath: existing,
    };
  }

  const winget = await isWingetAvailable();
  if (!winget) {
    return {
      status: 'failed',
      message:
        'winget.exe was not found on this machine. Install WizTree manually from https://diskanalyzer.com/download.',
    };
  }

  if (!confirm) {
    return {
      status: 'dry_run',
      message:
        'Dry run: would execute `winget install --id AntibodySoftware.WizTree -e --accept-source-agreements --accept-package-agreements --silent`. Re-run with confirm=true after user approval.',
    };
  }

  try {
    await execFileAsync(
      'winget.exe',
      [
        'install',
        '--id',
        'AntibodySoftware.WizTree',
        '-e',
        '--accept-source-agreements',
        '--accept-package-agreements',
        '--silent',
      ],
      { timeout: 180_000 },
    );

    const installedPath = await findWizTreeExecutable();
    return {
      status: installedPath ? 'installed' : 'failed',
      message: installedPath
        ? `Successfully installed WizTree at ${installedPath}.`
        : 'winget completed, but WizTree64.exe was not found in standard install paths yet.',
      executablePath: installedPath,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      status: 'failed',
      message: `WizTree installation failed (may require an elevated terminal or UAC approval): ${msg}`,
    };
  }
}

/**
 * Parses RFC-4180 CSV rows exported by WizTree (`/export=...`),
 * handling UTF-8 BOM, optional preamble line (`Generated by WizTree...`),
 * and quoted paths containing commas or escaped quotes.
 */
export function parseWizTreeCsv(csvContent: string): WizTreeEntry[] {
  const clean = csvContent.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/);
  const entries: WizTreeEntry[] = [];

  let colFile = 0;
  let colSize = 1;
  let colAllocated = 2;
  let colModified = 3;
  let colFiles = 5;
  let colFolders = 6;
  let headerParsed = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (!headerParsed) {
      // WizTree sometimes prepends a comment/preamble line before the column header
      const fields = splitCsvRow(line);
      const lowerFields = fields.map((f) => f.trim().toLowerCase());
      const fileIdx = lowerFields.findIndex(
        (f) => f === 'file name' || f === 'filename' || f === 'name',
      );
      if (fileIdx === -1) {
        continue;
      }
      colFile = fileIdx;
      const sizeIdx = lowerFields.indexOf('size');
      const allocIdx = lowerFields.indexOf('allocated');
      const modIdx = lowerFields.indexOf('modified');
      const filesIdx = lowerFields.indexOf('files');
      const foldersIdx = lowerFields.indexOf('folders');
      if (sizeIdx !== -1) colSize = sizeIdx;
      if (allocIdx !== -1) colAllocated = allocIdx;
      if (modIdx !== -1) colModified = modIdx;
      if (filesIdx !== -1) colFiles = filesIdx;
      if (foldersIdx !== -1) colFolders = foldersIdx;
      headerParsed = true;
      continue;
    }

    const cols = splitCsvRow(line);
    if (cols.length <= colFile) continue;

    const rawPath = cols[colFile];
    if (!rawPath) continue;

    const sizeBytes = Number(cols[colSize] ?? '0') || 0;
    const allocatedBytes = Number(cols[colAllocated] ?? '0') || 0;
    const modified = cols[colModified] ?? '';
    const isFolder = rawPath.endsWith('\\') || rawPath.endsWith('/');
    const filesCount =
      cols[colFiles] !== undefined && cols[colFiles] !== ''
        ? Number(cols[colFiles]) || 0
        : null;
    const foldersCount =
      cols[colFolders] !== undefined && cols[colFolders] !== ''
        ? Number(cols[colFolders]) || 0
        : null;

    entries.push({
      path: rawPath,
      sizeBytes,
      sizeHuman: formatBytes(sizeBytes),
      allocatedBytes,
      allocatedHuman: formatBytes(allocatedBytes),
      modified,
      isFolder,
      filesCount,
      foldersCount,
    });
  }

  return entries;
}

function splitCsvRow(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

export async function runWizTreeScan(options: {
  target: string;
  minSizeMb?: number;
  maxResults?: number;
  includeFiles?: boolean;
  foldersOnly?: boolean;
}): Promise<WizTreeScanResult> {
  const exe = await findWizTreeExecutable();
  if (!exe) {
    throw new Error(
      'WizTree is not installed. Run `check_wiztree` / `install_wiztree`, or use `find_cleanup_candidates` instead.',
    );
  }

  const elevated = await isProcessElevated();
  const minBytes = Math.max(0, (options.minSizeMb ?? 100) * 1024 * 1024);
  const maxResults = Math.min(200, Math.max(1, options.maxResults ?? 40));
  const includeFiles = options.includeFiles ?? true;
  const foldersOnly = options.foldersOnly ?? false;

  const tempCsv = path.win32.join(
    os.tmpdir(),
    `wizbroom-scan-${Date.now()}-${Math.random().toString(16).slice(2, 8)}.csv`,
  );

  try {
    const args = [
      options.target,
      `/export=${tempCsv}`,
      `/admin=${elevated ? 1 : 0}`,
      '/sortby=1',
      '/exportfolders=1',
      `/exportfiles=${foldersOnly || !includeFiles ? 0 : 1}`,
    ];

    await execFileAsync(exe, args, { timeout: 120_000 });

    if (!fs.existsSync(tempCsv)) {
      throw new Error(
        elevated
          ? 'WizTree exited without producing a CSV export.'
          : 'WizTree could not export without Administrator privileges (MFT access requires an elevated shell). Use `find_cleanup_candidates` or launch the host terminal as Administrator.',
      );
    }

    const csvText = await fs.promises.readFile(tempCsv, 'utf8');
    const parsed = parseWizTreeCsv(csvText);

    const normalizedTarget = options.target.toLowerCase().replace(/[\\/]+$/, '');
    const filtered = parsed
      .filter((entry) => {
        const entryClean = entry.path.toLowerCase().replace(/[\\/]+$/, '');
        if (entryClean === normalizedTarget) return false;
        if (foldersOnly && !entry.isFolder) return false;
        const effectiveSize = entry.allocatedBytes || entry.sizeBytes;
        return effectiveSize >= minBytes;
      })
      .sort(
        (a, b) =>
          (b.allocatedBytes || b.sizeBytes) - (a.allocatedBytes || a.sizeBytes),
      )
      .slice(0, maxResults);

    return {
      target: options.target,
      usedAdminMft: elevated,
      totalParsedRows: parsed.length,
      returnedEntries: filtered,
      note: elevated
        ? undefined
        : 'Ran without elevation (/admin=0). For full NTFS MFT speed, run your CLI/IDE as Administrator.',
    };
  } finally {
    await fs.promises.rm(tempCsv, { force: true }).catch(() => {});
  }
}
