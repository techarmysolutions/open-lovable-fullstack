/**
 * GitHub Repositories API
 * 
 * List, search, and manage GitHub repositories.
 */

import { NextRequest, NextResponse } from 'next/server';
import { GitHubService } from '@/lib/github';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const token = request.headers.get('authorization')?.replace('Bearer ', '');
    
    if (!token) {
      return NextResponse.json(
        { error: 'Authorization token required' },
        { status: 401 }
      );
    }

    const github = new GitHubService(token);
    const action = searchParams.get('action') || 'list';

    switch (action) {
      case 'list': {
        // List user's repositories
        const type = searchParams.get('type') as 'all' | 'owner' | 'public' | 'private' | 'member' || 'all';
        const sort = searchParams.get('sort') as 'created' | 'updated' | 'pushed' | 'full_name' || 'updated';
        const direction = searchParams.get('direction') as 'asc' | 'desc' || 'desc';
        const page = parseInt(searchParams.get('page') || '1');
        const perPage = parseInt(searchParams.get('per_page') || '30');

        const result = await github.listUserRepos({
          type,
          sort,
          direction,
          page,
          perPage,
        });

        return NextResponse.json({
          repos: result.repos,
          hasMore: result.hasMore,
          page,
          perPage,
        });
      }

      case 'org': {
        // List organization repositories
        const org = searchParams.get('org');
        if (!org) {
          return NextResponse.json(
            { error: 'org parameter required' },
            { status: 400 }
          );
        }

        const type = searchParams.get('type') as 'all' | 'public' | 'private' || 'all';
        const sort = searchParams.get('sort') as 'created' | 'updated' | 'pushed' || 'updated';
        const page = parseInt(searchParams.get('page') || '1');
        const perPage = parseInt(searchParams.get('per_page') || '30');

        const result = await github.listOrgRepos(org, {
          type,
          sort,
          page,
          perPage,
        });

        return NextResponse.json({
          repos: result.repos,
          hasMore: result.hasMore,
          page,
          perPage,
        });
      }

      case 'get': {
        // Get specific repository
        const owner = searchParams.get('owner');
        const repo = searchParams.get('repo');

        if (!owner || !repo) {
          return NextResponse.json(
            { error: 'owner and repo parameters required' },
            { status: 400 }
          );
        }

        const repository = await github.getRepository(owner, repo);
        return NextResponse.json({ repo: repository });
      }

      case 'search': {
        // Search repositories
        const query = searchParams.get('q');
        if (!query) {
          return NextResponse.json(
            { error: 'q (query) parameter required' },
            { status: 400 }
          );
        }

        const sort = searchParams.get('sort') as 'stars' | 'forks' | 'updated' || 'stars';
        const order = searchParams.get('order') as 'asc' | 'desc' || 'desc';
        const page = parseInt(searchParams.get('page') || '1');
        const perPage = parseInt(searchParams.get('per_page') || '30');

        const result = await github.searchRepositories(query, {
          sort,
          order,
          page,
          perPage,
        });

        return NextResponse.json({
          repos: result.repos,
          totalCount: result.totalCount,
          hasMore: result.hasMore,
          page,
          perPage,
        });
      }

      case 'branches': {
        // List branches
        const owner = searchParams.get('owner');
        const repo = searchParams.get('repo');

        if (!owner || !repo) {
          return NextResponse.json(
            { error: 'owner and repo parameters required' },
            { status: 400 }
          );
        }

        const branches = await github.listBranches(owner, repo);
        return NextResponse.json({ branches });
      }

      case 'user': {
        // Get current user
        const user = await github.getCurrentUser();
        return NextResponse.json({ user });
      }

      case 'orgs': {
        // Get user's organizations
        const orgs = await github.getUserOrganizations();
        return NextResponse.json({ organizations: orgs });
      }

      default:
        return NextResponse.json(
          { error: `Unknown action: ${action}` },
          { status: 400 }
        );
    }
  } catch (error) {
    console.error('GitHub repos error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const token = request.headers.get('authorization')?.replace('Bearer ', '');
    
    if (!token) {
      return NextResponse.json(
        { error: 'Authorization token required' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { action } = body;
    const github = new GitHubService(token);

    switch (action) {
      case 'create': {
        // Create new repository
        const { name, description, isPrivate, autoInit, org } = body;

        if (!name) {
          return NextResponse.json(
            { error: 'name is required' },
            { status: 400 }
          );
        }

        const repo = await github.createRepository({
          name,
          description,
          private: isPrivate ?? false,
          autoInit: autoInit ?? false,
          org,
        });

        return NextResponse.json({ repo });
      }

      case 'fork': {
        // Fork a repository
        const { owner, repo, organization, newName } = body;

        if (!owner || !repo) {
          return NextResponse.json(
            { error: 'owner and repo are required' },
            { status: 400 }
          );
        }

        const forked = await github.forkRepository(owner, repo, {
          organization,
          name: newName,
        });

        return NextResponse.json({ repo: forked });
      }

      case 'delete': {
        // Delete repository
        const { owner, repo } = body;

        if (!owner || !repo) {
          return NextResponse.json(
            { error: 'owner and repo are required' },
            { status: 400 }
          );
        }

        await github.deleteRepository(owner, repo);
        return NextResponse.json({ success: true });
      }

      default:
        return NextResponse.json(
          { error: `Unknown action: ${action}` },
          { status: 400 }
        );
    }
  } catch (error) {
    console.error('GitHub repos error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
