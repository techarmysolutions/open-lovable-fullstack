/**
 * Project Open/Load API
 * 
 * Open projects from various sources and load into sandbox.
 */

import { NextRequest, NextResponse } from 'next/server';
import { 
  ProjectLoader, 
  RepoImporter, 
  FolderScanner,
  ImportConfig,
  DetectedProjectInfo,
} from '@/lib/github';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action } = body;

    if (!action) {
      return NextResponse.json(
        { error: 'action is required' },
        { status: 400 }
      );
    }

    const loader = new ProjectLoader();

    switch (action) {
      case 'load-from-github': {
        // Load project from GitHub repository
        const { repository, branch, subdirectory, token, options } = body;

        if (!repository) {
          return NextResponse.json(
            { error: 'repository is required' },
            { status: 400 }
          );
        }

        const importer = new RepoImporter(token);

        // Import from GitHub
        const importConfig: ImportConfig = {
          source: {
            type: 'github',
            repository,
            branch,
            subdirectory,
            token,
          },
          options: {
            autoInstallDeps: options?.autoInstallDeps ?? true,
            autoDetectType: true,
            ...options,
          },
        };

        const importResult = await importer.import(importConfig);

        if (!importResult.success) {
          return NextResponse.json(
            { 
              success: false,
              errors: importResult.errors,
            },
            { status: 400 }
          );
        }

        // Load into sandbox
        const loadResult = await loader.load({
          importResult,
          autoInstallDeps: options?.autoInstallDeps ?? true,
          autoStart: options?.autoStart ?? true,
          envVars: options?.envVars,
        });

        return NextResponse.json({
          success: loadResult.success,
          sandboxId: loadResult.sandboxId,
          sandboxUrl: loadResult.sandboxUrl,
          projectInfo: loadResult.projectInfo,
          devServerUrl: loadResult.devServerUrl,
          stats: importResult.stats,
          warnings: [...importResult.warnings, ...loadResult.warnings],
          errors: loadResult.errors,
        });
      }

      case 'load-from-zip': {
        // Load project from ZIP file
        const { content, filename, options } = body;

        if (!content) {
          return NextResponse.json(
            { error: 'content (base64 encoded ZIP) is required' },
            { status: 400 }
          );
        }

        const importer = new RepoImporter();

        // Import from ZIP
        const importConfig: ImportConfig = {
          source: {
            type: 'zip',
            content,
            filename,
          },
          options: {
            autoInstallDeps: options?.autoInstallDeps ?? true,
            autoDetectType: true,
            ...options,
          },
        };

        const importResult = await importer.import(importConfig);

        if (!importResult.success) {
          return NextResponse.json(
            { 
              success: false,
              errors: importResult.errors,
            },
            { status: 400 }
          );
        }

        // Load into sandbox
        const loadResult = await loader.load({
          importResult,
          autoInstallDeps: options?.autoInstallDeps ?? true,
          autoStart: options?.autoStart ?? true,
        });

        return NextResponse.json({
          success: loadResult.success,
          sandboxId: loadResult.sandboxId,
          sandboxUrl: loadResult.sandboxUrl,
          projectInfo: loadResult.projectInfo,
          devServerUrl: loadResult.devServerUrl,
          stats: importResult.stats,
          warnings: loadResult.warnings,
          errors: loadResult.errors,
        });
      }

      case 'load-from-url': {
        // Load project from URL (archive)
        const { url, authHeader, options } = body;

        if (!url) {
          return NextResponse.json(
            { error: 'url is required' },
            { status: 400 }
          );
        }

        const importer = new RepoImporter();

        // Import from URL
        const importConfig: ImportConfig = {
          source: {
            type: 'url',
            url,
            authHeader,
          },
          options: {
            autoInstallDeps: options?.autoInstallDeps ?? true,
            autoDetectType: true,
            ...options,
          },
        };

        const importResult = await importer.import(importConfig);

        if (!importResult.success) {
          return NextResponse.json(
            { 
              success: false,
              errors: importResult.errors,
            },
            { status: 400 }
          );
        }

        // Load into sandbox
        const loadResult = await loader.load({
          importResult,
          autoInstallDeps: options?.autoInstallDeps ?? true,
          autoStart: options?.autoStart ?? true,
        });

        return NextResponse.json({
          success: loadResult.success,
          sandboxId: loadResult.sandboxId,
          sandboxUrl: loadResult.sandboxUrl,
          projectInfo: loadResult.projectInfo,
          devServerUrl: loadResult.devServerUrl,
          stats: importResult.stats,
          warnings: loadResult.warnings,
          errors: loadResult.errors,
        });
      }

      case 'load-files': {
        // Load files directly into sandbox
        const { files, sandboxId, projectInfo, options } = body;

        if (!files || !Array.isArray(files)) {
          return NextResponse.json(
            { error: 'files array is required' },
            { status: 400 }
          );
        }

        const loadResult = await loader.loadFromFiles(
          sandboxId,
          files,
          projectInfo
        );

        return NextResponse.json({
          success: loadResult.success,
          sandboxId: loadResult.sandboxId,
          sandboxUrl: loadResult.sandboxUrl,
          projectInfo: loadResult.projectInfo,
          warnings: loadResult.warnings,
          errors: loadResult.errors,
        });
      }

      case 'reload': {
        // Reload/restart project in sandbox
        const { sandboxId } = body;

        if (!sandboxId) {
          return NextResponse.json(
            { error: 'sandboxId is required' },
            { status: 400 }
          );
        }

        const result = await loader.reload(sandboxId);

        return NextResponse.json({
          success: result.success,
          error: result.error,
        });
      }

      case 'detect-project': {
        // Detect project type from files
        const { files } = body;

        if (!files || !Array.isArray(files)) {
          return NextResponse.json(
            { error: 'files array is required' },
            { status: 400 }
          );
        }

        // Create file set for detection
        const filePaths = new Set(files.map((f: any) => f.path));
        const fileContents = new Map<string, string>();
        for (const file of files) {
          if (file.content) {
            fileContents.set(file.path, file.content);
          }
        }

        // Parse package.json if present
        const packageJsonContent = fileContents.get('package.json');
        let dependencies: Record<string, string> = {};
        let devDependencies: Record<string, string> = {};
        
        if (packageJsonContent) {
          try {
            const pkg = JSON.parse(packageJsonContent);
            dependencies = pkg.dependencies || {};
            devDependencies = pkg.devDependencies || {};
          } catch {
            // Invalid JSON
          }
        }

        // Simple detection logic (abbreviated version)
        let type: DetectedProjectInfo['type'] = 'unknown';
        let packageManager: DetectedProjectInfo['packageManager'] = 'unknown';

        // Detect type
        if ('next' in dependencies || filePaths.has('next.config.js') || filePaths.has('next.config.ts')) {
          type = 'nextjs';
        } else if ('react' in dependencies) {
          type = 'react';
        } else if ('vue' in dependencies) {
          type = 'vue';
        } else if ('svelte' in dependencies) {
          type = 'svelte';
        } else if ('astro' in dependencies) {
          type = 'astro';
        } else if (filePaths.has('main.py') || filePaths.has('requirements.txt')) {
          type = 'fastapi';
        }

        // Detect package manager
        if (filePaths.has('pnpm-lock.yaml')) packageManager = 'pnpm';
        else if (filePaths.has('yarn.lock')) packageManager = 'yarn';
        else if (filePaths.has('package-lock.json')) packageManager = 'npm';
        else if (filePaths.has('bun.lockb')) packageManager = 'bun';

        const projectInfo: DetectedProjectInfo = {
          type,
          frameworks: [{ name: type, confidence: 0.9 }],
          packageManager,
          dependencies,
          devDependencies,
          configFiles: [],
          envVars: [],
        };

        return NextResponse.json({ projectInfo });
      }

      default:
        return NextResponse.json(
          { error: `Unknown action: ${action}` },
          { status: 400 }
        );
    }
  } catch (error) {
    console.error('Project load error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  // Get project info for a sandbox
  try {
    const { searchParams } = new URL(request.url);
    const sandboxId = searchParams.get('sandboxId');

    if (!sandboxId) {
      return NextResponse.json(
        { error: 'sandboxId parameter required' },
        { status: 400 }
      );
    }

    // Get sandbox files
    const filesResponse = await fetch(`${request.nextUrl.origin}/api/get-sandbox-files?sandboxId=${sandboxId}`);
    
    if (!filesResponse.ok) {
      return NextResponse.json(
        { error: 'Failed to get sandbox files' },
        { status: 500 }
      );
    }

    const filesData = await filesResponse.json();
    const files = filesData.files || [];

    // Analyze project
    const projectInfo = analyzeProject(files);

    return NextResponse.json({
      sandboxId,
      projectInfo,
      fileCount: files.length,
    });
  } catch (error) {
    console.error('Project info error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

// Helper function to analyze project
function analyzeProject(files: Array<{ path: string; content?: string }>): DetectedProjectInfo {
  const filePaths = new Set(files.map(f => f.path));
  
  // Find package.json
  const packageJson = files.find(f => f.path === 'package.json');
  let dependencies: Record<string, string> = {};
  let devDependencies: Record<string, string> = {};
  
  if (packageJson?.content) {
    try {
      const pkg = JSON.parse(packageJson.content);
      dependencies = pkg.dependencies || {};
      devDependencies = pkg.devDependencies || {};
    } catch {
      // Invalid JSON
    }
  }

  // Detect type
  let type: DetectedProjectInfo['type'] = 'unknown';
  
  if ('next' in dependencies) type = 'nextjs';
  else if ('@remix-run/react' in dependencies) type = 'remix';
  else if ('nuxt' in dependencies) type = 'nuxt';
  else if ('@sveltejs/kit' in dependencies || '@sveltejs/kit' in devDependencies) type = 'sveltekit';
  else if ('astro' in dependencies) type = 'astro';
  else if ('vue' in dependencies) type = 'vue';
  else if ('svelte' in dependencies) type = 'svelte';
  else if ('react' in dependencies) type = 'react';
  else if ('@nestjs/core' in dependencies) type = 'nestjs';
  else if ('express' in dependencies) type = 'express';
  else if ('fastify' in dependencies) type = 'fastify';
  else if ('hono' in dependencies) type = 'hono';
  else if (filePaths.has('main.py')) type = 'fastapi';
  else if (filePaths.has('manage.py')) type = 'django';
  else if (filePaths.has('Cargo.toml')) type = 'rust';
  else if (filePaths.has('go.mod')) type = 'go';

  // Detect package manager
  let packageManager: DetectedProjectInfo['packageManager'] = 'unknown';
  if (filePaths.has('pnpm-lock.yaml')) packageManager = 'pnpm';
  else if (filePaths.has('yarn.lock')) packageManager = 'yarn';
  else if (filePaths.has('package-lock.json')) packageManager = 'npm';
  else if (filePaths.has('bun.lockb')) packageManager = 'bun';
  else if (filePaths.has('poetry.lock')) packageManager = 'poetry';
  else if (filePaths.has('requirements.txt')) packageManager = 'pip';
  else if (filePaths.has('Cargo.toml')) packageManager = 'cargo';
  else if (filePaths.has('go.mod')) packageManager = 'go';

  // Get config files
  const configFiles = files
    .filter(f => 
      f.path.endsWith('.config.js') ||
      f.path.endsWith('.config.ts') ||
      f.path.endsWith('.config.mjs') ||
      f.path === 'tsconfig.json' ||
      f.path === '.eslintrc.js'
    )
    .map(f => f.path);

  return {
    type,
    frameworks: [{ name: type, confidence: 0.9 }],
    packageManager,
    dependencies,
    devDependencies,
    configFiles,
    envVars: [],
  };
}
