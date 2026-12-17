import os from 'node:os';
import path from 'node:path';

export interface SafetyCheckResult {
  allowed: boolean;
  normalizedPath: string;
  reason?: string;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

export function normalizeWinPath(targetPath: string): string {
  const resolved = path.win32.resolve(targetPath.trim());
  // Trim trailing slashes except for drive roots like `C:\`
  if (/^[A-Za-z]:\\+$/.test(resolved)) {
    return `${resolved[0].toUpperCase()}:\\`;
  }
  return resolved.replace(/[\\/]+$/, '');
}

function normalizeLower(targetPath: string): string {
  return normalizeWinPath(targetPath).toLowerCase();
}

const PROTECTED_ROOT_PREFIXES = [
  '\\windows',
  '\\system volume information',
  '\\$recycle.bin',
  '\\recovery',
  '\\boot',
  '\\perflogs',
  '\\programdata\\microsoft',
  '\\programdata\\package cache',
  '\\program files\\windowsapps',
  '\\program files\\windows defender',
  '\\program files\\windows nt',
  '\\program files\\windows mail',
  '\\program files\\windows media player',
  '\\program files\\windows powershell',
  '\\program files (x86)\\windows',
  '\\program files (x86)\\common files',
];

const PROTECTED_SYSTEM_FILES = new Set([
  'pagefile.sys',
  'hiberfil.sys',
  'swapfile.sys',
  'bootmgr',
  'bootnxt',
  'ntuser.dat',
]);

const PROTECTED_USER_TOP_DIRS = [
  'documents',
  'documentos',
  'desktop',
  'downloads',
  'pictures',
  'music',
  'videos',
  'onedrive',
  'appdata',
  '.ssh',
  '.gnupg',
  '.aws',
  '.cargo\\bin',
  '.rustup',
];

/**
 * Enforces hard guardrails so wizbroom never deletes OS files, restore points,
 * top-level personal folders, active toolchains, or `.git` repositories.
 */
export function checkPathSafety(targetPath: string): SafetyCheckResult {
  const raw = targetPath.trim();
  if (!raw) {
    return { allowed: false, normalizedPath: '', reason: 'Path is empty.' };
  }

  if (!path.win32.isAbsolute(raw)) {
    return {
      allowed: false,
      normalizedPath: raw,
      reason: 'Only absolute paths are permitted for deletion.',
    };
  }

  const normalized = normalizeWinPath(raw);
  const lower = normalized.toLowerCase();

  // Block drive roots like C:\ or D:\
  if (/^[a-z]:\\$/.test(lower)) {
    return {
      allowed: false,
      normalizedPath: normalized,
      reason: 'Cannot delete a drive root.',
    };
  }

  // Strip drive letter `c:` to inspect root-relative path
  const withoutDrive = lower.replace(/^[a-z]:/, '');
  for (const prefix of PROTECTED_ROOT_PREFIXES) {
    if (withoutDrive === prefix || withoutDrive.startsWith(`${prefix}\\`)) {
      return {
        allowed: false,
        normalizedPath: normalized,
        reason: `Protected Windows/system directory: ${normalized}`,
      };
    }
  }

  // Block top-level Program Files / ProgramData themselves
  if (
    withoutDrive === '\\program files' ||
    withoutDrive === '\\program files (x86)' ||
    withoutDrive === '\\programdata' ||
    withoutDrive === '\\users'
  ) {
    return {
      allowed: false,
      normalizedPath: normalized,
      reason: `Cannot delete top-level system directory: ${normalized}`,
    };
  }

  const baseName = path.win32.basename(lower);
  if (PROTECTED_SYSTEM_FILES.has(baseName)) {
    return {
      allowed: false,
      normalizedPath: normalized,
      reason: `Protected Windows system file: ${baseName}`,
    };
  }

  if (baseName === '.git' || lower.includes('\\.git\\')) {
    return {
      allowed: false,
      normalizedPath: normalized,
      reason: 'Cannot delete .git repository metadata.',
    };
  }

  const homeLower = normalizeLower(os.homedir());
  if (lower === homeLower) {
    return {
      allowed: false,
      normalizedPath: normalized,
      reason: 'Cannot delete user profile root directory.',
    };
  }

  for (const rel of PROTECTED_USER_TOP_DIRS) {
    const protectedFull = `${homeLower}\\${rel}`;
    if (lower === protectedFull) {
      return {
        allowed: false,
        normalizedPath: normalized,
        reason: `Cannot delete entire user folder (${rel}). Specify a cache subfolder or specific leftover inside it.`,
      };
    }
  }

  if (
    lower.startsWith(`${homeLower}\\.ssh\\`) ||
    lower.startsWith(`${homeLower}\\.gnupg\\`) ||
    lower.startsWith(`${homeLower}\\.aws\\`) ||
    lower.startsWith(`${homeLower}\\.cargo\\bin\\`) ||
    lower.startsWith(`${homeLower}\\.rustup\\`)
  ) {
    return {
      allowed: false,
      normalizedPath: normalized,
      reason: 'Protected credentials or active Rust toolchain directory.',
    };
  }

  return { allowed: true, normalizedPath: normalized };
}
