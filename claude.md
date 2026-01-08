# Claude AI Integration Guide

## Overview

This document describes how Claude (and other AI models) integrate with Open Lovable for code generation and editing.

## Supported Models

Configured in `config/app.config.ts`:

```typescript
ai: {
  defaultModel: 'openai/gpt-5',  // Default model
  availableModels: [
    'openai/gpt-5',
    'moonshotai/kimi-k2-instruct-0905',
    'anthropic/claude-sonnet-4-20250514',
    'google/gemini-3-pro-preview'
  ]
}
```

## Provider Resolution

File: `lib/ai/provider-manager.ts`

```typescript
// Model ID format: "provider/model-name"
// Examples:
//   "openai/gpt-5" → OpenAI provider, model "gpt-5"
//   "anthropic/claude-sonnet-4-20250514" → Anthropic provider
//   "moonshotai/kimi-k2-instruct-0905" → Groq provider (special case)
```

## Code Generation Flow

### 1. User Prompt → API
```
POST /api/generate-ai-code-stream
{
  prompt: "Create a login form",
  model: "openai/gpt-5",
  context: { sandboxId, currentFiles, ... },
  isEdit: false,
  uploadedFiles: { "path": "content" }
}
```

### 2. Context Building
The API builds a comprehensive system prompt including:
- Current sandbox files
- Conversation history
- User preferences
- Uploaded file contents
- Edit vs. create instructions

### 3. Streaming Response
AI responds with structured output:
```xml
<file path="src/App.jsx">
import React from 'react';
// ... code
</file>

<file path="src/components/LoginForm.jsx">
// ... component code
</file>

<package>axios</package>
```

### 4. Code Application
`/api/apply-ai-code-stream` parses the response and:
1. Extracts `<file>` blocks
2. Writes files to sandbox
3. Detects `<package>` tags
4. Installs dependencies
5. Restarts Vite if needed

## System Prompt Structure

```
You are an expert React developer...

📎 UPLOADED FILES CONTEXT:
[If user uploaded files, they appear here]

🚨 CRITICAL RULES:
1. DO EXACTLY WHAT IS ASKED
2. CHECK App.jsx FIRST
3. USE STANDARD TAILWIND CLASSES
4. FILE COUNT LIMITS
5. DO NOT CREATE SVGs FROM SCRATCH

[If editing existing app:]
CRITICAL: THIS IS AN EDIT TO AN EXISTING APPLICATION
- DO NOT regenerate entire app
- DO NOT create files that already exist
- ONLY edit exact files needed
```

## Response Format

### File Output
```xml
<file path="src/components/Button.jsx">
import React from 'react';

export default function Button({ children, onClick }) {
  return (
    <button 
      onClick={onClick}
      className="px-4 py-2 bg-blue-500 text-white rounded"
    >
      {children}
    </button>
  );
}
</file>
```

### Package Dependencies
```xml
<package>react-router-dom</package>
<package>axios</package>
```

### Tool Calls (for package installation)
```json
{
  "type": "tool-call",
  "toolName": "installPackage",
  "args": { "packageName": "lucide-react" }
}
```

## Edit Intent Analysis

For edits, `/api/analyze-edit-intent` uses AI to:
1. Understand what user wants to change
2. Identify which files need modification
3. Generate search terms to find relevant code
4. Return a structured plan

## Conversation Context

Maintained in `global.conversationState`:
```typescript
{
  conversationId: string,
  startedAt: number,
  lastUpdated: number,
  context: {
    messages: ConversationMessage[],
    edits: ConversationEdit[],
    projectEvolution: { majorChanges: [] },
    userPreferences: {}
  }
}
```

## Error Handling

### Quota Errors
```json
{
  "type": "error",
  "error": {
    "type": "insufficient_quota",
    "message": "You exceeded your current quota..."
  }
}
```

### Model-Specific Handling
- OpenAI: No temperature for reasoning models
- Anthropic: Different max token limits
- Groq: Special model name handling

## Adding New Models

1. Add to `appConfig.ai.availableModels`
2. Add display name to `modelDisplayNames`
3. If special handling needed, add to `modelApiConfig`
4. Update provider resolution in `lib/ai/provider-manager.ts`

## Tips for Better Results

1. **Be specific**: "Change the header background to blue" > "Update header"
2. **Reference existing components**: "In the Hero component, add..."
3. **One change at a time**: Multiple changes can confuse context
4. **Provide context**: Upload relevant files, describe current state

---

## Full-Stack Generator Integration

Open Lovable includes a comprehensive full-stack application generator that can be integrated with AI code generation.

### Overview

The full-stack generator creates complete, production-ready applications:
- Frontend (React/Vite, Next.js, Vue, Svelte, Astro)
- Backend (FastAPI, Express, NestJS, Django, Flask, Hono)
- Database (PostgreSQL, MySQL, MongoDB, SQLite)
- Infrastructure (Docker, NGINX, CI/CD)

### Generator Architecture

