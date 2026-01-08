/**
 * Schema Generator
 * Generates database schemas for different backends (SQLAlchemy, Prisma, Drizzle, etc.)
 */

import type { 
  DatabaseSchema, 
  SchemaModel, 
  SchemaField, 
  SchemaRelation,
  GeneratedFile,
  DatabaseType,
} from './types';

interface DatabaseConfig {
  type: DatabaseType;
  schema: DatabaseSchema;
  migrations?: boolean;
  seeding?: boolean;
}

/**
 * Generates database schemas and related files
 */
export class SchemaGenerator {
  private config: DatabaseConfig;

  constructor(config: DatabaseConfig) {
    this.config = config;
  }

  /**
   * Generate all schema-related files
   */
  generate(): GeneratedFile[] {
    const files: GeneratedFile[] = [];

    // Generate SQLAlchemy models (for FastAPI)
    files.push(...this.generateSQLAlchemyModels());

    // Generate Pydantic schemas
    files.push(...this.generatePydanticSchemas());

    // Generate Alembic migration config
    if (this.config.migrations) {
      files.push(...this.generateAlembicConfig());
    }

    // Generate seed data
    if (this.config.seeding) {
      files.push(...this.generateSeedData());
    }

    return files;
  }

  /**
   * Generate SQLAlchemy models
   */
  private generateSQLAlchemyModels(): GeneratedFile[] {
    const files: GeneratedFile[] = [];

    // Base model file
    const baseModel = `from sqlalchemy import Column, DateTime, String
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.sql import func
import uuid

Base = declarative_base()


class TimestampMixin:
    """Mixin for created_at and updated_at timestamps"""
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class UUIDMixin:
    """Mixin for UUID primary key"""
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))


def generate_uuid():
    return str(uuid.uuid4())
`;
    files.push({
      path: 'app/models/base.py',
      content: baseModel,
      description: 'SQLAlchemy base model with mixins',
    });

    // Generate model for each schema model
    for (const model of this.config.schema.models) {
      const modelContent = this.generateSQLAlchemyModel(model);
      files.push({
        path: `app/models/${this.toSnakeCase(model.name)}.py`,
        content: modelContent,
        description: `SQLAlchemy model for ${model.name}`,
      });
    }

    // Models __init__.py
    const modelsInit = this.generateModelsInit();
    files.push({
      path: 'app/models/__init__.py',
      content: modelsInit,
      description: 'Models module initialization',
    });

    return files;
  }

  /**
   * Generate a single SQLAlchemy model
   */
  private generateSQLAlchemyModel(model: SchemaModel): string {
    const imports = new Set<string>([
      'from sqlalchemy import Column',
    ]);
    const columns: string[] = [];
    const relationships: string[] = [];

    // Determine mixins
    const mixins: string[] = [];
    if (model.timestamps !== false) {
      mixins.push('TimestampMixin');
    }
    mixins.push('UUIDMixin');

    // Generate columns for each field
    for (const field of model.fields) {
      const { column, columnImports } = this.generateSQLAlchemyColumn(field);
      columns.push(column);
      columnImports.forEach((imp) => imports.add(imp));
    }

    // Generate relationships
    if (model.relations) {
      imports.add('from sqlalchemy.orm import relationship');
      for (const relation of model.relations) {
        relationships.push(this.generateSQLAlchemyRelation(relation));
      }
    }

    // Generate indexes
    const tableArgs: string[] = [];
    if (model.indexes) {
      imports.add('from sqlalchemy import Index');
      for (const index of model.indexes) {
        const indexName = index.name || `ix_${this.toSnakeCase(model.name)}_${index.fields.join('_')}`;
        const unique = index.unique ? ', unique=True' : '';
        tableArgs.push(`Index('${indexName}', ${index.fields.map((f) => `'${f}'`).join(', ')}${unique})`);
      }
    }

    // Build the model class
    const tableName = model.tableName || this.toSnakeCase(model.name) + 's';
    const mixinStr = mixins.length > 0 ? `, ${mixins.join(', ')}` : '';

    let classContent = `"""
${model.name} model
"""
${Array.from(imports).sort().join('\n')}
from app.models.base import Base, TimestampMixin, UUIDMixin


class ${model.name}(Base${mixinStr}):
    __tablename__ = '${tableName}'
`;

    if (tableArgs.length > 0) {
      classContent += `    __table_args__ = (
        ${tableArgs.join(',\n        ')},
    )\n\n`;
    }

    // Add columns
    for (const column of columns) {
      classContent += `    ${column}\n`;
    }

    // Add relationships
    if (relationships.length > 0) {
      classContent += '\n    # Relationships\n';
      for (const rel of relationships) {
        classContent += `    ${rel}\n`;
      }
    }

    // Add __repr__
    classContent += `
    def __repr__(self):
        return f"<${model.name}(id={self.id})>"
`;

    return classContent;
  }

