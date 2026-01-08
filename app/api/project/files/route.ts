/**
 * Project Files API
 * 
 * Read, write, and manage project files in sandboxes.
 */

import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const sandboxId = searchParams.get('sandboxId');
    const path = searchParams.get('path');
    const recursive = searchParams.get('recursive') === 'true';

    if (!sandboxId) {
      return NextResponse.json(
        { error: 'sandboxId parameter required' },
        { status: 400 }
      );
    }

    if (path) {
      // Get specific file content
      const response = await fetch(`${request.nextUrl.origin}/api/get-sandbox-files`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sandboxId, path }),
      });

      if (!response.ok) {
        return NextResponse.json(
          { error: 'Failed to get file' },
          { status: 500 }
        );
      }

      const data = await response.json();
      return NextResponse.json(data);
    } else {
      // List all files
      const response = await fetch(`${request.nextUrl.origin}/api/get-sandbox-files?sandboxId=${sandboxId}`);

      if (!response.ok) {
        return NextResponse.json(
          { error: 'Failed to list files' },
          { status: 500 }
        );
      }

      const data = await response.json();
      
      // Build file tree if recursive
      if (recursive && data.files) {
        const tree = buildFileTree(data.files);
        return NextResponse.json({ tree, files: data.files });
      }

      return NextResponse.json(data);
    }
  } catch (error) {
    console.error('Project files error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action, sandboxId, path, content, files } = body;

    if (!sandboxId) {
      return NextResponse.json(
        { error: 'sandboxId is required' },
        { status: 400 }
      );
    }

    switch (action) {
      case 'write': {
        // Write single file
        if (!path || content === undefined) {
          return NextResponse.json(
            { error: 'path and content are required' },
            { status: 400 }
          );
        }

        const response = await fetch(`${request.nextUrl.origin}/api/apply-ai-code`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sandboxId,
            files: [{ path, content }],
          }),
        });

        if (!response.ok) {
          return NextResponse.json(
            { error: 'Failed to write file' },
            { status: 500 }
          );
        }

        return NextResponse.json({ success: true, path });
      }

      case 'write-multiple': {
        // Write multiple files
        if (!files || !Array.isArray(files)) {
          return NextResponse.json(
            { error: 'files array is required' },
            { status: 400 }
          );
        }

        const response = await fetch(`${request.nextUrl.origin}/api/apply-ai-code`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sandboxId, files }),
        });

        if (!response.ok) {
          return NextResponse.json(
            { error: 'Failed to write files' },
            { status: 500 }
          );
        }

        return NextResponse.json({ 
          success: true, 
          count: files.length,
          paths: files.map((f: any) => f.path),
        });
      }

      case 'delete': {
        // Delete file
        if (!path) {
          return NextResponse.json(
            { error: 'path is required' },
            { status: 400 }
          );
        }

        const response = await fetch(`${request.nextUrl.origin}/api/run-command-v2`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sandboxId,
            command: `rm -rf "${path}"`,
          }),
        });

        if (!response.ok) {
          return NextResponse.json(
            { error: 'Failed to delete file' },
            { status: 500 }
          );
        }

        return NextResponse.json({ success: true, path });
      }

      case 'rename': {
        // Rename/move file
        const { newPath } = body;
        if (!path || !newPath) {
          return NextResponse.json(
            { error: 'path and newPath are required' },
            { status: 400 }
          );
        }

        const response = await fetch(`${request.nextUrl.origin}/api/run-command-v2`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sandboxId,
            command: `mv "${path}" "${newPath}"`,
          }),
        });

        if (!response.ok) {
          return NextResponse.json(
            { error: 'Failed to rename file' },
            { status: 500 }
          );
        }

        return NextResponse.json({ success: true, oldPath: path, newPath });
      }

      case 'mkdir': {
        // Create directory
        if (!path) {
          return NextResponse.json(
            { error: 'path is required' },
            { status: 400 }
          );
        }

        const response = await fetch(`${request.nextUrl.origin}/api/run-command-v2`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sandboxId,
            command: `mkdir -p "${path}"`,
          }),
        });

        if (!response.ok) {
          return NextResponse.json(
            { error: 'Failed to create directory' },
            { status: 500 }
          );
        }

        return NextResponse.json({ success: true, path });
      }

      case 'copy': {
        // Copy file
        const { destPath } = body;
        if (!path || !destPath) {
          return NextResponse.json(
            { error: 'path and destPath are required' },
            { status: 400 }
          );
        }

        const response = await fetch(`${request.nextUrl.origin}/api/run-command-v2`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sandboxId,
            command: `cp -r "${path}" "${destPath}"`,
          }),
        });

        if (!response.ok) {
          return NextResponse.json(
            { error: 'Failed to copy file' },
            { status: 500 }
          );
        }

        return NextResponse.json({ success: true, sourcePath: path, destPath });
      }

      default:
        return NextResponse.json(
          { error: `Unknown action: ${action}` },
          { status: 400 }
        );
    }
  } catch (error) {
    console.error('Project files error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

// Helper function to build file tree
interface FileTreeNode {
  name: string;
  path: string;
  type: 'file' | 'directory';
  children?: FileTreeNode[];
  size?: number;
  extension?: string;
}

function buildFileTree(files: Array<{ path: string; size?: number }>): FileTreeNode {
  const root: FileTreeNode = {
    name: '/',
    path: '/',
    type: 'directory',
    children: [],
  };

  for (const file of files) {
    const parts = file.path.split('/').filter(Boolean);
    let current = root;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isFile = i === parts.length - 1;
      const partPath = '/' + parts.slice(0, i + 1).join('/');

      if (!current.children) {
        current.children = [];
      }

      let existing = current.children.find(c => c.name === part);

      if (!existing) {
        existing = {
          name: part,
          path: partPath,
          type: isFile ? 'file' : 'directory',
          ...(isFile && {
            size: file.size,
            extension: part.includes('.') ? part.split('.').pop() : undefined,
          }),
        };
        current.children.push(existing);
      }

      if (!isFile) {
        current = existing;
      }
    }
  }

  // Sort children: directories first, then files, alphabetically
  sortTree(root);

  return root;
}

function sortTree(node: FileTreeNode): void {
  if (node.children) {
    node.children.sort((a, b) => {
      if (a.type !== b.type) {
        return a.type === 'directory' ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
    
    for (const child of node.children) {
      sortTree(child);
    }
  }
}