```
lib/generators/full-stack/
├── types.ts                     # Type definitions
├── index.ts                     # Module exports
├── full-stack-generator.ts      # Main orchestrator class
├── schema-generator.ts          # Database schema generation
├── nginx-generator.ts           # NGINX configuration
├── docker-compose-generator.ts  # Docker orchestration
└── fastapi-generator.ts         # Python backend templates
```

### Type Definitions

#### Schema Field Types

```typescript
type SchemaFieldType = 
  | 'string'    // VARCHAR/String - short text
  | 'text'      // TEXT - long text
  | 'integer'   // INTEGER/INT
  | 'float'     // FLOAT/REAL
  | 'boolean'   // BOOLEAN
  | 'datetime'  // TIMESTAMP WITH TIMEZONE
  | 'date'      // DATE
  | 'json'      // JSON/JSONB
  | 'uuid'      // UUID as string
  | 'enum';     // ENUM type

interface SchemaField {
  name: string;           // Field name (snake_case)
  type: SchemaFieldType;
  required?: boolean;     // Default: true
  unique?: boolean;       // Create unique constraint
  default?: any;          // Default value
  enumValues?: string[];  // For enum type
  maxLength?: number;     // For string type
  minLength?: number;     // For validation
  description?: string;   // For documentation
}
```

#### Schema Model Definition

```typescript
interface SchemaModel {
  name: string;           // PascalCase (e.g., "User", "BlogPost")
  tableName?: string;     // Override table name (default: snake_case + 's')
  fields: SchemaField[];
  relations?: SchemaRelation[];
  timestamps?: boolean;   // Add created_at, updated_at (default: true)
  softDelete?: boolean;   // Add deleted_at for soft deletes
  indexes?: Array<{
    fields: string[];
    unique?: boolean;
    name?: string;
  }>;
}

interface SchemaRelation {
  name: string;
  type: 'one-to-one' | 'one-to-many' | 'many-to-many';
  target: string;         // Target model name
  foreignKey?: string;    // Foreign key column name
  through?: string;       // Junction table for many-to-many
  onDelete?: 'cascade' | 'set-null' | 'restrict' | 'no-action';
  onUpdate?: 'cascade' | 'set-null' | 'restrict' | 'no-action';
}
```

#### Full Configuration

```typescript
interface FullStackConfig {
  projectName: string;
  description?: string;
  
  frontend: {
    framework: 'react-vite' | 'nextjs' | 'vue' | 'svelte' | 'astro';
    styling?: 'tailwind' | 'css-modules' | 'styled-components' | 'chakra' | 'shadcn';
    stateManagement?: 'zustand' | 'jotai' | 'redux' | 'tanstack-query' | 'none';
  };
  
  backend: {
    framework: 'fastapi' | 'express' | 'nestjs' | 'django' | 'flask' | 'hono';
    apiStyle?: 'rest' | 'graphql' | 'trpc' | 'grpc';
    validation?: boolean;
    rateLimit?: boolean;
    cors?: boolean;
  };
  
  database: {
    type: 'postgres' | 'mysql' | 'mongodb' | 'sqlite' | 'supabase' | 'planetscale';
    schema: DatabaseSchema;
    migrations?: boolean;
    seeding?: boolean;
  };
  
  auth?: {
    method: 'jwt' | 'session' | 'oauth' | 'supabase-auth' | 'clerk' | 'nextauth';
    providers?: ('google' | 'github' | 'discord' | 'email')[];
    roles?: string[];
  };
  
  deployment: {
    target: 'docker-compose' | 'kubernetes' | 'vercel' | 'railway' | 'fly-io';
    ssl?: boolean;
    domain?: string;
  };
  
  features?: {
    swagger?: boolean;
    monitoring?: boolean;
    logging?: boolean;
    testing?: boolean;
    ci?: boolean;
  };
}
```

### API Endpoints

#### POST /api/generate-full-stack

Generates a complete full-stack application.

**Request:**
```json
{
  "config": {
    "projectName": "my-app",
    "frontend": { "framework": "react-vite", "styling": "tailwind" },
    "backend": { "framework": "fastapi" },
    "database": {
      "type": "postgres",
      "schema": {
        "models": [
          {
            "name": "User",
            "fields": [
              { "name": "email", "type": "string", "required": true, "unique": true },
              { "name": "name", "type": "string" }
            ]
          }
        ]
      }
    },
    "deployment": { "target": "docker-compose" }
  }
}
```

**Response:**
```json
{
  "success": true,
  "files": [
    { "path": "package.json", "content": "...", "description": "Root package.json" },
    { "path": "frontend/src/App.tsx", "content": "..." },
    { "path": "backend/app/main.py", "content": "..." }
  ],
  "summary": {
    "totalFiles": 45,
    "frontend": 12,
    "backend": 25,
    "config": 5,
    "documentation": 3
  }
}
```

#### POST /api/generate-schema

Generates database schemas only (SQLAlchemy models, Pydantic schemas).

**Request:**
```json
{
  "databaseType": "postgres",
  "schema": {
    "models": [
      {
        "name": "Post",
        "fields": [
          { "name": "title", "type": "string", "required": true },
          { "name": "content", "type": "text" }
        ],
        "timestamps": true
      }
    ]
  },
  "options": {
    "migrations": true,
    "seeding": true
  }
}
```

