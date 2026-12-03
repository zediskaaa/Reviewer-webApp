# Folio — Personal Reviewer & Active Recall Workspace

**Folio** is a production-ready, multi-user **private personal reviewer web application** designed for independent studying, structured Markdown reviewer notes, 6-type question banks, practice exams, and active-recall flashcards — engineered for minimal infrastructure usage on the **Supabase Free Plan**.

---

## Core Architecture & Privacy Model

- **100% Private Multi-User Isolation**: Every registered, email-verified user owns and manages their own `subjects`, `topics`, `reviewers`, and `questions`. There is **no public library, no content sharing, and no user profiles table**.
- **Defense-in-Depth Row Level Security (RLS)**:
  - Composite foreign keys `(subject_id, user_id)` and `(topic_id, user_id)` prevent cross-user parent-child links at the database constraint level.
  - A `BEFORE UPDATE` trigger blocks `user_id` ownership transfer.
  - Every `SELECT`, `INSERT`, `UPDATE`, and `DELETE` policy checks both `user_id = auth.uid()` and `private.is_active_verified_user()` (verifying `email_confirmed_at IS NOT NULL` and `banned_until IS NULL OR banned_until <= now()`).
  - Suspending a user immediately cuts off data access in PostgreSQL RLS **even for active, unexpired JWTs**.
- **User-Management-Only Administrator Role**:
  - Admin authorization is strictly derived from server-managed `auth.users.raw_app_meta_data->>'role' = 'admin'` (never user-editable `user_metadata`).
  - Administrators can view basic account counts, search accounts by email, suspend/reactivate accounts, and delete accounts (which cascades deletion of owned study data). Administrators **cannot browse, view, or edit** users' private study materials.
- **Free-Plan-Optimized Client Storage**:
  - **User-scoped IndexedDB** (`reviewer_webapp_cache_v2`) caches catalog snapshots, reviewer Markdown, and topic question banks with bounded eviction and automatic cache wipe on logout or account switch.
  - **User-namespaced LocalStorage** (`reviewer_app:v2:u:<userId>:*`) stores bookmarks, deduplicated mistakes, flashcard progress, quiz preferences, recent reviewers, active quiz recovery, and bounded quiz history — with validated JSON backup export/import.

---

## Tech Stack

- **Framework**: Next.js 16 (App Router, `proxy.ts`, Turbopack) + React 19 + Strict TypeScript
- **Styling & UI**: Tailwind CSS v4 + customized shadcn/ui (Radix UI primitives) + Lucide React + DM Sans (`next/font`)
- **Backend & Auth**: Supabase PostgreSQL + Supabase Auth (`@supabase/ssr`) + Brevo Custom SMTP
- **Validation & Markdown**: Zod v4, React Markdown + `remark-gfm`
- **Testing**: Vitest + `fake-indexeddb`

---

## Local Development Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your Supabase project values:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
BREVO_API_KEY=xkeysib-...
BREVO_SENDER_EMAIL=no-reply@yourdomain.com
BREVO_SENDER_NAME=Folio
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_CACHE_TTL_MS=900000
```

> **Security**: Never prefix `SUPABASE_SECRET_KEY` or `BREVO_API_KEY` with `NEXT_PUBLIC_`, and never commit `.env.local`. Both secrets are read strictly on the server for Brevo transactional auth emails and `/admin` user management.

### 3. Database Migrations

Version-controlled SQL migrations live in [`supabase/migrations/`](./supabase/migrations):

1. `20261204000001_user_owned_schema.sql` — Creates `subjects`, `topics`, `reviewers`, and `questions` with composite ownership keys, cascade deletes, and immutable `user_id` triggers.
2. `20261204000002_rls_and_user_helpers.sql` — Creates the non-exposed `private.is_active_verified_user()` helper, strict per-action RLS policies, and `SECURITY INVOKER` catalog/search RPCs.

Apply migrations via Supabase CLI (`supabase db push`) or the Supabase SQL Editor.

### 4. Run the Development Server

```bash
npm run dev
```

Visit `http://localhost:3000` (unauthenticated visitors are redirected cleanly to `/login`).

---

## Brevo Transactional Email Integration (Register & Forgot Password)

