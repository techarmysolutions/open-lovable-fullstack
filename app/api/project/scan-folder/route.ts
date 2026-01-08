/**
 * Folder Scan API
 * 
 * Scan local folders (for desktop app integration).
 * Note: This requires Node.js fs access, so it's primarily for
 * server-side use or Electron/Tauri desktop apps.
 */

import { NextRequest, NextResponse } from 'next/server';
import { FolderScanner, FolderScanConfig } from '@/lib/github';
import * as fs from 'fs/promises';
import * as path from 'path';

// Constants
const MAX_FILE_SIZE = 1024 * 1024 * 5; // 5MB
const MAX_DEPTH = 15;
const DEFAULT_EXCLUDE = [
  'node_modules',
  '.git',
  '.next',
  '.nuxt',
  'dist',
  'build',
  '.cache',
  '__pycache__',
  'coverage',
  '.nyc_output',
];

const READABLE_EXTENSIONS = new Set([
  '.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs',
  '.html', '.htm', '.css', '.scss', '.sass', '.less',
  '.json', '.yaml', '.yml', '.toml', '.xml',
  '.md', '.mdx', '.txt', '.rst',
  '.py', '.pyi', '.rb', '.php', '.java', '.kt', '.swift',
  '.go', '.rs', '.c', '.cpp', '.h', '.hpp',
  '.sh', '.bash', '.zsh', '.ps1',
  '.sql', '.graphql', '.gql',
  '.env', '.env.example', '.env.local',
  '.gitignore', '.npmrc', '.nvmrc',
]);

