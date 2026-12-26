# Web Push Notifications Setup (Mobile & Laptop)

This guide covers the manual configuration required to activate live Web Push Notifications for **Android Chrome**, **iPhone Safari Home Screen Web Apps (iOS 16.4+)**, **Windows Chrome/Edge**, and **macOS Chrome/Safari** without changing any existing business logic or in-app notifications.

## Architecture Overview

- **Single source of truth:** `public.notifications` (existing in-app notifications remain unchanged).
- **Device subscriptions:** `public.push_subscriptions` (strictly scoped by RLS to `user_id = auth.uid()`).
- **Service Worker:** `public/sw.js` (handles `push` and `notificationclick` only; does **not** intercept `fetch` requests).
- **PWA Manifest:** `public/manifest.webmanifest` (required for iOS Safari Home Screen Web Push and Android installability).
- **Delivery:** Supabase Edge Function `supabase/functions/send-push-notification/index.ts`, triggered by a Database Webhook on `public.notifications` (`INSERT`).
- **No duplicate notifications:** Each push payload sets `tag: record.id`, and subscriptions for expired endpoints (`404` / `410`) are deleted automatically.

---

## 1. Generate VAPID Keys

Run once on your machine (do **not** commit the private key):

```bash
npx web-push generate-vapid-keys
```

You will receive:
- `Public Key` → used in frontend (`VITE_VAPID_PUBLIC_KEY`) and Edge Function (`VAPID_PUBLIC_KEY`).
- `Private Key` → used **only** in Supabase Edge Function secrets (`VAPID_PRIVATE_KEY`). Never put it in `.env.local` with `VITE_` or in frontend code.

---

## 2. Configure Frontend Public Key

Add only the **public** key to:
1. Local `.env.local`:
   ```env
   VITE_VAPID_PUBLIC_KEY=<your-vapid-public-key>
   ```
2. **Vercel → Project Settings → Environment Variables**:
   - Name: `VITE_VAPID_PUBLIC_KEY`
   - Value: `<your-vapid-public-key>`
   - Environments: Production, Preview, Development
   - Redeploy Vercel after saving.

---

## 3. Apply the Database Migration (Staging First, Then Production)

Open the Supabase **SQL Editor** and run:

`supabase/migrations/20261224_web_push_notifications.sql`

- Verify on **Staging (`yk-infra-amc-staging`)** first.
- Apply to **Production** only after Staging verification and explicit approval.
- This migration creates `public.push_subscriptions`, RLS policies, and the `public.upsert_push_subscription(...)` RPC without modifying any existing tables.

---

## 4. Set Edge Function Secrets & Deploy

Install/authenticate the Supabase CLI, generate a random webhook secret (e.g., `openssl rand -hex 32`), and set secrets:

```bash
supabase secrets set \
  VAPID_PUBLIC_KEY="<your-vapid-public-key>" \
  VAPID_PRIVATE_KEY="<your-vapid-private-key>" \
  VAPID_SUBJECT="mailto:ykinfrasystems@gmail.com" \
  PUSH_WEBHOOK_SECRET="<random-secret-string>"
```

Deploy the Edge Function:

```bash
supabase functions deploy send-push-notification --no-verify-jwt
```

> Note: `--no-verify-jwt` is needed because Supabase Database Webhooks call the function using the `x-push-webhook-secret` header instead of a user JWT. User-initiated self-tests (`{ mode: "test" }`) still explicitly verify the caller's Bearer JWT inside the function via `adminClient.auth.getUser(token)`.

---

## 5. Create the Supabase Database Webhook

In **Supabase Dashboard → Database → Webhooks → Create a new hook**:

- **Name:** `send_push_on_notification_insert`
- **Table:** `public.notifications`
- **Events:** `INSERT` only
- **Type:** `Supabase Edge Functions`
- **Edge Function:** `send-push-notification`
- **HTTP Headers:**
  - `x-push-webhook-secret`: `<same-random-secret-string-as-PUSH_WEBHOOK_SECRET>`

---

## 6. Device Testing Checklist

1. **Windows Chrome / Edge & macOS Chrome / Safari:**
   - Open the deployed HTTPS site → sign in → open **Notification Bell** or **Notifications** page.
   - Click **Enable Push Notifications** → allow browser notification permission.
   - Click **Send Test** on the Notifications page and confirm the OS notification appears.
   - Minimize/close the tab, trigger an existing event (e.g. assign a visit or check reminders), and confirm the push notification arrives and opens the correct record when clicked.
2. **Android Chrome:**
   - Open the deployed HTTPS site in Chrome → sign in → tap **Enable Push Notifications** → Allow.
   - Lock screen or switch apps → trigger a notification → confirm it arrives and navigates on tap.
3. **iPhone (iOS 16.4+ Safari):**
   - Open the deployed HTTPS site in Safari → tap **Share** → **Add to Home Screen**.
   - Open the installed **YK Infra AMC** icon from the Home Screen → sign in → tap **Enable Push Notifications** → Allow.
4. **Multi-Device & Cross-User Isolation:**
   - Enable push notifications on both phone and laptop for the same account → trigger a notification → confirm both devices receive it once.
   - Sign out on a shared laptop → sign in as a different user → confirm the previous user's alerts are no longer delivered to that device.

---

## Covered Existing Notification Events

Because push delivery listens directly to `INSERT` on `public.notifications`, notifications stay synchronized with zero duplicates for all existing workflows, including:
- AMC visit scheduled / overdue / unassigned / completed
- Technician assigned / reassigned / visit updated
- Non-AMC visit & FSR submitted (`notify_admins_non_amc_fsr`)
- Quotation created / awaiting approval (`quotation_draft`, `quotation_sent`)
- Approved invoice unpaid / partially paid / aging reminders
- AMC renewal approaching / expiring (`amc_expir*`)

> **Important Note:** Existing `public.notifications` rows are created by the app workflows and the Admin reminder sync (`Check for New Reminders`). Automatic background reminders (e.g. AMC expiry / overdue visits when nobody opens the portal) can optionally be wired to a scheduled Edge Function / `pg_cron` later.
