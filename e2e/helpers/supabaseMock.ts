import type { Page, Route } from '@playwright/test'

export const MOCK_ADMIN_ID = '00000000-0000-4000-8000-000000000001'
export const MOCK_WORKER_ID = '00000000-0000-4000-8000-000000000002'
export const MOCK_INACTIVE_ID = '00000000-0000-4000-8000-000000000003'

export const MOCK_CREDENTIALS = {
  admin: { email: 'admin.e2e@example.test', password: 'TestPassword!123', id: MOCK_ADMIN_ID },
  worker: { email: 'worker.e2e@example.test', password: 'TestPassword!123', id: MOCK_WORKER_ID },
  inactive: {
    email: 'inactive.e2e@example.test',
    password: 'TestPassword!123',
    id: MOCK_INACTIVE_ID,
  },
}

export const MOCK_IDS = {
  customerId: '10000000-0000-4000-8000-000000000001',
  generatorId: '20000000-0000-4000-8000-000000000001',
  contractId: '30000000-0000-4000-8000-000000000001',
  visitId: '40000000-0000-4000-8000-000000000001',
  quotationId: '50000000-0000-4000-8000-000000000001',
  invoiceId: '60000000-0000-4000-8000-000000000001',
  paymentId: '70000000-0000-4000-8000-000000000001',
}

function base64Url(obj: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(obj))
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
}

function createFakeJwt(userId: string, email: string): { token: string; expiresAt: number } {
  const now = Math.floor(Date.now() / 1000)
  const expiresAt = now + 3600
  const header = base64Url({ alg: 'HS256', typ: 'JWT' })
  const payload = base64Url({
    aud: 'authenticated',
    exp: expiresAt,
    iat: now,
    sub: userId,
    email,
    role: 'authenticated',
  })
  return { token: `${header}.${payload}.e2e-mock-signature`, expiresAt }
}

function buildSessionPayload(userId: string, email: string) {
  const { token, expiresAt } = createFakeJwt(userId, email)
  return {
    access_token: token,
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expiresAt,
    refresh_token: `mock-refresh-${userId}`,
    user: {
      id: userId,
      aud: 'authenticated',
      role: 'authenticated',
      email,
      email_confirmed_at: '2026-01-01T00:00:00.000Z',
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: {},
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    },
  }
}

