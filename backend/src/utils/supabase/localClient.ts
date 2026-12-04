import { createLocalAuthApi, verifyLocalJwt } from '../../lib/localAuth';
import { createLocalStorageApi } from '../../lib/localStorage';
import {
  getTableColumnTypes,
  queryLocalPg,
  serializeColumnValue,
} from '../../lib/localPg';

export type LocalClientMode = 'admin' | 'anon' | 'user';

interface RelationEdge {
  kind: 'one' | 'many';
  targetTable: string;
  localKey: string;
  foreignKey: string;
}

const RELATION_MAP: Record<string, Record<string, RelationEdge>> = {
  events: {
    registrations: { kind: 'many', targetTable: 'registrations', localKey: 'id', foreignKey: 'event_id' },
    event_owners: { kind: 'many', targetTable: 'event_owners', localKey: 'id', foreignKey: 'event_id' },
    announcements: { kind: 'many', targetTable: 'announcements', localKey: 'id', foreignKey: 'event_id' },
    resources: { kind: 'many', targetTable: 'resources', localKey: 'id', foreignKey: 'event_id' },
    clubs: { kind: 'one', targetTable: 'clubs', localKey: 'club_id', foreignKey: 'id' },
  },
  registrations: {
    events: { kind: 'one', targetTable: 'events', localKey: 'event_id', foreignKey: 'id' },
  },
  event_owners: {
    events: { kind: 'one', targetTable: 'events', localKey: 'event_id', foreignKey: 'id' },
  },
  announcements: {
    events: { kind: 'one', targetTable: 'events', localKey: 'event_id', foreignKey: 'id' },
  },
  resources: {
    events: { kind: 'one', targetTable: 'events', localKey: 'event_id', foreignKey: 'id' },
  },
  profiles: {
    clubs: { kind: 'one', targetTable: 'clubs', localKey: 'club_id', foreignKey: 'id' },
  },
  notes: {
    note_folders: { kind: 'one', targetTable: 'note_folders', localKey: 'folder_id', foreignKey: 'id' },
  },
  note_folders: {
    notes: { kind: 'many', targetTable: 'notes', localKey: 'id', foreignKey: 'folder_id' },
  },
  hackathons: {
    hackathon_teams: { kind: 'many', targetTable: 'hackathon_teams', localKey: 'id', foreignKey: 'hackathon_id' },
    hackathon_problem_statements: { kind: 'many', targetTable: 'hackathon_problem_statements', localKey: 'id', foreignKey: 'hackathon_id' },
    hackathon_submissions: { kind: 'many', targetTable: 'hackathon_submissions', localKey: 'id', foreignKey: 'hackathon_id' },
    hackathon_evaluations: { kind: 'many', targetTable: 'hackathon_evaluations', localKey: 'id', foreignKey: 'hackathon_id' },
  },
  hackathon_teams: {
    hackathons: { kind: 'one', targetTable: 'hackathons', localKey: 'hackathon_id', foreignKey: 'id' },
    hackathon_team_members: { kind: 'many', targetTable: 'hackathon_team_members', localKey: 'id', foreignKey: 'team_id' },
    hackathon_submissions: { kind: 'many', targetTable: 'hackathon_submissions', localKey: 'id', foreignKey: 'team_id' },
  },
  hackathon_team_members: {
    hackathon_teams: { kind: 'one', targetTable: 'hackathon_teams', localKey: 'team_id', foreignKey: 'id' },
    hackathons: { kind: 'one', targetTable: 'hackathons', localKey: 'hackathon_id', foreignKey: 'id' },
    profiles: { kind: 'one', targetTable: 'profiles', localKey: 'user_id', foreignKey: 'id' },
  },
  hackathon_submissions: {
    hackathon_teams: { kind: 'one', targetTable: 'hackathon_teams', localKey: 'team_id', foreignKey: 'id' },
    hackathon_problem_statements: { kind: 'one', targetTable: 'hackathon_problem_statements', localKey: 'problem_statement_id', foreignKey: 'id' },
    hackathons: { kind: 'one', targetTable: 'hackathons', localKey: 'hackathon_id', foreignKey: 'id' },
  },
  hackathon_problem_statements: {
    hackathons: { kind: 'one', targetTable: 'hackathons', localKey: 'hackathon_id', foreignKey: 'id' },
  },
  certificate_templates: {
    events: { kind: 'one', targetTable: 'events', localKey: 'event_id', foreignKey: 'id' },
    hackathons: { kind: 'one', targetTable: 'hackathons', localKey: 'hackathon_id', foreignKey: 'id' },
  },
  participant_certificates: {
    events: { kind: 'one', targetTable: 'events', localKey: 'event_id', foreignKey: 'id' },
    hackathons: { kind: 'one', targetTable: 'hackathons', localKey: 'hackathon_id', foreignKey: 'id' },
    registrations: { kind: 'one', targetTable: 'registrations', localKey: 'registration_id', foreignKey: 'id' },
    hackathon_team_members: { kind: 'one', targetTable: 'hackathon_team_members', localKey: 'team_member_id', foreignKey: 'id' },
  },
};

