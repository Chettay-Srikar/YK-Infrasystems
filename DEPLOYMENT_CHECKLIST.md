# Production Deployment & Scalability Checklist
## YK Infra Systems — AMC Management Portal

> Do not deploy publicly until all pre-flight checks below are verified against your production hosting and Supabase project.

---

## 1. Environment Variables & Secrets

- [ ] Set `VITE_SUPABASE_URL` to the production Supabase project URL in hosting provider environment settings.
- [ ] Set `VITE_SUPABASE_ANON_KEY` to the production **anon / publishable** key only.
- [ ] Confirm **no `service_role` key** is configured anywhere in frontend build variables or client code.
- [ ] Confirm `.env.local`, `.env`, and `.env.*.local` remain excluded by `.gitignore`.
- [ ] Verify missing `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` throws the explicit startup error in `src/lib/supabase.ts`.

---

## 2. Supabase Authentication & Database Hardening

- [ ] Configure **Site URL** and **Additional Redirect URLs** in Supabase Dashboard → Authentication → URL Configuration to match the production domain (HTTPS only).
- [ ] Verify email/password auth and session refresh behavior on the production domain.
- [ ] Verify all RLS policies remain enabled on every `public` table (`customers`, `generators`, `amc_contracts`, `visits`, `visit_reports`, `quotations`, `quotation_items`, `repair_invoices`, `invoice_items`, `payments`, `materials`, `company_settings`, `notifications`, `profiles`, `audit_logs`).
- [ ] Verify views `v_contracts` and `v_visits` use `security_invoker = true`.
- [ ] Verify `company_settings` (`id = 1`) contains accurate production company details, GSTIN, bank details, and logo URL.
- [ ] Configure automated **Supabase daily backups** (and Point-in-Time Recovery if on Pro plan).

---

## 3. Hosting, SPA Routing & Security Headers

- [ ] Verify `vercel.json` SPA rewrite (`/(.*)` → `/index.html`) is active so refreshing nested URLs (`/admin/contracts/:id`, `/admin/visits/:id`, `/admin/quotations/:id`, `/admin/repair-invoices/:id`, `/admin/workers/:id`, `/admin/audit-logs`, `/worker/visits/:id`) never returns HTTP 404.
- [ ] Enforce HTTPS / automatic HTTP → HTTPS redirection on the custom domain.
- [ ] Verify security headers in `vercel.json` (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Strict-Transport-Security`, and immutable `/assets/*` caching).
- [ ] **Content Security Policy (CSP) note**: A strict CSP is intentionally deferred until the production domain, Supabase project host, and any external logo storage host are finalized so that Supabase Auth/REST requests, Tailwind styles, external company logo images, and browser print dialogs are not broken. When ready, configure CSP at the hosting/CDN edge allowing `connect-src 'self' https://<project-ref>.supabase.co wss://<project-ref>.supabase.co`, `img-src 'self' data: https:`, and `style-src 'self' 'unsafe-inline'`.

---

## 4. Compatibility, Monitoring & Rollback

- [ ] Test desktop Chrome/Edge, Safari, and mobile browsers (Android Chrome / iOS Safari) for Admin drawer, Worker Portal bottom navigation, and A4 print dialogs (Quotation PDF, Repair Invoice PDF, Daily Dispatch Sheet).
- [ ] Monitor Supabase Auth logs, Postgres slow query logs, and hosting HTTP error logs after launch.
- [ ] Document rollback procedure: retain the previous verified Vercel deployment for instant 1-click rollback; keep database schema immutable during frontend rollbacks.
- [ ] Set up a separate non-production Supabase staging/test project if you plan to run `e2e/workflows.isolated.spec.ts` continuously in CI.

---

## 5. Server-Side Pagination Scalability Plan (Reviewed in Phase 12)

| Module | Current Strategy | Scalability Risk | Recommended Priority | Acceptable for Small/Medium Datasets (< 2,000 rows)? |
| --- | --- | --- | --- | --- |
| **Audit Logs** (`/admin/audit-logs`) | **Server-side `.range()` + `{ count: 'exact' }`** | Low (already server-paginated) | Done (Phase 11) | Yes (scales to 100k+ rows) |
| **Visits** (`/admin/visits`) | Client-side pagination (25/page) after filtered load | **High** (grows ~4–12× per contract/year) | **Priority 1** | Yes up to ~2,000 visits |
| **Payments** (`/admin/payments`) | Client-side pagination (25/page) | **Medium–High** (grows with repair & AMC billing) | **Priority 2** | Yes up to ~2,000 payments |
| **Repair Invoices** (`/admin/repair-invoices`) | Client-side pagination (25/page), slimmed columns | **Medium** | **Priority 3** | Yes up to ~1,500 invoices |
| **AMC Contracts** (`/admin/contracts`) | Client-side pagination (25/page) + IST KPI aggregation | **Medium** | **Priority 4** | Yes up to ~1,500 contracts |
| **Quotations** (`/admin/quotations`) | Client-side pagination (25/page), slimmed columns | **Low–Medium** | **Priority 5** | Yes up to ~1,500 quotations |
| **Customers** (`/admin/customers`) | Client-side pagination (25/page) | **Low** | **Priority 6** | Yes up to ~2,000 customers |
| **Generators** (`/admin/generators`) | Client-side pagination (25/page) | **Low** | **Priority 7** | Yes up to ~2,000 generators |
| **Workers** (`/admin/workers`) | Client-side pagination (25/page) | **Very Low** (typically < 100 technicians) | **No migration needed** | Yes |

*Note*: Client-side pagination with slimmed column projections was intentionally preserved on operational lists in Phase 12 so existing multi-column search, IST KPI cards, and full-filtered CSV exports remain 100% consistent without requiring new SQL search/aggregation RPCs.
