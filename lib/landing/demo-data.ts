/**
 * 100% static, locally bundled demonstration content for the public folionz
 * landing page. Strictly separated from user study records — triggers zero
 * database queries, zero API calls, and zero external asset downloads.
 */

export interface DemoSubjectCoverPreset {
  id: string;
  label: string;
  code: string;
  title: string;
  description: string;
  topics: number;
  reviewers: number;
  questions: number;
  focalLabel: string;
  /** Pure CSS atmospheric cover backdrop (zero external image requests) */
  artworkGradient: string;
  topicList: Array<{ index: string; name: string; count: string }>;
}

export const DEMO_SUBJECT_PRESETS: readonly [
  DemoSubjectCoverPreset,
  ...DemoSubjectCoverPreset[],
] = [
  {
    id: "networks",
    label: "Lavender Nocturne",
    code: "CS 304",
    title: "Computer Networks & Systems",
    description:
      "Layered protocol architecture, IPv4/CIDR subnetting, routing algorithms, and transport congestion control.",
    topics: 6,
    reviewers: 14,
    questions: 48,
    focalLabel: "Focal 50% · 38%",
    artworkGradient:
      "radial-gradient(circle at 76% 24%, rgba(198, 172, 238, 0.72) 0%, rgba(139, 100, 199, 0.42) 34%, rgba(37, 28, 50, 0.94) 78%), linear-gradient(135deg, #2b1f44 0%, #171226 60%, #100d19 100%)",
    topicList: [
      { index: "01", name: "OSI & TCP/IP Reference Stack", count: "3 notes · 12 cards" },
      { index: "02", name: "IPv4 Subnetting & CIDR Notation", count: "4 notes · 18 cards" },
      { index: "03", name: "Congestion Control & Handshakes", count: "3 notes · 14 cards" },
    ],
  },
  {
    id: "physiology",
    label: "Warm Dusk",
    code: "BIO 212",
    title: "Human Neurophysiology",
    description:
      "Synaptic transmission, action potential thresholds, autonomic pathways, and sensory integration.",
    topics: 5,
    reviewers: 11,
    questions: 36,
    focalLabel: "Focal 42% · 30%",
    artworkGradient:
      "radial-gradient(circle at 26% 28%, rgba(232, 190, 224, 0.65) 0%, rgba(154, 102, 176, 0.4) 38%, rgba(32, 22, 42, 0.94) 80%), linear-gradient(140deg, #34213e 0%, #1c1428 62%, #110d18 100%)",
    topicList: [
      { index: "01", name: "Membrane Potential & Ion Channels", count: "4 notes · 16 cards" },
      { index: "02", name: "Synaptic Plasticity & LTP", count: "3 notes · 11 cards" },
      { index: "03", name: "Autonomic Regulation Pathways", count: "4 notes · 9 cards" },
    ],
  },
  {
    id: "architecture",
    label: "Editorial Slate",
    code: "ARCH 118",
    title: "Modern Design Theory",
    description:
      "Typographic grids, spatial hierarchy, material honesty, and human-centered composition systems.",
    topics: 4,
    reviewers: 9,
    questions: 24,
    focalLabel: "Focal 64% · 44%",
    artworkGradient:
      "radial-gradient(circle at 72% 36%, rgba(176, 168, 226, 0.56) 0%, rgba(98, 92, 152, 0.36) 36%, rgba(24, 24, 34, 0.95) 78%), linear-gradient(135deg, #242334 0%, #161621 60%, #0e0e15 100%)",
    topicList: [
      { index: "01", name: "Swiss Grid Proportions", count: "3 notes · 8 cards" },
      { index: "02", name: "Optical Balance & Hierarchy", count: "3 notes · 9 cards" },
      { index: "03", name: "Material & Surface Studies", count: "3 notes · 7 cards" },
    ],
  },
] as const;

export interface DemoFlashcard {
  id: string;
  topic: string;
  front: string;
  back: string;
  hint: string;
  dueLabel: string;
}

