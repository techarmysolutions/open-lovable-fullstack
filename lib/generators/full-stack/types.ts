/**
 * Full-Stack Generator Types
 * Type definitions for the full-stack application generator
 */

// Database types
export type DatabaseType = 'postgres' | 'mysql' | 'mongodb' | 'sqlite' | 'supabase' | 'planetscale';

// Authentication methods
export type AuthMethod = 'jwt' | 'session' | 'oauth' | 'supabase-auth' | 'clerk' | 'nextauth';

// Frontend frameworks
export type FrontendFramework = 'react-vite' | 'nextjs' | 'vue' | 'svelte' | 'astro';

// Backend frameworks  
export type BackendFramework = 'fastapi' | 'express' | 'nestjs' | 'django' | 'flask' | 'hono';

// Deployment targets
export type DeploymentTarget = 'docker-compose' | 'kubernetes' | 'vercel' | 'railway' | 'fly-io';

// API styles
export type ApiStyle = 'rest' | 'graphql' | 'trpc' | 'grpc';

/**
 * Database field definition for schema generation
 */
export interface SchemaField {
  name: string;
  type: 'string' | 'text' | 'integer' | 'float' | 'boolean' | 'datetime' | 'date' | 'json' | 'uuid' | 'enum';
  required?: boolean;
  unique?: boolean;
  default?: string | number | boolean | null;
  enumValues?: string[];
  maxLength?: number;
  minLength?: number;
  description?: string;
}

/**
 * Relationship definition for schema generation
 */
export interface SchemaRelation {
  name: string;
  type: 'one-to-one' | 'one-to-many' | 'many-to-many';
  target: string;  // Target model name
  foreignKey?: string;
  through?: string;  // Junction table for many-to-many
  onDelete?: 'cascade' | 'set-null' | 'restrict' | 'no-action';
  onUpdate?: 'cascade' | 'set-null' | 'restrict' | 'no-action';
}

/**
 * Model definition for database schema
 */
export interface SchemaModel {
  name: string;
  tableName?: string;  // Override table name
  fields: SchemaField[];
  relations?: SchemaRelation[];
  timestamps?: boolean;  // Include created_at, updated_at
  softDelete?: boolean;  // Include deleted_at
  indexes?: Array<{
    fields: string[];
    unique?: boolean;
    name?: string;
  }>;
}

/**
 * Complete database schema definition
 */
export interface DatabaseSchema {
  models: SchemaModel[];
  enums?: Record<string, string[]>;
}

/**
 * Full-stack project configuration
 */
export interface FullStackConfig {
  // Project basics
  projectName: string;
  description?: string;
  
  // Architecture choices
  frontend: {
    framework: FrontendFramework;
    styling?: 'tailwind' | 'css-modules' | 'styled-components' | 'chakra' | 'shadcn';
    stateManagement?: 'zustand' | 'jotai' | 'redux' | 'tanstack-query' | 'none';
  };
  
  backend: {
    framework: BackendFramework;
    apiStyle?: ApiStyle;
    validation?: boolean;  // Enable request validation
    rateLimit?: boolean;   // Enable rate limiting
    cors?: boolean;        // Enable CORS
  };
  
  database: {
    type: DatabaseType;
    schema: DatabaseSchema;
    migrations?: boolean;  // Generate migration files
    seeding?: boolean;     // Generate seed data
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
  
  // Feature flags
  features?: {
    swagger?: boolean;     // OpenAPI docs
    monitoring?: boolean;  // Health checks & metrics
    logging?: boolean;     // Structured logging
    testing?: boolean;     // Include test setup
    ci?: boolean;          // GitHub Actions / CI config
  };
}

/**
 * Generated file output
 */
export interface GeneratedFile {
  path: string;
  content: string;
  description?: string;
  overwrite?: boolean;  // Default true
}

/**
 * Generator result containing all generated files
 */
export interface GeneratorResult {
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

/**
 * Service definition for multi-service apps
 */
export interface ServiceDefinition {
  name: string;
  type: 'frontend' | 'backend' | 'worker' | 'database' | 'cache' | 'proxy';
  framework?: string;
  port: number;
  healthCheck?: string;
  dependencies?: string[];
  env?: Record<string, string>;
}

/**
 * NGINX configuration options
 */
export interface NginxConfig {
  serverName: string;
  ssl?: {
    enabled: boolean;
    certPath?: string;
    keyPath?: string;
  };
  upstreams: Array<{
    name: string;
    servers: string[];
    loadBalancing?: 'round-robin' | 'least-conn' | 'ip-hash';
  }>;
  locations: Array<{
    path: string;
    upstream?: string;
    proxy_pass?: string;
    staticFiles?: string;
    websocket?: boolean;
    caching?: {
      enabled: boolean;
      duration: string;
    };
  }>;
  rateLimit?: {
    zone: string;
    rate: string;
    burst?: number;
  };
  gzip?: boolean;
  headers?: Record<string, string>;
}

/**
 * Docker Compose service definition
 */
export interface DockerComposeService {
  image?: string;
  build?: {
    context: string;
    dockerfile?: string;
    args?: Record<string, string>;
  };
  ports?: string[];
  environment?: Record<string, string>;
  volumes?: string[];
  depends_on?: string[] | Record<string, { condition: string }>;
  healthcheck?: {
    test: string[];
    interval: string;
    timeout: string;
    retries: number;
    start_period?: string;
  };
  networks?: string[];
  restart?: 'no' | 'always' | 'on-failure' | 'unless-stopped';
  command?: string | string[];
  labels?: Record<string, string>;
}

/**
 * Complete Docker Compose configuration
 */
export interface DockerComposeConfig {
  version?: string;
  services: Record<string, DockerComposeService>;
  networks?: Record<string, {
    driver?: string;
    external?: boolean;
  }>;
  volumes?: Record<string, {
    driver?: string;
    external?: boolean;
  }>;
}

/**
 * FastAPI endpoint template
 */
export interface FastAPIEndpoint {
  path: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  name: string;
  description?: string;
  requestBody?: string;  // Pydantic model name
  responseModel?: string;  // Pydantic model name
  tags?: string[];
  auth?: boolean;
  rateLimit?: string;
}

/**
 * FastAPI router configuration
 */
export interface FastAPIRouterConfig {
  name: string;
  prefix: string;
  tags: string[];
  endpoints: FastAPIEndpoint[];
  dependencies?: string[];
}