const MOCK_TABLES: Record<string, Record<string, unknown>[]> = {
  profiles: [
    {
      id: MOCK_ADMIN_ID,
      full_name: 'E2E Admin User',
      phone: '9000000001',
      role: 'admin',
      is_active: true,
      created_at: '2026-01-01T00:00:00.000Z',
    },
    {
      id: MOCK_WORKER_ID,
      full_name: 'E2E Field Technician',
      phone: '9000000002',
      role: 'worker',
      is_active: true,
      created_at: '2026-01-01T00:00:00.000Z',
    },
    {
      id: MOCK_INACTIVE_ID,
      full_name: 'E2E Inactive User',
      phone: '9000000003',
      role: 'worker',
      is_active: false,
      created_at: '2026-01-01T00:00:00.000Z',
    },
  ],
  company_settings: [
    {
      id: 1,
      company_name: 'YK Infra Systems (E2E Test)',
      address: 'Hyderabad, Telangana',
      phone: '9000000000',
      gst_no: '36AAAAA0000A1Z5',
      dealer_line: 'Authorized DG Set Service Partner',
      bank_account_no: '123456789012',
      bank_account_name: 'YK Infra Systems',
      bank_name: 'State Bank of India',
      bank_branch: 'Hyderabad',
      bank_ifsc: 'SBIN0000001',
      logo_url: null,
      default_terms: ['Standard preventive maintenance included.'],
    },
  ],
  customers: [
    {
      id: MOCK_IDS.customerId,
      customer_code: 'CUST-E2E-01',
      name: 'Apex Test Industries',
      contact_person: 'Ramesh Rao',
      phone: '9876543210',
      email: 'apex@example.test',
      address: 'Plot 12, Industrial Estate',
      state: 'Telangana',
      pincode: '500001',
      gst_no: '36BBBBB1111B1Z2',
      site_location: 'Balanagar, Hyderabad',
      created_at: '2026-01-10T05:30:00.000Z',
    },
  ],
  generators: [
    {
      id: MOCK_IDS.generatorId,
      customer_id: MOCK_IDS.customerId,
      manufacturer: 'Kirloskar',
      model: 'KG1-125WS',
      kva: 125,
      serial_number: 'SN-E2E-125',
      installation_date: '2025-06-01',
      created_at: '2026-01-10T05:35:00.000Z',
      customers: {
        id: MOCK_IDS.customerId,
        name: 'Apex Test Industries',
        customer_code: 'CUST-E2E-01',
      },
    },
  ],
  v_contracts: [
    {
      id: MOCK_IDS.contractId,
      contract_no: 'AMC-E2E-0001',
      customer_id: MOCK_IDS.customerId,
      generator_id: MOCK_IDS.generatorId,
      quotation_id: MOCK_IDS.quotationId,
      renewed_from: null,
      start_date: '2026-01-01',
      end_date: '2026-12-31',
      amount: 48000,
      visits_count: 4,
      default_worker_id: MOCK_WORKER_ID,
      terms: ['Quarterly preventive maintenance visits.'],
      status: 'active',
      created_at: '2026-01-01T04:00:00.000Z',
      effective_status: 'active',
      next_visit_date: '2026-12-01',
    },
  ],
  v_visits: [
    {
      id: MOCK_IDS.visitId,
      contract_id: MOCK_IDS.contractId,
      visit_no: 1,
      scheduled_date: '2026-12-01',
      worker_id: MOCK_WORKER_ID,
      status: 'assigned',
      pending_reason: null,
      rescheduled_from: null,
      started_at: null,
      completed_at: null,
      effective_status: 'assigned',
    },
  ],
  visit_reports: [],
  quotations: [
    {
      id: MOCK_IDS.quotationId,
      quotation_no: 'QTN-E2E-0001',
      version: 1,
      parent_quotation_id: null,
      status: 'approved',
      customer_id: MOCK_IDS.customerId,
      generator_id: MOCK_IDS.generatorId,
      quote_date: '2026-01-01',
      start_date: '2026-01-01',
      end_date: '2026-12-31',
      duration_months: 12,
      visits_count: 4,
      contact_person: 'Ramesh Rao',
      contact_phone: '9876543210',
      tax_rate: 18,
      gst_type: 'intra_state',
      subtotal: 40677.97,
      cgst: 3661.02,
      sgst: 3661.02,
      igst: 0,
      total: 48000,
      terms: ['Quarterly preventive maintenance visits.'],
      snapshot: null,
      converted_contract_id: MOCK_IDS.contractId,
      created_at: '2026-01-01T03:00:00.000Z',
    },
  ],
  quotation_items: [
    {
      id: '51000000-0000-4000-8000-000000000001',
      quotation_id: MOCK_IDS.quotationId,
      sort_order: 1,
      description: 'Annual Maintenance Contract — 125 kVA DG Set',
      amount: 40677.97,
    },
  ],
  repair_invoices: [
    {
      id: MOCK_IDS.invoiceId,
      invoice_no: 'INV-E2E-0001',
      status: 'approved',
      visit_id: MOCK_IDS.visitId,
      contract_id: MOCK_IDS.contractId,
      customer_id: MOCK_IDS.customerId,
      generator_id: MOCK_IDS.generatorId,
      repair_description: 'Filter replacement',
      photo_paths: [],
      technician_remarks: 'Replaced fuel filter',
      labour_charges: 1500,
      additional_charges: 0,
      tax_rate: 18,
      gst_type: 'intra_state',
      materials_total: 2500,
      subtotal: 4000,
      cgst: 360,
      sgst: 360,
      igst: 0,
      total: 4720,
      created_by: MOCK_ADMIN_ID,
      approved_by: MOCK_ADMIN_ID,
      approved_at: '2026-06-15T06:00:00.000Z',
      rejection_reason: null,
      created_at: '2026-06-15T05:00:00.000Z',
    },
  ],
  invoice_items: [
    {
      id: '61000000-0000-4000-8000-000000000001',
      invoice_id: MOCK_IDS.invoiceId,
      material_id: null,
      name: 'Fuel Filter',
      description: 'OEM filter element',
      quantity: 1,
      unit: 'nos',
      unit_price: 2500,
      line_total: 2500,
    },
  ],
  payments: [
    {
      id: MOCK_IDS.paymentId,
      customer_id: MOCK_IDS.customerId,
      contract_id: MOCK_IDS.contractId,
      invoice_id: MOCK_IDS.invoiceId,
      amount: 2000,
      paid_on: '2026-06-20',
      method: 'UPI',
      reference: 'UTR-E2E-001',
      notes: 'Partial payment (mock)',
      recorded_by: MOCK_ADMIN_ID,
    },
  ],
  materials: [],
  notifications: [
    {
      id: '80000000-0000-4000-8000-000000000001',
      user_id: MOCK_ADMIN_ID,
      type: 'visit_assigned',
      title: 'Test Notification',
      body: 'Synthetic E2E notification record.',
      link: `/admin/visits/${MOCK_IDS.visitId}`,
      is_read: false,
      created_at: '2026-12-01T04:00:00.000Z',
    },
  ],
  audit_logs: [
    {
      id: 101,
      table_name: 'amc_contracts',
      record_id: MOCK_IDS.contractId,
      action: 'INSERT',
      old_data: null,
      new_data: { contract_no: 'AMC-E2E-0001', status: 'active', amount: 48000 },
      changed_by: MOCK_ADMIN_ID,
      changed_at: '2026-12-01T04:30:00.000Z',
    },
  ],
}

