import { describe, expect, it } from "vitest";
import { buildSupportGmailUrl, buildSupportMailto } from "@/lib/support";

describe("buildSupportMailto", () => {
  it("addresses the support inbox with a subject per topic", () => {
    const bug = new URL(buildSupportMailto("bug", "Pixel & Chrome"));
    expect(bug.pathname).toBe("zediskaaa@gmail.com");
    expect(bug.searchParams.get("subject")).toBe("Folionz bug report");
    expect(bug.searchParams.get("body")).toContain("Device: Pixel & Chrome");

    const suggestion = buildSupportMailto("suggestion");
    // Mail apps show "+" literally, so spaces must be %20.
    expect(suggestion).toContain("subject=Folionz%20suggestion");
    expect(suggestion).not.toContain("Device");
  });

  it("opens the same draft in Gmail on the web", () => {
    const url = new URL(buildSupportGmailUrl("bug", "Pixel & Chrome"));
    expect(url.origin).toBe("https://mail.google.com");
    expect(url.searchParams.get("to")).toBe("zediskaaa@gmail.com");
    expect(url.searchParams.get("su")).toBe("Folionz bug report");
    expect(url.searchParams.get("body")).toContain("Device: Pixel & Chrome");
  });
});