Folio natively sends **Account Registration verification**, **Resend Verification**, and **Forgot Password** emails directly via the **Brevo Transactional Email API v3** (`POST https://api.brevo.com/v3/smtp/email`) from server-only actions (`features/auth/actions.ts`), using Supabase Auth Admin `generateLink()` so password hashing and single-use OTP tokens remain managed securely by Supabase Auth.

### 1. Configure Brevo API v3 (Recommended — Direct App Delivery)

1. Sign in to [Brevo](https://app.brevo.com/) and verify your sender email address (or authenticate your sending domain with **SPF**, **DKIM**, and **DMARC** records under **Senders, Domains & Dedicated IPs**).
2. Navigate to **SMTP & API → API Keys** in Brevo and create an **API Key (v3)** (`xkeysib-...`).
3. **Disable link click tracking** for transactional emails in Brevo (**Transactional → Settings / Configuration**) so Brevo does not rewrite `/auth/confirm?token_hash=...` verification and recovery links.
4. Add the following server-only variables to `.env.local` (and Vercel Environment Variables):

```env
SUPABASE_SECRET_KEY=sb_secret_...
BREVO_API_KEY=xkeysib-...
BREVO_SENDER_EMAIL=your-verified-sender@yourdomain.com
BREVO_SENDER_NAME=Folio
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

> **Automatic Rollback & Privacy**: If Brevo delivery fails during signup (e.g., unverified sender or invalid key), Folio automatically deletes the newly created unverified account so no orphaned account is left behind. All auth email responses are non-enumerating and protected by per-email server-side cooldowns.

### 2. Optional Fallback: Brevo Custom SMTP in Supabase Dashboard

If `BREVO_API_KEY` is omitted from `.env.local`, Folio automatically falls back to standard Supabase Auth email methods (`signUp`, `resend`, `resetPasswordForEmail`). If you prefer sending through Supabase's SMTP relay instead of direct API delivery, configure **Supabase Dashboard → Authentication → Emails → SMTP Settings**:

| Setting | Value |
| :--- | :--- |
| **Sender email** | Your verified sender (e.g., `no-reply@yourdomain.com`) |
| **Sender name** | `Folio` |
| **Host** | `smtp-relay.brevo.com` |
| **Port number** | `587` (STARTTLS) |
| **Minimum interval per user** | `60` seconds (matches the UI cooldown) |
| **Username** | Your Brevo SMTP login email |
| **Password** | Your Brevo SMTP key (`xsmtpsib-...`) |

---

## Supabase Dashboard Manual Setup Checklist

Complete these settings in **Supabase Dashboard → Authentication** for production readiness:

1. **URL Configuration** (**Authentication → URL Configuration**):
   - **Site URL**: Set to your deployed origin (e.g., `https://your-app.vercel.app`) or `http://localhost:3000` for local testing.
   - **Redirect URLs**: Allowlist your confirmation handler for every environment:
     - `http://localhost:3000/auth/confirm`
     - `https://your-app.vercel.app/auth/confirm`
2. **Email Templates** (**Authentication → Emails → Templates**):
   - **Confirm signup**: Paste [`supabase/templates/confirm-signup.html`](./supabase/templates/confirm-signup.html).
   - **Reset password**: Paste [`supabase/templates/reset-password.html`](./supabase/templates/reset-password.html).
   - Both templates use `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=...` with inline CSS for high deliverability across mail clients.
3. **Email Verification & Security** (**Authentication → Sign In / Providers → Email**):
   - Keep **Enable Email provider** ON.
   - Keep **Confirm email** ON (required by RLS `private.is_active_verified_user()`).
   - Review **Authentication → Rate Limits** to prevent registration/recovery abuse.
   - Optionally enable **Bot and Abuse Protection** (Cloudflare Turnstile or hCaptcha) under **Authentication → Attack Protection**.
4. **Add `SUPABASE_SECRET_KEY`**:
   - Copy your project's Secret Key from **Project Settings → API Keys** and store it in `.env.local` (and your Vercel Environment Variables as a server-only secret).
5. **Promote an Administrator Account** (SQL Editor — server-managed `raw_app_meta_data` only):

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb
where email = 'admin@yourdomain.com';
```

---

## Scripts & Verification

```bash
npm run typecheck   # Strict TypeScript check
npm run lint        # ESLint (Next.js 16 + React 19 rules)
npm test            # Vitest unit & isolation test suite
npm run build       # Production Next.js Turbopack build
```