  /**
   * Generate SQLAlchemy column definition
   */
  private generateSQLAlchemyColumn(field: SchemaField): {
    column: string;
    columnImports: string[];
  } {
    const imports: string[] = [];
    const args: string[] = [];

    // Map field type to SQLAlchemy type
    let sqlType: string;
    switch (field.type) {
      case 'string':
        sqlType = field.maxLength ? `String(${field.maxLength})` : 'String(255)';
        imports.push('from sqlalchemy import String');
        break;
      case 'text':
        sqlType = 'Text';
        imports.push('from sqlalchemy import Text');
        break;
      case 'integer':
        sqlType = 'Integer';
        imports.push('from sqlalchemy import Integer');
        break;
      case 'float':
        sqlType = 'Float';
        imports.push('from sqlalchemy import Float');
        break;
      case 'boolean':
        sqlType = 'Boolean';
        imports.push('from sqlalchemy import Boolean');
        break;
      case 'datetime':
        sqlType = 'DateTime(timezone=True)';
        imports.push('from sqlalchemy import DateTime');
        break;
      case 'date':
        sqlType = 'Date';
        imports.push('from sqlalchemy import Date');
        break;
      case 'json':
        sqlType = 'JSON';
        imports.push('from sqlalchemy import JSON');
        break;
      case 'uuid':
        sqlType = 'String(36)';
        imports.push('from sqlalchemy import String');
        break;
      case 'enum':
        if (field.enumValues) {
          const enumName = `${this.toPascalCase(field.name)}Enum`;
          sqlType = `Enum(${field.enumValues.map((v) => `'${v}'`).join(', ')}, name='${field.name}_enum')`;
          imports.push('from sqlalchemy import Enum');
        } else {
          sqlType = 'String(50)';
          imports.push('from sqlalchemy import String');
        }
        break;
      default:
        sqlType = 'String(255)';
        imports.push('from sqlalchemy import String');
    }

    args.push(sqlType);

    // Add constraints
    if (field.unique) {
      args.push('unique=True');
    }
    if (field.required === false) {
      args.push('nullable=True');
    } else {
      args.push('nullable=False');
    }
    if (field.default !== undefined) {
      if (typeof field.default === 'string') {
        args.push(`default='${field.default}'`);
      } else if (field.default === null) {
        args.push('default=None');
      } else {
        args.push(`default=${field.default}`);
      }
    }

    const column = `${field.name} = Column(${args.join(', ')})`;

    return { column, columnImports: imports };
  }

  /**
   * Generate SQLAlchemy relationship
   */
  private generateSQLAlchemyRelation(relation: SchemaRelation): string {
    const args: string[] = [`'${relation.target}'`];

    if (relation.type === 'one-to-many') {
      args.push('back_populates="' + this.toSnakeCase(relation.name) + '"');
    } else if (relation.type === 'many-to-many') {
      if (relation.through) {
        args.push(`secondary='${relation.through}'`);
      }
    }

    if (relation.onDelete === 'cascade') {
      args.push('cascade="all, delete-orphan"');
    }

    return `${relation.name} = relationship(${args.join(', ')})`;
  }