function applyPostgrestFilters(
  rows: Record<string, unknown>[],
  url: URL
): Record<string, unknown>[] {
  let result = [...rows]

  for (const [key, value] of url.searchParams.entries()) {
    if (['select', 'order', 'limit', 'offset', 'or'].includes(key)) continue

    if (value.startsWith('eq.')) {
      const target = value.slice(3)
      result = result.filter((row) => String(row[key] ?? '') === target)
    } else if (value.startsWith('neq.')) {
      const target = value.slice(4)
      result = result.filter((row) => String(row[key] ?? '') !== target)
    } else if (value.startsWith('in.(') && value.endsWith(')')) {
      const targets = new Set(value.slice(4, -1).split(','))
      result = result.filter((row) => targets.has(String(row[key] ?? '')))
    } else if (value === 'is.null') {
      result = result.filter((row) => row[key] === null || row[key] === undefined)
    } else if (value === 'not.is.null') {
      result = result.filter((row) => row[key] !== null && row[key] !== undefined)
    }
  }

  return result
}

export interface SupabaseMockControl {
  tables: Record<string, Record<string, unknown>[]>
  deletedRequests: { table: string; url: string }[]
}

/**
 * Installs a non-destructive Playwright network mock for Supabase Auth & PostgREST.
 * Guarantees zero real database reads or mutations during browser E2E execution.
 */
