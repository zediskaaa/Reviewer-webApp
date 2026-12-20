import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Connection = typeof import("@/lib/offline/connection");

const never = () => new Promise<never>(() => {});

describe("Waiting for the network", () => {
  let connection: Connection;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.stubGlobal("navigator", { onLine: true });
    connection = await import("@/lib/offline/connection");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("does not try the network at all while the device is offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    const request = vi.fn(never);
    await expect(connection.fromNetwork(request, { saved: "none" })).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });

  it("gives up on a silent network after 5 seconds when a copy is saved", async () => {
    const settled = vi.fn();
    connection.fromNetwork(never, { saved: "all" }).catch(settled);
    await vi.advanceTimersByTimeAsync(4_900);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(settled).toHaveBeenCalledOnce();
  });

  it("opens saved copies at once after a failure, then tries again later", async () => {
    connection.fromNetwork(never, { saved: "all" }).catch(() => {});
    await vi.advanceTimersByTimeAsync(5_000);

    const request = vi.fn(async () => "latest");
    await expect(connection.fromNetwork(request, { saved: "all" })).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(60_000);
    await expect(connection.fromNetwork(request, { saved: "all" })).resolves.toBe("latest");
  });

  it("still tries when nothing is saved or the user asked for the latest data", async () => {
    connection.fromNetwork(never, { saved: "all" }).catch(() => {});
    await vi.advanceTimersByTimeAsync(5_000);
    expect(connection.isNetworkUnreachable()).toBe(true);

    await expect(
      connection.fromNetwork(async () => 1, { saved: "all", force: true })
    ).resolves.toBe(1);
    expect(connection.isNetworkUnreachable()).toBe(false);
    await expect(connection.fromNetwork(async () => 2, { saved: "none" })).resolves.toBe(2);
  });

  it("does not treat an ordinary server error as a lost connection", async () => {
    await expect(
      connection.fromNetwork(() => Promise.reject(new Error("permission denied")), {
        saved: "all",
      })
    ).rejects.toThrow("permission denied");
    expect(connection.isNetworkUnreachable()).toBe(false);
  });
});
