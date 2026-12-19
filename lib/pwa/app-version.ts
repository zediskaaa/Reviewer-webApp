const LOCAL_BUILD_ID = "local";

/** Id of the deployment this code was built for (see next.config.ts). */
export function currentBuildId(): string {
  return process.env.NEXT_PUBLIC_BUILD_ID || LOCAL_BUILD_ID;
}

/**
 * Asks the server which deployment is live. Returns its id when it differs from
 * the one running here, and null when up to date, offline, or not deployed.
 */
export async function findNewerBuild(
  runningBuildId: string = currentBuildId(),
  fetcher: typeof fetch = fetch
): Promise<string | null> {
  if (runningBuildId === LOCAL_BUILD_ID) return null;
  try {
    const response = await fetcher("/api/version", { cache: "no-store" });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    const liveBuildId =
      data && typeof data === "object" && "buildId" in data
        ? data.buildId
        : null;
    if (typeof liveBuildId !== "string" || !liveBuildId) return null;
    if (liveBuildId === LOCAL_BUILD_ID) return null;
    return liveBuildId === runningBuildId ? null : liveBuildId;
  } catch {
    // Offline or a captive network: try again on the next return to the app
    return null;
  }
}
