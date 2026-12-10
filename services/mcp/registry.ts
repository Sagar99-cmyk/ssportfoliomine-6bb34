// MCP-style tool registry: ONE catalogue shared by the public assistant and the
// admin copilot. Role permissions are enforced here, on the server, by never
// registering write tools for the public role and by checking `role` again in
// the executor.
//
// Nothing in this file trusts the model, the browser or the prompt.

import crypto from 'crypto';
import { query } from '../../database/connection';
import { audit } from '../ai/credentials';
import { searchMemories } from '../ai/memory';

export type McpRole = 'public' | 'admin';

export interface McpContext {
  role: McpRole;
  adminEmail?: string | null;
  ip?: string | null;
  confirmationToken?: string | null;
}

export type McpFieldType = 'string' | 'number' | 'boolean' | 'object' | 'array';

export interface McpField {
  type: McpFieldType;
  required?: boolean;
  description?: string;
  maxLength?: number;
}

export interface McpTool {
  name: string;
  description: string;
  role: McpRole;
  destructive?: boolean;
  inputSchema: Record<string, McpField>;
  handler: (args: Record<string, any>, ctx: McpContext) => Promise<any>;
}

export class McpPermissionError extends Error {
  code = 'forbidden';
}
export class McpValidationError extends Error {
  code = 'invalid_input';
}
export class McpConfirmationRequired extends Error {
  code = 'confirmation_required';
  constructor(public preview: any, public confirmationToken: string) {
    super('This action requires explicit confirmation.');
  }
}

// ---------------------------------------------------------------------------
// Argument validation (no schema library dependency)
// ---------------------------------------------------------------------------

function coerce(value: any, field: McpField, name: string): any {
  if (field.type === 'number') {
    const n = Number(value);
    if (!Number.isFinite(n)) throw new McpValidationError(`"${name}" must be a number.`);
    return n;
  }
  if (field.type === 'boolean') {
    if (typeof value === 'boolean') return value;
    if (value === 'true' || value === 1 || value === '1') return true;
    if (value === 'false' || value === 0 || value === '0') return false;
    throw new McpValidationError(`"${name}" must be a boolean.`);
  }
  if (field.type === 'string') {
    if (typeof value !== 'string') throw new McpValidationError(`"${name}" must be a string.`);
    const trimmed = value.trim();
    if (field.maxLength && trimmed.length > field.maxLength) {
      throw new McpValidationError(`"${name}" exceeds ${field.maxLength} characters.`);
    }
    return trimmed;
  }
  if (field.type === 'array') {
    if (!Array.isArray(value)) throw new McpValidationError(`"${name}" must be an array.`);
    return value;
  }
  if (field.type === 'object') {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new McpValidationError(`"${name}" must be an object.`);
    }
    return value;
  }
  return value;
}

