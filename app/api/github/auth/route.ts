/**
 * GitHub Authentication API
 * 
 * Handles GitHub OAuth and token validation.
 */

import { NextRequest, NextResponse } from 'next/server';
import { GitHubService } from '@/lib/github';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action, token, code, clientId, clientSecret } = body;

    switch (action) {
      case 'validate': {
        // Validate an existing token
        if (!token) {
          return NextResponse.json(
            { error: 'Token is required' },
            { status: 400 }
          );
        }

        const github = new GitHubService(token);
        const result = await github.validateToken();

        if (result.valid) {
          return NextResponse.json({
            valid: true,
            user: result.user,
          });
        } else {
          return NextResponse.json({
            valid: false,
            error: result.error,
          });
        }
      }

      case 'exchange': {
        // Exchange OAuth code for token
        if (!code || !clientId || !clientSecret) {
          return NextResponse.json(
            { error: 'Code, clientId, and clientSecret are required' },
            { status: 400 }
          );
        }

        const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
          method: 'POST',
          headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            client_id: clientId,
            client_secret: clientSecret,
            code,
          }),
        });

        if (!tokenResponse.ok) {
          return NextResponse.json(
            { error: 'Failed to exchange code for token' },
            { status: 500 }
          );
        }

        const tokenData = await tokenResponse.json();

        if (tokenData.error) {
          return NextResponse.json(
            { error: tokenData.error_description || tokenData.error },
            { status: 400 }
          );
        }

        // Validate and get user info
        const github = new GitHubService(tokenData.access_token);
        const user = await github.getCurrentUser();

        return NextResponse.json({
          accessToken: tokenData.access_token,
          tokenType: tokenData.token_type,
          scope: tokenData.scope,
          user,
        });
      }

      case 'refresh': {
        // Refresh token (for OAuth apps with refresh tokens)
        // Note: Classic OAuth apps don't have refresh tokens
        return NextResponse.json(
          { error: 'Token refresh not supported for this token type' },
          { status: 400 }
        );
      }

      default:
        return NextResponse.json(
          { error: `Unknown action: ${action}` },
          { status: 400 }
        );
    }
  } catch (error) {
    console.error('GitHub auth error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  // Return OAuth URL for initiating flow
  const { searchParams } = new URL(request.url);
  const clientId = searchParams.get('client_id');
  const redirectUri = searchParams.get('redirect_uri');
  const scope = searchParams.get('scope') || 'repo,user';
  const state = searchParams.get('state') || Math.random().toString(36).slice(2);

  if (!clientId) {
    return NextResponse.json(
      { error: 'client_id is required' },
      { status: 400 }
    );
  }

  const params = new URLSearchParams({
    client_id: clientId,
    scope,
    state,
  });

  if (redirectUri) {
    params.set('redirect_uri', redirectUri);
  }

  const authUrl = `https://github.com/login/oauth/authorize?${params}`;

  return NextResponse.json({ authUrl, state });
}
