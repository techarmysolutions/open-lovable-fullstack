# Open Lovable

Chat with AI to build React apps instantly. An example app made by the [Firecrawl]

<img src="https://media1.giphy.com/media/v1.Y2lkPTc5MGI3NjExbmZtaHFleGRsMTNlaWNydGdianI4NGQ4dHhyZjB0d2VkcjRyeXBucCZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/ZFVLWMa6dVskQX0qu1/giphy.gif" alt="Open Lovable Demo" width="100%"/>

## Setup

1. **Clone & Install**
```bash
git clone https://github.com/firecrawl/open-lovable.git
cd open-lovable
pnpm install  # or npm install / yarn install
```

2. **Add `.env.local`**

```env
# =================================================================
# REQUIRED
# =================================================================
FIRECRAWL_API_KEY=your_firecrawl_api_key    # https://firecrawl.dev

# =================================================================
# AI PROVIDER - Choose your LLM
# =================================================================
GEMINI_API_KEY=your_gemini_api_key        # https://aistudio.google.com/app/apikey
ANTHROPIC_API_KEY=your_anthropic_api_key  # https://console.anthropic.com
OPENAI_API_KEY=your_openai_api_key        # https://platform.openai.com
GROQ_API_KEY=your_groq_api_key            # https://console.groq.com

# =================================================================
# FAST APPLY (Optional - for faster edits)
# =================================================================
MORPH_API_KEY=your_morphllm_api_key    # https://morphllm.com/dashboard

# =================================================================
# SANDBOX PROVIDER - Choose ONE: Vercel (default) or E2B
# =================================================================
SANDBOX_PROVIDER=vercel  # or 'e2b'

# Option 1: Vercel Sandbox (default)
# Choose one authentication method:

# Method A: OIDC Token (recommended for development)
# Run `vercel link` then `vercel env pull` to get VERCEL_OIDC_TOKEN automatically
VERCEL_OIDC_TOKEN=auto_generated_by_vercel_env_pull

# Method B: Personal Access Token (for production or when OIDC unavailable)
# VERCEL_TEAM_ID=team_xxxxxxxxx      # Your Vercel team ID 
# VERCEL_PROJECT_ID=prj_xxxxxxxxx    # Your Vercel project ID
# VERCEL_TOKEN=vercel_xxxxxxxxxxxx   # Personal access token from Vercel dashboard

# Option 2: E2B Sandbox
# E2B_API_KEY=your_e2b_api_key      # https://e2b.dev
```

3. **Run**
```bash
pnpm dev  # or npm run dev / yarn dev
```

Open [http://localhost:3000](http://localhost:3000)

## Full-Stack Generator

Open Lovable includes a powerful full-stack application generator that can create complete, production-ready applications with a single API call.

### Features

- **Frontend**: React (Vite), Next.js, Vue, Svelte, Astro
- **Backend**: FastAPI, Express, NestJS, Django, Flask, Hono
- **Database**: PostgreSQL, MySQL, MongoDB, SQLite, Supabase, PlanetScale
- **Authentication**: JWT, Session, OAuth, Supabase Auth, Clerk, NextAuth
- **Deployment**: Docker Compose, Kubernetes, Vercel, Railway, Fly.io

### API Endpoints

#### Generate Full-Stack Application

```bash
POST /api/generate-full-stack
```

Generate a complete full-stack application with frontend, backend, database schemas, and Docker configuration.

**Example Request:**
```json
{
  "config": {
    "projectName": "my-app",
    "description": "My awesome application",
    "frontend": {
      "framework": "react-vite",
      "styling": "tailwind",
      "stateManagement": "tanstack-query"
    },
    "backend": {
      "framework": "fastapi",
      "apiStyle": "rest"
    },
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
      },
      "migrations": true
    },
    "auth": {
      "method": "jwt"
    },
    "deployment": {
      "target": "docker-compose"
    }
  }
}
```

#### Generate Database Schema

```bash
POST /api/generate-schema
```

Generate SQLAlchemy models, Pydantic schemas, and Alembic migrations from a schema definition.

**Example Request:**
```json
{
  "databaseType": "postgres",
  "schema": {
    "models": [
      {
        "name": "Post",
        "fields": [
          { "name": "title", "type": "string", "required": true },
          { "name": "content", "type": "text" },
          { "name": "published", "type": "boolean", "default": false }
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

### Generated Project Structure

```
my-app/
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── lib/
│   │   └── pages/
│   ├── package.json
│   └── Dockerfile
├── backend/
│   ├── app/
│   │   ├── api/
│   │   ├── models/
│   │   ├── schemas/
│   │   └── core/
│   ├── alembic/
│   ├── requirements.txt
│   └── Dockerfile
├── nginx/
│   ├── nginx.conf
│   └── conf.d/
├── docker-compose.yml
├── .env.example
└── README.md
```

## License

MIT