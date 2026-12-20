// Only the backend boundary is stubbed. The dialog, file readers, compression,
// upload authorization request, and browser cache use their production code.
import { getUserImageQuotaBytes } from "@/lib/images/config";

export async function listMyStudyImagesAction() {
  return { ok: true, data: { images: [], usage: {
    usedBytes: 247 * 1024, pendingBytes: 0, imageCount: 0, quotaBytes: getUserImageQuotaBytes(),
  } } };
}
export async function deleteStudyImageAction() {
  return { ok: true, data: { deletedId: "", freedBytes: 0 } };
}
