export type LegalDocId = "terms" | "privacy";

export const LEGAL_VERSIONS = {
  terms: "1.1",
  privacy: "1.1",
} as const;

export const LEGAL_DATES = {
  effectiveDate: "December 4, 2026",
  lastUpdated: "December 4, 2026",
} as const;

/**
 * Operator & privacy contact metadata.
 * Values may be provided via public environment variables so deployments never
 * publish fabricated legal contact details.
 */
export const LEGAL_ENTITY = {
  appName: "folionz",
  operatorName:
    process.env.NEXT_PUBLIC_OPERATOR_NAME?.trim() || "folionz Application Operator",
  contactEmail: process.env.NEXT_PUBLIC_LEGAL_CONTACT_EMAIL?.trim() || null,
  privacyEmail:
    process.env.NEXT_PUBLIC_PRIVACY_CONTACT_EMAIL?.trim() ||
    process.env.NEXT_PUBLIC_LEGAL_CONTACT_EMAIL?.trim() ||
    null,
  jurisdiction: "Republic of the Philippines",
} as const;

export interface LegalConsentRecord {
  termsVersion: string;
  privacyVersion: string;
  acceptedAt: string;
}

/**
 * Safely extracts recorded policy acceptance metadata stored on the user's
 * Supabase Auth account (`user_metadata.legal_consent`).
 */
export function parseLegalConsent(
  userMetadata: Record<string, unknown> | null | undefined
): LegalConsentRecord | null {
  if (!userMetadata || typeof userMetadata !== "object") return null;
  const raw = userMetadata.legal_consent;
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;

  const termsVersion =
    typeof record.terms_version === "string"
      ? record.terms_version
      : typeof record.termsVersion === "string"
        ? record.termsVersion
        : null;
  const privacyVersion =
    typeof record.privacy_version === "string"
      ? record.privacy_version
      : typeof record.privacyVersion === "string"
        ? record.privacyVersion
        : null;
  const acceptedAt =
    typeof record.accepted_at === "string"
      ? record.accepted_at
      : typeof record.acceptedAt === "string"
        ? record.acceptedAt
        : null;

  if (!termsVersion || !privacyVersion || !acceptedAt) return null;
  return { termsVersion, privacyVersion, acceptedAt };
}

export type LegalContentBlock =
  | { type: "paragraph"; text: string }
  | { type: "subheading"; text: string }
  | { type: "list"; items: Array<{ lead?: string; text: string }> }
  | {
      type: "callout";
      tone?: "neutral" | "notice";
      title?: string;
      text: string;
    }
  | {
      type: "table";
      headers: [string, string, string?];
      rows: Array<[string, string, string?]>;
    };

export interface LegalSection {
  id: string;
  number: string;
  shortTitle: string;
  title: string;
  blocks: LegalContentBlock[];
}

export interface LegalDocument {
  id: LegalDocId;
  title: string;
  shortTitle: string;
  version: string;
  effectiveDate: string;
  lastUpdated: string;
  summary: string;
  sections: LegalSection[];
}

const CONTACT_CHANNEL_NOTE = LEGAL_ENTITY.contactEmail
  ? `You may reach the ${LEGAL_ENTITY.operatorName} regarding these Terms at ${LEGAL_ENTITY.contactEmail}.`
  : `A dedicated public legal contact email has not yet been published in this deployment. Until a direct support address is configured by the ${LEGAL_ENTITY.operatorName}, please contact the application administrator through the official distribution or institutional channel where you received access to ${LEGAL_ENTITY.appName}.`;

const PRIVACY_CONTACT_NOTE = LEGAL_ENTITY.privacyEmail
  ? `For privacy inquiries, data access, correction, or account deletion requests, contact the designated privacy contact / Data Protection Officer at ${LEGAL_ENTITY.privacyEmail}.`
  : `A dedicated Data Protection Officer (DPO) or privacy contact email has not yet been published in this deployment. Until configured by the ${LEGAL_ENTITY.operatorName}, please direct privacy, access, or account deletion requests to the application administrator through the official channel where you obtained access to ${LEGAL_ENTITY.appName}.`;