export const DEMO_FLASHCARDS: readonly [DemoFlashcard, ...DemoFlashcard[]] = [
  {
    id: "fc-1",
    topic: "Computer Networks · Transport Layer",
    front: "Why does TCP use a three-way handshake before sending application data?",
    back: "SYN, SYN-ACK, and ACK synchronize initial sequence numbers in both directions and confirm bidirectional reachability before allocating stream buffers.",
    hint: "Think about sequence numbers on both client and server.",
    dueLabel: "Due now · SM-2",
  },
  {
    id: "fc-2",
    topic: "Cognitive Psychology · Memory",
    front: "How does spaced retrieval differ from passive rereading?",
    back: "Retrieving an answer right as forgetting begins strengthens memory traces far more effectively than re-exposing yourself to familiar text.",
    hint: "Consider desirable difficulty at recall intervals.",
    dueLabel: "Review · 1d interval",
  },
  {
    id: "fc-3",
    topic: "Database Systems · Indexing",
    front: "What makes a B-Tree index well-suited for range queries?",
    back: "Keys remain sorted across balanced leaf pages linked in order, allowing sequential range scans with predictable O(log n) lookup depth.",
    hint: "Focus on leaf ordering and tree height.",
    dueLabel: "New · Basic card",
  },
] as const;

export const DEMO_SM2_RATINGS = [
  { id: "again", label: "Again", interval: "<1m", tone: "destructive" },
  { id: "hard", label: "Hard", interval: "12h", tone: "highlight" },
  { id: "good", label: "Good", interval: "1d", tone: "brand" },
  { id: "easy", label: "Easy", interval: "4d", tone: "success" },
] as const;

export interface DemoClozeBlank {
  id: string;
  group: string;
  answer: string;
}

export interface DemoClozeCard {
  topic: string;
  hint: string;
  segments: Array<
    | { type: "text"; value: string }
    | { type: "blank"; blank: DemoClozeBlank }
  >;
}

export const DEMO_CLOZE_CARD: DemoClozeCard = {
  topic: "Computer Networks · IPv4 Subnetting",
  hint: "CIDR prefix /26 reserves 6 host bits (2⁶ − 2 usable addresses).",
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
      blank: { id: "c2", group: "c2", answer: "62 usable host addresses" },
    },
    {
      type: "text",
      value: " after reserving the network and broadcast addresses.",
    },
  ],
};

export interface DemoOcclusionMask {
  id: string;
  slot: string;
  label: string;
  detail: string;
}

export const DEMO_OCCLUSION_MASKS: readonly DemoOcclusionMask[] = [
  {
    id: "occ-1",
    slot: "Layer 4",
    label: "Transport (TCP / UDP)",
    detail: "End-to-end segments, ports & congestion control",
  },
  {
    id: "occ-2",
    slot: "Layer 3",
    label: "Internet (IP / ICMP)",
    detail: "Logical addressing & packet routing across hops",
  },
  {
    id: "occ-3",
    slot: "Layer 2",
    label: "Link (Ethernet / Wi-Fi)",
    detail: "Local framing & physical MAC delivery",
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
      "In SM-2 scheduling, rating a recalled flashcard as 'Hard' shortens its ease factor compared to rating it 'Easy'.",
    options: ["True", "False"],
    correctIndex: 0,
    explanation:
      "SM-2 adapts ease based on recall effort: 'Hard' keeps intervals tighter so fragile concepts resurface sooner.",
  },
  {
    id: "q-3",
    format: "Multiple Choice",
    topic: "HTTP Caching",
    prompt:
      "Which HTTP status code confirms a cached resource is still valid without resending the full response body?",
    options: ["204 No Content", "301 Moved Permanently", "304 Not Modified", "412 Precondition Failed"],
    correctIndex: 2,
    explanation:
      "304 Not Modified tells the client its ETag or Last-Modified cache entry remains fresh, saving bandwidth.",
  },
] as const;

export const DEMO_REVIEWER_HIGHLIGHT_SWATCHES = [
  { id: "lavender", label: "Lavender", bg: "rgba(198, 172, 238, 0.45)", darkBg: "rgba(198, 172, 238, 0.34)" },
  { id: "amber", label: "Warm amber", bg: "rgba(253, 224, 150, 0.62)", darkBg: "rgba(251, 191, 36, 0.3)" },
  { id: "sage", label: "Soft sage", bg: "rgba(167, 235, 196, 0.56)", darkBg: "rgba(74, 222, 128, 0.26)" },
] as const;
