#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  deletePaths,
  findCleanupCandidates,
  inspectPath,
} from './scanner.js';
import { checkWizTree, installWizTree, runWizTreeScan } from './wiztree.js';

const server = new McpServer({
  name: 'wizbroom',
  version: '0.1.0',
});

function jsonResult(payload: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

server.tool(
  'check_wiztree',
  'Check whether WizTree is installed on Windows, whether winget is available to install it, and whether the current process is elevated for NTFS MFT scans.',
  {},
  async () => {
    const status = await checkWizTree();
    return jsonResult(status);
  },
);

server.tool(
  'install_wiztree',
  'Install WizTree via winget (`AntibodySoftware.WizTree`). Defaults to confirm=false (dry run); pass confirm=true only after user approval.',
  {
    confirm: z
      .boolean()
      .default(false)
      .describe('Must be true to execute winget installation; false returns a dry-run preview.'),
  },
  async ({ confirm }) => {
    const result = await installWizTree(confirm);
    return jsonResult(result);
  },
);

server.tool(
  'scan_disk_wiztree',
  'Run WizTree CLI to scan a drive or folder and return the largest folders/files sorted by allocated disk space.',
  {
    target: z
      .string()
      .default('C:\\')
      .describe('Drive root or directory path to scan (e.g., "C:\\" or "C:\\Users\\name").'),
    min_size_mb: z
      .number()
      .min(0)
      .default(100)
      .describe('Minimum size in MB for returned rows.'),
    max_results: z
      .number()
      .int()
      .min(1)
      .max(200)
      .default(40)
      .describe('Maximum number of entries to return.'),
    include_files: z
      .boolean()
      .default(true)
      .describe('Include individual files in addition to folders.'),
    folders_only: z
      .boolean()
      .default(false)
      .describe('Return folder rows only.'),
  },
  async ({ target, min_size_mb, max_results, include_files, folders_only }) => {
    try {
      const result = await runWizTreeScan({
        target,
        minSizeMb: min_size_mb,
        maxResults: max_results,
        includeFiles: include_files,
        foldersOnly: folders_only,
      });
      return jsonResult(result);
    } catch (err) {
      return {
        isError: true,
        content: [
          {
            type: 'text' as const,
            text: err instanceof Error ? err.message : String(err),
          },
        ],
      };
    }
  },
);

server.tool(
  'find_cleanup_candidates',
  'Scan known dev caches (pip, npm, pnpm, NuGet, Gradle, HuggingFace), GPU shader caches (NVIDIA/AMD/D3D), Temp/CrashDumps, uninstalled Steam leftovers, and Cargo target/ or node_modules/ folders.',
  {
    min_size_mb: z
      .number()
      .min(0)
      .default(100)
      .describe('Minimum size in MB for a candidate to be reported.'),
    include_dev_artifacts: z
      .boolean()
      .default(true)
      .describe('Scan common project folders for Cargo target/ and node_modules/.'),
    project_roots: z
      .array(z.string())
      .optional()
      .describe('Optional override list of project root folders to check for target/ and node_modules/.'),
  },
  async ({ min_size_mb, include_dev_artifacts, project_roots }) => {
    const result = await findCleanupCandidates({
      minSizeMb: min_size_mb,
      includeDevArtifacts: include_dev_artifacts,
      projectRoots: project_roots,
    });
    return jsonResult(result);
  },
);

server.tool(
  'inspect_path',
  'Inspect a directory or file before deleting: reports size, file count, safety-policy status, top largest files, and whether save-like files (.sav/.ess/.fos) are present.',
  {
    path: z.string().describe('Absolute path to inspect.'),
    top_files: z
      .number()
      .int()
      .min(1)
      .max(50)
      .default(15)
      .describe('Number of largest files to list.'),
  },
  async ({ path, top_files }) => {
    const result = await inspectPath(path, top_files);
    return jsonResult(result);
  },
);

server.tool(
  'delete_paths',
  'Safely delete approved paths (with strict OS/personal-folder guardrails). Defaults to confirm=false (dry run) and use_recycle_bin=true.',
  {
    paths: z
      .array(z.string())
      .min(1)
      .describe('List of absolute paths to delete.'),
    confirm: z
      .boolean()
      .default(false)
      .describe('Must be true to perform deletion; false performs a dry-run preview.'),
    use_recycle_bin: z
      .boolean()
      .default(true)
      .describe('Move items to the Windows Recycle Bin when true; delete directly when false.'),
  },
  async ({ paths, confirm, use_recycle_bin }) => {
    const result = await deletePaths(paths, {
      confirm,
      useRecycleBin: use_recycle_bin,
    });
    return jsonResult(result);
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('wizbroom MCP server running on stdio');
}

main().catch((err) => {
  console.error('Fatal error in wizbroom MCP server:', err);
  process.exit(1);
});
