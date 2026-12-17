/**
 * 100% static, locally bundled demonstration content for the public folionz
 * landing page. Strictly separated from user study records — triggers zero
 * database queries, zero API calls, and zero external asset downloads.
 */

import { HIGHLIGHT_PRESETS } from "@/lib/rich-text/schema";
import type { QuestionRecord, RichTextDoc } from "@/types/database";
import type { PoolCoverageSummary } from "@/lib/quiz/rotation";

export interface DemoSubjectCoverPreset {
  id: string;
  label: string;
  title: string;
  description: string;
  topics: number;
  reviewers: number;
  questions: number;
  /** Pure CSS atmospheric cover backdrop matching SubjectCard's full-bleed cover scrim (zero external image requests) */
  artworkGradient: string;
  topicPreviewNames: readonly string[];
}

export const DEMO_SUBJECT_PRESETS: readonly [
  DemoSubjectCoverPreset,
  ...DemoSubjectCoverPreset[],
] = [
  {
    id: "networks",
    label: "Computer Networks",
    title: "Computer Networks & Systems",
    description:
      "Layered protocol architecture, IPv4/CIDR subnetting, routing algorithms, and transport congestion control.",
    topics: 6,
    reviewers: 14,
    questions: 48,
    artworkGradient:
      "radial-gradient(circle at 76% 24%, rgba(198, 172, 238, 0.62) 0%, rgba(139, 100, 199, 0.36) 36%, rgba(28, 22, 42, 0.94) 80%), linear-gradient(135deg, #2b1f44 0%, #171226 60%, #100d19 100%)",
    topicPreviewNames: [
      "OSI & TCP/IP Stack",
      "IPv4 Subnetting",
      "Transport Reliability",
      "Routing Protocols",
      "DNS & HTTP Caching",
      "Wireless & Ethernet",
    ],
  },
  {
    id: "physiology",
    label: "Neurophysiology",
    title: "Human Neurophysiology",
    description:
      "Synaptic transmission, action potential thresholds, autonomic pathways, and sensory integration.",
    topics: 5,
    reviewers: 11,
    questions: 36,
    artworkGradient:
      "radial-gradient(circle at 26% 28%, rgba(232, 190, 224, 0.58) 0%, rgba(154, 102, 176, 0.36) 38%, rgba(26, 18, 36, 0.94) 82%), linear-gradient(140deg, #34213e 0%, #1c1428 62%, #110d18 100%)",
    topicPreviewNames: [
      "Membrane Potential",
      "Synaptic Plasticity",
      "Autonomic Pathways",
      "Motor Control",
      "Sensory Integration",
    ],
  },
  {
    id: "databases",
    label: "Database Systems",
    title: "Database Systems & Indexing",
    description:
      "Relational normalization, B-Tree indexing, ACID transaction isolation, and query execution plans.",
    topics: 4,
    reviewers: 9,
    questions: 28,
    artworkGradient:
      "radial-gradient(circle at 72% 36%, rgba(176, 168, 226, 0.52) 0%, rgba(98, 92, 152, 0.34) 36%, rgba(20, 20, 30, 0.95) 80%), linear-gradient(135deg, #242334 0%, #161621 60%, #0e0e15 100%)",
    topicPreviewNames: [
      "Normalization Forms",
      "B-Tree & Hash Indexes",
      "Transaction Isolation",
      "Query Optimization",
    ],
  },
] as const;

export const DEMO_WORKSPACE_STATS = {
  subjects: 3,
  topics: 15,
  reviewers: 34,
  questions: 112,
} as const;

/**
 * Authentic RichTextDoc rendered directly by Folion's real `RichTextViewer`
 * in Showcase 02 (Reviewer Notes). Uses real schema nodes: heading, highlight
 * mark from `HIGHLIGHT_PRESETS`, callout (`tone: "note"`), and taskList.
 */