export const TERMS_DOCUMENT: LegalDocument = {
  id: "terms",
  title: "Terms and Conditions",
  shortTitle: "Terms & Conditions",
  version: LEGAL_VERSIONS.terms,
  effectiveDate: LEGAL_DATES.effectiveDate,
  lastUpdated: LEGAL_DATES.lastUpdated,
  summary:
    "Rules governing access to and use of the folionz personal study workspace, your ownership of uploaded study materials, acceptable use, and service limitations.",
  sections: [
    {
      id: "terms-acceptance",
      number: "01",
      shortTitle: "Acceptance",
      title: "Acceptance of Terms",
      blocks: [
        {
          type: "paragraph",
          text: `These Terms and Conditions ("Terms") govern your access to and use of ${LEGAL_ENTITY.appName} (Folionz), a personal study workspace available via web browsers, the Folionz Android application, and the installable iPhone/iPad Progressive Web App (PWA) for organizing subjects, topics, rich-text reviewers, practice quizzes, and flashcards, operated by ${LEGAL_ENTITY.operatorName} ("we", "us", or "our").`,
        },
        {
          type: "paragraph",
          text: `By creating an account or accessing ${LEGAL_ENTITY.appName}, you confirm that you have read, understood, and agree to be bound by these Terms and acknowledge our Privacy Policy. If you do not agree to these Terms, you must not create an account or use the application.`,
        },
        {
          type: "paragraph",
          text: "If you are using folionz on behalf of a school, organization, or study group, you represent that you have authority to accept these Terms. If you are under the age of majority in your jurisdiction, you must review these Terms with a parent or legal guardian before creating an account.",
        },
      ],
    },
    {
      id: "terms-accounts",
      number: "02",
      shortTitle: "Your account",
      title: "Account Registration & Responsibilities",
      blocks: [
        {
          type: "paragraph",
          text: "folionz is a private, authenticated workspace. Creating an account requires a valid email address, a password meeting our minimum strength requirements (at least 8 characters including uppercase, lowercase, and a number), and email address verification before access to the workspace is enabled.",
        },
        {
          type: "list",
          items: [
            {
              lead: "Accurate registration details:",
              text: "You agree to provide a real email address that you control so we can deliver mandatory account verification and password recovery links.",
            },
            {
              lead: "Credential security:",
              text: "You are solely responsible for keeping your password confidential and for all activity conducted under your authenticated session.",
            },
            {
              lead: "Shared devices:",
              text: "Because folionz caches recently opened study materials and stores local progress in your browser, you should sign out and clear cached data when using a shared or public device.",
            },
            {
              lead: "No unauthorized access:",
              text: "You must not share your credentials, impersonate another person, or attempt to access any other user's workspace or private files.",
            },
          ],
        },
      ],
    },
    {
      id: "terms-purpose",
      number: "03",
      shortTitle: "Educational use",
      title: "Educational Purpose of the Application",
      blocks: [
        {
          type: "paragraph",
          text: "folionz is designed strictly as a personal study and self-assessment tool. It enables you to structure subjects and topics, author rich-text reviewer notes, build question banks (including Multiple Choice, Identification, True/False, Modified True/False, Enumeration, and Matching formats), study with Flashcards (Basic, Cloze Deletion, and Image Occlusion), and track bookmarks, mistakes, quiz history, and spaced-repetition progress.",
        },
        {
          type: "paragraph",
          text: "folionz is not an accredited educational institution, examination authority, tutoring service, or professional certification body. Using folionz does not guarantee examination performance, academic grades, licensure outcomes, or professional qualification.",
        },
      ],
    },
    {
      id: "terms-acceptable-use",
      number: "04",
      shortTitle: "Acceptable use",
      title: "Acceptable Use & Prohibited Activities",
      blocks: [
        {
          type: "paragraph",
          text: "You agree to use folionz lawfully, responsibly, and solely for legitimate personal study and knowledge organization. You must not:",
        },
        {
          type: "list",
          items: [
            {
              lead: "Illegal or harmful content:",
              text: "Upload, store, or transmit unlawful, defamatory, abusive, obscene, harassing, or malicious content.",
            },
            {
              lead: "Infringement & exam misconduct:",
              text: "Upload copyrighted textbooks, leaked active examination papers, proprietary test banks, or third-party materials without proper authorization or legal right.",
            },
            {
              lead: "Security & quota abuse:",
              text: "Attempt to bypass Row Level Security, upload disguised non-image files (such as executables or scripts), exceed or circumvent private storage quotas or rate limits, or probe/disrupt our servers, APIs, or storage endpoints.",
            },
            {
              lead: "Automated scraping or misuse:",
              text: "Use bots, automated bulk sign-ups, credential stuffing, or denial-of-service techniques against authentication, email delivery, or storage services.",
            },
          ],
        },
      ],
    },
    {
      id: "terms-user-content",
      number: "05",
      shortTitle: "User content",
      title: "User-Generated Content & Ownership",
      blocks: [
        {
          type: "paragraph",
          text: "You retain full ownership of all subjects, topics, reviewer notes, questions, answers, explanations, flashcards, tags, and images that you create or upload to folionz (\"User Content\"). We do not claim ownership over your study materials, and we do not sell your notes or share them with other users.",
        },
        {
          type: "paragraph",
          text: "To operate the service, you grant us a limited, non-exclusive, revocable license to host, store, optimize, compress, transmit, cache, and display your User Content solely as necessary to provide folionz's features to you (for example, saving your notes in our database, optimizing uploaded images for web display, and generating short-lived signed URLs for your authenticated sessions). This license ends when you delete the content or when your account is permanently deleted.",
        },
        {
          type: "paragraph",
          text: "You are solely responsible for your User Content and for maintaining independent backups of critical study materials, including using Settings to export local study progress backups when needed.",
        },
      ],
    },
    {
      id: "terms-ip",
      number: "06",
      shortTitle: "Intellectual property",
      title: "Application Intellectual Property",
      blocks: [
        {
          type: "paragraph",
          text: `Separate from your User Content, all rights, title, and interest in and to ${LEGAL_ENTITY.appName}—including its source code, user interface architecture, visual design system, custom iconography, branding, typography styling, interactive quiz and spaced-repetition logic, and documentation—belong to ${LEGAL_ENTITY.operatorName} or its licensors.`,
        },
        {
          type: "paragraph",
          text: "Subject to your compliance with these Terms, we grant you a personal, non-exclusive, non-transferable, revocable right to access and use folionz through a supported web browser. You may not copy, reverse-engineer, redistribute, resell, or create derivative commercial products from folionz's proprietary software or visual assets except where expressly permitted by applicable law or open-source licenses of included third-party libraries.",
        },
      ],
    },
    {
      id: "terms-images",
      number: "07",
      shortTitle: "Uploaded images",
      title: "Uploaded Images & Study Attachments",
      blocks: [
        {
          type: "paragraph",
          text: "folionz allows you to upload JPG, PNG, and WebP images for reviewer notes, questions, explanations, flashcards, image-occlusion diagrams, and customizable subject cover backgrounds.",
        },
        {
          type: "list",
          items: [
            {
              lead: "Client-side optimization & file verification:",
              text: "Uploaded images (up to 10 MB original file size) are automatically resized and compressed in your browser before upload to meet per-image stored limits (up to 1 MB standard or 2 MB in high-detail diagram mode). Binary file signatures are verified to block unsupported or disguised file types.",
            },
            {
              lead: "Storage quotas & limits:",
              text: "Each account is subject to a private storage quota (default 250 MB per user, alongside per-item image count limits such as up to 100 images per reviewer and 3 per question/flashcard field) and overall platform capacity ceilings.",
            },
            {
              lead: "Reference integrity:",
              text: "Images currently referenced in a reviewer, question, flashcard, or subject cover cannot be deleted until removed from those items. Unused images can be removed manually or cleaned up via Settings.",
            },
            {
              lead: "Rights to upload:",
              text: "You confirm that you own or have permission to upload every image you add to folionz and that your images do not violate third-party copyrights, privacy rights, or applicable law.",
            },
          ],
        },
      ],
    },
    {
      id: "terms-accuracy",
      number: "08",
      shortTitle: "Content accuracy",
      title: "Accuracy of Educational Content",
      blocks: [
        {
          type: "paragraph",
          text: "All study notes, quiz questions, accepted answers, explanations, and flashcards in folionz are authored or imported directly by you (including via manual entry or JSON/CSV bulk import). folionz does not verify, fact-check, peer-review, or endorse the academic, medical, legal, scientific, or technical accuracy of your materials.",
        },
        {
          type: "paragraph",
          text: "Automated quiz grading (including identification, enumeration, matching, and modified true/false checks) and spaced-repetition scheduling are convenience study aids based solely on the answer keys and ratings you supply. You should independently verify critical information against authoritative textbooks, instructors, or official exam syllabi.",
        },
      ],
    },
    {
      id: "terms-availability",
      number: "09",
      shortTitle: "Availability",
      title: "Service Availability, Storage & Limitations",
      blocks: [
        {
          type: "paragraph",
          text: "folionz is provided on an \"as is\" and \"as available\" basis. While we aim to maintain reliable operation across desktop and mobile web browsers, we do not guarantee uninterrupted, error-free, or permanently available service.",
        },
        {
          type: "list",
          items: [
            {
              lead: "Browser-local data:",
              text: "Certain features—including bookmarks, mistakes tracking, quiz history, unfinished quiz sessions, flashcard SRS schedules, unsaved reviewer drafts, sound preferences, and theme settings—are stored locally in your browser's localStorage and are not synced across devices. Clearing browser storage, switching browsers/devices, or using private browsing mode may erase local-only progress unless you export a JSON backup from Settings.",
            },
            {
              lead: "Offline cache limitations:",
              text: "Previously opened catalog metadata, reviewers, question banks, and images may be temporarily cached in IndexedDB for faster loading and limited read-only viewing when offline, but creating, editing, syncing, or deleting cloud records requires an active internet connection.",
            },
            {
              lead: "Maintenance & third-party dependencies:",
              text: "Availability may be affected by maintenance, software updates, or outages at third-party infrastructure providers (Supabase, Cloudflare R2, Brevo, or the hosting platform).",
            },
          ],
        },
      ],
    },
    {
      id: "terms-termination",
      number: "10",
      shortTitle: "Suspension",
      title: "Account Suspension & Termination",
      blocks: [
        {
          type: "paragraph",
          text: "Authorized administrators may suspend or permanently delete accounts that violate these Terms, abuse authentication or storage limits, threaten platform security, or are subject to a valid legal or deletion request.",
        },
        {
          type: "list",
          items: [
            {
              lead: "Immediate suspension effect:",
              text: "When an account is suspended, active sessions are revoked and access to the workspace and API endpoints is blocked immediately until reactivated by an administrator.",
            },
            {
              lead: "Permanent account deletion:",
              text: "When you permanently delete your own account from Settings (or when an account is permanently deleted by an administrator), the authentication account is removed, all database records owned by that account (subjects, topics, reviewers, questions, flashcards, and media metadata) cascade-delete, and all associated private image objects stored in Cloudflare R2 (and any legacy Supabase Storage objects) are deleted. Permanent deletion cannot be undone.",
            },
            {
              lead: "Voluntary stop or self-service deletion:",
              text: "You may stop using folionz at any time, delete individual study items yourself, clear local browser data in Settings, or permanently delete your entire account directly from Settings → Delete account (or via `/delete-account` from any web browser).",
            },
          ],
        },
      ],
    },
    {
      id: "terms-liability",
      number: "11",
      shortTitle: "Liability",
      title: "Disclaimers & Limitation of Liability",
      blocks: [
        {
          type: "paragraph",
          text: "To the fullest extent permitted by applicable law, folionz disclaims all express or implied warranties, including warranties of merchantability, fitness for a particular purpose, non-infringement, and uninterrupted availability.",
        },
        {
          type: "paragraph",
          text: `To the maximum extent permitted by applicable law, ${LEGAL_ENTITY.operatorName} and its contributors shall not be liable for any indirect, incidental, special, consequential, or punitive damages, or for any loss of data, study materials, examination scores, academic standing, or browser-stored progress arising out of or related to your use of or inability to use folionz.`,
        },
        {
          type: "paragraph",
          text: "Nothing in these Terms limits or excludes any liability that cannot lawfully be excluded or limited under applicable consumer protection or data privacy laws.",
        },
      ],
    },
    {
      id: "terms-changes",
      number: "12",
      shortTitle: "Changes",
      title: "Changes to Features & Terms",
      blocks: [
        {
          type: "paragraph",
          text: "We may modify, improve, restrict, or discontinue features of folionz—including storage quotas, supported study formats, or caching behavior—and may revise these Terms as the application evolves.",
        },
        {
          type: "paragraph",
          text: "Whenever these Terms are updated, we will revise the version number and \"Last updated\" date at the top of this document. Material changes will be reflected in the Legal Center accessible from the sign-in screen, registration screen, Settings, and public policy URLs. Continued use of folionz after updated Terms take effect constitutes your acceptance of the revised Terms.",
        },
      ],
    },
    {
      id: "terms-governing-law",
      number: "13",
      shortTitle: "Governing law",
      title: "Governing Law & Contact Information",
      blocks: [
        {
          type: "paragraph",
          text: `Unless otherwise required by mandatory consumer or privacy laws in your place of residence, these Terms are governed by and construed in accordance with the laws of the ${LEGAL_ENTITY.jurisdiction}, without regard to conflict-of-law principles.`,
        },
        {
          type: "callout",
          tone: "notice",
          title: "Contact & Operator Details",
          text: CONTACT_CHANNEL_NOTE,
        },
      ],
    },
  ],
};

