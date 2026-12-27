import { z } from 'zod'
import { METHODS } from './path'

/** Satu definisi per jenis data: dipakai form di browser dan validasi di server. */
export type Field = {
  name: string
  label: string
  type?: 'text' | 'area' | 'url' | 'number' | 'select' | 'ref'
  ref?: Kind
  options?: readonly string[]
  required?: boolean
  /** Diisi saat dibuat, tidak bisa dipindah setelahnya. */
  fixed?: boolean
  max?: number
  hint?: string
}

export const KINDS = {
  apps: {
    model: 'app', label: 'App', scope: 'admin',
    fields: [
      { name: 'name', label: 'Name', required: true },
      { name: 'code', label: 'Code', required: true, max: 50, hint: 'Short and unique, e.g. back-office' },
      { name: 'baseUrl', label: 'Staging address', type: 'url' },
      { name: 'repoUrl', label: 'Repo', type: 'url' },
    ],
  },
  modules: {
    model: 'module', label: 'Module', scope: 'app',
    fields: [
      { name: 'appId', label: 'App', type: 'ref', ref: 'apps', required: true, fixed: true },
      { name: 'name', label: 'Name', required: true },
      { name: 'orderNo', label: 'Order', type: 'number' },
    ],
  },
  'app-roles': {
    model: 'appRole', label: 'Role', scope: 'app',
    fields: [
      { name: 'appId', label: 'App', type: 'ref', ref: 'apps', required: true, fixed: true },
      { name: 'name', label: 'Name', required: true },
    ],
  },
  screens: {
    model: 'screen', label: 'Page', scope: 'app',
    fields: [
      { name: 'appId', label: 'App', type: 'ref', ref: 'apps', required: true, fixed: true },
      { name: 'name', label: 'Name', required: true },
      { name: 'route', label: 'Address', required: true, max: 500, hint: 'e.g. /orders/new' },
    ],
  },
  flows: {
    model: 'flow', label: 'Flow', scope: 'app',
    fields: [
      { name: 'appId', label: 'App', type: 'ref', ref: 'apps', required: true, fixed: true },
      { name: 'name', label: 'Flow name', required: true },
      { name: 'moduleId', label: 'Module', type: 'ref', ref: 'modules' },
      { name: 'goal', label: 'Goal', type: 'area', max: 1000 },
      { name: 'startCondition', label: 'Starts when', max: 500 },
      { name: 'endCondition', label: 'Ends when', max: 500 },
    ],
  },
  markers: { model: 'marker', label: 'Marker', scope: 'app', fields: [] },
  services: {
    model: 'service', label: 'Service', scope: 'shared',
    fields: [
      { name: 'label', label: 'Name', required: true, hint: 'e.g. Order service' },
      { name: 'code', label: 'Code', required: true, max: 100, hint: 'e.g. order-service' },
      { name: 'ownerTeam', label: 'Owner team' },
      { name: 'repoUrl', label: 'Repo', type: 'url' },
    ],
  },
  endpoints: {
    model: 'endpoint', label: 'API', scope: 'shared',
    fields: [
      { name: 'serviceId', label: 'Service', type: 'ref', ref: 'services', required: true, fixed: true },
      { name: 'label', label: 'Name', required: true, hint: 'e.g. Create order' },
      { name: 'method', label: 'Method', type: 'select', options: METHODS, required: true },
      { name: 'path', label: 'Address', required: true, max: 500, hint: 'e.g. /orders/:id' },
      { name: 'gatewayPath', label: 'Gateway address (APIM)', max: 500 },
      { name: 'request', label: 'Request', type: 'area', max: 200_000, hint: 'No customer data, tokens, or passwords' },
      { name: 'response', label: 'Response', type: 'area', max: 200_000, hint: 'No customer data, tokens, or passwords' },
    ],
  },
  tables: {
    model: 'dbTable', label: 'Table', scope: 'shared',
    fields: [
      { name: 'serviceId', label: 'Service', type: 'ref', ref: 'services', required: true, fixed: true },
      { name: 'label', label: 'Name', required: true, hint: 'e.g. Order' },
      { name: 'name', label: 'Name in the database', required: true, hint: 'e.g. orders' },
    ],
  },
  columns: {
    model: 'dbColumn', label: 'Column', scope: 'shared',
    fields: [
      { name: 'tableId', label: 'Table', type: 'ref', ref: 'tables', required: true, fixed: true },
      { name: 'label', label: 'Name', required: true, hint: 'e.g. Discount' },
      { name: 'name', label: 'Name in the database', required: true, hint: 'e.g. discount' },
    ],
  },
  events: {
    model: 'event', label: 'Event', scope: 'shared',
    fields: [
      { name: 'producerServiceId', label: 'Sent by', type: 'ref', ref: 'services', required: true },
      { name: 'label', label: 'Name', required: true, hint: 'e.g. Order created' },
      { name: 'name', label: 'Code', required: true, hint: 'e.g. order.created' },
      { name: 'topic', label: 'Topic' },
      { name: 'payload', label: 'Data', type: 'area', max: 20_000 },
    ],
  },
  'event-consumers': {
    model: 'eventConsumer', label: 'Event receiver', scope: 'shared',
    fields: [
      { name: 'eventId', label: 'Event', type: 'ref', ref: 'events', required: true, fixed: true },
      { name: 'serviceId', label: 'Received by', type: 'ref', ref: 'services', required: true, fixed: true },
      { name: 'subscription', label: 'Subscription', required: true, hint: 'Write “Unknown” if you are not sure' },
    ],
  },
} as const satisfies Record<string, { model: string; label: string; scope: 'admin' | 'app' | 'shared'; fields: readonly (Omit<Field, 'ref'> & { ref?: string })[] }>

