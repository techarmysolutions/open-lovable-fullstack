/**
 * GitHub Export API
 * 
 * Export projects to GitHub repositories or download as ZIP.
 */

import { NextRequest, NextResponse } from 'next/server';
import { RepoExporter, ExportConfig, GitHubService } from '@/lib/github';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action, target, sandboxId, files, options } = body;

    // Get GitHub token from header or body
    const token = request.headers.get('authorization')?.replace('Bearer ', '') || target?.token;

    if (!action) {
      return NextResponse.json(
        { error: 'action is required' },
        { status: 400 }
      );
    }

    const exporter = new RepoExporter(token);

    switch (action) {
      case 'export': {
        // Export to target (GitHub, ZIP, or local)
        if (!target || !target.type) {
          return NextResponse.json(
            { error: 'target with type is required' },
            { status: 400 }
          );
        }

        if (!files || !Array.isArray(files)) {
          return NextResponse.json(
            { error: 'files array is required' },
            { status: 400 }
          );
        }

        // Convert files array to Map
        const fileMap = new Map<string, string>();
        for (const file of files) {
          fileMap.set(file.path, file.content);
        }

        const exportConfig: ExportConfig = {
          target,
          sourceSandboxId: sandboxId || '',
          options: {
            excludePatterns: options?.excludePatterns,
            includePatterns: options?.includePatterns,
            includeNodeModules: options?.includeNodeModules ?? false,
            includeGit: options?.includeGit ?? false,
            includeEnvFiles: options?.includeEnvFiles ?? false,
            ...options,
          },
        };

        const result = await exporter.export(exportConfig, fileMap);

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
          stats: result.stats,
          result: result.targetResult,
          warnings: result.warnings,
        });
      }

      case 'create-repo': {
        // Create new repository and push files
        const { name, description, isPrivate, organization, files: repoFiles } = body;

        if (!name) {
          return NextResponse.json(
            { error: 'name is required' },
            { status: 400 }
          );
        }

        if (!token) {
          return NextResponse.json(
            { error: 'GitHub token required' },
            { status: 401 }
          );
        }

        // Convert files array to Map
        const fileMap = new Map<string, string>();
        if (repoFiles && Array.isArray(repoFiles)) {
          for (const file of repoFiles) {
            fileMap.set(file.path, file.content);
          }
        }

        const result = await exporter.createRepository(name, fileMap, {
          token,
          description,
          private: isPrivate,
          organization,
        });

        return NextResponse.json({
          success: true,
          repository: result.repository,
          branch: result.branch,
          commitSha: result.commitSha,
          repoUrl: result.repoUrl,
          created: result.created,
        });
      }

      case 'push': {
        // Push files to existing repository
        const { repository, branch, commitMessage, files: pushFiles } = body;

        if (!repository) {
          return NextResponse.json(
            { error: 'repository is required' },
            { status: 400 }
          );
        }

        if (!token) {
          return NextResponse.json(
            { error: 'GitHub token required' },
            { status: 401 }
          );
        }

        if (!pushFiles || !Array.isArray(pushFiles)) {
          return NextResponse.json(
            { error: 'files array is required' },
            { status: 400 }
          );
        }

        // Convert files array to Map
        const fileMap = new Map<string, string>();
        for (const file of pushFiles) {
          fileMap.set(file.path, file.content);
        }

        const exportConfig: ExportConfig = {
          target: {
            type: 'github',
            repository,
            branch,
            commitMessage: commitMessage || 'Update from Open Lovable',
            token,
            createBranch: true,
          },
          sourceSandboxId: sandboxId || '',
          options: options || {},
        };

        const result = await exporter.export(exportConfig, fileMap);

        if (!result.success) {
          return NextResponse.json(
            { 
              success: false,
              errors: result.errors,
            },
            { status: 400 }
          );
        }

        const ghResult = result.targetResult as any;
        return NextResponse.json({
          success: true,
          repository: ghResult.repository,
          branch: ghResult.branch,
          commitSha: ghResult.commitSha,
          commitUrl: ghResult.commitUrl,
        });
      }

      case 'fork-and-push': {
        // Fork repository and push changes
        const { sourceRepo, newName, organization, commitMessage, files: forkFiles } = body;

        if (!sourceRepo) {
          return NextResponse.json(
            { error: 'sourceRepo is required' },
            { status: 400 }
          );
        }

        if (!token) {
          return NextResponse.json(
            { error: 'GitHub token required' },
            { status: 401 }
          );
        }

        // Convert files array to Map
        const fileMap = new Map<string, string>();
        if (forkFiles && Array.isArray(forkFiles)) {
          for (const file of forkFiles) {
            fileMap.set(file.path, file.content);
          }
        }

        const result = await exporter.forkAndPush(sourceRepo, fileMap, {
          token,
          newName,
          organization,
          commitMessage,
        });

        return NextResponse.json({
          success: true,
          repository: result.repository,
          branch: result.branch,
          commitSha: result.commitSha,
          repoUrl: result.repoUrl,
        });
      }

      case 'create-pr': {
        // Create pull request
        const { targetRepo, sourceBranch, sourceRepo, title, body: prBody, targetBranch } = body;

        if (!targetRepo || !sourceBranch || !title) {
          return NextResponse.json(
            { error: 'targetRepo, sourceBranch, and title are required' },
            { status: 400 }
          );
        }

        if (!token) {
          return NextResponse.json(
            { error: 'GitHub token required' },
            { status: 401 }
          );
        }

        const pr = await exporter.createPullRequest(targetRepo, sourceBranch, {
          token,
          title,
          body: prBody,
          targetBranch,
          sourceRepo,
        });

        return NextResponse.json({
          success: true,
          pullRequest: {
            number: pr.number,
            url: pr.url,
            htmlUrl: pr.htmlUrl,
          },
        });
      }

      case 'sync': {
        // Sync with repository (bidirectional)
        const { repository, branch, direction, conflictStrategy, files: syncFiles } = body;

        if (!repository || !branch) {
          return NextResponse.json(
            { error: 'repository and branch are required' },
            { status: 400 }
          );
        }

        if (!token) {
          return NextResponse.json(
            { error: 'GitHub token required' },
            { status: 401 }
          );
        }

        // Convert files array to Map
        const fileMap = new Map<string, string>();
        if (syncFiles && Array.isArray(syncFiles)) {
          for (const file of syncFiles) {
            fileMap.set(file.path, file.content);
          }
        }

        const result = await exporter.sync({
          sandboxId: sandboxId || '',
          repository,
          branch,
          token,
          direction: direction || 'both',
          conflictStrategy: conflictStrategy || 'local',
        }, fileMap);

        return NextResponse.json({
          success: result.success,
          pushed: result.pushed,
          pulled: result.pulled,
          conflicts: result.conflicts,
          commitSha: result.commitSha,
        });
      }

      default:
        return NextResponse.json(
          { error: `Unknown action: ${action}` },
          { status: 400 }
        );
    }
  } catch (error) {
    console.error('GitHub export error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