### Generator Classes

#### FullStackGenerator

Main orchestrator that coordinates all sub-generators:

```typescript
import { FullStackGenerator } from '@/lib/generators/full-stack';

const generator = new FullStackGenerator(config);
const result = await generator.generate();

// result.files contains all generated files
// result.summary provides statistics
// result.errors/warnings for issues
```

#### SchemaGenerator

Generates SQLAlchemy models and Pydantic schemas:

```typescript
import { SchemaGenerator } from '@/lib/generators/full-stack';

const schemaGen = new SchemaGenerator({
  type: 'postgres',
  schema: databaseSchema,
  migrations: true,
  seeding: true
});

const files = schemaGen.generate();
// Returns model files, schema files, migration config
```

#### FastAPIGenerator

Generates complete FastAPI backend:

```typescript
import { FastAPIGenerator } from '@/lib/generators/full-stack';

const fastapiGen = new FastAPIGenerator(config);
const files = fastapiGen.generate();

// Generates:
// - main.py with FastAPI app
// - CRUD routes for each model
// - Auth system (if enabled)
// - Middleware, utils, config
// - requirements.txt
```

#### NginxGenerator

Generates production NGINX configuration:

```typescript
import { NginxGenerator } from '@/lib/generators/full-stack';

const nginxGen = new NginxGenerator(config, services);
const files = nginxGen.generate();

// Generates:
// - nginx.conf (main config)
// - Server blocks with reverse proxy
// - SSL configuration
// - Security headers
// - Rate limiting
```

#### DockerComposeGenerator

Generates Docker orchestration:

```typescript
import { DockerComposeGenerator } from '@/lib/generators/full-stack';

const dockerGen = new DockerComposeGenerator(config, services);
const yaml = dockerGen.generate();
const devOverride = dockerGen.generateDevOverride();
const prodOverride = dockerGen.generateProdOverride();
```

### Generated File Mappings

#### Python Type Mappings

| SchemaField Type | SQLAlchemy | Pydantic | Example |
|-----------------|------------|----------|---------|
| `string` | `String(255)` | `str` | `email: str` |
| `text` | `Text` | `str` | `content: str` |
| `integer` | `Integer` | `int` | `age: int` |
| `float` | `Float` | `float` | `price: float` |
| `boolean` | `Boolean` | `bool` | `is_active: bool` |
| `datetime` | `DateTime(tz=True)` | `datetime` | `created_at: datetime` |
| `date` | `Date` | `date` | `birth_date: date` |
| `json` | `JSON` | `dict` | `metadata: dict` |
| `uuid` | `String(36)` | `str` | `id: str` |
| `enum` | `Enum(...)` | `Literal[...]` | `status: Literal['a','b']` |

### Integration with AI Generation

The full-stack generator can be used in conjunction with AI code generation:

1. **Initial Setup**: Use `/api/generate-full-stack` to create project structure
2. **Feature Development**: Use AI chat to add features to generated code
3. **Schema Evolution**: Use `/api/generate-schema` to add new models
4. **Apply Changes**: Use `/api/apply-ai-code-stream` to write files to sandbox

### Example: Complete SaaS Application

```typescript
const saasConfig: FullStackConfig = {
  projectName: 'acme-saas',
  description: 'Multi-tenant SaaS platform',
  
  frontend: {
    framework: 'react-vite',
    styling: 'shadcn',
    stateManagement: 'tanstack-query'
  },
  
  backend: {
    framework: 'fastapi',
    apiStyle: 'rest',
    validation: true,
    rateLimit: true
  },
  
  database: {
    type: 'postgres',
    schema: {
      models: [
        {
          name: 'Organization',
          fields: [
            { name: 'name', type: 'string', required: true },
            { name: 'slug', type: 'string', unique: true },
            { name: 'plan', type: 'enum', enumValues: ['free', 'pro', 'enterprise'] }
          ],
          timestamps: true
        },
        {
          name: 'User',
          fields: [
            { name: 'email', type: 'string', required: true, unique: true },
            { name: 'name', type: 'string' },
            { name: 'role', type: 'enum', enumValues: ['owner', 'admin', 'member'] }
          ],
          relations: [
            { name: 'organization', type: 'one-to-many', target: 'Organization' }
          ],
          timestamps: true
        },
        {
          name: 'Project',
          fields: [
            { name: 'name', type: 'string', required: true },
            { name: 'description', type: 'text' },
            { name: 'settings', type: 'json' }
          ],
          relations: [
            { name: 'organization', type: 'one-to-many', target: 'Organization' }
          ],
          timestamps: true
        }
      ]
    },
    migrations: true,
    seeding: true
  },
  
  auth: {
    method: 'jwt',
    providers: ['email', 'google', 'github']
  },
  
  deployment: {
    target: 'docker-compose',
    ssl: true,
    domain: 'app.acme.com'
  },
  
  features: {
    swagger: true,
    monitoring: true,
    logging: true,
    testing: true,
    ci: true
  }
};

// Generate ~60 files with complete setup
const result = await new FullStackGenerator(saasConfig).generate();
```