export interface ParsedRelationSpec {
  name: string;
  spec: ParsedSelectSpec;
}

export interface ParsedSelectSpec {
  includeAll: boolean;
  columns: string[];
  relations: ParsedRelationSpec[];
}

export function quoteIdent(name: string): string {
  const trimmed = name.trim();
  if (!/^[a-z_][a-z0-9_]*$/i.test(trimmed)) {
    throw new Error(`Unsafe SQL identifier: ${name}`);
  }
  return `"${trimmed}"`;
}

export function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inQuotes = false;
  let current = '';

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"' && input[i - 1] !== '\\') {
      inQuotes = !inQuotes;
      current += ch;
      continue;
    }
    if (!inQuotes) {
      if (ch === '(') depth++;
      else if (ch === ')' && depth > 0) depth--;
      else if (ch === ',' && depth === 0) {
        if (current.trim()) parts.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }

  if (current.trim()) parts.push(current.trim());
  return parts;
}

export function parseSelectSpec(selectStr: string): ParsedSelectSpec {
  const raw = (selectStr || '*').trim();
  if (!raw || raw === '*') {
    return { includeAll: true, columns: [], relations: [] };
  }

  const tokens = splitTopLevelCommas(raw);
  let includeAll = false;
  const columns: string[] = [];
  const relations: ParsedRelationSpec[] = [];

  for (const token of tokens) {
    if (token === '*') {
      includeAll = true;
      continue;
    }

    const relMatch = token.match(/^([a-z_][a-z0-9_]*)\s*(?:![a-z0-9_]+)?\s*\(([\s\S]*)\)$/i);
    if (relMatch) {
      const relName = relMatch[1].trim();
      const innerStr = relMatch[2].trim();
      relations.push({
        name: relName,
        spec: parseSelectSpec(innerStr || '*'),
      });
      continue;
    }

    // Handle optional alias syntax `alias:col` or plain `col`
    const colParts = token.split(':');
    const colName = (colParts.length === 2 ? colParts[1] : token).trim();
    if (colName === '*') {
      includeAll = true;
    } else if (/^[a-z_][a-z0-9_]*$/i.test(colName)) {
      columns.push(colName);
    }
  }

  return { includeAll, columns, relations };
}

type FilterNode =
  | { type: 'cmp'; col: string; op: '=' | '<>' | '>' | '>=' | '<' | '<=' | 'LIKE' | 'ILIKE' | '@>'; value: any }
  | { type: 'is'; col: string; value: null | boolean }
  | { type: 'in'; col: string; values: any[] }
  | { type: 'not'; col: string; op: string; value: any }
  | { type: 'or'; expr: string };

function parseScalarLiteral(raw: string): any {
  const trimmed = raw.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"');
  }
  if (trimmed === 'null') return null;
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  return trimmed;
}

