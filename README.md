# Folionz — Your knowledge, organized.

**Folionz** ([folionz.vercel.app](https://folionz.vercel.app)) is a production-ready, multi-user **private personal study workspace** for web, PWA, and Android — combining structured rich-text reviewer notes, 6-type question banks, Practice Quiz & Exam modes, SM-2 spaced-repetition Flashcards (Basic, Cloze Deletion, and SVG Image Occlusion), an adaptive **Memorize Studio**, and zero-egress private media storage engineered for the **Supabase Free Plan** and **Cloudflare R2**.

---

## Key Features

### Study & Active Recall
- **Overview Dashboard**: Unified workspace stats strip, header-mounted **Study Insights** sheet and manual sync refresh, one-tap session resume (Quiz or Memorize), quick study launchers, recent reviewer notes, and customizable subject cards.
- **Subjects, Topics & Question Banks**: Organize study materials hierarchically with customizable R2-backed subject cover images (including focal-point positioning) and 6 question formats: *Multiple Choice*, *True/False*, *Modified True/False*, *Identification*, *Short Answer*, and *Enumeration*.
- **Reviewer Notes (Tiptap v3)**: Full rich-text editor with tables, callouts, highlights, checklists, subscripts/superscripts, multi-image uploads, Focus reading mode, automatic local draft persistence, and a **contextual text-selection toolbar** to turn highlighted notes directly into Flashcards or Memorize items.
- **Flashcards (SM-2 Spaced Repetition)**: Supports **Basic**, **Cloze Deletion**, and **SVG Image Occlusion** cards with `Again / Hard / Good / Easy` scheduling, queue filters (*Due*, *New*, *Difficult*, *Mastered*), Focus mode, and keyboard shortcuts.
- **Practice Quiz & Exam Modes**: Smart question rotation (prioritizing unseen and previously missed questions), instant feedback in Practice mode, timed Exam mode, automatic mistake logging, and resumable in-progress sessions.
- **Memorize Studio**: Dedicated memorization workspace with 4 specialized modes and an adaptive **Guided Memorization** flow:
  1. **Progressive Word Hiding** — Adjustable masking (`0%–100%`), **Smart Shuffle**, manual reshuffle, keyword-priority masking, and tap-to-peek word hints.
  2. **First Letter Mode** — Adaptive first-letter clues, individual word hints, and smooth zero-shift inline character reveal.
  3. **Type from Memory** — Full active reproduction with word-level accuracy diffing and focused retry for missed portions.
  4. **Sequence & Enumeration** — Randomized starting order, drag-and-drop & tap reordering, answer bank, and independent recall.
- **Mistakes, Bookmarks & Global Search (`Ctrl K` / `⌘ K`)**: Dedicated review queues for missed questions and saved bookmarks, plus instant workspace-wide search across subjects, topics, reviewers, and questions.

### Native-Grade Experience, PWA & Android
- **Web, Installable PWA & Android App**: Ships with a service worker, web app manifest, offline fallback (`/offline`), and a **Capacitor 8 Android shell** (`app.folionz.android`) with safe-area handling, seamless startup splash transition, and direct APK distribution (`/api/download/android`).
- **Adaptive Layout & Navigation**: Collapsible desktop sidebar, mobile/tablet floating navigation dock (auto-hidden in immersive Focus/Exam modes), and animated Light/Dark theme switching.
- **Smart Auto-Scroll & Synthesized Audio Feedback**: Context-aware smooth auto-scroll across Flashcards, Quiz, Exam, and Memorize, paired with a procedural Web Audio sound system (both user-configurable in **Settings** and respectful of `prefers-reduced-motion`).

---

## Core Architecture & Privacy Model

- **100% Private Multi-User Isolation**: Every registered, email-verified user owns and manages their own `subjects`, `topics`, `reviewers`, `questions`, and `media_assets`. There is **no public content library, no cross-user sharing, and no public user profiles table**.
- **Strict Separation of Database vs. Object Storage**:
  - **Supabase PostgreSQL**: Stores **only** lightweight structured study data, rich-text Tiptap JSON referencing stable `assetId` UUIDs, image occlusion coordinates, subject cover references, and asset metadata/ownership records. Never stores raw binary files, Base64 data URLs, or expiring signed URLs.
  - **Cloudflare R2 (Private Bucket)**: Stores **100% of uploaded binary images and future attachments** via direct browser-to-R2 presigned PUT/GET URLs, keeping Supabase Storage and egress consumption near zero.
- **Defense-in-Depth Row Level Security (RLS)**:
  - Composite foreign keys `(subject_id, user_id)` and `(topic_id, user_id)` prevent cross-user parent-child links at the database constraint level.
  - `BEFORE UPDATE` triggers block `user_id` ownership transfer.
  - Every RLS policy checks both `user_id = auth.uid()` and `private.is_active_verified_user()` (`email_confirmed_at IS NOT NULL` and not banned/suspended).
  - `public.media_assets` restricts authenticated users to `SELECT` only via RLS; all quota reservations, finalizations, and deletions flow through hardened `SECURITY DEFINER` RPCs with per-user advisory locks.
- **Admin-Only Account Management (`/admin`)**:
  - Admin authorization is strictly derived from server-managed `auth.users.raw_app_meta_data->>'role' = 'admin'`.
  - Admin accounts operate exclusively in `/admin` (no personal study workspace). Administrators can inspect aggregate account counts, search accounts by email, suspend/reactivate accounts, and delete accounts (automatically deleting all user R2 objects under `users/{userId}/` plus cascading PostgreSQL rows). Administrators **cannot browse, view, or download** users' private study materials or files.
- **Free-Plan-Optimized Client Storage**:
  - **User-scoped IndexedDB** caches catalog snapshots, reviewer documents, topic question banks (`reviewer_webapp_cache_v2`), and compressed image blobs keyed by stable `assetId` with a 7-day TTL (kept longer while offline) and 24 MB bounded LRU cap (`reviewer_webapp_images_v1`), automatically wiped on logout or account switch.
  - **User-namespaced LocalStorage** (`reviewer_app:v2:u:<userId>:*`) stores bookmarks, deduplicated mistakes, SM-2 flashcard progress, Memorize progress & custom items, sound/scroll/quiz preferences, recent items, active session recovery, and bounded quiz history — with validated JSON backup export/import.

---

## Tech Stack

- **Framework**: Next.js 16.5 (App Router, `proxy.ts`, Turbopack) + React 19.3 + Strict TypeScript 5.8
- **Styling & UI**: Tailwind CSS v4 + customized shadcn/ui (Radix UI primitives) + Lucide React + Inter & Instrument Serif (`next/font`)
- **Rich-Text Editor**: Open-source Tiptap v3 with contextual responsive toolbars, Cloze deletion, tables, callouts, checklists, and SVG Image Occlusion
- **Database & Auth**: Supabase PostgreSQL + Supabase Auth (`@supabase/ssr`)
- **Object Storage**: Cloudflare R2 + AWS SDK v3 (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`)
- **Transactional Email**: Brevo Transactional Email API v3 (with Supabase SMTP fallback)
- **Mobile & PWA**: Capacitor 8 (Android), Web App Manifest, Service Worker
- **Validation & Testing**: Zod v4, React Hook Form, Vitest 5 + `fake-indexeddb`

---

## Local Development Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env.local` and fill in your credentials:

```env
# Supabase (public client + server-only secret key)
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...

# Cloudflare R2 (STRICTLY SERVER-ONLY)
R2_ACCOUNT_ID=your_cloudflare_account_id
R2_ACCESS_KEY_ID=your_r2_access_key_id
R2_SECRET_ACCESS_KEY=your_r2_secret_access_key
R2_BUCKET_NAME=folionz-private-media

# Brevo Transactional Email API v3 (STRICTLY SERVER-ONLY)
BREVO_API_KEY=xkeysib-...
BREVO_SENDER_EMAIL=no-reply@yourdomain.com
BREVO_SENDER_NAME=Folionz

# App URL & Optional Quotas
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_CACHE_TTL_MS=900000
NEXT_PUBLIC_USER_IMAGE_QUOTA_BYTES=262144000
USER_IMAGE_QUOTA_BYTES=262144000
GLOBAL_STORAGE_SOFT_LIMIT_BYTES=8589934592

# Optional public legal & privacy contact metadata (/terms, /privacy)
# NEXT_PUBLIC_OPERATOR_NAME=Your Legal Name or Organization
# NEXT_PUBLIC_LEGAL_CONTACT_EMAIL=support@yourdomain.com
# NEXT_PUBLIC_PRIVACY_CONTACT_EMAIL=privacy@yourdomain.com
```

> **Security**: Never prefix `SUPABASE_SECRET_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, or `BREVO_API_KEY` with `NEXT_PUBLIC_`, and never commit `.env.local`. All R2 signing and verification happen strictly on the server.

### 3. Database Migrations

Version-controlled SQL migrations live in [`supabase/migrations/`](./supabase/migrations). Apply them in order via the Supabase SQL Editor or Supabase CLI (`supabase db push`):

1. `20261204000001_user_owned_schema.sql` — Creates `subjects`, `topics`, `reviewers`, and `questions` with composite ownership keys, cascade deletes, and immutable `user_id` triggers.
2. `20261204000002_rls_and_user_helpers.sql` — Creates `private.is_active_verified_user()`, strict per-action RLS policies, and `SECURITY INVOKER` catalog/search RPCs.
3. `20261204000003_rich_content_images_flashcards.sql` — Adds rich-text `content_json`/`question_json`/`explanation_json`, tags, flashcard types, and legacy `study_images`.
4. `20261204000004_cloudflare_r2_assets.sql` — Creates `public.media_assets` (with non-destructive backfill of any legacy `study_images` rows as `supabase_legacy`), atomic quota reservation/finalization RPCs (`reserve_media_asset_upload`, `finalize_media_asset_upload`, `fail_media_asset_upload`, `delete_media_asset_record`), and reference/orphan cleanup helpers.
5. `20261204000005_subject_cover_images.sql` — Adds R2-backed customizable `cover_image_id` and focal positioning (`cover_position_x`, `cover_position_y`) to `public.subjects` with foreign-key integrity and updated asset reference/orphan protection.

### 4. Run the Development Server

```bash
npm run dev
```

Visit `http://localhost:3000` (desktop and mobile web visitors see the public landing page, while signed-in users land directly in their Overview workspace and admins are routed to `/admin`).

---

## Cloudflare R2 Private Object Storage Setup

Folionz uses **Cloudflare R2** exclusively for all uploaded binary images (reviewer images, flashcard/question images, and subject cover images) and is structurally prepared for future document/audio attachments under `users/{user_id}/attachments/{asset_id}.{ext}`.

### 1. Create a Private R2 Bucket

1. Open **Cloudflare Dashboard → R2 Object Storage → Create bucket**.
2. Name the bucket (e.g., `folionz-private-media`), choose **Automatic** location, and select the **Standard** storage class.
3. **Do NOT enable Public Development URL (`r2.dev`)** and **do NOT attach a public custom domain**. The bucket must remain 100% private.

### 2. Create a Bucket-Scoped R2 API Token

1. Go to **R2 Object Storage → Manage R2 API Tokens → Create API token**.
2. Set **Permissions** to **Object Read & Write** (least privilege).
3. Restrict **Specify bucket(s)** to ONLY your Folionz bucket.
4. Copy the **Access Key ID**, **Secret Access Key**, and your **Cloudflare Account ID** into `.env.local` (and Vercel Environment Variables).

### 3. Configure the R2 CORS Policy

Direct browser-to-R2 presigned `PUT` uploads and `GET` image fetches require an explicit CORS policy on the bucket. In **R2 Object Storage → `<your-bucket>` → Settings → CORS Policy**, paste and update `AllowedOrigins` with your exact domains:

```json
[
  {
    "AllowedOrigins": [
      "http://localhost:3000",
      "https://folionz.vercel.app"
    ],
    "AllowedMethods": ["PUT", "GET", "HEAD", "OPTIONS"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

> **Security**: Never use `"*"` in `AllowedOrigins` in production; explicitly allowlist only your application origin(s).

### 4. Storage Quotas & Per-Context Image Limits

All limits are centrally defined in [`lib/images/config.ts`](./lib/images/config.ts) and enforced on both client and server:

The previous 20 MB default in existing environment variables is automatically migrated to 250 MB. Other explicit quota overrides remain configurable.

| Scope | Default Limit | Notes |
| :--- | :--- | :--- |
| **Per-user storage quota** | **250 MB** (`262144000` B) | Configurable via `USER_IMAGE_QUOTA_BYTES` & `NEXT_PUBLIC_USER_IMAGE_QUOTA_BYTES` |
| **Application-wide soft cap** | **8 GB** (`8589934592` B) | Protects Cloudflare R2's 10 GB/month free storage tier (`GLOBAL_STORAGE_SOFT_LIMIT_BYTES`) |
| **Standard compressed image** | **1 MB max** (target 100–250 KB) | Browser Canvas converts to WebP (~80% quality, max 1600px, strips EXIF, never upscales) |
| **High-detail scientific diagram** | **1.5 MB max** | Optional toggle in the upload modal for dense anatomy, histology, or charts (max 2200px) |
| **Reviewer images** | **100 images** per reviewer | Multi-image upload queue supported |
| **Flashcards & Quiz items** | **3 images** per field | Front, Back, Quiz Question, and Answer Explanation each support up to 3 images |

### 5. Secure Presigned Upload & Private Retrieval Flow

1. **Client Optimization**: Validates JPEG/PNG/WebP magic bytes (rejects SVG, GIF, PDF, scripts), strips EXIF metadata via Canvas, converts to WebP, and computes a SHA-256 fingerprint.
2. **Upload Authorization (`POST /api/assets/upload-url`)**: Verifies active email-verified Supabase session, applies per-user rate limiting, checks SHA-256 deduplication (0 R2 ops if an identical image already exists), atomically reserves quota in `public.media_assets` (`status = 'pending'`, 10-minute expiry), and signs a 5-minute `PutObject` URL under immutable key `users/{user_id}/images/{asset_id}.{ext}`.
3. **Direct Browser PUT**: Uploads compressed bytes directly to Cloudflare R2 via `XMLHttpRequest` with live progress and `AbortSignal` cancellation (`POST /api/assets/abort` releases quota immediately on cancel/error).
4. **Zero-Trust Finalization (`POST /api/assets/finalize`)**: Server inspects the uploaded R2 object directly with `HeadObject` + `Range: bytes=0-15` magic-byte verification, enforces actual size & format limits (discarding invalid objects immediately), and marks the metadata row `status = 'ready'`.
5. **Private Retrieval & Caching (`GET /api/assets/[assetId]/url`)**: Verifies session + ownership + `status = 'ready'`, returning a short-lived (5-minute) presigned GET URL (`Cache-Control: private, no-store`). The browser reuses valid signed URLs in memory during the session and caches compressed blobs in user-scoped IndexedDB keyed by stable `assetId` — **never storing signed URLs in Postgres or localStorage**.
6. **Lifecycle & Deletion**: Deleting an image (`DELETE /api/assets/[assetId]` or Settings cleanup) checks all reviewer, flashcard, question, and subject cover references first (`count_my_asset_references`), blocks removal if still in use, deletes the R2 object, and removes the metadata row. Legacy pre-migration images (`supabase_legacy`) remain readable non-destructively.

### 6. Deployment & Free-Tier Cost Optimization Tips

- **Vercel Deployment**: Add `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `SUPABASE_SECRET_KEY`, and `BREVO_API_KEY` as **Server Environment Variables** in Vercel Project Settings (Production & Preview), and allowlist your Vercel domain in the R2 CORS `AllowedOrigins`.
- **Cloudflare R2 Free Tier**: Includes **10 GB/month storage**, **1M Class A ops** (writes/lists), **10M Class B ops** (reads), and **$0 egress**. Because Folionz compresses images to ~100–250 KB WebP, deduplicates by SHA-256, caches blobs in IndexedDB for 7 days, and caps total storage at 8 GB, typical workloads stay well within the free tier.
- **Periodic Cleanup**: Users can reclaim space from unreferenced or abandoned uploads anytime under **Settings → Private Cloudflare R2 storage → Clean up unused images**.

### 7. R2 Troubleshooting

| Symptom | Likely Cause & Fix |
| :--- | :--- |
| **`Could not reach Cloudflare R2 storage`** on upload | Bucket CORS policy is missing your exact origin (`http://localhost:3000` or Vercel URL) or missing `PUT` / `Content-Type` in `AllowedMethods` / `AllowedHeaders`. |
| **`503 Cloudflare R2 storage is not configured`** | One or more of `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, or `R2_BUCKET_NAME` is empty in `.env.local` or Vercel, or the dev server wasn't restarted after editing `.env.local`. |
| **`403` during direct R2 PUT** | Check that the R2 API Token has **Object Read & Write** permissions on the exact bucket named in `R2_BUCKET_NAME`, and verify system clock accuracy. |
| **`413 Storage quota exceeded`** | Account reached its 250 MB limit. Delete unused images in **My Library** or click **Clean up unused images** in **Settings**. |
| **`400 Uploaded file failed verification`** | File magic bytes did not match JPEG/PNG/WebP or compressed file exceeded 1 MB (1.5 MB with High-Detail Diagram mode). |

---

## Brevo Transactional Email Integration (Register & Forgot Password)

Folionz natively sends **Account Registration verification**, **Resend Verification**, and **Forgot Password** emails directly via the **Brevo Transactional Email API v3** (`POST https://api.brevo.com/v3/smtp/email`) from server-only actions (`features/auth/actions.ts`), using Supabase Auth Admin `generateLink()` so password hashing and single-use OTP tokens remain managed securely by Supabase Auth.

### 1. Configure Brevo API v3 (Recommended — Direct App Delivery)

1. Sign in to [Brevo](https://app.brevo.com/) and verify your sender email address (or authenticate your sending domain with **SPF**, **DKIM**, and **DMARC** records).
2. Navigate to **SMTP & API → API Keys** in Brevo and create an **API Key (v3)** (`xkeysib-...`).
3. Brevo rewrites every linked address in an email to its own tracking domain, which some networks cannot open, and its standard plans cannot turn this off. The emails therefore show the address as plain text and include a one-time code that can be entered at `/verify-email`. Keep `<a href>` links out of `lib/email/templates.ts`.
4. Set `SUPABASE_SECRET_KEY`, `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`, and `NEXT_PUBLIC_SITE_URL` on the server.

### 2. Optional Fallback: Brevo Custom SMTP in Supabase Dashboard

If `BREVO_API_KEY` is omitted, Folionz automatically falls back to standard Supabase Auth email methods (`signUp`, `resend`, `resetPasswordForEmail`). Configure **Supabase Dashboard → Authentication → Emails → SMTP Settings** with `smtp-relay.brevo.com` on port `587` (STARTTLS) if using Supabase's relay.

---

## Supabase Dashboard Manual Setup Checklist

1. **URL Configuration** (**Authentication → URL Configuration**):
   - **Site URL**: Your deployed origin (e.g., `https://folionz.vercel.app`) or `http://localhost:3000`.
   - **Redirect URLs**: Allowlist `http://localhost:3000/auth/confirm` and `https://folionz.vercel.app/auth/confirm`.
2. **Email Templates** (**Authentication → Emails → Templates**):
   - Paste [`supabase/templates/confirm-signup.html`](./supabase/templates/confirm-signup.html) and [`supabase/templates/reset-password.html`](./supabase/templates/reset-password.html).
3. **Email Verification & Security** (**Authentication → Sign In / Providers → Email**):
   - Keep **Enable Email provider** and **Confirm email** ON.
4. **Promote an Administrator Account** (SQL Editor — server-managed `raw_app_meta_data` only):

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb
where email = 'admin@yourdomain.com';
```

---

## iOS App (Capacitor 8 + Swift) Workflow

The iPhone and iPad app lives in [`ios/`](./ios) (`app.folionz.ios`, iOS 15+). It loads the same production site as the Android app; the launch splash, status bar, theme sync and navigation handling are Swift/SwiftUI.

- **Without a Mac**: `.github/workflows/ios-release.yml` builds an unsigned `Folionz-iOS.ipa`, launches the app in the iOS Simulator, and publishes the IPA to the `ios-latest` GitHub Release on `main`.
- **With a Mac**: run `npm ci`, `npx cap sync ios`, then open `ios/App/App.xcodeproj` in Xcode 26 or later.

Installing the IPA and its limits are covered in [`docs/MOBILE_RELEASE_AND_PLAY_GUIDE.md`](./docs/MOBILE_RELEASE_AND_PLAY_GUIDE.md).

## Android App (Capacitor 8) Workflow

Folionz's Android client lives in [`android/`](./android) and points at the HTTPS production deployment (`capacitor.config.ts`, `appId: app.folionz.android`) with an offline fallback shell in `mobile-shell/`.

```bash
npm run assets:mobile      # Regenerate PWA & Android launcher/splash icons from official logo
npm run cap:sync           # Sync Capacitor plugins & config into android/
npm run android:sync-apk   # Copy signed release APK & checksum metadata for /api/download/android
```

---

## Scripts & Verification

```bash
npm run dev          # Start Next.js Turbopack development server
npm run typecheck    # Strict TypeScript check (tsc --noEmit)
npm run lint         # ESLint (Next.js 16 + React 19 rules)
npm test             # Vitest test suite (unit, Memorize, SRS, smart-scroll, isolation, & R2 security)
npm run test:watch   # Vitest interactive watch mode
npm run build        # Production Next.js Turbopack build
```
