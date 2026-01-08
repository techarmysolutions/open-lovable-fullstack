import { NextRequest, NextResponse } from 'next/server';
import { FullStackGenerator } from '@/lib/generators/full-stack';
import type { FullStackConfig } from '@/lib/generators/full-stack/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * POST /api/generate-full-stack
 * 
 * Generates a complete full-stack application based on the provided configuration.
 * 
 * Request body:
 * {
 *   config: FullStackConfig  // Full-stack application configuration
 * }
 * 
 * Response:
 * {
 *   success: boolean,
 *   files: GeneratedFile[],
 *   summary: { totalFiles, frontend, backend, config, documentation },
 *   errors?: string[],
 *   warnings?: string[]
 * }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { config } = body as { config: FullStackConfig };

    if (!config) {
      return NextResponse.json(
        {
          success: false,
          error: 'Configuration is required',
        },
        { status: 400 }
      );
    }

    // Validate required fields
    if (!config.projectName) {
      return NextResponse.json(
        {
          success: false,
          error: 'Project name is required',
        },
        { status: 400 }
      );
    }

    if (!config.frontend?.framework) {
      return NextResponse.json(
        {
          success: false,
          error: 'Frontend framework is required',
        },
        { status: 400 }
      );
    }

    if (!config.backend?.framework) {
      return NextResponse.json(
        {
          success: false,
          error: 'Backend framework is required',
        },
        { status: 400 }
      );
    }

    if (!config.database?.type) {
      return NextResponse.json(
        {
          success: false,
          error: 'Database type is required',
        },
        { status: 400 }
      );
    }

    console.log('[generate-full-stack] Generating full-stack application:', {
      projectName: config.projectName,
      frontend: config.frontend.framework,
      backend: config.backend.framework,
      database: config.database.type,
      models: config.database.schema?.models?.length || 0,
    });

    // Create generator and generate files
    const generator = new FullStackGenerator(config);
    const result = await generator.generate();

    console.log('[generate-full-stack] Generation complete:', {
      success: result.success,
      totalFiles: result.summary.totalFiles,
      errors: result.errors?.length || 0,
      warnings: result.warnings?.length || 0,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error('[generate-full-stack] Error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to generate full-stack application',
      },
      { status: 500 }
    );
  }
}

/**
 * GET /api/generate-full-stack
 * 
 * Returns example configuration for reference
 */
export async function GET() {
  const exampleConfig: FullStackConfig = {
    projectName: 'my-app',
    description: 'A full-stack web application',
    frontend: {
      framework: 'react-vite',
      styling: 'tailwind',
      stateManagement: 'tanstack-query',
    },
    backend: {
      framework: 'fastapi',
      apiStyle: 'rest',
      validation: true,
      rateLimit: true,
      cors: true,
    },
    database: {
      type: 'postgres',
      schema: {
        models: [
          {
            name: 'User',
            fields: [
              { name: 'email', type: 'string', required: true, unique: true },
              { name: 'name', type: 'string', required: false },
              { name: 'bio', type: 'text', required: false },
            ],
            timestamps: true,
          },
          {
            name: 'Post',
            fields: [
              { name: 'title', type: 'string', required: true, maxLength: 200 },
              { name: 'content', type: 'text', required: true },
              { name: 'published', type: 'boolean', default: false },
            ],
            relations: [
              { name: 'author', type: 'many-to-many', target: 'User' },
            ],
            timestamps: true,
          },
        ],
      },
      migrations: true,
      seeding: true,
    },
    auth: {
      method: 'jwt',
      providers: ['email'],
    },
    deployment: {
      target: 'docker-compose',
      ssl: false,
    },
    features: {
      swagger: true,
      monitoring: true,
      logging: true,
      testing: true,
      ci: true,
    },
  };

  return NextResponse.json({
    description: 'Full-stack application generator',
    usage: 'POST with config object to generate application files',
    exampleConfig,
    supportedOptions: {
      frontendFrameworks: ['react-vite', 'nextjs', 'vue', 'svelte', 'astro'],
      backendFrameworks: ['fastapi', 'express', 'nestjs', 'django', 'flask', 'hono'],
      databases: ['postgres', 'mysql', 'mongodb', 'sqlite', 'supabase', 'planetscale'],
      authMethods: ['jwt', 'session', 'oauth', 'supabase-auth', 'clerk', 'nextauth'],
      deploymentTargets: ['docker-compose', 'kubernetes', 'vercel', 'railway', 'fly-io'],
    },
  });
}
