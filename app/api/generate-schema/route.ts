import { NextRequest, NextResponse } from 'next/server';
import { SchemaGenerator } from '@/lib/generators/full-stack/schema-generator';
import type { DatabaseSchema, DatabaseType } from '@/lib/generators/full-stack/types';

export const dynamic = 'force-dynamic';

/**
 * POST /api/generate-schema
 * 
 * Generates database schema files (SQLAlchemy models, Pydantic schemas, migrations)
 * from a schema definition.
 * 
 * Request body:
 * {
 *   schema: DatabaseSchema,     // Database schema with models
 *   databaseType: DatabaseType, // postgres, mysql, mongodb, etc.
 *   options?: {
 *     migrations?: boolean,     // Generate Alembic migrations
 *     seeding?: boolean,        // Generate seed data scripts
 *     format?: 'sqlalchemy' | 'prisma' | 'drizzle'  // Output format (default: sqlalchemy)
 *   }
 * }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { schema, databaseType, options } = body as {
      schema: DatabaseSchema;
      databaseType: DatabaseType;
      options?: {
        migrations?: boolean;
        seeding?: boolean;
        format?: 'sqlalchemy' | 'prisma' | 'drizzle';
      };
    };

    if (!schema) {
      return NextResponse.json(
        { success: false, error: 'Schema is required' },
        { status: 400 }
      );
    }

    if (!schema.models || schema.models.length === 0) {
      return NextResponse.json(
        { success: false, error: 'At least one model is required in the schema' },
        { status: 400 }
      );
    }

    if (!databaseType) {
      return NextResponse.json(
        { success: false, error: 'Database type is required' },
        { status: 400 }
      );
    }

    // Validate models
    const errors: string[] = [];
    for (const model of schema.models) {
      if (!model.name) {
        errors.push('Model name is required');
      }
      if (!model.fields || model.fields.length === 0) {
        errors.push(`Model "${model.name}" must have at least one field`);
      }
      for (const field of model.fields || []) {
        if (!field.name) {
          errors.push(`Field in model "${model.name}" must have a name`);
        }
        if (!field.type) {
          errors.push(`Field "${field.name}" in model "${model.name}" must have a type`);
        }
      }
    }

    if (errors.length > 0) {
      return NextResponse.json(
        { success: false, errors },
        { status: 400 }
      );
    }

    console.log('[generate-schema] Generating schema:', {
      databaseType,
      modelCount: schema.models.length,
      migrations: options?.migrations,
      seeding: options?.seeding,
    });

    // Create schema generator
    const generator = new SchemaGenerator({
      type: databaseType,
      schema,
      migrations: options?.migrations ?? false,
      seeding: options?.seeding ?? false,
    });

    // Generate files
    const files = generator.generate();

    console.log('[generate-schema] Generated files:', files.length);

    return NextResponse.json({
      success: true,
      files,
      summary: {
        totalFiles: files.length,
        models: files.filter(f => f.path.includes('/models/')).length,
        schemas: files.filter(f => f.path.includes('/schemas/')).length,
        migrations: files.filter(f => f.path.includes('alembic')).length,
        scripts: files.filter(f => f.path.includes('/scripts/')).length,
      },
    });
  } catch (error) {
    console.error('[generate-schema] Error:', error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to generate schema',
      },
      { status: 500 }
    );
  }
}

/**
 * GET /api/generate-schema
 * 
 * Returns schema definition documentation and examples
 */
export async function GET() {
  return NextResponse.json({
    description: 'Database schema generator',
    usage: 'POST with schema definition to generate model and schema files',
    supportedDatabases: ['postgres', 'mysql', 'mongodb', 'sqlite', 'supabase', 'planetscale'],
    supportedFieldTypes: [
      'string',
      'text',
      'integer',
      'float',
      'boolean',
      'datetime',
      'date',
      'json',
      'uuid',
      'enum',
    ],
    exampleRequest: {
      databaseType: 'postgres',
      schema: {
        models: [
          {
            name: 'User',
            tableName: 'users',
            fields: [
              { name: 'email', type: 'string', required: true, unique: true, maxLength: 255 },
              { name: 'name', type: 'string', required: false, maxLength: 100 },
              { name: 'role', type: 'enum', enumValues: ['admin', 'user', 'guest'], default: 'user' },
              { name: 'is_active', type: 'boolean', default: true },
            ],
            timestamps: true,
            indexes: [
              { fields: ['email'], unique: true },
              { fields: ['role'] },
            ],
          },
          {
            name: 'Post',
            fields: [
              { name: 'title', type: 'string', required: true, maxLength: 200 },
              { name: 'content', type: 'text', required: true },
              { name: 'published', type: 'boolean', default: false },
              { name: 'metadata', type: 'json', required: false },
            ],
            relations: [
              {
                name: 'author',
                type: 'one-to-many',
                target: 'User',
                foreignKey: 'author_id',
                onDelete: 'cascade',
              },
            ],
            timestamps: true,
          },
        ],
        enums: {
          UserRole: ['admin', 'user', 'guest'],
          PostStatus: ['draft', 'published', 'archived'],
        },
      },
      options: {
        migrations: true,
        seeding: true,
      },
    },
    fieldOptions: {
      required: 'boolean - Whether the field is required (default: true)',
      unique: 'boolean - Whether the field must be unique',
      default: 'string | number | boolean | null - Default value',
      maxLength: 'number - Maximum length for string fields',
      minLength: 'number - Minimum length for string fields',
      enumValues: 'string[] - Possible values for enum fields',
      description: 'string - Field description for documentation',
    },
    relationTypes: [
      'one-to-one',
      'one-to-many',
      'many-to-many',
    ],
  });
}