export const DEMO_REVIEWER_DOC: RichTextDoc = {
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "1. Connection Handshake & Flow Control" }],
    },
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "Before transmitting stream payloads, TCP establishes synchronized state using a ",
        },
        {
          type: "text",
          text: "three-way handshake (SYN → SYN-ACK → ACK)",
          marks: [
            { type: "highlight", attrs: { color: HIGHLIGHT_PRESETS.purple.color } },
            { type: "bold" },
          ],
        },
        {
          type: "text",
          text: " and regulates sender pacing through a ",
        },
        {
          type: "text",
          text: "sliding receive window",
          marks: [{ type: "bold" }],
        },
        {
          type: "text",
          text: " advertised in every segment header.",
        },
      ],
    },
    {
      type: "callout",
      attrs: { tone: "note" },
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Key distinction: ",
              marks: [{ type: "bold" }],
            },
            {
              type: "text",
              text: "Flow control protects the receiver's buffer; congestion control protects intermediate network links.",
            },
          ],
        },
      ],
    },
  ],
};

/**
 * Builds an authentic RichTextDoc for the interactive Reviewer preview tab
 * using Folion's actual `HIGHLIGHT_PRESETS` color values.
 */
export function buildDemoInteractiveReviewerDoc(highlightColor: string): RichTextDoc {
  return {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: "Active Retrieval & Memory Consolidation" }],
      },
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "Re-reading highlighted notes feels productive because recognition creates fluency. True retention accelerates when you close the note and reconstruct the concept from memory. ",
          },
          {
            type: "text",
            text: "Testing yourself shortly before forgetting doubles long-term recall durability compared to massed restudy.",
            marks: [{ type: "highlight", attrs: { color: highlightColor } }],
          },
        ],
      },
      {
        type: "callout",
        attrs: { tone: "tip" },
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "text",
                text: "Study workflow: ",
                marks: [{ type: "bold" }],
              },
              {
                type: "text",
                text: "Select any sentence while reading a reviewer to convert it straight into a Basic or Cloze flashcard.",
              },
            ],
          },
        ],
      },
    ],
  };
}

export interface DemoFlashcard {
  id: string;
  subject: string;
  topic: string;
  front: string;
  back: string;
  notes: string;
  mastery: "New" | "Learning" | "Mastered";
  tags: readonly string[];
  frontDoc: RichTextDoc;
  backDoc: RichTextDoc;
}

export const DEMO_FLASHCARDS: readonly [DemoFlashcard, ...DemoFlashcard[]] = [
  {
    id: "fc-1",
    subject: "Computer Networks",
    topic: "Transport Layer",
    front: "Why does TCP use a three-way handshake before sending application data?",
    back: "SYN, SYN-ACK, and ACK synchronize initial sequence numbers in both directions and confirm bidirectional reachability before allocating stream buffers.",
    notes: "Remember: both sides must confirm sequence numbers before stream transfer begins.",
    mastery: "Learning",
    tags: ["tcp", "midterm"],
    frontDoc: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Why does TCP use a three-way handshake before sending application data?",
            },
          ],
        },
      ],
    },
    backDoc: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "SYN, SYN-ACK, and ACK",
              marks: [{ type: "bold" }],
            },
            {
              type: "text",
              text: " synchronize initial sequence numbers in both directions and confirm bidirectional reachability before allocating stream buffers.",
            },
          ],
        },
      ],
    },
  },
  {
    id: "fc-2",
    subject: "Cognitive Psychology",
    topic: "Memory Systems",
    front: "How does spaced retrieval differ from passive rereading?",
    back: "Retrieving an answer right as forgetting begins strengthens memory traces far more effectively than re-exposing yourself to familiar text.",
    notes: "SM-2 expands intervals automatically each time you rate a card Good or Easy.",
    mastery: "New",
    tags: ["spaced-recall"],
    frontDoc: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "How does spaced retrieval differ from passive rereading?",
            },
          ],
        },
      ],
    },
    backDoc: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Retrieving an answer right as forgetting begins strengthens memory traces far more effectively than re-exposing yourself to familiar text.",
            },
          ],
        },
      ],
    },
  },
  {
    id: "fc-3",
    subject: "Database Systems",
    topic: "Indexing",
    front: "What makes a B-Tree index well-suited for range queries?",
    back: "Keys remain sorted across balanced leaf pages linked in order, allowing sequential range scans with predictable O(log n) lookup depth.",
    notes: "Hash indexes support equality lookups only; B-Trees handle BETWEEN and ORDER BY.",
    mastery: "Mastered",
    tags: ["sql", "indexes"],
    frontDoc: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "What makes a B-Tree index well-suited for range queries?",
            },
          ],
        },
      ],
    },
    backDoc: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "Keys remain sorted across balanced leaf pages linked in order, allowing sequential range scans with predictable ",
            },
            {
              type: "text",
              text: "O(log n)",
              marks: [{ type: "code" }],
            },
            {
              type: "text",
              text: " lookup depth.",
            },
          ],
        },
      ],
    },
  },
] as const;