const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp',
  '.pdf', '.doc', '.docx', '.xls', '.xlsx',
  '.zip', '.tar', '.gz', '.rar',
  '.mp3', '.mp4', '.wav', '.avi', '.mov',
  '.ttf', '.otf', '.woff', '.woff2',
  '.exe', '.dll', '.so', '.dylib',
  '.sqlite', '.db',
]);

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action, path: folderPath, options } = body;

    if (!action) {
      return NextResponse.json(
        { error: 'action is required' },
        { status: 400 }
      );
    }

    switch (action) {
      case 'scan': {
        // Scan a folder
        if (!folderPath) {
          return NextResponse.json(
            { error: 'path is required' },
            { status: 400 }
          );
        }

        // Verify path exists and is a directory
        try {
          const stat = await fs.stat(folderPath);
          if (!stat.isDirectory()) {
            return NextResponse.json(
              { error: 'Path is not a directory' },
              { status: 400 }
            );
          }
        } catch (error) {
          return NextResponse.json(
            { error: 'Path does not exist' },
            { status: 404 }
          );
        }

        const result = await scanFolder(folderPath, {
          maxDepth: options?.maxDepth ?? MAX_DEPTH,
          includeHidden: options?.includeHidden ?? false,
          exclude: options?.exclude ?? DEFAULT_EXCLUDE,
          include: options?.include,
          readContent: options?.readContent ?? true,
        });

        return NextResponse.json(result);
      }

      case 'read-file': {
        // Read a specific file
        const { filePath } = body;
        if (!filePath) {
          return NextResponse.json(
            { error: 'filePath is required' },
            { status: 400 }
          );
        }

        try {
          const stat = await fs.stat(filePath);
          if (!stat.isFile()) {
            return NextResponse.json(
              { error: 'Path is not a file' },
              { status: 400 }
            );
          }

          // Check if binary
          const ext = path.extname(filePath).toLowerCase();
          if (BINARY_EXTENSIONS.has(ext)) {
            const content = await fs.readFile(filePath);
            return NextResponse.json({
              path: filePath,
              content: content.toString('base64'),
              encoding: 'base64',
              size: stat.size,
              binary: true,
            });
          }

          // Read as text
          const content = await fs.readFile(filePath, 'utf-8');
          return NextResponse.json({
            path: filePath,
            content,
            encoding: 'utf-8',
            size: stat.size,
            binary: false,
          });
        } catch (error) {
          return NextResponse.json(
            { error: 'Failed to read file' },
            { status: 500 }
          );
        }
      }

      case 'write-file': {
        // Write to a local file
        const { filePath, content, encoding = 'utf-8' } = body;
        if (!filePath || content === undefined) {
          return NextResponse.json(
            { error: 'filePath and content are required' },
            { status: 400 }
          );
        }

        try {
          // Ensure directory exists
          await fs.mkdir(path.dirname(filePath), { recursive: true });

          // Write file
          if (encoding === 'base64') {
            await fs.writeFile(filePath, Buffer.from(content, 'base64'));
          } else {
            await fs.writeFile(filePath, content, 'utf-8');
          }

          return NextResponse.json({ success: true, path: filePath });
        } catch (error) {
          return NextResponse.json(
            { error: 'Failed to write file' },
            { status: 500 }
          );
        }
      }

      case 'list-directory': {
        // List contents of a directory
        if (!folderPath) {
          return NextResponse.json(
            { error: 'path is required' },
            { status: 400 }
          );
        }

        try {
          const entries = await fs.readdir(folderPath, { withFileTypes: true });
          const items = entries.map(entry => ({
            name: entry.name,
            path: path.join(folderPath, entry.name),
            type: entry.isDirectory() ? 'directory' : 'file',
          }));

          return NextResponse.json({ items });
        } catch (error) {
          return NextResponse.json(
            { error: 'Failed to list directory' },
            { status: 500 }
          );
        }
      }

      default:
        return NextResponse.json(
          { error: `Unknown action: ${action}` },
          { status: 400 }
        );
    }
  } catch (error) {
    console.error('Folder scan error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

// Scan folder implementation
async function scanFolder(
  rootPath: string,
  options: {
    maxDepth: number;
    includeHidden: boolean;
    exclude: string[];
    include?: string[];
    readContent: boolean;
  }
): Promise<{
  root: string;
  totalFiles: number;
  totalDirs: number;
  totalSize: number;
  tree: any;
  files: any[];
  duration: number;
}> {
  const startTime = Date.now();
  const files: any[] = [];
  let totalDirs = 0;
  let totalSize = 0;

  const tree = await scanDir(rootPath, '', 0);

  return {
    root: rootPath,
    totalFiles: files.length,
    totalDirs,
    totalSize,
    tree,
    files,
    duration: Date.now() - startTime,
  };

  async function scanDir(dirPath: string, relativePath: string, depth: number): Promise<any> {
    const name = path.basename(dirPath) || dirPath;
    const node: any = {
      name,
      path: relativePath || '/',
      type: 'directory',
      children: [],
    };

    if (depth >= options.maxDepth) {
      return node;
    }

    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });

      for (const entry of entries) {
        const entryPath = path.join(dirPath, entry.name);
        const entryRelativePath = relativePath ? `${relativePath}/${entry.name}` : entry.name;

        // Check if should skip
        if (!options.includeHidden && entry.name.startsWith('.')) {
          // Allow certain dotfiles
          const allowed = ['.env.example', '.gitignore', '.npmrc', '.nvmrc', '.eslintrc', '.prettierrc'];
          if (!allowed.some(a => entry.name.startsWith(a))) {
            continue;
          }
        }

        // Check exclude patterns
        if (options.exclude.some(pattern => matchPattern(entry.name, pattern))) {
          continue;
        }

        if (entry.isDirectory()) {
          totalDirs++;
          const childNode = await scanDir(entryPath, entryRelativePath, depth + 1);
          node.children.push(childNode);
        } else if (entry.isFile()) {
          try {
            const stat = await fs.stat(entryPath);
            const ext = path.extname(entry.name).toLowerCase();
            const isBinary = BINARY_EXTENSIONS.has(ext);

            const fileInfo: any = {
              name: entry.name,
              path: entryRelativePath,
              absolutePath: entryPath,
              size: stat.size,
              modified: stat.mtime.toISOString(),
              extension: ext.slice(1),
              binary: isBinary,
            };

            // Read content for text files if enabled and not too large
            if (
              options.readContent &&
              !isBinary &&
              stat.size <= MAX_FILE_SIZE &&
              READABLE_EXTENSIONS.has(ext)
            ) {
              try {
                fileInfo.content = await fs.readFile(entryPath, 'utf-8');
              } catch {
                // Failed to read
              }
            }

            files.push(fileInfo);
            totalSize += stat.size;

            node.children.push({
              name: entry.name,
              path: entryRelativePath,
              type: 'file',
              size: stat.size,
              extension: ext.slice(1),
            });
          } catch {
            // Skip files we can't stat
          }
        }
      }

      // Sort children: directories first, then files
      node.children.sort((a: any, b: any) => {
        if (a.type !== b.type) {
          return a.type === 'directory' ? -1 : 1;
        }
        return a.name.localeCompare(b.name);
      });
    } catch (error) {
      // Directory read error
    }

    return node;
  }
}

function matchPattern(str: string, pattern: string): boolean {
  if (pattern === str) return true;
  
  if (pattern.includes('*')) {
    const regex = new RegExp(
      '^' + pattern.replace(/\./g, '\\.').replace(/\*/g, '.*') + '$'
    );
    return regex.test(str);
  }

  return false;
}
