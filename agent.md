# Open Lovable - Agent Architecture & Debug Guide

## Overview

Open Lovable is an AI-powered website builder that lets users:
1. Scrape/clone existing websites
2. Upload HTML files and convert to React
3. **Upload ZIP files** containing full projects (including complex multi-service apps!)
4. Chat with AI to generate/edit React code
5. Preview changes in real-time via cloud sandboxes
6. **Generate complete full-stack applications** with frontend, backend, database, and deployment configs

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        FRONTEND (Next.js)                       │
├─────────────────────────────────────────────────────────────────┤
│  /                 - Home page (URL input, search, file upload) │
│  /generation       - Main editor (chat, code view, preview)     │
│  /builder          - Alternative builder interface              │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      API ROUTES (Next.js)                       │
├─────────────────────────────────────────────────────────────────┤
│  /api/create-ai-sandbox-v2  - Create cloud sandbox              │
│  /api/import-zip            - Extract ZIP + analyze project     │
│  /api/services              - Multi-service management          │
│  /api/apply-ai-code-stream  - Apply AI-generated code           │
│  /api/generate-ai-code-stream - Stream AI code generation       │
│  /api/get-sandbox-files     - List files in sandbox             │
│  /api/sandbox-status        - Check sandbox health              │
│  /api/restart-vite          - Restart dev server in sandbox     │
│  /api/install-packages      - Install npm packages              │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    SANDBOX PROVIDERS                            │
├─────────────────────────────────────────────────────────────────┤
│  lib/sandbox/providers/vercel-provider.ts  - Vercel Sandbox     │
│  lib/sandbox/providers/e2b-provider.ts     - E2B Sandbox        │
│  lib/sandbox/factory.ts                    - Provider factory   │
│  lib/sandbox/sandbox-manager.ts            - Lifecycle manager  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│               ADVANCED PROJECT ANALYZER                         │
├─────────────────────────────────────────────────────────────────┤
│  lib/project-analyzer.ts     - Detects project type/structure   │
│  lib/multi-service-runner.ts - Manages multiple services        │
│                                                                 │
│  Capabilities:                                                  │
│  - Monorepo detection (Turbo, Nx, Lerna, pnpm workspaces)      │
│  - Hybrid projects (Node.js + Python)                          │
│  - Multi-service apps (frontend + backend + API)               │
│  - Automatic port assignment                                    │
│  - Procfile/docker-compose generation                          │
└─────────────────────────────────────────────────────────────────┘

## Complex Multi-Service Projects

Open Lovable now supports importing complex projects like:

```
Your Project Structure (from image):
├── api/               → FastAPI backend (port 8030)
├── dashboard/         → Vite frontend (port 3030)
├── marketing-site/    → Vite preview (port 4173)
├── src/               → Shared code
├── supabase/          → Database config
├── requirements.txt   → Python deps
├── package.json       → Node deps
├── docker-compose.yml → Container config
└── .env               → Environment vars
```

### How It Works

1. **ProjectAnalyzer** (`lib/project-analyzer.ts`) scans the ZIP
2. Detects all services (frontend, backend, APIs)
3. Identifies project type: `monorepo`, `hybrid`, `single`
4. Creates ServiceConfig for each component:
   ```typescript
   {
     name: 'api',
     type: 'fastapi',
     port: 8030,
     path: 'api/',
     startCommand: 'uvicorn main:app --host 0.0.0.0 --port 8030'
   }
   ```
5. **MultiServiceRunner** (`lib/multi-service-runner.ts`) manages startup

### Supported Project Types

| Type | Detection | Start Command |
|------|-----------|---------------|
| `vite` | Has vite in deps | `npm run dev` |
| `nextjs` | Has next in deps | `npm run dev` |
| `cra` | Has react-scripts | `npm start` |
| `fastapi` | Has .py + fastapi imports | `uvicorn main:app` |
| `flask` | Has .py + flask imports | `flask run` |
| `django` | Has manage.py | `python manage.py runserver` |
| `express` | Has express in deps | `npm run dev` |
| `static` | Has index.html only | `serve -s .` |
| `monorepo` | Multiple package.json | Per-service |
| `hybrid` | Node + Python | Multi-service |