export const DEMO_SM2_RATINGS = [
  { id: "again", shortcut: "1", label: "Again", interval: "<1m", tone: "destructive" },
  { id: "hard", shortcut: "2", label: "Hard", interval: "12h", tone: "highlight" },
  { id: "good", shortcut: "3", label: "Good", interval: "1d", tone: "brand" },
  { id: "easy", shortcut: "4", label: "Easy", interval: "4d", tone: "success" },
] as const;

export interface DemoClozeBlank {
  id: string;
  group: string;
  answer: string;
}

export interface DemoClozeCard {
  subject: string;
  topic: string;
  hint: string;
  doc: RichTextDoc;
  groups: readonly { group: number; label: string }[];
  segments: Array<
    | { type: "text"; value: string }
    | { type: "blank"; blank: DemoClozeBlank }
  >;
}

/**
 * Authentic Cloze flashcard doc rendered by Folion's real `RichTextViewer`
 * with `clozeMode="hidden" | "revealed"` and `activeClozeGroup` (c1 / c2).
 */
export const DEMO_CLOZE_CARD: DemoClozeCard = {
  subject: "Computer Networks",
  topic: "IPv4 Subnetting",
  hint: "CIDR prefix /26 reserves 6 host bits (2⁶ − 2 usable addresses).",
  groups: [
    { group: 1, label: "c1" },
    { group: 2, label: "c2" },
  ],
  doc: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "A " },
          {
            type: "text",
            text: "/26",
            marks: [{ type: "cloze", attrs: { group: 1, hint: "CIDR prefix" } }],
          },
          {
            type: "text",
            text: " subnet mask borrows two host bits from a /24 block, leaving 6 host bits and ",
          },
          {
            type: "text",
            text: "62 usable hosts",
            marks: [{ type: "cloze", attrs: { group: 2, hint: "2⁶ − 2" } }],
          },
          {
            type: "text",
            text: " after reserving the network and broadcast addresses.",
          },
        ],
      },
    ],
  },
  segments: [
    { type: "text", value: "A " },
    { type: "blank", blank: { id: "c1", group: "c1", answer: "/26" } },
    {
      type: "text",
      value:
        " subnet mask borrows two host bits from a /24 block, leaving 6 host bits and ",
    },
    {
      type: "blank",
      blank: { id: "c2", group: "c2", answer: "62 usable hosts" },
    },
    {
      type: "text",
      value: " after reserving the network and broadcast addresses.",
    },
  ],
};