export function compileOrExpression(
  expr: string,
  params: any[]
): string {
  const clauses = splitTopLevelCommas(expr);
  const sqlParts: string[] = [];

  for (const clause of clauses) {
    const trimmed = clause.trim();
    if (!trimmed) continue;

    // Supports col.op.value and col.not.op.value
    const match = trimmed.match(/^([a-z_][a-z0-9_]*)\.(?:(not)\.)?(eq|neq|gt|gte|lt|lte|like|ilike|is|in)\.(.*)$/i);
    if (!match) {
      throw new Error(`Unsupported .or() filter clause: ${trimmed}`);
    }

    const col = quoteIdent(match[1]);
    const isNegated = Boolean(match[2]);
    const op = match[3].toLowerCase();
    const rawVal = match[4];

    let sqlCond = '';
    if (op === 'is') {
      const val = parseScalarLiteral(rawVal);
      if (val === null) sqlCond = `${col} IS NULL`;
      else if (val === true) sqlCond = `${col} IS TRUE`;
      else sqlCond = `${col} IS FALSE`;
    } else if (op === 'in') {
      const inner = rawVal.trim().replace(/^\(/, '').replace(/\)$/, '');
      const items = splitTopLevelCommas(inner).map(parseScalarLiteral);
      if (items.length === 0) {
        sqlCond = '1 = 0';
      } else {
        params.push(items);
        sqlCond = `${col} = ANY($${params.length})`;
      }
    } else {
      const opSql: Record<string, string> = {
        eq: '=',
        neq: '<>',
        gt: '>',
        gte: '>=',
        lt: '<',
        lte: '<=',
        like: 'LIKE',
        ilike: 'ILIKE',
      };
      params.push(parseScalarLiteral(rawVal));
      sqlCond = `${col} ${opSql[op]} $${params.length}`;
    }

    sqlParts.push(isNegated ? `NOT (${sqlCond})` : sqlCond);
  }

  return sqlParts.length > 0 ? `(${sqlParts.join(' OR ')})` : '1 = 1';
}

export function compileFilters(filters: FilterNode[], params: any[]): string {
  if (filters.length === 0) return '';

  const clauses: string[] = [];
  for (const f of filters) {
    if (f.type === 'cmp') {
      params.push(f.value);
      clauses.push(`${quoteIdent(f.col)} ${f.op} $${params.length}`);
    } else if (f.type === 'is') {
      if (f.value === null) clauses.push(`${quoteIdent(f.col)} IS NULL`);
      else if (f.value === true) clauses.push(`${quoteIdent(f.col)} IS TRUE`);
      else clauses.push(`${quoteIdent(f.col)} IS FALSE`);
    } else if (f.type === 'in') {
      if (!Array.isArray(f.values) || f.values.length === 0) {
        clauses.push('1 = 0');
      } else {
        params.push(f.values);
        clauses.push(`${quoteIdent(f.col)} = ANY($${params.length})`);
      }
    } else if (f.type === 'not') {
      const op = f.op.toLowerCase();
      if (op === 'is') {
        clauses.push(f.value === null ? `${quoteIdent(f.col)} IS NOT NULL` : `NOT (${quoteIdent(f.col)} IS ${f.value ? 'TRUE' : 'FALSE'})`);
      } else if (op === 'in') {
        const vals = Array.isArray(f.value) ? f.value : [];
        if (vals.length === 0) {
          clauses.push('1 = 1');
        } else {
          params.push(vals);
          clauses.push(`NOT (${quoteIdent(f.col)} = ANY($${params.length}))`);
        }
      } else {
        const opMap: Record<string, string> = {
          eq: '=',
          neq: '<>',
          gt: '>',
          gte: '>=',
          lt: '<',
          lte: '<=',
          like: 'LIKE',
          ilike: 'ILIKE',
        };
        const sqlOp = opMap[op] || '=';
        params.push(f.value);
        clauses.push(`NOT (${quoteIdent(f.col)} ${sqlOp} $${params.length})`);
      }
    } else if (f.type === 'or') {
      clauses.push(compileOrExpression(f.expr, params));
    }
  }

  return `WHERE ${clauses.join(' AND ')}`;
}

function normalizePgError(err: any) {
  if (!err) return null;
  const pgCode = err.code ? String(err.code) : undefined;
  // Map PostgreSQL undefined_table (42P01) to PostgREST PGRST205 for route compatibility
  const mappedCode = pgCode === '42P01' ? 'PGRST205' : pgCode;
  return {
    message: err.message || 'Database query error',
    code: mappedCode,
    details: err.detail || null,
    hint: err.hint || null,
  };
}

interface OrderClause {
  col: string;
  ascending: boolean;
  nullsFirst?: boolean;
}