### Multi-Service API

```bash
# List all services
GET /api/services

# Start all services
POST /api/services
{ "action": "start-all" }

# Stop all services  
POST /api/services
{ "action": "stop-all" }

# Restart specific service
POST /api/services
{ "action": "restart", "serviceName": "api" }

# Get service logs
POST /api/services
{ "action": "logs", "serviceName": "dashboard" }
```

## ZIP Import Flow (Enhanced)

```
1. User uploads complex project ZIP
2. POST /api/create-ai-sandbox-v2
   - Creates sandbox with Node.js runtime
3. POST /api/import-zip
   - Extracts all files
   - ProjectAnalyzer scans structure
   - Detects: monorepo, hybrid, services
   - Installs deps for each service
   - Starts primary frontend (for preview)
   - Generates Procfile.generated
4. Redirect to /generation?sandbox=XXXX
5. GET /api/services returns all detected services
6. User can manage services from UI
```

## Known Issues & Fixes

### ✅ FIXED: Non-Vite Projects
Now detects project type and shows appropriate message

### ✅ FIXED: Sandbox Reuse  
Generation page now reuses existing sandbox

### ✅ FIXED: Toast Notifications
Toaster component properly mounted

### ⚠️ LIMITATION: Python Backend
Python projects run in sandbox but preview iframe only shows Node.js frontend.
API endpoints work directly (e.g., localhost:8030/docs)

### ⚠️ LIMITATION: Multiple Ports
Current sandbox providers expose port 5173 by default.
Multi-port support varies by provider.

## Global State (Server-Side)

```typescript
// These persist across API calls in the same Node process
global.activeSandboxProvider  // Current sandbox provider instance
global.sandboxData            // { sandboxId, url }
global.existingFiles          // Set<string> of files in sandbox
global.sandboxState           // { fileCache, sandbox, sandboxData }
global.conversationState      // Chat history, edits, context
global.projectAnalysis        // ProjectAnalysis from import-zip
```

## Environment Variables

```env
# Required
FIRECRAWL_API_KEY=...         # Website scraping

# Sandbox Provider (choose one)
SANDBOX_PROVIDER=vercel       # or 'e2b'

# Vercel Sandbox
VERCEL_OIDC_TOKEN=...         # From `vercel env pull`
# OR
VERCEL_TOKEN=...              # Personal access token
VERCEL_TEAM_ID=...
VERCEL_PROJECT_ID=...

# E2B Sandbox
E2B_API_KEY=...

# AI Providers (need at least one)
OPENAI_API_KEY=...            # For GPT models
ANTHROPIC_API_KEY=...         # For Claude
GROQ_API_KEY=...              # For Groq/Kimi
GEMINI_API_KEY=...            # For Gemini
```

## Debugging Commands

```bash
# Check sandbox status
curl http://localhost:3000/api/sandbox-status

# Kill current sandbox
curl -X POST http://localhost:3000/api/kill-sandbox

# View sandbox logs (if available)
curl http://localhost:3000/api/sandbox-logs

# Restart Vite in sandbox
curl -X POST http://localhost:3000/api/restart-vite
```

## File Structure Reference

```
app/
  page.tsx                    # Home page with URL/file upload
  generation/page.tsx         # Main editor page
  api/
    create-ai-sandbox-v2/     # Sandbox creation
    import-zip/               # ZIP extraction with project detection
    apply-ai-code-stream/     # Code application
    generate-ai-code-stream/  # AI code generation
    sandbox-status/           # Health check
    restart-vite/             # Dev server restart
    get-sandbox-files/        # File listing

lib/
  sandbox/
    providers/
      vercel-provider.ts      # Vercel sandbox implementation
      e2b-provider.ts         # E2B sandbox implementation
    factory.ts                # Provider selection
    sandbox-manager.ts        # Lifecycle management
    types.ts                  # Shared interfaces

config/
  app.config.ts               # App configuration (models, timeouts, etc.)
```