  /**
   * Generate models __init__.py
   */
  private generateModelsInit(): string {
    const imports = this.config.schema.models
      .map((m) => `from app.models.${this.toSnakeCase(m.name)} import ${m.name}`)
      .join('\n');

    const exports = this.config.schema.models.map((m) => `'${m.name}'`).join(', ');

    return `"""
Database models
"""
from app.models.base import Base, TimestampMixin, UUIDMixin

${imports}

__all__ = ['Base', 'TimestampMixin', 'UUIDMixin', ${exports}]
`;
  }

  /**
   * Generate Pydantic schemas
   */
  private generatePydanticSchemas(): GeneratedFile[] {
    const files: GeneratedFile[] = [];

    // Base schema file
    const baseSchema = `from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict


class BaseSchema(BaseModel):
    """Base schema with common configuration"""
    model_config = ConfigDict(from_attributes=True)


class TimestampSchema(BaseSchema):
    """Schema with timestamp fields"""
    created_at: datetime
    updated_at: datetime


class IDSchema(BaseSchema):
    """Schema with ID field"""
    id: str
`;
    files.push({
      path: 'app/schemas/base.py',
      content: baseSchema,
      description: 'Pydantic base schemas',
    });

    // Generate schema for each model
    for (const model of this.config.schema.models) {
      const schemaContent = this.generatePydanticSchema(model);
      files.push({
        path: `app/schemas/${this.toSnakeCase(model.name)}.py`,
        content: schemaContent,
        description: `Pydantic schemas for ${model.name}`,
      });
    }

    // Schemas __init__.py
    const schemasInit = this.generateSchemasInit();
    files.push({
      path: 'app/schemas/__init__.py',
      content: schemasInit,
      description: 'Schemas module initialization',
    });

    return files;
  }

  /**
   * Generate Pydantic schema for a model
   */
  private generatePydanticSchema(model: SchemaModel): string {
    const imports = new Set<string>([
      'from datetime import datetime',
      'from typing import Optional, List',
      'from pydantic import BaseModel, Field',
      'from app.schemas.base import BaseSchema, TimestampSchema, IDSchema',
    ]);

    // Generate field definitions
    const baseFields: string[] = [];
    const createFields: string[] = [];
    const updateFields: string[] = [];

    for (const field of model.fields) {
      const { fieldDef, createFieldDef, updateFieldDef, fieldImports } = 
        this.generatePydanticField(field);
      
      baseFields.push(fieldDef);
      createFields.push(createFieldDef);
      updateFields.push(updateFieldDef);
      fieldImports.forEach((imp) => imports.add(imp));
    }

    // Build schema content
    let content = `"""
Pydantic schemas for ${model.name}
"""
${Array.from(imports).sort().join('\n')}


# Base schema with common fields
class ${model.name}Base(BaseSchema):
    """Base schema for ${model.name}"""
${baseFields.map((f) => `    ${f}`).join('\n')}


# Schema for creating a new ${model.name}
class ${model.name}Create(BaseModel):
    """Schema for creating a ${model.name}"""
${createFields.map((f) => `    ${f}`).join('\n')}


# Schema for updating a ${model.name}
class ${model.name}Update(BaseModel):
    """Schema for updating a ${model.name}"""
${updateFields.map((f) => `    ${f}`).join('\n')}


# Schema for ${model.name} in database (includes id and timestamps)
class ${model.name}InDB(${model.name}Base, IDSchema${model.timestamps !== false ? ', TimestampSchema' : ''}):
    """Schema for ${model.name} as stored in database"""
    pass


# Schema for ${model.name} response
class ${model.name}Response(${model.name}InDB):
    """Schema for ${model.name} API response"""
    pass


# Schema for list of ${model.name}
class ${model.name}List(BaseSchema):
    """Schema for list of ${model.name}"""
    items: List[${model.name}Response]
    total: int
    page: int = 1
    page_size: int = 20
`;

    return content;
  }