interface QueryResultEnvelope {
  data: any;
  error: any;
  count?: number | null;
}

class LocalQueryBuilder implements PromiseLike<QueryResultEnvelope> {
  private operation: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private selectStr = '*';
  private wantsReturn = false;
  private countOption: 'exact' | 'planned' | 'estimated' | null = null;
  private headOption = false;
  private payload: any = null;
  private upsertOptions: { onConflict?: string; ignoreDuplicates?: boolean } = {};
  private filters: FilterNode[] = [];
  private orders: OrderClause[] = [];
  private limitVal: number | null = null;
  private offsetVal: number | null = null;
  private singleMode: 'none' | 'single' | 'maybeSingle' = 'none';

  constructor(
    private readonly table: string,
    private readonly claims: Record<string, any> | null
  ) {}

  select(columns = '*', options?: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean }) {
    this.selectStr = columns || '*';
    this.wantsReturn = true;
    if (options?.count) this.countOption = options.count;
    if (options?.head) this.headOption = true;
    return this;
  }

  insert(values: Record<string, any> | Record<string, any>[]) {
    this.operation = 'insert';
    this.payload = values;
    return this;
  }

  update(values: Record<string, any>) {
    this.operation = 'update';
    this.payload = values;
    return this;
  }

  upsert(
    values: Record<string, any> | Record<string, any>[],
    options?: { onConflict?: string; ignoreDuplicates?: boolean }
  ) {
    this.operation = 'upsert';
    this.payload = values;
    this.upsertOptions = options || {};
    return this;
  }

  delete() {
    this.operation = 'delete';
    return this;
  }

  eq(col: string, val: any) {
    this.filters.push({ type: 'cmp', col, op: '=', value: val });
    return this;
  }

  neq(col: string, val: any) {
    this.filters.push({ type: 'cmp', col, op: '<>', value: val });
    return this;
  }

  gt(col: string, val: any) {
    this.filters.push({ type: 'cmp', col, op: '>', value: val });
    return this;
  }

  gte(col: string, val: any) {
    this.filters.push({ type: 'cmp', col, op: '>=', value: val });
    return this;
  }

  lt(col: string, val: any) {
    this.filters.push({ type: 'cmp', col, op: '<', value: val });
    return this;
  }

  lte(col: string, val: any) {
    this.filters.push({ type: 'cmp', col, op: '<=', value: val });
    return this;
  }

  like(col: string, val: string) {
    this.filters.push({ type: 'cmp', col, op: 'LIKE', value: val });
    return this;
  }

  ilike(col: string, val: string) {
    this.filters.push({ type: 'cmp', col, op: 'ILIKE', value: val });
    return this;
  }

  is(col: string, val: null | boolean) {
    this.filters.push({ type: 'is', col, value: val });
    return this;
  }

  in(col: string, values: any[]) {
    this.filters.push({ type: 'in', col, values });
    return this;
  }

  contains(col: string, value: any) {
    this.filters.push({ type: 'cmp', col, op: '@>', value });
    return this;
  }

  not(col: string, op: string, value: any) {
    this.filters.push({ type: 'not', col, op, value });
    return this;
  }

  or(expr: string) {
    this.filters.push({ type: 'or', expr });
    return this;
  }

  order(col: string, options?: { ascending?: boolean; nullsFirst?: boolean }) {
    this.orders.push({
      col,
      ascending: options?.ascending !== false,
      nullsFirst: options?.nullsFirst,
    });
    return this;
  }

  limit(count: number) {
    this.limitVal = count;
    return this;
  }

  range(from: number, to: number) {
    this.offsetVal = Math.max(0, from);
    this.limitVal = Math.max(0, to - from + 1);
    return this;
  }

  single() {
    this.singleMode = 'single';
    return this;
  }

  maybeSingle() {
    this.singleMode = 'maybeSingle';
    return this;
  }

  returns<_T = any>() {
    return this;
  }

  then<TResult1 = QueryResultEnvelope, TResult2 = never>(
    onfulfilled?: ((value: QueryResultEnvelope) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  private async hydrateRelations(
    tableName: string,
    rows: Record<string, any>[],
    spec: ParsedSelectSpec
  ): Promise<Record<string, any>[]> {
    if (rows.length === 0 || spec.relations.length === 0) {
      return rows;
    }

    const tableEdges = RELATION_MAP[tableName] || {};

    for (const rel of spec.relations) {
      const edge = tableEdges[rel.name];
      if (!edge) {
        for (const row of rows) {
          row[rel.name] = null;
        }
        continue;
      }

      const keyValues = Array.from(
        new Set(rows.map((r) => r[edge.localKey]).filter((v) => v !== null && v !== undefined))
      );

      if (keyValues.length === 0) {
        for (const row of rows) {
          row[rel.name] = edge.kind === 'many' ? [] : null;
        }
        continue;
      }

      const childCols = buildSelectSqlColumns(edge.targetTable, rel.spec, [edge.foreignKey]);
      const childSql = `SELECT ${childCols.sqlCols} FROM public.${quoteIdent(edge.targetTable)} WHERE ${quoteIdent(edge.foreignKey)} = ANY($1)`;
      const childRes = await queryLocalPg(childSql, [keyValues]);
      let childRows = childRes.rows || [];

      if (rel.spec.relations.length > 0 && childRows.length > 0) {
        childRows = await this.hydrateRelations(edge.targetTable, childRows, rel.spec);
      }

      // Strip any internally added join columns not explicitly requested by the caller
      if (childCols.hiddenCols.length > 0) {
        childRows = childRows.map((child) => stripHiddenCols(child, childCols.hiddenCols));
      }

      if (edge.kind === 'many') {
        const grouped = new Map<any, any[]>();
        for (const child of childRows) {
          const fkVal = child[edge.foreignKey];
          const list = grouped.get(fkVal) || [];
          list.push(child);
          grouped.set(fkVal, list);
        }
        for (const row of rows) {
          row[rel.name] = grouped.get(row[edge.localKey]) || [];
        }
      } else {
        const byId = new Map<any, any>();
        for (const child of childRows) {
          byId.set(child[edge.foreignKey], child);
        }
        for (const row of rows) {
          row[rel.name] = byId.get(row[edge.localKey]) || null;
        }
      }
    }

    return rows;
  }

  private finalizeSingle(rows: any[]): QueryResultEnvelope {
    if (this.singleMode === 'single') {
      if (rows.length !== 1) {
        return {
          data: null,
          error: {
            code: 'PGRST116',
            message: rows.length === 0
              ? 'JSON object requested, multiple (or no) rows returned'
              : 'JSON object requested, multiple rows returned',
          },
        };
      }
      return { data: rows[0], error: null };
    }

    if (this.singleMode === 'maybeSingle') {
      if (rows.length > 1) {
        return {
          data: null,
          error: {
            code: 'PGRST116',
            message: 'JSON object requested, multiple rows returned',
          },
        };
      }
      return { data: rows[0] ?? null, error: null };
    }

    return { data: rows, error: null };
  }

  private async execute(): Promise<QueryResultEnvelope> {
    try {
      const tableIdent = `public.${quoteIdent(this.table)}`;

      if (this.operation === 'select') {
        const spec = parseSelectSpec(this.selectStr);
        const whereParams: any[] = [];
        const whereClause = compileFilters(this.filters, whereParams);

        let exactCount: number | null = null;
        if (this.countOption) {
          const countSql = `SELECT COUNT(*)::int AS count FROM ${tableIdent} ${whereClause}`;
          const countRes = await queryLocalPg<{ count: number }>(countSql, whereParams, this.claims);
          exactCount = Number(countRes.rows[0]?.count ?? 0);

          if (this.headOption) {
            return { data: null, error: null, count: exactCount };
          }
        }

        const extraJoinCols: string[] = [];
        const edges = RELATION_MAP[this.table] || {};
        for (const rel of spec.relations) {
          if (edges[rel.name]?.localKey) {
            extraJoinCols.push(edges[rel.name].localKey);
          }
        }

        const colInfo = buildSelectSqlColumns(this.table, spec, extraJoinCols);
        const orderClause =
          this.orders.length > 0
            ? `ORDER BY ${this.orders
                .map((o) => {
                  const dir = o.ascending ? 'ASC' : 'DESC';
                  const nulls =
                    o.nullsFirst === true ? ' NULLS FIRST' : o.nullsFirst === false ? ' NULLS LAST' : '';
                  return `${quoteIdent(o.col)} ${dir}${nulls}`;
                })
                .join(', ')}`
            : '';

        const params = [...whereParams];
        let limitClause = '';
        if (this.limitVal !== null) {
          params.push(this.limitVal);
          limitClause += ` LIMIT $${params.length}`;
        }
        if (this.offsetVal !== null) {
          params.push(this.offsetVal);
          limitClause += ` OFFSET $${params.length}`;
        }

        const sql = `SELECT ${colInfo.sqlCols} FROM ${tableIdent} ${whereClause} ${orderClause}${limitClause}`;
        const res = await queryLocalPg(sql, params, this.claims);
        let rows = res.rows || [];

        if (spec.relations.length > 0 && rows.length > 0) {
          rows = await this.hydrateRelations(this.table, rows, spec);
        }

        if (colInfo.hiddenCols.length > 0) {
          rows = rows.map((r) => stripHiddenCols(r, colInfo.hiddenCols));
        }

        const finalized = this.finalizeSingle(rows);
        if (this.countOption !== null) {
          finalized.count = exactCount;
        }
        return finalized;
      }

      if (this.operation === 'insert' || this.operation === 'upsert') {
        const inputRows: Record<string, any>[] = Array.isArray(this.payload)
          ? this.payload
          : [this.payload];
        if (inputRows.length === 0) {
          return { data: this.wantsReturn ? [] : null, error: null };
        }

        const colTypes = await getTableColumnTypes(this.table);
        const colSet = new Set<string>();
        for (const row of inputRows) {
          for (const [k, v] of Object.entries(row || {})) {
            if (v !== undefined) colSet.add(k);
          }
        }
        const cols = Array.from(colSet);
        if (cols.length === 0) {
          return { data: null, error: { message: 'No columns provided for insert' } };
        }

        const params: any[] = [];
        const valueTuples: string[] = [];
        for (const row of inputRows) {
          const placeholders: string[] = [];
          for (const col of cols) {
            const rawVal = row[col] === undefined ? null : row[col];
            params.push(serializeColumnValue(colTypes.get(col), rawVal));
            placeholders.push(`$${params.length}`);
          }
          valueTuples.push(`(${placeholders.join(', ')})`);
        }

        const quotedCols = cols.map(quoteIdent).join(', ');
        let conflictClause = '';
        if (this.operation === 'upsert') {
          const conflictCols = (this.upsertOptions.onConflict || 'id')
            .split(',')
            .map((c) => c.trim())
            .filter(Boolean);
          const quotedConflictCols = conflictCols.map(quoteIdent).join(', ');
          if (this.upsertOptions.ignoreDuplicates) {
            conflictClause = `ON CONFLICT (${quotedConflictCols}) DO NOTHING`;
          } else {
            const updateCols = cols.filter((c) => !conflictCols.includes(c));
            conflictClause =
              updateCols.length > 0
                ? `ON CONFLICT (${quotedConflictCols}) DO UPDATE SET ${updateCols
                    .map((c) => `${quoteIdent(c)} = EXCLUDED.${quoteIdent(c)}`)
                    .join(', ')}`
                : `ON CONFLICT (${quotedConflictCols}) DO NOTHING`;
          }
        }

        const returningClause = this.wantsReturn ? ' RETURNING *' : '';
        const sql = `INSERT INTO ${tableIdent} (${quotedCols}) VALUES ${valueTuples.join(', ')} ${conflictClause}${returningClause}`;
        const res = await queryLocalPg(sql, params, this.claims || { role: 'service_role' });

        if (!this.wantsReturn) {
          return { data: null, error: null };
        }
        return this.finalizeSingle(res.rows || []);
      }

      if (this.operation === 'update') {
        const colTypes = await getTableColumnTypes(this.table);
        const entries = Object.entries(this.payload || {}).filter(([, v]) => v !== undefined);
        if (entries.length === 0) {
          return { data: null, error: { message: 'No fields provided for update' } };
        }

        const params: any[] = [];
        const setClauses = entries.map(([col, val]) => {
          params.push(serializeColumnValue(colTypes.get(col), val));
          return `${quoteIdent(col)} = $${params.length}`;
        });

        const whereClause = compileFilters(this.filters, params);
        const returningClause = this.wantsReturn ? ' RETURNING *' : '';
        const sql = `UPDATE ${tableIdent} SET ${setClauses.join(', ')} ${whereClause}${returningClause}`;
        const res = await queryLocalPg(sql, params, this.claims || { role: 'service_role' });

        if (!this.wantsReturn) {
          return { data: null, error: null };
        }
        return this.finalizeSingle(res.rows || []);
      }

      if (this.operation === 'delete') {
        const params: any[] = [];
        const whereClause = compileFilters(this.filters, params);
        const returningClause = this.wantsReturn ? ' RETURNING *' : '';
        const sql = `DELETE FROM ${tableIdent} ${whereClause}${returningClause}`;
        const res = await queryLocalPg(sql, params, this.claims || { role: 'service_role' });

        if (!this.wantsReturn) {
          return { data: null, error: null };
        }
        return this.finalizeSingle(res.rows || []);
      }

      return { data: null, error: { message: `Unsupported operation: ${this.operation}` } };
    } catch (err: any) {
      return {
        data: null,
        error: normalizePgError(err),
      };
    }
  }
}

function buildSelectSqlColumns(
  table: string,
  spec: ParsedSelectSpec,
  requiredJoinCols: string[] = []
): { sqlCols: string; hiddenCols: string[] } {
  if (spec.includeAll || (spec.columns.length === 0 && spec.relations.length === 0)) {
    return { sqlCols: '*', hiddenCols: [] };
  }

  const requested = new Set(spec.columns);
  const allCols = new Set(spec.columns);
  const hiddenCols: string[] = [];

  // Ensure join keys required by nested relations are fetched
  const edges = RELATION_MAP[table] || {};
  for (const rel of spec.relations) {
    const edge = edges[rel.name];
    if (edge && !requested.has(edge.localKey)) {
      allCols.add(edge.localKey);
      hiddenCols.push(edge.localKey);
    }
  }
  for (const col of requiredJoinCols) {
    if (!requested.has(col)) {
      allCols.add(col);
      hiddenCols.push(col);
    }
  }

  if (allCols.size === 0) {
    return { sqlCols: '*', hiddenCols: [] };
  }

  return {
    sqlCols: Array.from(allCols).map(quoteIdent).join(', '),
    hiddenCols,
  };
}

function stripHiddenCols(row: Record<string, any>, hiddenCols: string[]): Record<string, any> {
  if (hiddenCols.length === 0) return row;
  const copy = { ...row };
  for (const col of hiddenCols) {
    delete copy[col];
  }
  return copy;
}

export function createLocalSupabaseClient(mode: LocalClientMode, accessToken?: string) {
  let claims: Record<string, any> | null = null;
  if (mode === 'admin') {
    claims = { role: 'service_role' };
  } else if (mode === 'user' && accessToken) {
    const decoded = verifyLocalJwt(accessToken);
    if (decoded) {
      claims = {
        sub: decoded.sub,
        email: decoded.email,
        role: 'authenticated',
      };
    } else {
      claims = { role: 'anon' };
    }
  } else {
    claims = { role: 'anon' };
  }

  return {
    from(table: string) {
      return new LocalQueryBuilder(table, claims);
    },

    async rpc(fnName: string, args: Record<string, any> = {}) {
      try {
        const fnIdent = quoteIdent(fnName);
        const entries = Object.entries(args || {}).filter(([, v]) => v !== undefined);
        const params: any[] = [];
        const namedArgs = entries.map(([paramName, val]) => {
          params.push(val);
          return `${quoteIdent(paramName)} => $${params.length}`;
        });

        const sql = `SELECT public.${fnIdent}(${namedArgs.join(', ')}) AS result`;
        const res = await queryLocalPg<{ result: any }>(sql, params, claims);
        return {
          data: res.rows[0]?.result ?? null,
          error: null,
        };
      } catch (err: any) {
        return {
          data: null,
          error: normalizePgError(err),
        };
      }
    },

    auth: createLocalAuthApi(),
    storage: createLocalStorageApi(),
  };
}