export async function installSupabaseMock(
  page: Page,
  extraTables?: Record<string, Record<string, unknown>[]>
): Promise<SupabaseMockControl> {
  let activeUser: { id: string; email: string } | null = null
  const tables: Record<string, Record<string, unknown>[]> = JSON.parse(
    JSON.stringify(MOCK_TABLES)
  ) as Record<string, Record<string, unknown>[]>
  tables.amc_contracts = JSON.parse(JSON.stringify(tables.v_contracts ?? []))
  tables.visits = JSON.parse(JSON.stringify(tables.v_visits ?? []))

  if (extraTables) {
    for (const [k, rows] of Object.entries(extraTables)) {
      tables[k] = [...(tables[k] ?? []), ...JSON.parse(JSON.stringify(rows))]
      if (k === 'v_contracts') {
        tables.amc_contracts = [...(tables.amc_contracts ?? []), ...JSON.parse(JSON.stringify(rows))]
      }
      if (k === 'v_visits') {
        tables.visits = [...(tables.visits ?? []), ...JSON.parse(JSON.stringify(rows))]
      }
    }
  }

  const deletedRequests: { table: string; url: string }[] = []

  await page.route('**/auth/v1/**', async (route: Route) => {
    const req = route.request()
    const url = new URL(req.url())
    const pathname = url.pathname

    if (pathname.endsWith('/token') && req.method() === 'POST') {
      const grantType = url.searchParams.get('grant_type')
      let body: Record<string, string> = {}
      try {
        body = req.postDataJSON() as Record<string, string>
      } catch {
        body = {}
      }

      if (grantType === 'password') {
        const match = Object.values(MOCK_CREDENTIALS).find(
          (cred) => cred.email === body.email && cred.password === body.password
        )
        if (!match) {
          await route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({
              error: 'invalid_grant',
              error_description: 'Invalid login credentials',
              msg: 'Invalid login credentials',
            }),
          })
          return
        }

        activeUser = { id: match.id, email: match.email }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(buildSessionPayload(match.id, match.email)),
        })
        return
      }

      if (grantType === 'refresh_token') {
        const refreshToken = body.refresh_token || ''
        const match = Object.values(MOCK_CREDENTIALS).find(
          (cred) => refreshToken === `mock-refresh-${cred.id}`
        )
        if (!match) {
          await route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'invalid_grant', msg: 'Invalid Refresh Token' }),
          })
          return
        }
        activeUser = { id: match.id, email: match.email }
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(buildSessionPayload(match.id, match.email)),
        })
        return
      }
    }

    if (pathname.endsWith('/user') && req.method() === 'GET') {
      if (!activeUser) {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'JWT expired' }),
        })
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(buildSessionPayload(activeUser.id, activeUser.email).user),
      })
      return
    }

    if (pathname.endsWith('/logout')) {
      activeUser = null
      await route.fulfill({ status: 204, body: '' })
      return
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({}),
    })
  })

  await page.route('**/rest/v1/**', async (route: Route) => {
    const req = route.request()
    const url = new URL(req.url())
    const segments = url.pathname.split('/').filter(Boolean)
    const tableName = segments[segments.length - 1] ?? ''
    const accept = (req.headers()['accept'] || '').toLowerCase()
    const wantsSingleObject = accept.includes('application/vnd.pgrst.object+json')

    if (req.method() === 'DELETE') {
      deletedRequests.push({ table: tableName, url: req.url() })
      const currentRows = tables[tableName] ?? []
      const toDelete = new Set(applyPostgrestFilters(currentRows, url).map((r) => String(r.id ?? '')))
      tables[tableName] = currentRows.filter((r) => !toDelete.has(String(r.id ?? '')))
      if (tableName === 'amc_contracts') {
        tables.v_contracts = (tables.v_contracts ?? []).filter(
          (r) => !toDelete.has(String(r.id ?? ''))
        )
      }
      if (tableName === 'visits') {
        tables.v_visits = (tables.v_visits ?? []).filter(
          (r) => !toDelete.has(String(r.id ?? ''))
        )
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([]),
      })
      return
    }

    if (req.method() === 'POST') {
      let body: unknown = null
      try {
        body = req.postDataJSON()
      } catch {
        body = null
      }
      const incoming = Array.isArray(body) ? body : body ? [body] : []
      const created = incoming.map((row, idx) => {
        const rec = row as Record<string, unknown>
        const base: Record<string, unknown> = {
          id:
            rec.id ??
            `99000000-0000-4000-8000-${String(Date.now() + idx).slice(-12).padStart(12, '0')}`,
          ...rec,
        }
        if (tableName === 'quotations') {
          base.quotation_no = base.quotation_no ?? `YK/AMC-NEW-26/${(tables.quotations?.length ?? 0) + 1}`
          base.version = base.version ?? 1
          base.created_at = base.created_at ?? new Date().toISOString()
          base.subtotal = base.subtotal ?? 0
          base.cgst = base.cgst ?? 0
          base.sgst = base.sgst ?? 0
          base.igst = base.igst ?? 0
          base.total = base.total ?? 0
        }
        return base
      })
      tables[tableName] = [...(tables[tableName] ?? []), ...created]
      if (tableName === 'quotation_items') {
        const affectedQuotationIds = new Set(created.map((c) => String(c.quotation_id ?? '')))
        for (const qId of affectedQuotationIds) {
          const q = (tables.quotations ?? []).find((row) => String(row.id) === qId)
          if (!q) continue
          const qItems = (tables.quotation_items ?? []).filter((it) => String(it.quotation_id) === qId)
          const subtotal = Math.round(qItems.reduce((s, it) => s + Number(it.amount ?? 0), 0) * 100) / 100
          const rate = Number(q.tax_rate ?? 0)
          const tax = Math.round(subtotal * (rate / 100) * 100) / 100
          q.subtotal = subtotal
          if (q.gst_type === 'inter_state') {
            q.cgst = 0
            q.sgst = 0
            q.igst = tax
          } else {
            q.cgst = Math.round((tax / 2) * 100) / 100
            q.sgst = Math.round((tax - Number(q.cgst)) * 100) / 100
            q.igst = 0
          }
          q.total = Math.round((subtotal + tax) * 100) / 100
        }
      }
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(wantsSingleObject ? created[0] ?? {} : created),
      })
      return
    }

    if (req.method() === 'PATCH') {
      let patch: Record<string, unknown> = {}
      try {
        patch = (req.postDataJSON() as Record<string, unknown>) ?? {}
      } catch {
        patch = {}
      }
      const currentRows = tables[tableName] ?? []
      const matchedIds = new Set(applyPostgrestFilters(currentRows, url).map((r) => String(r.id ?? '')))
      const updatedRows: Record<string, unknown>[] = []
      tables[tableName] = currentRows.map((row) => {
        if (!matchedIds.has(String(row.id ?? ''))) return row
        const next = { ...row, ...patch }
        updatedRows.push(next)
        return next
      })
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(wantsSingleObject ? updatedRows[0] ?? {} : updatedRows),
      })
      return
    }

    if (req.method() !== 'GET' && req.method() !== 'HEAD') {
      // Non-destructive mock write response
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(wantsSingleObject ? {} : []),
      })
      return
    }

    const baseRows = tables[tableName] ?? []
    const filtered = applyPostgrestFilters(baseRows, url)

    if (wantsSingleObject) {
      if (filtered.length === 0) {
        await route.fulfill({
          status: 406,
          contentType: 'application/json',
          body: JSON.stringify({ code: 'PGRST116', message: '0 rows' }),
        })
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(filtered[0]),
      })
      return
    }

    const countHeader =
      filtered.length > 0 ? `0-${filtered.length - 1}/${filtered.length}` : '*/0'
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: {
        'content-range': countHeader,
      },
      body: JSON.stringify(filtered),
    })
  })

  return { tables, deletedRequests }
}

export async function signInAs(page: Page, role: 'admin' | 'worker'): Promise<void> {
  const creds = MOCK_CREDENTIALS[role]
  await page.goto('/login')
  await page.getByLabel('Email').fill(creds.email)
  await page.getByLabel('Password').fill(creds.password)
  await page.getByRole('button', { name: 'Sign In' }).click()
  const expectedPath = role === 'admin' ? /\/admin$/ : /\/worker$/
  await page.waitForURL(expectedPath)
}