  /**
   * Generate Pydantic field definition
   */
  private generatePydanticField(field: SchemaField): {
    fieldDef: string;
    createFieldDef: string;
    updateFieldDef: string;
    fieldImports: string[];
  } {
    const imports: string[] = [];

    // Map field type to Python type
    let pyType: string;
    switch (field.type) {
      case 'string':
      case 'text':
        pyType = 'str';
        break;
      case 'integer':
        pyType = 'int';
        break;
      case 'float':
        pyType = 'float';
        break;
      case 'boolean':
        pyType = 'bool';
        break;
      case 'datetime':
        pyType = 'datetime';
        break;
      case 'date':
        pyType = 'date';
        imports.push('from datetime import date');
        break;
      case 'json':
        pyType = 'dict';
        break;
      case 'uuid':
        pyType = 'str';
        break;
      case 'enum':
        if (field.enumValues) {
          const enumName = this.toPascalCase(field.name) + 'Enum';
          pyType = enumName;
          // We'd need to generate the enum, for now use Literal
          pyType = `Literal[${field.enumValues.map((v) => `'${v}'`).join(', ')}]`;
          imports.push('from typing import Literal');
        } else {
          pyType = 'str';
        }
        break;
      default:
        pyType = 'str';
    }

    // Build field definitions
    const isOptional = field.required === false;
    const typeStr = isOptional ? `Optional[${pyType}]` : pyType;

    // Field constraints for pydantic
    const constraints: string[] = [];
    if (field.maxLength) {
      constraints.push(`max_length=${field.maxLength}`);
    }
    if (field.minLength) {
      constraints.push(`min_length=${field.minLength}`);
    }
    if (field.description) {
      constraints.push(`description="${field.description}"`);
    }

    let defaultStr = '';
    if (field.default !== undefined) {
      if (field.default === null) {
        defaultStr = ' = None';
      } else if (typeof field.default === 'string') {
        defaultStr = ` = "${field.default}"`;
      } else {
        defaultStr = ` = ${field.default}`;
      }
    } else if (isOptional) {
      defaultStr = ' = None';
    }

    const fieldConstraints = constraints.length > 0 
      ? ` = Field(${defaultStr.replace(' = ', 'default=') || 'default=...'}, ${constraints.join(', ')})`
      : defaultStr;

    const fieldDef = `${field.name}: ${typeStr}${fieldConstraints}`;
    const createFieldDef = `${field.name}: ${isOptional ? `Optional[${pyType}]` : pyType}${fieldConstraints}`;
    const updateFieldDef = `${field.name}: Optional[${pyType}] = None`;

    return {
      fieldDef,
      createFieldDef,
      updateFieldDef,
      fieldImports: imports,
    };
  }

  /**
   * Generate schemas __init__.py
   */
  private generateSchemasInit(): string {
    const imports: string[] = [];
    const exports: string[] = [];

    for (const model of this.config.schema.models) {
      const snakeName = this.toSnakeCase(model.name);
      imports.push(`from app.schemas.${snakeName} import (`);
      imports.push(`    ${model.name}Base,`);
      imports.push(`    ${model.name}Create,`);
      imports.push(`    ${model.name}Update,`);
      imports.push(`    ${model.name}InDB,`);
      imports.push(`    ${model.name}Response,`);
      imports.push(`    ${model.name}List,`);
      imports.push(')');
      
      exports.push(`'${model.name}Base'`);
      exports.push(`'${model.name}Create'`);
      exports.push(`'${model.name}Update'`);
      exports.push(`'${model.name}InDB'`);
      exports.push(`'${model.name}Response'`);
      exports.push(`'${model.name}List'`);
    }

    return `"""
Pydantic schemas for API request/response validation
"""
${imports.join('\n')}

__all__ = [
    ${exports.join(',\n    ')}
]
`;
  }