export const PRIVACY_DOCUMENT: LegalDocument = {
  id: "privacy",
  title: "Privacy Policy",
  shortTitle: "Privacy Policy",
  version: LEGAL_VERSIONS.privacy,
  effectiveDate: LEGAL_DATES.effectiveDate,
  lastUpdated: LEGAL_DATES.lastUpdated,
  summary:
    "Transparent explanation of the data folionz collects, what stays in your browser versus the cloud, which third-party infrastructure providers process it, and your privacy rights.",
  sections: [
    {
      id: "privacy-overview",
      number: "01",
      shortTitle: "Overview",
      title: "Privacy Overview & Scope",
      blocks: [
        {
          type: "paragraph",
          text: `This Privacy Policy explains how ${LEGAL_ENTITY.appName} (Folionz), operated by ${LEGAL_ENTITY.operatorName}, collects, stores, processes, and protects information when you create an account or use our application across desktop browsers, mobile browsers, the Folionz Android application, and the installable iPhone/iPad Progressive Web App (PWA).`,
        },
        {
          type: "paragraph",
          text: "folionz is built as a private personal study workspace. We do not sell your personal information, we do not run third-party advertising networks, we do not embed third-party behavioral analytics trackers, and we do not send your study notes or uploaded images to external AI services.",
        },
      ],
    },
    {
      id: "privacy-collected",
      number: "02",
      shortTitle: "Data collected",
      title: "Information We Collect",
      blocks: [
        {
          type: "paragraph",
          text: "We collect only the information directly needed to authenticate your account, store your study workspace, and deliver core application features:",
        },
        {
          type: "list",
          items: [
            {
              lead: "Account & authentication data:",
              text: "Your email address, hashed password credentials (processed securely by Supabase Auth; we never store plaintext passwords), unique account ID, email verification status, account role/suspension status, authentication timestamps, and your recorded Terms & Privacy consent version and acceptance timestamp.",
            },
            {
              lead: "User-generated study materials (cloud):",
              text: "Subjects (names, descriptions, cover image selection and focal coordinates), topics (names and descriptions), rich-text reviewer notes (titles, formatted JSON and plain text, tags), quiz questions and flashcards (prompts, choices, answers, explanations, occlusion masks, tags), and record timestamps.",
            },
            {
              lead: "Uploaded images & file metadata (cloud):",
              text: "Compressed JPG, PNG, or WebP images you upload for notes, questions, flashcards, or subject covers, along with original filename, MIME type, byte size, pixel dimensions, optional alt text, and a SHA-256 content hash used for per-user deduplication.",
            },
            {
              lead: "Local learning activity & preferences (device-only):",
              text: "Bookmarks, missed questions (Mistakes), quiz history, unfinished quiz state, flashcard spaced-repetition (SRS) ratings and intervals, recently opened reviewers, unsaved reviewer drafts, theme mode, sidebar layout, and sound settings—stored locally in your browser rather than on our servers.",
            },
          ],
        },
      ],
    },
    {
      id: "privacy-purpose",
      number: "03",
      shortTitle: "How we use data",
      title: "How & Why We Process Your Information",
      blocks: [
        {
          type: "paragraph",
          text: "We process your personal data strictly for the following legitimate service purposes:",
        },
        {
          type: "list",
          items: [
            {
              lead: "Account authentication & security:",
              text: "Creating and verifying your account, maintaining active login sessions, sending transactional verification and password-reset emails, enforcing rate limits, and preventing unauthorized access.",
            },
            {
              lead: "Providing your study workspace:",
              text: "Saving, synchronizing, searching, and displaying your subjects, topics, reviewers, quiz banks, flashcards, and uploaded images solely within your authenticated account.",
            },
            {
              lead: "Storage optimization & quota integrity:",
              text: "Validating image formats, deduplicating identical uploads within your account via SHA-256 hashes, enforcing private storage quotas, and generating short-lived signed download URLs.",
            },
            {
              lead: "Account administration & legal compliance:",
              text: "Handling account suspension, reactivation, or permanent deletion requests, maintaining consent records, and complying with applicable legal obligations.",
            },
          ],
        },
      ],
    },
    {
      id: "privacy-storage-map",
      number: "04",
      shortTitle: "Cloud vs. local",
      title: "Where Your Data Is Stored",
      blocks: [
        {
          type: "paragraph",
          text: "folionz deliberately separates cloud-synced study content from device-local learning progress and temporary offline caches:",
        },
        {
          type: "table",
          headers: ["Data Category", "Storage Location", "Notes"],
          rows: [
            [
              "Account email, auth session metadata & consent record",
              "Supabase Auth (Cloud)",
              "Passwords hashed by Supabase; never stored in plaintext",
            ],
            [
              "Subjects, topics, reviewers, questions, flashcards & media metadata",
              "Supabase PostgreSQL (Cloud)",
              "Isolated per account via Row Level Security (RLS)",
            ],
            [
              "Uploaded study images & subject covers",
              "Cloudflare R2 Private Bucket (Cloud)",
              "User-scoped keys (`users/{userId}/`); accessed via short-lived signed URLs (60–900s)",
            ],
            [
              "Bookmarks, mistakes, SRS progress, quiz history, drafts, theme & sound settings",
              "Browser localStorage (Device Only)",
              "Scoped by account ID on your device; exportable as JSON in Settings",
            ],
            [
              "Catalog snapshot, opened reviewers, topic banks & image blobs",
              "Browser IndexedDB (Temporary Cache)",
              "Improves load speed & limited offline viewing; automatically cleared on Sign Out",
            ],
          ],
        },
      ],
    },
    {
      id: "privacy-cookies",
      number: "05",
      shortTitle: "Cookies & cache",
      title: "Cookies, Local Storage & Cached Data",
      blocks: [
        {
          type: "list",
          items: [
            {
              lead: "Strictly necessary session cookies:",
              text: "folionz uses essential HTTP cookies managed by Supabase SSR solely to keep you signed in securely and verify your session on protected routes. We do not set advertising, cross-site tracking, or third-party analytics cookies.",
            },
            {
              lead: "Local browser storage (`localStorage`):",
              text: "Stores your user-scoped study progress (bookmarks, mistakes, flashcard SRS progress, quiz history up to 30 sessions, active unfinished quiz, up to 12 recent reviewers, quiz/sound preferences), device UI preferences (light/dark theme and sidebar state), temporary reviewer editor drafts for crash recovery, and email resend cooldown timers.",
            },
            {
              lead: "IndexedDB offline cache:",
              text: "Temporarily caches your workspace catalog (default 15-minute refresh TTL), up to 200 reviewers, up to 300 topic question banks, and up to 200 image blobs (24 MB cap, 7-day TTL while online) locally in your browser or installed app. Signing out automatically clears the IndexedDB content and image caches, and you can also clear cached data or reset local study progress anytime from Settings.",
            },
            {
              lead: "Static-asset Service Worker cache (PWA):",
              text: "When used in supported browsers or installed as a Progressive Web App on iPhone or iPad, folionz registers a restricted Service Worker that caches only static UI bundles, brand icons, and the branded offline fallback page. It never caches private `/api/*` endpoints, `/auth/*` routes, authenticated HTML pages, signed image URLs, or personal study content, and its caches are cleared automatically on Sign Out.",
            },
          ],
        },
      ],
    },
    {
      id: "privacy-third-parties",
      number: "06",
      shortTitle: "Third parties",
      title: "Third-Party Service Providers",
      blocks: [
        {
          type: "paragraph",
          text: "folionz relies on a small set of specialized infrastructure providers to run authentication, database hosting, private image storage, transactional email, and web hosting. Each provider processes only the data required for its role:",
        },
        {
          type: "table",
          headers: ["Provider", "Role in folionz", "Data Processed"],
          rows: [
            [
              "Supabase",
              "Authentication, PostgreSQL database & legacy image fallback",
              "Account email, auth credentials/tokens, study records, media metadata",
            ],
            [
              "Cloudflare R2",
              "Private object storage for uploaded images",
              "Compressed image files stored under private user-scoped object keys",
            ],
            [
              "Brevo (API v3)",
              "Transactional email delivery",
              "Recipient email address & one-time verification or password-reset links only",
            ],
            [
              "Hosting Platform (e.g., Vercel)",
              "Web application hosting & server runtime",
              "Standard HTTP request routing, server execution, and operational infrastructure logs",
            ],
          ],
        },
        {
          type: "paragraph",
          text: "Typography assets (DM Sans) are bundled and self-hosted by Next.js at build time so loading pages does not trigger live third-party font tracking requests.",
        },
      ],
    },
    {
      id: "privacy-sharing",
      number: "07",
      shortTitle: "Data sharing",
      title: "Data Sharing & Disclosure",
      blocks: [
        {
          type: "paragraph",
          text: "We do not sell, rent, or trade your personal information or study materials. Your information is disclosed only in these limited circumstances:",
        },
        {
          type: "list",
          items: [
            {
              lead: "Infrastructure sub-processors:",
              text: "With the third-party infrastructure providers listed above strictly to host, authenticate, store, and deliver transactional emails for the application.",
            },
            {
              lead: "Strict administrator privacy boundary:",
              text: "Authorized folionz administrators can view account lifecycle details (email address, verification status, suspension status, creation/sign-in timestamps) to manage accounts, but the Admin Console does not provide access to view or browse your private subjects, reviewers, questions, or flashcards.",
            },
            {
              lead: "Legal requirements & safety:",
              text: "If required by valid law, court order, subpoena, or lawful government request, or when strictly necessary to protect the security and integrity of the platform and its users.",
            },
          ],
        },
      ],
    },
    {
      id: "privacy-retention",
      number: "08",
      shortTitle: "Retention",
      title: "Data Retention & Account Deletion",
      blocks: [
        {
          type: "paragraph",
          text: "We retain your account information and cloud-stored study materials for as long as your account remains active so your workspace stays available whenever you sign in.",
        },
        {
          type: "list",
          items: [
            {
              lead: "Item-level deletion by you:",
              text: "You can permanently delete individual subjects, topics, reviewers, questions, flashcards, and unreferenced uploaded images at any time directly inside folionz. Deleting a subject cascades to its topics, reviewers, and questions.",
            },
            {
              lead: "Local device data control:",
              text: "You can export local progress as JSON, clear IndexedDB cached content and images, clear quiz history, or reset local study progress directly from Settings at any time.",
            },
            {
              lead: "Full self-service account deletion:",
              text: "You can permanently delete your entire account at any time inside Settings → Account → Delete account (on web, Android app, or installed iPhone/iPad PWA) or through our public web deletion page at `/delete-account` after confirming your current password and typing DELETE. Deletion immediately removes your authentication record, cascade-deletes all owned database rows, purges your private files in Cloudflare R2 (and any legacy Supabase Storage files), and wipes local study progress and caches on that device. If you cannot access your password, you may reset it via `/forgot-password` or contact our privacy channel below.",
            },
          ],
        },
        {
          type: "callout",
          tone: "neutral",
          title: "Infrastructure Backups",
          text: "Automated provider-level database snapshots or short-lived operational logs maintained by our infrastructure providers (such as Supabase or the hosting platform) may persist temporarily according to those providers' standard backup rotation schedules before being automatically overwritten.",
        },
      ],
    },
    {
      id: "privacy-security",
      number: "09",
      shortTitle: "Security",
      title: "Security Measures & Limitations",
      blocks: [
        {
          type: "paragraph",
          text: "We implement practical technical and organizational safeguards appropriate to the architecture of folionz:",
        },
        {
          type: "list",
          items: [
            {
              lead: "Database isolation:",
              text: "PostgreSQL Row Level Security (RLS), composite user-scoped foreign keys, and immutability triggers ensure that authenticated queries can only access records belonging to the signed-in, verified, non-suspended account.",
            },
            {
              lead: "Private media controls:",
              text: "Uploaded images are verified by binary magic-byte inspection, stored in a private Cloudflare R2 bucket under user-scoped keys, and served only through authenticated endpoints issuing short-lived presigned URLs.",
            },
            {
              lead: "Application & transport protections:",
              text: "Production traffic is transmitted over HTTPS/TLS, sessions are confirmed server-side on protected requests, rich-text payloads are sanitized, redirect paths are strictly allowlisted, and defensive HTTP headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`) are enforced.",
            },
          ],
        },
        {
          type: "paragraph",
          text: "Important limitation: folionz does not implement client-side zero-knowledge end-to-end encryption for cloud-stored study content, and no online service or electronic storage method can guarantee 100% absolute security. Avoid storing highly sensitive personal identifiers (such as government IDs, financial credentials, or medical records) inside study notes.",
        },
      ],
    },
    {
      id: "privacy-rights-ph",
      number: "10",
      shortTitle: "Your rights",
      title: "Your Privacy Rights (Including Philippine RA 10173)",
      blocks: [
        {
          type: "paragraph",
          text: "Depending on your jurisdiction—and specifically under the Philippine Data Privacy Act of 2012 (Republic Act No. 10173) and its Implementing Rules and Regulations where applicable—you have meaningful rights regarding your personal information:",
        },
        {
          type: "list",
          items: [
            {
              lead: "Right to be informed:",
              text: "To know whether your personal data is being collected, processed, stored, or shared, and for what purposes.",
            },
            {
              lead: "Right to access & data portability:",
              text: "To inspect your account and study materials inside the app, export your local study progress as JSON from Settings, or request a copy of your personal account records.",
            },
            {
              lead: "Right to rectification:",
              text: "To edit and correct your study materials directly in folionz or request correction of inaccurate account data.",
            },
            {
              lead: "Right to erasure, blocking, or objection:",
              text: "To delete your study items and local device data directly, object to processing where permitted by law, or request permanent account deletion and removal of your cloud-stored records and files.",
            },
            {
              lead: "Right to file a complaint & seek redress:",
              text: "For data subjects protected under Republic Act No. 10173, you also have the right to seek indemnification for damages where applicable and to lodge a complaint with the National Privacy Commission (NPC) of the Philippines if you believe your privacy rights have been violated.",
            },
          ],
        },
      ],
    },
    {
      id: "privacy-children",
      number: "11",
      shortTitle: "Children",
      title: "Children's Privacy",
      blocks: [
        {
          type: "paragraph",
          text: "folionz is intended for independent students, learners, and reviewees. We do not knowingly collect personal information from children below the minimum digital consent age required by applicable law without appropriate parental or guardian consent.",
        },
        {
          type: "paragraph",
          text: "If you are a parent or guardian and believe a minor has registered an account without required consent, please contact us through the privacy contact channel below so we can review and permanently delete the account and its associated data.",
        },
      ],
    },
    {
      id: "privacy-changes",
      number: "12",
      shortTitle: "Policy updates",
      title: "Changes to This Privacy Policy",
      blocks: [
        {
          type: "paragraph",
          text: "We may update this Privacy Policy from time to time to reflect changes in folionz's features, storage practices, third-party infrastructure, or legal requirements. When we make updates, we will revise the version number and \"Last updated\" date shown at the top of this policy.",
        },
        {
          type: "paragraph",
          text: "You can review the latest version of this Privacy Policy at any time via `/privacy`, from the sign-in and registration screens, or inside Settings after logging in.",
        },
      ],
    },
    {
      id: "privacy-contact",
      number: "13",
      shortTitle: "Contact",
      title: "Privacy Contact Information",
      blocks: [
        {
          type: "callout",
          tone: "notice",
          title: "Privacy & Data Subject Requests",
          text: PRIVACY_CONTACT_NOTE,
        },
        {
          type: "paragraph",
          text: "To protect your account from unauthorized requests, we may ask you to verify control of the email address associated with your folionz account before fulfilling account deletion or data access requests.",
        },
      ],
    },
  ],
};

export const LEGAL_DOCUMENTS: Record<LegalDocId, LegalDocument> = {
  terms: TERMS_DOCUMENT,
  privacy: PRIVACY_DOCUMENT,
};