## Project Type Detection

The import-zip route now intelligently detects project types:

| Project Type | Detection Criteria | Dev Server Action |
|-------------|-------------------|-------------------|
| `vite` | Has `vite` or `react`/`vue`/`svelte` in deps | `npm run dev` (Vite) |
| `nextjs` | Has `next` in deps | `npm run dev` (Next) |
| `cra` | Has `react-scripts` in deps | `npm start` |
| `node` | Has Express/Fastify/Koa/Hapi | Uses detected script |
| `python` | Has `.py` files | **No server** (warning shown) |
| `static` | Has `index.html` only | **No server** (info shown) |
| `unknown` | No package.json | **No server** (warning shown) |

## Testing ZIP Import

```bash
# Create a test Vite project ZIP
cd /tmp
npm create vite@latest test-app -- --template react
cd test-app
zip -r ../test-vite.zip .

# Or create a simple React project
mkdir simple-react && cd simple-react
cat > package.json << 'EOF'
{
  "name": "simple-react",
  "scripts": { "dev": "vite" },
  "dependencies": { "react": "^18", "react-dom": "^18" },
  "devDependencies": { "vite": "^5", "@vitejs/plugin-react": "^4" }
}
EOF
mkdir src && echo 'export default () => <h1>Hello</h1>' > src/App.jsx
zip -r ../simple.zip .
```

Then upload the ZIP through the UI and verify:
1. Toast shows "Creating sandbox..."
2. Toast updates to "Importing..."
3. Toast shows success with project type (e.g., "Imported React: 5 files")
4. Redirects to `/generation?sandbox=...`
5. Preview iframe shows the running app

---

## Full-Stack Generator System

Open Lovable includes a powerful **Full-Stack Generator** that creates complete, production-ready applications with a single API call.

### Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                    FULL-STACK GENERATOR                         │
├─────────────────────────────────────────────────────────────────┤
│  lib/generators/full-stack/                                     │
│  ├── types.ts                 - Type definitions                │
│  ├── index.ts                 - Module exports                  │
│  ├── full-stack-generator.ts  - Main orchestrator              │
│  ├── schema-generator.ts      - Database schemas & models       │
│  ├── nginx-generator.ts       - NGINX configurations            │
│  ├── docker-compose-generator.ts - Docker orchestration        │
│  └── fastapi-generator.ts     - Python backend templates        │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      API ENDPOINTS                              │
├─────────────────────────────────────────────────────────────────┤
│  POST /api/generate-full-stack  - Generate complete app         │
│  POST /api/generate-schema      - Generate schemas only         │
│  GET  /api/generate-full-stack  - Get example configuration     │
│  GET  /api/generate-schema      - Get schema documentation      │
└─────────────────────────────────────────────────────────────────┘
```

### Type System

Located in `lib/generators/full-stack/types.ts`:

```typescript
// ═══════════════════════════════════════════════════════════════
// FRAMEWORK OPTIONS
// ═══════════════════════════════════════════════════════════════

type FrontendFramework = 'react-vite' | 'nextjs' | 'vue' | 'svelte' | 'astro';
type BackendFramework = 'fastapi' | 'express' | 'nestjs' | 'django' | 'flask' | 'hono';
type DatabaseType = 'postgres' | 'mysql' | 'mongodb' | 'sqlite' | 'supabase' | 'planetscale';
type AuthMethod = 'jwt' | 'session' | 'oauth' | 'supabase-auth' | 'clerk' | 'nextauth';
type DeploymentTarget = 'docker-compose' | 'kubernetes' | 'vercel' | 'railway' | 'fly-io';
type ApiStyle = 'rest' | 'graphql' | 'trpc' | 'grpc';

// ═══════════════════════════════════════════════════════════════
// DATABASE SCHEMA DEFINITIONS
// ═══════════════════════════════════════════════════════════════