  /**
   * Generate Alembic migration configuration
   */
  private generateAlembicConfig(): GeneratedFile[] {
    const files: GeneratedFile[] = [];

    // alembic.ini
    const alembicIni = `[alembic]
script_location = alembic
prepend_sys_path = .
version_path_separator = os

sqlalchemy.url = driver://user:pass@localhost/dbname

[post_write_hooks]

[loggers]
keys = root,sqlalchemy,alembic

[handlers]
keys = console

[formatters]
keys = generic

[logger_root]
level = WARN
handlers = console
qualname =

[logger_sqlalchemy]
level = WARN
handlers =
qualname = sqlalchemy.engine

[logger_alembic]
level = INFO
handlers =
qualname = alembic

[handler_console]
class = StreamHandler
args = (sys.stderr,)
level = NOTSET
formatter = generic

[formatter_generic]
format = %(levelname)-5.5s [%(name)s] %(message)s
datefmt = %H:%M:%S
`;
    files.push({
      path: 'alembic.ini',
      content: alembicIni,
      description: 'Alembic configuration',
    });

    // alembic/env.py
    const alembicEnv = `from logging.config import fileConfig
import os
import sys
from pathlib import Path

from sqlalchemy import engine_from_config
from sqlalchemy import pool

from alembic import context

# Add parent directory to path for imports
sys.path.insert(0, str(Path(__file__).parent.parent))

from app.models import Base
from app.core.config import settings

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata

def get_url():
    return settings.DATABASE_URL


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode."""
    url = get_url()
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode."""
    configuration = config.get_section(config.config_ini_section)
    configuration["sqlalchemy.url"] = get_url()
    connectable = engine_from_config(
        configuration,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        context.configure(
            connection=connection, target_metadata=target_metadata
        )

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
`;
    files.push({
      path: 'alembic/env.py',
      content: alembicEnv,
      description: 'Alembic environment configuration',
    });

    // alembic/script.py.mako
    const scriptMako = `"""${"${message}"}

Revision ID: ${"${up_revision}"}
Revises: ${"${down_revision | comma,n}"}
Create Date: ${"${create_date}"}

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
${"${imports if imports else ''}"}

# revision identifiers, used by Alembic.
revision: str = ${"${repr(up_revision)}"}
down_revision: Union[str, None] = ${"${repr(down_revision)}"}
branch_labels: Union[str, Sequence[str], None] = ${"${repr(branch_labels)}"}
depends_on: Union[str, Sequence[str], None] = ${"${repr(depends_on)}"}


def upgrade() -> None:
    ${"${upgrades if upgrades else 'pass'}"}


def downgrade() -> None:
    ${"${downgrades if downgrades else 'pass'}"}
`;
    files.push({
      path: 'alembic/script.py.mako',
      content: scriptMako,
      description: 'Alembic migration template',
    });

    // alembic/versions/.gitkeep
    files.push({
      path: 'alembic/versions/.gitkeep',
      content: '',
      description: 'Keep versions directory',
    });

    return files;
  }

  /**
   * Generate seed data
   */
  private generateSeedData(): GeneratedFile[] {
    const files: GeneratedFile[] = [];

    const seedScript = `"""
Database seeding script
Run with: python -m app.scripts.seed
"""
import asyncio
from app.core.database import async_session_maker
from app.models import *


async def seed_database():
    """Seed the database with initial data"""
    async with async_session_maker() as session:
        # Add your seed data here
        # Example:
        # user = User(name="Admin", email="admin@example.com")
        # session.add(user)
        # await session.commit()
        
        print("Database seeded successfully!")


if __name__ == "__main__":
    asyncio.run(seed_database())
`;
    files.push({
      path: 'app/scripts/seed.py',
      content: seedScript,
      description: 'Database seeding script',
    });

    return files;
  }

  // Utility methods
  private toSnakeCase(str: string): string {
    return str
      .replace(/([A-Z])/g, '_$1')
      .toLowerCase()
      .replace(/^_/, '');
  }

  private toPascalCase(str: string): string {
    return str
      .split(/[_-]/)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join('');
  }
}
