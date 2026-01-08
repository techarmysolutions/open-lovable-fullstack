/**
 * GitHub Import API
 * 
 * Import repositories from GitHub, URLs, or ZIP files.
 */

import { NextRequest, NextResponse } from 'next/server';
import { RepoImporter, ImportConfig, GitHubService } from '@/lib/github';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { source, options, targetSandboxId } = body;

    if (!source || !source.type) {
      return NextResponse.json(
        { error: 'source with type is required' },
        { status: 400 }
      );
    }

    // Get GitHub token from header or body
    const token = request.headers.get('authorization')?.replace('Bearer ', '') || source.token;

    // Create importer
    const importer = new RepoImporter(token);

    // Build import config
    const importConfig: ImportConfig = {
      source,
      targetSandboxId,
      options: {
        autoInstallDeps: options?.autoInstallDeps ?? true,
        autoDetectType: options?.autoDetectType ?? true,
        overwriteExisting: options?.overwriteExisting ?? true,
        maxFileSize: options?.maxFileSize,
        maxTotalSize: options?.maxTotalSize,
        excludePatterns: options?.excludePatterns,
        includePatterns: options?.includePatterns,
        ...options,
      },
    };

    // Perform import
    const result = await importer.import(importConfig);

    if (!result.success) {
      return NextResponse.json(
        { 
          success: false,
          errors: result.errors,
          warnings: result.warnings,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      sandboxId: result.sandboxId,
      stats: result.stats,
      projectInfo: result.projectInfo,
      files: result.files,
      warnings: result.warnings,
    });
  } catch (error) {
    console.error('GitHub import error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  // Preview import without executing
  try {
    const { searchParams } = new URL(request.url);
    const token = request.headers.get('authorization')?.replace('Bearer ', '');
    const repoUrl = searchParams.get('repo');
    const branch = searchParams.get('branch');

    if (!repoUrl) {
      return NextResponse.json(
        { error: 'repo parameter required' },
        { status: 400 }
      );
    }

    // Parse repo URL
    const repoInfo = GitHubService.parseRepoUrl(repoUrl);
    if (!repoInfo) {
      return NextResponse.json(
        { error: 'Invalid repository URL' },
        { status: 400 }
      );
    }

    const { owner, repo } = repoInfo;

    // Create GitHub service to fetch repo info
    const github = new GitHubService(token || undefined);
    
    try {
      const repository = await github.getRepository(owner, repo);
      const branches = await github.listBranches(owner, repo);
      const defaultBranch = branch || repository.defaultBranch;

      // Get tree to estimate size
      const branchData = await github.getBranch(owner, repo, defaultBranch);
      const tree = await github.getTree(owner, repo, branchData.commit.sha, true);

      const fileCount = tree.tree.filter(t => t.type === 'blob').length;
      const totalSize = tree.tree
        .filter(t => t.type === 'blob' && t.size)
        .reduce((sum, t) => sum + (t.size || 0), 0);

      return NextResponse.json({
        repository: {
          name: repository.name,
          fullName: repository.fullName,
          description: repository.description,
          private: repository.private,
          defaultBranch: repository.defaultBranch,
          language: repository.language,
          topics: repository.topics,
          size: repository.size,
          stars: repository.stargazersCount,
          forks: repository.forksCount,
          updatedAt: repository.updatedAt,
        },
        branches: branches.map(b => ({
          name: b.name,
          protected: b.protected,
        })),
        preview: {
          fileCount,
          totalSize,
          truncated: tree.truncated,
          selectedBranch: defaultBranch,
        },
      });
    } catch (error) {
      // Might be private repo without token
      if (error instanceof Error && error.message.includes('404')) {
        return NextResponse.json(
          { error: 'Repository not found or private (token required)' },
          { status: 404 }
        );
      }
      throw error;
    }
  } catch (error) {
    console.error('GitHub import preview error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