interface SchemaField {
  name: string;
  type: 'string' | 'text' | 'integer' | 'float' | 'boolean' | 
        'datetime' | 'date' | 'json' | 'uuid' | 'enum';
  required?: boolean;
  unique?: boolean;
  default?: string | number | boolean | null;
  enumValues?: string[];
  maxLength?: number;
  minLength?: number;
  description?: string;
}

interface SchemaRelation {
  name: string;
  type: 'one-to-one' | 'one-to-many' | 'many-to-many';
  target: string;           // Target model name
  foreignKey?: string;
  through?: string;         // Junction table for many-to-many
  onDelete?: 'cascade' | 'set-null' | 'restrict' | 'no-action';
  onUpdate?: 'cascade' | 'set-null' | 'restrict' | 'no-action';
}

interface SchemaModel {
  name: string;             // PascalCase (e.g., "User", "BlogPost")
  tableName?: string;       // Override table name
  fields: SchemaField[];
  relations?: SchemaRelation[];
  timestamps?: boolean;     // Include created_at, updated_at
  softDelete?: boolean;     // Include deleted_at
  indexes?: Array<{
    fields: string[];
    unique?: boolean;
    name?: string;
  }>;
}

interface DatabaseSchema {
  models: SchemaModel[];
  enums?: Record<string, string[]>;
}

// ═══════════════════════════════════════════════════════════════
// FULL-STACK CONFIGURATION
// ═══════════════════════════════════════════════════════════════

interface FullStackConfig {
  projectName: string;
  description?: string;
  
  frontend: {
    framework: FrontendFramework;
    styling?: 'tailwind' | 'css-modules' | 'styled-components' | 'chakra' | 'shadcn';
    stateManagement?: 'zustand' | 'jotai' | 'redux' | 'tanstack-query' | 'none';
  };
  
  backend: {
    framework: BackendFramework;
    apiStyle?: ApiStyle;
    validation?: boolean;
    rateLimit?: boolean;
    cors?: boolean;
  };
  
  database: {
    type: DatabaseType;
    schema: DatabaseSchema;
    migrations?: boolean;
    seeding?: boolean;
  };
  
  auth?: {
    method: AuthMethod;
    providers?: ('google' | 'github' | 'discord' | 'email')[];
    roles?: string[];
  };
  