export interface DemoOcclusionMask {
  id: string;
  index: number;
  label: string;
  detail: string;
  /** Normalized coordinates (0..1) matching ImageOcclusionMask geometry */
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DEMO_OCCLUSION_MASKS: readonly DemoOcclusionMask[] = [
  {
    id: "occ-1",
    index: 1,
    label: "Transport (TCP / UDP)",
    detail: "Segments, ports & flow control",
    x: 0.34,
    y: 0.28,
    width: 0.58,
    height: 0.16,
  },
  {
    id: "occ-2",
    index: 2,
    label: "Internet (IP / ICMP)",
    detail: "Logical addressing & routing",
    x: 0.34,
    y: 0.51,
    width: 0.58,
    height: 0.16,
  },
  {
    id: "occ-3",
    index: 3,
    label: "Link (Ethernet / Wi-Fi)",
    detail: "Local frames & MAC addresses",
    x: 0.34,
    y: 0.74,
    width: 0.58,
    height: 0.16,
  },
] as const;

export interface DemoQuizQuestion {
  id: string;
  format: "Multiple Choice" | "True / False";
  topic: string;
  prompt: string;
  options: readonly string[];
  correctIndex: number;
  explanation: string;
}

export const DEMO_QUIZ_QUESTIONS: readonly [
  DemoQuizQuestion,
  ...DemoQuizQuestion[],
] = [
  {
    id: "q-1",
    format: "Multiple Choice",
    topic: "Transport Protocols",
    prompt:
      "Which protocol guarantees ordered, reliable byte-stream delivery with retransmission on packet loss?",
    options: ["UDP", "TCP", "ICMP", "ARP"],
    correctIndex: 1,
    explanation:
      "TCP tracks sequence numbers, acknowledgments, and retransmission timers so lost or out-of-order segments are reconstructed cleanly.",
  },
  {
    id: "q-2",
    format: "True / False",
    topic: "Spaced Repetition",
    prompt:
      "In SM-2 scheduling, rating a recalled flashcard as 'Hard' keeps the review interval shorter than rating it 'Easy'.",
    options: ["True", "False"],
    correctIndex: 0,
    explanation:
      "SM-2 adapts intervals to recall effort: 'Hard' keeps intervals tighter so fragile concepts resurface sooner.",
  },
  {
    id: "q-3",
    format: "Multiple Choice",
    topic: "HTTP Caching",
    prompt:
      "Which HTTP status code confirms a cached resource is still valid without resending the full response body?",
    options: [
      "204 No Content",
      "301 Moved Permanently",
      "304 Not Modified",
      "412 Precondition Failed",
    ],
    correctIndex: 2,
    explanation:
      "304 Not Modified tells the client its ETag or Last-Modified cache entry remains fresh, saving bandwidth.",
  },
] as const;

/**
 * Full `QuestionRecord[]` sample items consumed directly by Folion's real
 * `QuestionInput` component and `checkQuestionAnswer()` verification engine.
 */
export const DEMO_REAL_QUIZ_RECORDS: readonly QuestionRecord[] = [
  {
    id: "demo-q-1",
    user_id: "demo",
    topic_id: "demo-topic-transport",
    type: "multiple_choice",
    question:
      "Which protocol guarantees ordered, reliable byte-stream delivery with retransmission on packet loss?",
    choices: [
      { id: "a", text: "UDP" },
      { id: "b", text: "TCP" },
      { id: "c", text: "ICMP" },
      { id: "d", text: "ARP" },
    ],
    answer: { correctChoiceId: "b" },
    explanation:
      "TCP tracks sequence numbers, acknowledgments, and retransmission timers so lost or out-of-order segments are reconstructed cleanly.",
    tags: ["transport", "tcp"],
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "demo-q-2",
    user_id: "demo",
    topic_id: "demo-topic-srs",
    type: "modified_true_or_false",
    question:
      "In SM-2 scheduling, rating a recalled flashcard as 'Hard' keeps the review interval shorter than rating it 'Easy'.",
    choices: { underlinedTerm: "shorter" },
    answer: { isTrue: true },
    explanation:
      "SM-2 adapts intervals to recall effort: 'Hard' keeps intervals tighter so fragile concepts resurface sooner.",
    tags: ["sm-2"],
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "demo-q-3",
    user_id: "demo",
    topic_id: "demo-topic-http",
    type: "multiple_choice",
    question:
      "Which HTTP status code confirms a cached resource is still valid without resending the full response body?",
    choices: [
      { id: "a", text: "204 No Content" },
      { id: "b", text: "301 Moved Permanently" },
      { id: "c", text: "304 Not Modified" },
      { id: "d", text: "412 Precondition Failed" },
    ],
    answer: { correctChoiceId: "c" },
    explanation:
      "304 Not Modified tells the client its ETag or Last-Modified cache entry remains fresh, saving bandwidth.",
    tags: ["http"],
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  },
] as const;

export const DEMO_ROTATION_COVERAGE: PoolCoverageSummary = {
  total: 140,
  reviewed: 84,
  unseen: 56,
  mistakesInScope: 12,
  percentage: 60,
};

/**
 * Folion's real 6 rich-text highlight presets from `lib/rich-text/schema.ts`.
 */
export const DEMO_REVIEWER_HIGHLIGHT_SWATCHES = (
  Object.keys(HIGHLIGHT_PRESETS) as Array<keyof typeof HIGHLIGHT_PRESETS>
).map((id) => ({
  id,
  label: HIGHLIGHT_PRESETS[id].label,
  color: HIGHLIGHT_PRESETS[id].color,
  swatchClass: HIGHLIGHT_PRESETS[id].swatchClass,
}));