export function validateArgs(tool: McpTool, raw: Record<string, any>): Record<string, any> {
  const input = raw && typeof raw === 'object' ? raw : {};
  const out: Record<string, any> = {};

  for (const [name, field] of Object.entries(tool.inputSchema)) {
    const value = input[name];
    if (value === undefined || value === null || value === '') {
      if (field.required) throw new McpValidationError(`Missing required field "${name}".`);
      continue;
    }
    out[name] = coerce(value, field, name);
  }

  // Reject unknown fields so the model cannot smuggle e.g. `id` overrides.
  for (const name of Object.keys(input)) {
    if (!(name in tool.inputSchema) && input[name] !== undefined) {
      throw new McpValidationError(`Unknown field "${name}" for tool "${tool.name}".`);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Confirmation tokens (stateless HMAC, 5 minute TTL)
// ---------------------------------------------------------------------------

function confirmationSecret(): string {
  return process.env.JWT_SECRET?.trim() || process.env.AI_CREDENTIAL_KEY?.trim() || 'mcp-local-confirmation';
}

function argsDigest(name: string, args: Record<string, any>, ctx: McpContext): string {
  return crypto
    .createHash('sha256')
    .update(`${name}|${JSON.stringify(args, Object.keys(args).sort())}|${ctx.role}|${ctx.adminEmail || ''}`)
    .digest('hex');
}

export function issueConfirmationToken(tool: McpTool, args: Record<string, any>, ctx: McpContext): string {
  const exp = Date.now() + 5 * 60 * 1000;
  const digest = argsDigest(tool.name, args, ctx);
  const sig = crypto.createHmac('sha256', confirmationSecret()).update(`${digest}|${exp}`).digest('base64url');
  return `${exp}.${sig}`;
}

function verifyConfirmationToken(tool: McpTool, args: Record<string, any>, ctx: McpContext): boolean {
  const token = String(ctx.confirmationToken || '');
  const [expRaw, sig] = token.split('.');
  const exp = Number(expRaw);
  if (!exp || !sig || Date.now() > exp) return false;
  const digest = argsDigest(tool.name, args, ctx);
  const expected = crypto.createHmac('sha256', confirmationSecret()).update(`${digest}|${exp}`).digest('base64url');
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function rows(sql: string, params: any[] = []): Promise<any[]> {
  const result: any = await query(sql, params);
  return Array.isArray(result) ? result : [];
}

function pick<T extends Record<string, any>>(source: T, keys: string[]): Record<string, any> {
  const out: Record<string, any> = {};
  for (const key of keys) if (source[key] !== undefined) out[key] = source[key];
  return out;
}

const PROJECT_WRITE_FIELDS = [
  'title',
  'projectType',
  'category',
  'difficulty',
  'shortDescription',
  'thumbnailUrl',
  'githubUrl',
  'liveDemoUrl',
  'linkedinUrl',
  'featured',
];

const id = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

// ---------------------------------------------------------------------------
// Tool definitions
// ---------------------------------------------------------------------------

const TOOLS: McpTool[] = [
  // ----- READ-ONLY (public + admin) -----
  {
    name: 'get_profile',
    description: 'Return the portfolio owner profile (name, headline, bio, contact links).',
    role: 'public',
    inputSchema: {},
    handler: async () => {
      const [profile] = await rows('SELECT * FROM portfolio_profile LIMIT 1');
      return profile || null;
    },
  },
  {
    name: 'list_projects',
    description: 'List portfolio projects, optionally filtered by category or a text query.',
    role: 'public',
    inputSchema: {
      category: { type: 'string', description: 'Optional exact category filter.', maxLength: 100 },
      query: { type: 'string', description: 'Optional text to match in title or description.', maxLength: 200 },
      limit: { type: 'number', description: 'Max rows (1-50).' },
    },
    handler: async (args) => {
      const limit = Math.min(Math.max(Number(args.limit) || 20, 1), 50);
      const where: string[] = [];
      const params: any[] = [];
      if (args.category) {
        where.push('category = ?');
        params.push(args.category);
      }
      if (args.query) {
        where.push('(title LIKE ? OR short_description LIKE ?)');
        params.push(`%${args.query}%`, `%${args.query}%`);
      }
      params.push(limit);
      return rows(
        `SELECT id, title, project_type, category, difficulty, short_description, thumbnail_url,
                github_url, live_demo_url, featured
           FROM projects ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
          ORDER BY display_order ASC, created_at DESC LIMIT ?`,
        params
      );
    },
  },
  {
    name: 'get_project',
    description: 'Return one project, including its case study when available.',
    role: 'public',
    inputSchema: { id: { type: 'string', required: true, maxLength: 50 } },
    handler: async (args) => {
      const [project] = await rows('SELECT * FROM projects WHERE id = ? LIMIT 1', [args.id]);
      if (!project) return null;
      const [caseStudy] = await rows('SELECT * FROM project_case_studies WHERE project_id = ? LIMIT 1', [args.id]);
      return { ...project, caseStudy: caseStudy || null };
    },
  },
  {
    name: 'list_skills',
    description: 'List skills with proficiency and tools used.',
    role: 'public',
    inputSchema: { category: { type: 'string', maxLength: 50 } },
    handler: async (args) =>
      args.category
        ? rows('SELECT * FROM skills WHERE category = ? ORDER BY display_order ASC', [args.category])
        : rows('SELECT * FROM skills ORDER BY display_order ASC'),
  },
  {
    name: 'list_education',
    description: 'List education history.',
    role: 'public',
    inputSchema: {},
    handler: async () => rows('SELECT * FROM education ORDER BY hierarchy_level ASC, display_order ASC'),
  },
  {
    name: 'list_achievements',
    description: 'List certificates, awards and training entries.',
    role: 'public',
    inputSchema: {},
    handler: async () => rows('SELECT * FROM achievements ORDER BY display_order ASC'),
  },
  {
    name: 'search_knowledge',
    description: 'Search approved knowledge/memory entries relevant to a question.',
    role: 'public',
    inputSchema: { query: { type: 'string', required: true, maxLength: 500 } },
    handler: async (args) => (await searchMemories(args.query, 6, 'public')) || [],
  },

  // ----- WRITE (admin only) -----
  {
    name: 'create_project',
    description: 'Create a new portfolio project.',
    role: 'admin',
    destructive: true,
    inputSchema: {
      title: { type: 'string', required: true, maxLength: 200 },
      category: { type: 'string', required: true, maxLength: 100 },
      shortDescription: { type: 'string', required: true, maxLength: 5000 },
      projectType: { type: 'string', maxLength: 50 },
      difficulty: { type: 'string', maxLength: 20 },
      githubUrl: { type: 'string', maxLength: 500 },
      liveDemoUrl: { type: 'string', maxLength: 500 },
      thumbnailUrl: { type: 'string', maxLength: 200000 },
      featured: { type: 'boolean' },
    },
    handler: async (args) => {
      const projectId = id('proj');
      await query(
        `INSERT INTO projects (id, title, project_type, category, difficulty, short_description, thumbnail_url,
                               github_url, live_demo_url, featured, display_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        [
          projectId,
          args.title,
          args.projectType || 'Major Project',
          args.category,
          args.difficulty || 'Intermediate',
          args.shortDescription,
          args.thumbnailUrl || null,
          args.githubUrl || null,
          args.liveDemoUrl || null,
          args.featured === true ? 1 : 0,
        ]
      );
      return { id: projectId, ...pick(args, PROJECT_WRITE_FIELDS) };
    },
  },
  {
    name: 'update_project',
    description: 'Update fields on an existing project.',
    role: 'admin',
    destructive: true,
    inputSchema: {
      id: { type: 'string', required: true, maxLength: 50 },
      title: { type: 'string', maxLength: 200 },
      category: { type: 'string', maxLength: 100 },
      shortDescription: { type: 'string', maxLength: 5000 },
      difficulty: { type: 'string', maxLength: 20 },
      githubUrl: { type: 'string', maxLength: 500 },
      liveDemoUrl: { type: 'string', maxLength: 500 },
      featured: { type: 'boolean' },
    },
    handler: async (args) => {
      const existing = await rows('SELECT * FROM projects WHERE id = ? LIMIT 1', [args.id]);
      if (!existing.length) throw new McpValidationError(`Project "${args.id}" does not exist.`);
      const map: Record<string, string> = {
        title: 'title',
        category: 'category',
        shortDescription: 'short_description',
        difficulty: 'difficulty',
        githubUrl: 'github_url',
        liveDemoUrl: 'live_demo_url',
        featured: 'featured',
      };
      const sets: string[] = [];
      const params: any[] = [];
      for (const [key, column] of Object.entries(map)) {
        if (args[key] !== undefined) {
          sets.push(`${column} = ?`);
          params.push(key === 'featured' ? (args[key] ? 1 : 0) : args[key]);
        }
      }
      if (!sets.length) return existing[0];
      params.push(args.id);
      await query(`UPDATE projects SET ${sets.join(', ')} WHERE id = ?`, params);
      const [updated] = await rows('SELECT * FROM projects WHERE id = ? LIMIT 1', [args.id]);
      return updated;
    },
  },
  {
    name: 'delete_project',
    description: 'Permanently delete a project and its case study.',
    role: 'admin',
    destructive: true,
    inputSchema: { id: { type: 'string', required: true, maxLength: 50 } },
    handler: async (args) => {
      const existing = await rows('SELECT id, title FROM projects WHERE id = ? LIMIT 1', [args.id]);
      if (!existing.length) throw new McpValidationError(`Project "${args.id}" does not exist.`);
      await query('DELETE FROM projects WHERE id = ?', [args.id]);
      return { deleted: existing[0].id, title: existing[0].title };
    },
  },
  {
    name: 'create_skill',
    description: 'Add a skill to the portfolio.',
    role: 'admin',
    destructive: true,
    inputSchema: {
      name: { type: 'string', required: true, maxLength: 100 },
      category: { type: 'string', required: true, maxLength: 50 },
      proficiencyLevel: { type: 'string', maxLength: 20 },
      description: { type: 'string', maxLength: 2000 },
    },
    handler: async (args) => {
      const skillId = id('skill');
      const [maxRow] = await rows('SELECT COALESCE(MAX(display_order), 0) AS maxOrder FROM skills');
      await query(
        `INSERT INTO skills (id, name, category, proficiency_level, description, tools_used, display_order)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          skillId,
          args.name,
          args.category,
          args.proficiencyLevel || 'Intermediate',
          args.description || null,
          JSON.stringify([]),
          Number(maxRow?.maxOrder || 0) + 1,
        ]
      );
      return { id: skillId, ...pick(args, ['name', 'category', 'proficiencyLevel', 'description']) };
    },
  },
  {
    name: 'update_skill',
    description: 'Update an existing skill.',
    role: 'admin',
    destructive: true,
    inputSchema: {
      id: { type: 'string', required: true, maxLength: 50 },
      name: { type: 'string', maxLength: 100 },
      category: { type: 'string', maxLength: 50 },
      proficiencyLevel: { type: 'string', maxLength: 20 },
      description: { type: 'string', maxLength: 2000 },
    },
    handler: async (args) => {
      const existing = await rows('SELECT id FROM skills WHERE id = ? LIMIT 1', [args.id]);
      if (!existing.length) throw new McpValidationError(`Skill "${args.id}" does not exist.`);
      const map: Record<string, string> = {
        name: 'name',
        category: 'category',
        proficiencyLevel: 'proficiency_level',
        description: 'description',
      };
      const sets: string[] = [];
      const params: any[] = [];
      for (const [key, column] of Object.entries(map)) {
        if (args[key] !== undefined) {
          sets.push(`${column} = ?`);
          params.push(args[key]);
        }
      }
      if (!sets.length) return { id: args.id };
      params.push(args.id);
      await query(`UPDATE skills SET ${sets.join(', ')} WHERE id = ?`, params);
      const [updated] = await rows('SELECT * FROM skills WHERE id = ? LIMIT 1', [args.id]);
      return updated;
    },
  },
  {
    name: 'delete_skill',
    description: 'Permanently delete a skill.',
    role: 'admin',
    destructive: true,
    inputSchema: { id: { type: 'string', required: true, maxLength: 50 } },
    handler: async (args) => {
      const existing = await rows('SELECT id, name FROM skills WHERE id = ? LIMIT 1', [args.id]);
      if (!existing.length) throw new McpValidationError(`Skill "${args.id}" does not exist.`);
      await query('DELETE FROM skills WHERE id = ?', [args.id]);
      return { deleted: existing[0].id, name: existing[0].name };
    },
  },
  {
    name: 'update_profile',
    description: 'Update portfolio profile fields (headline, bio, contact links).',
    role: 'admin',
    destructive: true,
    inputSchema: {
      fullName: { type: 'string', maxLength: 100 },
      headline: { type: 'string', maxLength: 255 },
      bio: { type: 'string', maxLength: 5000 },
      email: { type: 'string', maxLength: 150 },
      phone: { type: 'string', maxLength: 50 },
      location: { type: 'string', maxLength: 150 },
      githubUrl: { type: 'string', maxLength: 500 },
      linkedinUrl: { type: 'string', maxLength: 500 },
    },
    handler: async (args) => {
      const map: Record<string, string> = {
        fullName: 'full_name',
        headline: 'headline',
        bio: 'bio',
        email: 'email',
        phone: 'phone',
        location: 'location',
        githubUrl: 'github_url',
        linkedinUrl: 'linkedin_url',
      };
      const sets: string[] = [];
      const params: any[] = [];
      for (const [key, column] of Object.entries(map)) {
        if (args[key] !== undefined) {
          sets.push(`${column} = ?`);
          params.push(args[key]);
        }
      }
      if (!sets.length) throw new McpValidationError('No profile fields were provided.');
      await query(`UPDATE portfolio_profile SET ${sets.join(', ')} WHERE id = 'profile-main'`, params);
      const [updated] = await rows('SELECT * FROM portfolio_profile WHERE id = \'profile-main\' LIMIT 1');
      return updated || { updated: true };
    },
  },
  {
    name: 'create_education',
    description: 'Add an education entry.',
    role: 'admin',
    destructive: true,
    inputSchema: {
      degree: { type: 'string', required: true, maxLength: 150 },
      institution: { type: 'string', required: true, maxLength: 150 },
      period: { type: 'string', required: true, maxLength: 50 },
      gradeGpa: { type: 'string', maxLength: 50 },
      location: { type: 'string', maxLength: 100 },
      description: { type: 'string', maxLength: 2000 },
    },
    handler: async (args) => {
      const educationId = id('edu');
      const [maxRow] = await rows('SELECT COALESCE(MAX(display_order), 0) AS maxOrder FROM education');
      await query(
        `INSERT INTO education (id, degree, institution, period, grade_gpa, location, description, hierarchy_level, display_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        [
          educationId,
          args.degree,
          args.institution,
          args.period,
          args.gradeGpa || null,
          args.location || null,
          args.description || null,
          Number(maxRow?.maxOrder || 0) + 1,
        ]
      );
      return { id: educationId, ...args };
    },
  },
  {
    name: 'create_achievement',
    description: 'Add a certificate, award or training entry.',
    role: 'admin',
    destructive: true,
    inputSchema: {
      title: { type: 'string', required: true, maxLength: 200 },
      issuer: { type: 'string', maxLength: 150 },
      issueDate: { type: 'string', maxLength: 50 },
      credentialUrl: { type: 'string', maxLength: 255 },
      category: { type: 'string', maxLength: 50 },
    },
    handler: async (args) => {
      const achievementId = id('ach');
      const [maxRow] = await rows('SELECT COALESCE(MAX(display_order), 0) AS maxOrder FROM achievements');
      await query(
        `INSERT INTO achievements (id, title, issuer, issue_date, credential_url, category, display_order)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          achievementId,
          args.title,
          args.issuer || 'Self-published',
          args.issueDate || '',
          args.credentialUrl || null,
          args.category || 'Award',
          Number(maxRow?.maxOrder || 0) + 1,
        ]
      );
      return { id: achievementId, ...args };
    },
  },
  {
    name: 'list_messages',
    description: 'List contact messages with read/archived state.',
    role: 'admin',
    inputSchema: { limit: { type: 'number' } },
    handler: async (args) => {
      const limit = Math.min(Math.max(Number(args.limit) || 25, 1), 100);
      return rows('SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT ?', [limit]);
    },
  },
  {
    name: 'mark_message_read',
    description: 'Mark a contact message as read.',
    role: 'admin',
    inputSchema: { id: { type: 'string', required: true, maxLength: 50 } },
    handler: async (args) => {
      await query('UPDATE contact_messages SET is_read = 1 WHERE id = ?', [args.id]);
      return { id: args.id, isRead: true };
    },
  },
  {
    name: 'delete_message',
    description: 'Permanently delete a contact message.',
    role: 'admin',
    destructive: true,
    inputSchema: { id: { type: 'string', required: true, maxLength: 50 } },
    handler: async (args) => {
      const existing = await rows('SELECT id FROM contact_messages WHERE id = ? LIMIT 1', [args.id]);
      if (!existing.length) throw new McpValidationError(`Message "${args.id}" does not exist.`);
      await query('DELETE FROM contact_messages WHERE id = ?', [args.id]);
      return { deleted: args.id };
    },
  },
];

const TOOL_MAP = new Map(TOOLS.map((tool) => [tool.name, tool]));

export function listTools(role: McpRole): Array<Omit<McpTool, 'handler'>> {
  return TOOLS.filter((tool) => (role === 'admin' ? true : tool.role === 'public')).map(
    ({ handler, ...meta }) => meta
  );
}

export function getTool(name: string): McpTool | undefined {
  return TOOL_MAP.get(String(name || ''));
}

export interface ExecuteResult {
  ok: boolean;
  tool: string;
  result?: any;
  error?: string;
  code?: string;
  preview?: any;
  confirmationToken?: string;
}

export async function executeTool(
  name: string,
  rawArgs: Record<string, any>,
  ctx: McpContext
): Promise<ExecuteResult> {
  const tool = getTool(name);

  // Do not reveal whether an admin-only tool exists to public callers.
  if (!tool || (tool.role === 'admin' && ctx.role !== 'admin')) {
    return { ok: false, tool: name, code: 'forbidden', error: `Tool "${name}" is not available.` };
  }

  let args: Record<string, any>;
  try {
    args = validateArgs(tool, rawArgs);
  } catch (err: any) {
    return { ok: false, tool: name, code: 'invalid_input', error: err.message };
  }

  if (tool.destructive) {
    if (!verifyConfirmationToken(tool, args, ctx)) {
      return {
        ok: false,
        tool: name,
        code: 'confirmation_required',
        error: 'Confirmation required before this action runs.',
        preview: { tool: name, args: Object.fromEntries(Object.entries(args).filter(([k]) => k !== 'thumbnailUrl')) },
        confirmationToken: issueConfirmationToken(tool, args, ctx),
      };
    }
  }

  try {
    const result = await tool.handler(args, ctx);
    if (tool.destructive) {
      await audit({
        actorEmail: ctx.adminEmail || null,
        action: `mcp.${name}`,
        resourceType: tool.name.split('_')[1] || 'tool',
        resourceId: (args.id as string) || null,
        detail: { args: Object.fromEntries(Object.entries(args).filter(([k]) => k !== 'thumbnailUrl')) },
        ip: ctx.ip || null,
      });
    }
    return { ok: true, tool: name, result };
  } catch (err: any) {
    return { ok: false, tool: name, code: 'execution_failed', error: err.message || 'Tool execution failed.' };
  }
}
