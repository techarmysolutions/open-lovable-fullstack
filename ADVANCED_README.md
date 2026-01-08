# 🚀 Open Lovable - Advanced AI Code Builder

An AI-powered code generation platform that handles everything from simple React apps to complex enterprise multi-service architectures.

## ✨ Features

### 🎯 Core Capabilities
- **Website Cloning**: Enter any URL and get a React recreation
- **AI Code Generation**: Describe what you want, get working code
- **Live Preview**: Real-time sandbox with hot reload
- **Multi-Model Support**: OpenAI GPT-5, Claude, Kimi, Gemini

### 📦 Advanced ZIP Import
- **Smart Project Detection**: Automatically detects Vite, Next.js, CRA, FastAPI, Flask, Django
- **Monorepo Support**: Handles Turbo, Nx, Lerna, pnpm workspaces
- **Hybrid Projects**: Node.js + Python in one project
- **Multi-Service Apps**: Frontend + Backend + API automatically configured

### 🏗️ Supported Project Types

| Type | Detection Method | Auto-Start |
|------|------------------|------------|
| Vite | `vite` in deps | ✅ `npm run dev` |
| Next.js | `next` in deps | ✅ `npm run dev` |
| Create React App | `react-scripts` | ✅ `npm start` |
| Express/Node | `express`, `fastify` | ✅ Per script |
| FastAPI | `.py` + `fastapi` | ✅ `uvicorn` |
| Flask | `.py` + `flask` | ✅ `flask run` |
| Django | `manage.py` | ✅ `runserver` |
| Static HTML | `index.html` | ✅ `serve` |
| Monorepo | Multiple `package.json` | ✅ Per service |

## 🚀 Quick Start

```bash
# Install dependencies
pnpm install

# Set up environment variables
cp env.example .env.local
# Edit .env.local with your API keys

# Run development server
pnpm dev

# Build for production
pnpm build
```

## 🔑 Environment Variables

```env
# AI Providers (at least one required)
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...
GROQ_API_KEY=gsk_...
GOOGLE_GENERATIVE_AI_API_KEY=...

# Sandbox Provider
SANDBOX_PROVIDER=vercel  # or 'e2b'
VERCEL_TOKEN=...
VERCEL_TEAM_ID=...
VERCEL_PROJECT_ID=...

# E2B (alternative)
E2B_API_KEY=e2b_...

# Web Scraping
FIRECRAWL_API_KEY=fc-...
```

## 📁 Project Structure

```
open-lovable/
├── app/
│   ├── page.tsx              # Home page
│   ├── generation/page.tsx   # Editor page
│   └── api/
│       ├── import-zip/       # ZIP extraction + analysis
│       ├── services/         # Multi-service management
│       ├── create-ai-sandbox-v2/
│       ├── generate-ai-code-stream/
│       └── ...
├── lib/
│   ├── project-analyzer.ts   # Advanced project detection
│   ├── multi-service-runner.ts # Service orchestration
│   └── sandbox/
│       └── providers/
│           ├── vercel-provider.ts
│           └── e2b-provider.ts
├── config/
│   └── app.config.ts         # AI models, settings
└── components/
    └── ...
```

## 🔧 API Reference

### Services Management

```typescript
// List detected services
GET /api/services
Response: {
  services: [
    { name: "dashboard", type: "vite", port: 3030, status: "running" },
    { name: "api", type: "fastapi", port: 8030, status: "running" }
  ],
  complexity: "complex",
  structure: "hybrid"
}

// Control services
POST /api/services
Body: { action: "start-all" | "stop-all" | "restart", serviceName?: string }
```

### ZIP Import

```typescript
// Import project
POST /api/import-zip
Body: FormData { zip: File, sandboxId: string, replace: boolean }
Response: {
  success: true,
  projectType: "hybrid",
  framework: "Hybrid (vite + fastapi)",
  services: [...],
  complexity: "complex"
}
```

## 📖 Documentation

- [agent.md](./agent.md) - Architecture & debugging guide
- [claude.md](./claude.md) - AI integration details

## 🏢 Complex Project Example

Your project structure from the image:
```
my-app/
├── api/                 # FastAPI backend → port 8030
├── dashboard/           # Vite frontend → port 3030  
├── marketing-site/      # Static site → port 4173
├── src/                 # Shared code
├── supabase/            # Database
├── requirements.txt     # Python deps
├── package.json         # Node deps
└── docker-compose.yml   # Container config
```

Open Lovable will:
1. Detect this as a **hybrid monorepo**
2. Identify 3 services (api, dashboard, marketing-site)
3. Install deps for each
4. Start the primary frontend for preview
5. Generate a `Procfile.generated` for reference

## 🛠️ Development

```bash
# Type check
pnpm tsc --noEmit

# Lint
pnpm lint

# Build
pnpm build
```

## 📝 License

MIT License - see [LICENSE](./LICENSE)
