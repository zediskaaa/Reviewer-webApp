import { describe, expect, it, vi } from "vitest";
import { findNewerBuild } from "@/lib/pwa/app-version";

const respond = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("new deployment check", () => {
  it("reports a deployment that differs from the running one", async () => {
    const fetcher = respond({ buildId: "dpl_new" });
    expect(await findNewerBuild("dpl_old", fetcher)).toBe("dpl_new");
    expect(fetcher).toHaveBeenCalledWith("/api/version", { cache: "no-store" });
  });

  it("stays quiet when the running deployment is the live one", async () => {
    expect(await findNewerBuild("dpl_a", respond({ buildId: "dpl_a" }))).toBeNull();
  });

  it("stays quiet when offline, on errors, and on unexpected replies", async () => {
    const offline = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await findNewerBuild("dpl_a", offline)).toBeNull();
    expect(await findNewerBuild("dpl_a", respond({ buildId: "dpl_b" }, 503))).toBeNull();
    expect(await findNewerBuild("dpl_a", respond({}))).toBeNull();
    expect(await findNewerBuild("dpl_a", respond(null))).toBeNull();
    expect(await findNewerBuild("dpl_a", respond({ buildId: "local" }))).toBeNull();
  });

  it("never asks the server in local builds", async () => {
    const fetcher = respond({ buildId: "dpl_new" });
    expect(await findNewerBuild("local", fetcher)).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
