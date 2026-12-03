# Folio — Focused Reviewer & Exam Studio

A lightweight, responsive reviewer web application built with **Next.js (App Router)**, **TypeScript (strict mode)**, **Tailwind CSS**, **shadcn/ui (Radix UI)**, and **Supabase PostgreSQL**, engineered for distraction-free studying, active recall, practice examinations, and minimal Supabase Free Plan resource usage.

## Key Capabilities

- **Overview Bento Dashboard**: Lightweight summary metrics (subjects, reviewers, available questions), Continue Reviewing / active quiz resume, Subject overview, Recently opened reviewers, and quick links to Practice Quiz, Flashcards, Mistakes, and Bookmarks.
- **Subjects & Topics Hierarchy**: Clean `Subject -> Topic -> Reviewer Notes & Questions` navigation with instant client-side filtering.
- **Distraction-Free Reviewer Notes**: Safe Markdown rendering (`react-markdown` + `remark-gfm`, no raw HTML), sticky Table of Contents for multi-section reviewers, in-document search with match navigation, and local bookmarking.
- **Centralized Question Bank (6 Types)**: Multiple Choice, Identification (with optional scientific case sensitivity), True or False, Modified True or False, Enumeration (ordered or unordered bipartite matching), and Matching Type — validated with Zod discriminated unions.
- **Client-Side Practice Quiz Engine**: Practice Mode (immediate feedback & explanations) and Exam Mode (locked until submit), topic & type filtering, randomization, choice shuffling, optional countdown timer, question navigator, refresh-safe session persistence, and complete results review with Retake Incorrect Questions.
- **Active Recall Flashcards**: Reuses the centralized question bank with keyboard shortcuts (`Space`, `ArrowLeft`, `ArrowRight`, `1`, `2`) and local *Still Learning / Know It* tracking.
- **Local Mistakes & Bookmarks**: Deduplicated mistake tracking and saved reviewers/questions stored in LocalStorage — zero backend progress tables.
- **Administrator Workspace (`/admin`)**: Protected via Supabase Auth (`app_metadata.role === 'admin'`), `proxy.ts`, Server Component verification, and Postgres RLS policies. Supports full CRUD for subjects, topics, Markdown reviewers (with live preview), questions, and validated JSON/CSV bulk imports.

## Supabase Free Plan Optimization

- **4 Core Tables Only**: `subjects`, `topics`, `reviewers`, `questions` — no tables for user profiles, bookmarks, quiz attempts, mistakes, analytics, or notifications.
- **Cache-First IndexedDB Layer**: Stores compact catalog metadata (excluding reviewer `content`), opened reviewer documents, and topic question bank snapshots with configurable TTL (`NEXT_PUBLIC_CACHE_TTL_MS`) and lightweight `get_catalog_version()` RPC checks.
- **Lazy On-Demand Reads**: Reviewer `content` is fetched only when opened; questions are fetched strictly for selected topics; zero polling and zero realtime subscriptions.
- **100% Client-Side Study Engine**: Quiz generation, shuffling, deterministic answer checking, scoring, timers, flashcards, bookmarks, and mistakes run locally without database writes.

## Getting Started

### 1. Environment Variables

Copy `.env.example` to `.env.local` and configure your Supabase project values (publishable client credentials only — never place a `service_role` key in client code):

```bash
cp .env.example .env.local
```

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
NEXT_PUBLIC_CACHE_TTL_MS=900000
```

### 2. Database Migrations & Seed Data

SQL migrations are located in `supabase/migrations/`:

1. `supabase/migrations/20261204000001_initial_schema.sql` — Tables, constraints, `updated_at` triggers, and foreign-key / partial indexes.
2. `supabase/migrations/20261204000002_rls_and_helpers.sql` — Row Level Security policies, explicit Data API grants, and `SECURITY INVOKER` read helpers.
3. `supabase/seed.sql` — Realistic development seed data covering 3 subjects, 6 topics, 6 published reviewers, and all 6 question types.

### 3. Creating an Administrator Account

Public registration is intentionally disabled. To create an administrator:

1. Open your Supabase Dashboard → **Authentication** → **Users** → **Add User** (email + password, auto-confirm email).
2. Assign the trusted server-managed `admin` role in `raw_app_meta_data` via the SQL Editor (never use user-editable `user_metadata`):

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb
where email = 'your-admin@example.com';
```

3. Sign in at `/admin/login`.

### 4. Development & Verification Commands

```bash
npm install
npm run dev        # Start local development server
npm run typecheck  # Strict TypeScript check
npm run lint       # ESLint check
npm test           # Run Vitest test suite
npm run build      # Production build check
```

## Deployment

Deploy directly to Vercel or any Node.js host supporting Next.js 16:

1. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in your deployment environment variables.
2. Ensure migrations `001` and `002` have been applied to your Supabase database.
3. Run `npm run build` and `npm start`.
