import { describe, expect, it } from "vitest";
import {
  IMAGE_CONTEXT_LIMITS,
  detectImageMimeFromMagicBytes,
  formatBytes,
  formatLimitBytes,
} from "@/lib/images/config";
import {
  flashcardInputSchema,
  imageOcclusionMaskSchema,
  reviewerInputSchema,
} from "@/lib/validation/schemas";

const TOPIC_ID = "11111111-1111-4111-8111-111111111111";
const IMAGE_ID = "22222222-2222-4222-8222-222222222222";

describe("image magic-byte validation and limits", () => {
  it("accepts genuine JPEG, PNG, and WebP headers only", () => {
    const jpeg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);

    expect(detectImageMimeFromMagicBytes(jpeg)).toBe("image/jpeg");
    expect(detectImageMimeFromMagicBytes(png)).toBe("image/png");
    expect(detectImageMimeFromMagicBytes(webp)).toBe("image/webp");
  });

  it("rejects GIF, SVG, PDF, and short/corrupted binary buffers", () => {
    const gif = new TextEncoder().encode("GIF89a......");
    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'>");
    const pdf = new TextEncoder().encode("%PDF-1.7\n1 0 obj");

    expect(detectImageMimeFromMagicBytes(gif)).toBeNull();
    expect(detectImageMimeFromMagicBytes(svg)).toBeNull();
    expect(detectImageMimeFromMagicBytes(pdf)).toBeNull();
    expect(detectImageMimeFromMagicBytes(new Uint8Array([0xff, 0xd8]))).toBeNull();
  });

  it("enforces configurable per-context image limits on reviewers and flashcards", () => {
    const allowedReviewerImages = {
      type: "doc",
      content: Array.from({ length: IMAGE_CONTEXT_LIMITS.reviewer }, () => ({
        type: "studyImage",
        attrs: { imageId: IMAGE_ID, widthPercent: 100, align: "center" },
      })),
    };
    expect(reviewerInputSchema.safeParse({
      topic_id: TOPIC_ID,
      title: "Image-heavy notes",
      content_json: allowedReviewerImages,
    }).success).toBe(true);

    const tooManyReviewerImages = {
      type: "doc",
      content: Array.from({ length: IMAGE_CONTEXT_LIMITS.reviewer + 1 }).map(
        () => ({
          type: "studyImage",
          attrs: { imageId: IMAGE_ID, widthPercent: 100, align: "center" },
        })
      ),
    };

    const revRes = reviewerInputSchema.safeParse({
      topic_id: TOPIC_ID,
      title: "Too many images",
      content_json: tooManyReviewerImages,
    });
    expect(revRes.success).toBe(false);

    const tooManyCardImages = {
      type: "doc",
      content: Array.from({ length: IMAGE_CONTEXT_LIMITS.flashcard_front + 1 }).map(
        () => ({
          type: "studyImage",
          attrs: { imageId: IMAGE_ID, widthPercent: 100, align: "center" },
        })
      ),
    };

    const cardRes = flashcardInputSchema.safeParse({
      topic_id: TOPIC_ID,
      type: "flashcard_basic",
      question: "Visual front",
      question_json: tooManyCardImages,
      choices: { reversible: false },
      answer: { backText: "Answer", backJson: null },
    });
    expect(cardRes.success).toBe(false);
  });

  it("formats byte sizes cleanly", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(153600)).toBe("150 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.00 MB");
    expect(formatLimitBytes(1 * 1024 * 1024)).toBe("1 MB");
    expect(formatLimitBytes(2 * 1024 * 1024)).toBe("2 MB");
    expect(formatLimitBytes(10 * 1024 * 1024)).toBe("10 MB");
    expect(formatLimitBytes(Math.round(1.5 * 1024 * 1024))).toBe("1.5 MB");
  });
});

describe("image occlusion normalized coordinate validation", () => {
  it("accepts valid normalized [0..1] masks and rejects out-of-bounds rectangles", () => {
    expect(
      imageOcclusionMaskSchema.safeParse({
        id: "m1",
        x: 0.25,
        y: 0.25,
        width: 0.5,
        height: 0.4,
        label: "Aorta",
        answer: "Ascending aorta",
      }).success
    ).toBe(true);

    // Exceeds right edge (0.8 + 0.3 = 1.1 > 1)
    expect(
      imageOcclusionMaskSchema.safeParse({
        id: "m2",
        x: 0.8,
        y: 0.2,
        width: 0.3,
        height: 0.2,
      }).success
    ).toBe(false);

    // Too small (< 0.02)
    expect(
      imageOcclusionMaskSchema.safeParse({
        id: "m3",
        x: 0.1,
        y: 0.1,
        width: 0.005,
        height: 0.005,
      }).success
    ).toBe(false);
  });
});