  deployment: {
    target: DeploymentTarget;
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

// ═══════════════════════════════════════════════════════════════
// GENERATED OUTPUT
// ═══════════════════════════════════════════════════════════════

interface GeneratedFile {
  path: string;
  content: string;
  description?: string;
  overwrite?: boolean;
}

interface GeneratorResult {
  success: boolean;
  files: GeneratedFile[];
  errors?: string[];
  warnings?: string[];
  summary: {
    totalFiles: number;
    frontend: number;
    backend: number;
    config: number;
    documentation: number;
  };
}
```

### FullStackGenerator Class

Main orchestrator in `lib/generators/full-stack/full-stack-generator.ts`:

```typescript
class FullStackGenerator {
  constructor(config: FullStackConfig);
  
  // Main generation method
  async generate(): Promise<GeneratorResult>;
  
  // Internal generation methods
  private async generateProjectStructure(): Promise<void>;
  private async generateFrontend(): Promise<void>;
  private async generateBackend(): Promise<void>;
  private async generateDatabase(): Promise<void>;
  private async generateDocker(): Promise<void>;
  private async generateDocumentation(): Promise<void>;
  private async generateCICD(): Promise<void>;
}
```

**Generation Flow:**
1. Validate configuration
2. Generate root project structure (package.json, .gitignore, .env.example)
3. Generate frontend application based on framework
4. Generate backend API based on framework
5. Generate database schemas and migrations
6. Generate Docker configuration (docker-compose.yml, Dockerfiles)
7. Generate NGINX reverse proxy config
8. Generate documentation (README.md, API docs)
9. Generate CI/CD pipeline (GitHub Actions)

### SchemaGenerator Class

Located in `lib/generators/full-stack/schema-generator.ts`:

```typescript
class SchemaGenerator {
  constructor(config: {
    type: DatabaseType;
    schema: DatabaseSchema;
    migrations?: boolean;
    seeding?: boolean;
  });
  
  generate(): GeneratedFile[];
  
  // Generates:
  // - SQLAlchemy models (app/models/*.py)
  // - Pydantic schemas (app/schemas/*.py)
  // - Alembic migration config (if enabled)
  // - Seed data scripts (if enabled)
}
```

**Type Mappings (Python/SQLAlchemy):**

| SchemaField Type | SQLAlchemy Type | Pydantic Type |
|-----------------|-----------------|---------------|
| `string` | `String(255)` | `str` |
| `text` | `Text` | `str` |
| `integer` | `Integer` | `int` |
| `float` | `Float` | `float` |
| `boolean` | `Boolean` | `bool` |
| `datetime` | `DateTime(timezone=True)` | `datetime` |
| `date` | `Date` | `date` |
| `json` | `JSON` | `dict` |
| `uuid` | `String(36)` | `str` |
| `enum` | `Enum(...)` | `Literal[...]` |

**Generated Model Example:**

```python
# app/models/user.py
from sqlalchemy import Column, String, Boolean, DateTime
from sqlalchemy.sql import func
from app.models.base import Base, TimestampMixin, UUIDMixin

class User(Base, UUIDMixin, TimestampMixin):
    __tablename__ = 'users'
    
    email = Column(String(255), unique=True, nullable=False, index=True)
    name = Column(String(100), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    
    def __repr__(self):
        return f"<User(id={self.id}, email={self.email})>"
```

**Generated Schema Example:**

```python
# app/schemas/user.py
from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, Field

class UserBase(BaseSchema):
    email: str = Field(max_length=255)
    name: Optional[str] = Field(default=None, max_length=100)

class UserCreate(BaseModel):
    email: str = Field(max_length=255)
    name: Optional[str] = None
    password: str

class UserResponse(UserBase):
    id: str
    is_active: bool
    created_at: datetime
    updated_at: datetime
    
    model_config = {"from_attributes": True}
```

### NginxGenerator Class

Located in `lib/generators/full-stack/nginx-generator.ts`:

```typescript
class NginxGenerator {
  constructor(config: FullStackConfig, services: ServiceDefinition[]);
  
  generate(): GeneratedFile[];
  
  // Generates:
  // - nginx/nginx.conf           (main config)
  // - nginx/conf.d/default.conf  (server config)
  // - nginx/conf.d/ssl.conf      (SSL settings)
  // - nginx/conf.d/security.conf (security headers)
  // - nginx/conf.d/rate-limit.conf
  // - nginx/Dockerfile
}
```

**Generated NGINX Features:**
- Reverse proxy to frontend and backend services
- Load balancing with upstream configurations
- SSL/TLS with modern cipher suites
- Gzip compression
- Security headers (X-Frame-Options, CSP, etc.)
- Rate limiting zones
- WebSocket proxy support
- Static asset caching
- Health check endpoints

**Example Server Block:**

```nginx
upstream frontend {
    server frontend:5173;
    keepalive 32;
}

upstream backend {
    server backend:8000;
    keepalive 32;
}

server {
    listen 80;
    server_name localhost;

    # API proxy
    location /api/ {
        proxy_pass http://backend/api/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    # Frontend
    location / {
        proxy_pass http://frontend/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
    }
}
```

### DockerComposeGenerator Class

Located in `lib/generators/full-stack/docker-compose-generator.ts`:

```typescript
class DockerComposeGenerator {
  constructor(config: FullStackConfig, services: ServiceDefinition[]);
  
  generate(): string;           // Main docker-compose.yml
  generateDevOverride(): string;   // Development overrides
  generateProdOverride(): string;  // Production overrides
}
```

**Generated Services:**

| Service | Image/Build | Ports | Features |
|---------|-------------|-------|----------|
| `frontend` | `./frontend` | 5173:80 | Hot reload in dev |
| `backend` | `./backend` | 8000:8000 | Auto-reload, health check |
| `db` | `postgres:16-alpine` | 5432:5432 | Persistent volume |
| `nginx` | `./nginx` | 80:80, 443:443 | Reverse proxy |
| `redis` | `redis:7-alpine` | 6379:6379 | Caching (optional) |

**Health Checks:**

```yaml
services:
  backend:
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8000/health"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 40s
    depends_on:
      db:
        condition: service_healthy
```

### FastAPIGenerator Class

Located in `lib/generators/full-stack/fastapi-generator.ts`:

```typescript
class FastAPIGenerator {
  constructor(config: FullStackConfig);
  
  generate(): GeneratedFile[];
  
  // Generates complete FastAPI application:
  // - app/main.py           (FastAPI app with lifespan)
  // - app/core/config.py    (Pydantic Settings)
  // - app/core/database.py  (Async SQLAlchemy setup)
  // - app/core/deps.py      (Dependency injection)
  // - app/api/__init__.py   (Router aggregator)
  // - app/api/routes/*.py   (CRUD routes per model)
  // - app/middleware.py     (Logging, timing middleware)
  // - app/utils.py          (Utility functions)
  // - requirements.txt      (Python dependencies)
  
  // If auth enabled:
  // - app/auth/routes.py    (Login, register, me)
  // - app/auth/security.py  (JWT, password hashing)
  // - app/auth/deps.py      (Auth dependencies)
  // - app/auth/schemas.py   (Auth Pydantic models)
  // - app/models/user.py    (User model)
}
```

**Generated API Structure:**

```
backend/
├── app/
│   ├── __init__.py
│   ├── main.py                 # FastAPI application
│   ├── middleware.py           # Custom middleware
│   ├── utils.py
│   ├── api/
│   │   ├── __init__.py         # Router aggregator
│   │   └── routes/
│   │       ├── user.py         # /api/users CRUD
│   │       └── post.py         # /api/posts CRUD
│   ├── auth/                   # If auth enabled
│   │   ├── __init__.py
│   │   ├── routes.py           # /api/auth/*
│   │   ├── security.py         # JWT utilities
│   │   ├── deps.py             # get_current_user
│   │   └── schemas.py
│   ├── core/
│   │   ├── config.py           # Settings
│   │   ├── database.py         # SQLAlchemy async
│   │   └── deps.py             # Common deps
│   ├── models/
│   │   ├── __init__.py
│   │   ├── base.py             # Base, mixins
│   │   └── *.py                # Generated models
│   ├── schemas/
│   │   ├── __init__.py
│   │   ├── base.py
│   │   └── *.py                # Generated schemas
│   └── scripts/
│       └── seed.py             # Database seeding
├── alembic/                    # If migrations enabled
│   ├── env.py
│   ├── script.py.mako
│   └── versions/
├── alembic.ini
├── requirements.txt
└── Dockerfile
```

**Generated CRUD Route Example:**

```python
# app/api/routes/user.py
from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select, func

from app.core.deps import DBSession, PaginationParams
from app.models import User
from app.schemas import UserCreate, UserUpdate, UserResponse, UserList

router = APIRouter(prefix="/users", tags=["User"])

@router.get("/", response_model=UserList)
async def list_users(db: DBSession, pagination: PaginationParams):
    """List all users with pagination"""
    count_query = select(func.count()).select_from(User)
    total = (await db.execute(count_query)).scalar() or 0
    
    query = (
        select(User)
        .offset(pagination.offset)
        .limit(pagination.page_size)
        .order_by(User.created_at.desc())
    )
    items = (await db.execute(query)).scalars().all()
    
    return UserList(items=items, total=total, page=pagination.page, page_size=pagination.page_size)

@router.post("/", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def create_user(data: UserCreate, db: DBSession):
    """Create a new user"""
    user = User(**data.model_dump())
    db.add(user)
    await db.flush()
    await db.refresh(user)
    return user
```

### API Endpoint Usage

#### Generate Full-Stack Application

```bash
POST /api/generate-full-stack

# Request Body:
{
  "config": {
    "projectName": "my-saas-app",
    "description": "A SaaS application with user management",
    "frontend": {
      "framework": "react-vite",
      "styling": "tailwind",
      "stateManagement": "tanstack-query"
    },
    "backend": {
      "framework": "fastapi",
      "apiStyle": "rest",
      "validation": true,
      "rateLimit": true
    },
    "database": {
      "type": "postgres",
      "schema": {
        "models": [
          {
            "name": "User",
            "fields": [
              { "name": "email", "type": "string", "required": true, "unique": true },
              { "name": "name", "type": "string", "maxLength": 100 },
              { "name": "role", "type": "enum", "enumValues": ["admin", "user"], "default": "user" }
            ],
            "timestamps": true
          },
          {
            "name": "Project",
            "fields": [
              { "name": "name", "type": "string", "required": true },
              { "name": "description", "type": "text" },
              { "name": "is_active", "type": "boolean", "default": true }
            ],
            "relations": [
              { "name": "owner", "type": "one-to-many", "target": "User" }
            ],
            "timestamps": true
          }
        ]
      },
      "migrations": true,
      "seeding": true
    },
    "auth": {
      "method": "jwt",
      "providers": ["email"]
    },
    "deployment": {
      "target": "docker-compose",
      "ssl": false
    },
    "features": {
      "swagger": true,
      "monitoring": true,
      "ci": true
    }
  }
}

# Response:
{
  "success": true,
  "files": [
    { "path": "package.json", "content": "...", "description": "Root package.json" },
    { "path": "docker-compose.yml", "content": "..." },
    { "path": "frontend/package.json", "content": "..." },
    { "path": "frontend/src/App.tsx", "content": "..." },
    { "path": "backend/app/main.py", "content": "..." },
    // ... 50+ files
  ],
  "summary": {
    "totalFiles": 52,
    "frontend": 15,
    "backend": 28,
    "config": 6,
    "documentation": 3
  }
}
```

#### Generate Schema Only

```bash
POST /api/generate-schema

# Request Body:
{
  "databaseType": "postgres",
  "schema": {
    "models": [
      {
        "name": "BlogPost",
        "fields": [
          { "name": "title", "type": "string", "required": true, "maxLength": 200 },
          { "name": "slug", "type": "string", "unique": true },
          { "name": "content", "type": "text", "required": true },
          { "name": "published_at", "type": "datetime" },
          { "name": "status", "type": "enum", "enumValues": ["draft", "published", "archived"] }
        ],
        "indexes": [
          { "fields": ["slug"], "unique": true },
          { "fields": ["status", "published_at"] }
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

# Response:
{
  "success": true,
  "files": [
    { "path": "app/models/base.py", "content": "..." },
    { "path": "app/models/blog_post.py", "content": "..." },
    { "path": "app/models/__init__.py", "content": "..." },
    { "path": "app/schemas/base.py", "content": "..." },
    { "path": "app/schemas/blog_post.py", "content": "..." },
    { "path": "app/schemas/__init__.py", "content": "..." },
    { "path": "alembic.ini", "content": "..." },
    { "path": "alembic/env.py", "content": "..." },
    { "path": "app/scripts/seed.py", "content": "..." }
  ],
  "summary": {
    "totalFiles": 9,
    "models": 3,
    "schemas": 3,
    "migrations": 2,
    "scripts": 1
  }
}
```

### Generated Project Structure

```
my-saas-app/
├── .github/
│   └── workflows/
│       └── ci.yml              # GitHub Actions CI/CD
├── frontend/
│   ├── src/
│   │   ├── main.tsx            # React entry point
│   │   ├── App.tsx             # Main app with routing
│   │   ├── index.css           # Tailwind imports
│   │   ├── components/
│   │   │   └── Layout.tsx      # Layout wrapper
│   │   ├── hooks/
│   │   │   ├── useUser.ts      # User CRUD hooks
│   │   │   └── useProject.ts   # Project CRUD hooks
│   │   ├── lib/
│   │   │   └── api.ts          # Axios client with interceptors
│   │   └── pages/
│   │       ├── HomePage.tsx
│   │       └── NotFoundPage.tsx
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   ├── tailwind.config.js
│   ├── postcss.config.js
│   ├── tsconfig.json
│   ├── nginx.conf              # SPA serving config
│   └── Dockerfile
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py             # FastAPI app
│   │   ├── middleware.py
│   │   ├── utils.py
│   │   ├── api/
│   │   │   ├── __init__.py
│   │   │   └── routes/
│   │   │       ├── user.py
│   │   │       └── project.py
│   │   ├── auth/
│   │   │   ├── __init__.py
│   │   │   ├── routes.py
│   │   │   ├── security.py
│   │   │   ├── deps.py
│   │   │   └── schemas.py
│   │   ├── core/
│   │   │   ├── config.py
│   │   │   ├── database.py
│   │   │   └── deps.py
│   │   ├── models/
│   │   │   ├── __init__.py
│   │   │   ├── base.py
│   │   │   ├── user.py
│   │   │   └── project.py
│   │   ├── schemas/
│   │   │   ├── __init__.py
│   │   │   ├── base.py
│   │   │   ├── user.py
│   │   │   └── project.py
│   │   └── scripts/
│   │       └── seed.py
│   ├── alembic/
│   │   ├── env.py
│   │   ├── script.py.mako
│   │   └── versions/
│   ├── alembic.ini
│   ├── requirements.txt
│   └── Dockerfile
├── nginx/
│   ├── nginx.conf
│   ├── conf.d/
│   │   ├── default.conf
│   │   ├── security.conf
│   │   └── rate-limit.conf
│   └── Dockerfile
├── docs/
│   ├── API.md
│   └── DEVELOPMENT.md
├── .env.example
├── .gitignore
├── docker-compose.yml
├── package.json                # Root monorepo scripts
└── README.md
```

### Complete File Reference

```
lib/
├── generators/
│   └── full-stack/
│       ├── index.ts                     # Module exports
│       ├── types.ts                     # All type definitions
│       ├── full-stack-generator.ts      # Main orchestrator (1282 lines)
│       ├── schema-generator.ts          # SQLAlchemy/Pydantic (550 lines)
│       ├── nginx-generator.ts           # NGINX configs (400 lines)
│       ├── docker-compose-generator.ts  # Docker YAML (450 lines)
│       └── fastapi-generator.ts         # Python backend (650 lines)

app/
├── api/
│   ├── generate-full-stack/
│   │   └── route.ts                     # POST/GET full-stack generation
│   └── generate-schema/
│       └── route.ts                     # POST/GET schema generation
```

---

## GitHub Integration Module

Complete GitHub import/export system for seamless repository management.

### Architecture

```

                    GITHUB INTEGRATION                           

                                                                 
                          
    GitHubService    RepoImporter                       
    (API Client)         (Clone/Fetch)                      
                          
                                                               
                          
                                                              
                                                              
         
    RepoExporter         FolderScanner    ProjectLoader  
    (Push/Create)        (Local Files)      (Sandbox)    
         
                                                                 
-
                              
                              

                      API ENDPOINTS                              

  /api/github/auth         - OAuth & token validation            
  /api/github/repos        - List, search, create repos          
  /api/github/import       - Import repositories                 
  /api/github/export       - Export to GitHub                    
  /api/project/open        - Open projects from any source       
  /api/project/files       - Manage project files                
  /api/project/scan-folder - Scan local folders                  

```

### File Structure

```
lib/github/
 index.ts              # Module exports
 types.ts              # All type definitions (700+ lines)
 github-service.ts     # GitHub API client (900+ lines)
 repo-importer.ts      # Import from GitHub/URL/ZIP (600+ lines)
 repo-exporter.ts      # Export to GitHub/ZIP/Local (700+ lines)
 folder-scanner.ts     # Local folder scanning (500+ lines)
 project-loader.ts     # Load projects into sandbox (400+ lines)

app/api/
 github/
    auth/route.ts     # OAuth flow, token validation
    repos/route.ts    # Repository management
    import/route.ts   # Import operations
    export/route.ts   # Export operations
 project/
     open/route.ts     # Open projects from any source
     files/route.ts    # File operations
     scan-folder/route.ts # Local folder scanning
```