export type Kind = keyof typeof KINDS
export const isKind = (k: string): k is Kind => Object.hasOwn(KINDS, k)
export const fieldsOf = (k: Kind) => KINDS[k].fields as readonly Field[]

const emptyToNull = (v: unknown) => (typeof v === 'string' && !v.trim() ? null : v)

function fieldSchema(f: Field): z.ZodType {
  const base =
    f.type === 'ref' ? z.coerce.number().int().positive()
    : f.type === 'number' ? z.coerce.number().int().min(0).max(9999)
    : f.type === 'select' ? z.enum(f.options as [string, ...string[]])
    : f.type === 'url' ? z.string().trim().max(f.max ?? 500).regex(/^https?:\/\//i, 'must start with http:// or https://')
    : z.string().trim().max(f.max ?? 200)
  if (f.required) return z.preprocess(emptyToNull, z.any().refine((v) => v !== null && v !== undefined, 'is required').pipe(base))
  return z.preprocess(emptyToNull, f.type === 'number' ? base.nullish().transform((v) => v ?? 0) : base.nullish().transform((v) => v ?? null))
}

const id = z.number().int().positive()
const text = (max: number) => z.preprocess(emptyToNull, z.string().trim().max(max).nullish().transform((v) => v ?? null))
const need = (max: number) => z.string().trim().min(1, 'is required').max(max)
const pct = z.number().min(0).max(100)

export const roleAccess = z.array(z.object({ appRoleId: id, access: z.enum(['yes', 'no']) })).max(100)
export const TRIGGERS = { load: 'Page opens', click: 'Clicked', type: 'Typed in', submit: 'Form sent', interval: 'Every few seconds' } as const
export const MARKER_KINDS = { section: 'Section', button: 'Button', field: 'Field', other: 'Other' } as const

export const positionSchema = z.object({ versionId: id, x: pct, y: pct, w: pct.default(0), h: pct.default(0) })
  .refine((p) => p.x + p.w <= 100.01 && p.y + p.h <= 100.01, 'The box is outside the image')

/** Isian bertingkat yang tidak cukup diwakili daftar field. */
const nested: Partial<Record<Kind, z.ZodRawShape>> = {
  endpoints: {
    errors: z.array(z.object({ httpStatus: z.coerce.number().int().min(100).max(599), meaning: need(500), userSees: text(500) })).max(50).optional(),
  },
  flows: {
    roles: roleAccess.optional(),
    // key: id lama sebagai string, atau kunci sementara untuk langkah baru
    steps: z.array(z.object({ key: need(40), screenId: id, label: text(200), markerIds: z.array(id).max(200).default([]) })).max(100).optional(),
    branches: z.array(z.object({ from: need(40), conditionText: need(500), to: z.string().nullish(), resultText: text(500) })).max(200).optional(),
  },
  markers: {
    screenId: id,
    shape: z.enum(['area', 'point']),
    kind: z.enum(['section', 'button', 'field', 'other']),
    label: need(200),
    description: text(1000),
    testId: text(200),
    matchText: text(200),
    matchName: text(200),
    field: z.object({ validationText: text(1000), requestName: text(200), columnId: id.nullish() }).nullish(),
    usages: z.array(z.object({ endpointId: id, triggerType: z.enum(['load', 'click', 'type', 'submit', 'interval']) })).max(30).optional(),
    roles: roleAccess.optional(),
    position: positionSchema.optional(),
  },
}

export function schemaFor(kind: Kind, mode: 'create' | 'patch') {
  const shape: Record<string, z.ZodType> = Object.fromEntries(fieldsOf(kind).map((f) => [f.name, fieldSchema(f)]))
  Object.assign(shape, nested[kind])
  if (mode === 'create') return z.object(shape)
  for (const f of fieldsOf(kind)) if (f.fixed) delete shape[f.name]
  delete shape.screenId
  // Hanya field yang dikirim yang diperiksa dan diubah.
  return {
    parse(body: unknown): Record<string, unknown> {
      const b = z.record(z.string(), z.unknown()).parse(body)
      const picked = Object.fromEntries(Object.entries(shape).filter(([k]) => k in b))
      return z.object({ ...picked, version: id }).parse(b)
    },
  }
}

/** Data lama ditulis "Kalau … maka …"; keduanya sah. */
export const RULE = /^(kalau\s.+\smaka|if\s.+\sthen)\s.+/is
export const traceStepSchema = z.object({
  id: id.optional(),
  type: z.enum(['rule', 'call', 'read', 'write', 'publish', 'external']),
  description: need(500),
  targetEndpointId: id.nullish(),
  targetTableId: id.nullish(),
  targetEventId: id.nullish(),
  columnIds: z.array(id).max(200).default([]),
  isAsync: z.boolean().default(false),
  onFailure: text(500),
}).superRefine((s, ctx) => {
  const miss = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
  if (s.type === 'rule' && !RULE.test(s.description)) miss('description', 'Write the rule as “If …, then …”')
  if (s.type === 'call' && !s.targetEndpointId) miss('targetEndpointId', 'Choose an API')
  if ((s.type === 'read' || s.type === 'write') && !s.targetTableId) miss('targetTableId', 'Choose a table')
  if (s.type === 'publish' && !s.targetEventId) miss('targetEventId', 'Choose an event')
})
export const traceSaveSchema = z.object({ version: id, steps: z.array(traceStepSchema).max(200) })
export type TraceStepInput = z.infer<typeof traceStepSchema>

export const STEP_TYPES = { rule: 'Rule', call: 'Call an API', read: 'Read table', write: 'Write table', publish: 'Send event', external: 'External system' } as const

export const IMPACT_ENTITIES = { endpoint: 'API', table: 'Table', column: 'Column', event: 'Event', rule: 'Rule', marker: 'Button or field', service: 'Service' } as const
export type ImpactEntity = keyof typeof IMPACT_ENTITIES
export const impactItemSchema = z.object({
  entity: z.enum(Object.keys(IMPACT_ENTITIES) as [ImpactEntity, ...ImpactEntity[]]),
  entityId: id,
  changeType: need(100),
  note: text(500),
})
export type ImpactItem = z.infer<typeof impactItemSchema>
