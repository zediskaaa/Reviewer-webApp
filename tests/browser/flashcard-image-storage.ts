// Local fixtures keep the browser check independent of private image storage.
export async function resolveStudyImageUrl(_userId: string, imageId: string) {
  const index = Number(imageId.slice(0, 1)) - 1;
  const [width, height] = [[1200, 400], [600, 600], [400, 1200]][index] ?? [600, 600];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="steelblue"/></svg>`;
  return { url: `data:image/svg+xml,${encodeURIComponent(svg)}`, width, height };
}

export function useOptionalWorkspaceAuth() { return null; }
