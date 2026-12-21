"use client";

import * as React from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Library,
  Loader2,
  RotateCw,
  X,
} from "lucide-react";
import { DeleteIcon, UploadIcon } from "@/components/icons/folion-icons";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { ModalActionFooter } from "@/components/ui/modal-action-footer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  deleteStudyImageAction,
  listMyStudyImagesAction,
  type LibraryMediaAsset,
  type StorageUsageSummary,
} from "@/features/images/actions";
import {
  evictLocalStudyImage,
  isUploadAbortError,
  resolveStudyImageUrl,
  uploadStudyImage,
  type UploadedStudyImage,
} from "@/lib/images/storage";
import {
  DEFAULT_MAX_STORED_IMAGE_BYTES,
  HIGH_DETAIL_MAX_STORED_IMAGE_BYTES,
  MAX_RAW_UPLOAD_BYTES,
  formatBytes,
  formatLimitBytes,
  getUserImageQuotaBytes,
} from "@/lib/images/config";
import { ImageFileReadError, materializeImageFile } from "@/lib/images/read-file";
import { useBackNavigationLayer } from "@/hooks/use-back-navigation-layer";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import { notifyInfo, notifySuccess } from "@/lib/ui/toast";
import { cn } from "@/lib/utils";

export interface ImageSelection {
  imageId: string;
  alt?: string;
  width?: number;
  height?: number;
}

interface ImagePickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  onSelectImage: (selection: ImageSelection) => void;
  /** Optional batch callback enabling multi-image uploads in one step */
  onSelectImages?: (selections: ImageSelection[]) => void;
  /** Maximum number of images that may be selected in this session (defaults to 1) */
  maxSelectable?: number;
  title?: string;
}

interface UploadQueueItem {
  localId: string;
  file: File;
  previewUrl: string;
  status: "preparing" | "queued" | "uploading" | "done" | "error" | "cancelled";
  needsReselect?: boolean;
  progress: number;
  error: string | null;
  result: UploadedStudyImage | null;
}

function LibraryThumbnail({
  userId,
  image,
  onSelect,
  onRequestDelete,
}: {
  userId: string;
  image: LibraryMediaAsset;
  onSelect: () => void;
  onRequestDelete: () => void;
}) {
  const [src, setSrc] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    void resolveStudyImageUrl(userId, image.id).then((res) => {
      if (!cancelled && res) setSrc(res.url);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, image.id]);

  const label =
    image.altText ||
    image.originalFilename ||
    (image.width > 0 && image.height > 0
      ? `${image.width}×${image.height}`
      : "Study image");

  return (
    <div className="group relative flex flex-col overflow-hidden rounded-[12px] border border-border bg-surface-subtle transition-colors hover:border-brand">
      <button
        type="button"
        onClick={onSelect}
        className="flex flex-1 flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <div className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-muted">
          {src ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={src}
              alt={image.altText || "Uploaded study image"}
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="folio-skeleton h-full w-full" />
          )}
        </div>
        <div className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-xs text-muted-foreground">
          <span className="truncate font-medium text-foreground">{label}</span>
          <span className="shrink-0 tabular-nums">
            {formatBytes(image.sizeBytes)}
          </span>
        </div>
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRequestDelete();
        }}
        title="Delete unused image"
        aria-label={`Delete ${label}`}
        className="absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full border border-destructive/30 bg-card text-destructive-text transition-colors hover:border-destructive/50 hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
      >
        <DeleteIcon className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ImagePickerDialog({
  open,
  onOpenChange,
  userId,
  onSelectImage,
  onSelectImages,
  maxSelectable = 1,
  title = "Insert image",
}: ImagePickerDialogProps) {
  const allowMultiple = Boolean(onSelectImages) && maxSelectable > 1;
  const effectiveMax = allowMultiple ? Math.max(1, maxSelectable) : 1;

  const [tab, setTab] = React.useState<"upload" | "library">("upload");
  const [queue, setQueueState] = React.useState<UploadQueueItem[]>([]);
  const [altText, setAltText] = React.useState("");
  const [highDetail, setHighDetail] = React.useState(false);
  const [batchUploading, setBatchUploading] = React.useState(false);
  const [dragging, setDragging] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);

  const [libraryLoading, setLibraryLoading] = React.useState(false);
  const [libraryImages, setLibraryImages] = React.useState<LibraryMediaAsset[]>(
    []
  );
  const [usage, setUsage] = React.useState<StorageUsageSummary | null>(null);
  const [pendingDelete, setPendingDelete] =
    React.useState<LibraryMediaAsset | null>(null);

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const reselectInputRef = React.useRef<HTMLInputElement | null>(null);
  const reselectItemRef = React.useRef<string | null>(null);
  const previewUrlsRef = React.useRef<Set<string>>(new Set());
  const controllersRef = React.useRef<Map<string, AbortController>>(new Map());
  const queueRef = React.useRef<UploadQueueItem[]>([]);

  const setQueue = React.useCallback((update: React.SetStateAction<UploadQueueItem[]>) => {
    const next = typeof update === "function" ? update(queueRef.current) : update;
    queueRef.current = next;
    setQueueState(next);
  }, []);

  const abortAllActiveUploads = React.useCallback(() => {
    for (const controller of controllersRef.current.values()) {
      controller.abort();
    }
    controllersRef.current.clear();
  }, []);

  const revokeAllPreviews = React.useCallback(() => {
    for (const url of previewUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    previewUrlsRef.current.clear();
  }, []);

  React.useEffect(() => {
    return () => {
      abortAllActiveUploads();
      revokeAllPreviews();
      queueRef.current = [];
    };
  }, [abortAllActiveUploads, revokeAllPreviews]);

  const resetUploadForm = React.useCallback(() => {
    abortAllActiveUploads();
    revokeAllPreviews();
    setQueue([]);
    setAltText("");
    setHighDetail(false);
    setNotice(null);
    setDragging(false);
    setBatchUploading(false);
  }, [abortAllActiveUploads, revokeAllPreviews, setQueue]);

  const refreshLibrary = React.useCallback(async () => {
    const res = await listMyStudyImagesAction();
    if (res.ok && res.data) {
      setLibraryImages(res.data.images);
      setUsage(res.data.usage);
    }
  }, []);

  React.useEffect(() => {
    if (!open) return;

    let cancelled = false;
    void listMyStudyImagesAction()
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.data) {
          setLibraryImages(res.data.images);
          setUsage(res.data.usage);
        }
      })
      .finally(() => {
        if (!cancelled) setLibraryLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  const handleDialogOpenChange = React.useCallback(
    (next: boolean) => {
      if (batchUploading) return;
      if (!next) {
        resetUploadForm();
      } else {
        setLibraryLoading(true);
      }
      onOpenChange(next);
    },
    [batchUploading, resetUploadForm, onOpenChange]
  );

  // Device/browser Back closes ONLY this nested image picker without touching the parent editor
  useBackNavigationLayer(open, () => {
    if (pendingDelete) {
      setPendingDelete(null);
      return "stay";
    }
    if (batchUploading) return "stay";
    handleDialogOpenChange(false);
    return "close";
  });

  const emitSelectionsAndClose = React.useCallback(
    (selections: ImageSelection[]) => {
      if (selections.length === 0) return;
      if (onSelectImages) {
        onSelectImages(selections);
      } else {
        onSelectImage(selections[0]!);
      }
      resetUploadForm();
      onOpenChange(false);
    },
    [onOpenChange, onSelectImage, onSelectImages, resetUploadForm]
  );

  const prepareQueueItem = async (item: UploadQueueItem) => {
    if (!queueRef.current.some((q) => q.localId === item.localId && q.status === "preparing")) return;
    const controller = new AbortController();
    controllersRef.current.set(item.localId, controller);
    try {
      const file = await materializeImageFile(item.file, controller.signal);
      if (controller.signal.aborted || !queueRef.current.some((q) => q.localId === item.localId)) return;
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);
      setQueue((prev) => prev.map((q) => q.localId === item.localId
        ? { ...q, file, previewUrl, status: "queued", error: null, needsReselect: false }
        : q));
      URL.revokeObjectURL(item.previewUrl);
      previewUrlsRef.current.delete(item.previewUrl);
    } catch (error) {
      const cancelled = isUploadAbortError(error);
      setQueue((prev) => prev.map((q) => q.localId === item.localId
        ? { ...q, status: cancelled ? "cancelled" : "error", needsReselect: true,
          error: cancelled ? "Reading cancelled. Select the image again."
            : getFriendlyErrorMessage(error, "Could not read this image. Select it again from your device.") }
        : q));
    } finally {
      if (controllersRef.current.get(item.localId) === controller) controllersRef.current.delete(item.localId);
    }
  };

  const enqueueFiles = async (fileList: FileList | File[] | null | undefined) => {
    if (!fileList || fileList.length === 0) return;
    setNotice(null);

    const incoming = Array.from(fileList);
    let created: UploadQueueItem[] = [];

    setQueue((prev) => {
      let base = prev;
      if (!allowMultiple) {
        // Single-file mode replaces previous preview cleanly
        for (const item of prev) {
          controllersRef.current.get(item.localId)?.abort();
          if (previewUrlsRef.current.has(item.previewUrl)) {
            URL.revokeObjectURL(item.previewUrl);
            previewUrlsRef.current.delete(item.previewUrl);
          }
        }
        base = [];
      }

      const slotsLeft = Math.max(0, effectiveMax - base.length);
      if (slotsLeft === 0) {
        setNotice(
          `You can add up to ${effectiveMax} image${effectiveMax === 1 ? "" : "s"} in this field.`
        );
        return base;
      }

      const accepted = incoming.slice(0, slotsLeft);
      if (incoming.length > slotsLeft) {
        setNotice(
          `Added ${accepted.length} of ${incoming.length} files (limit of ${effectiveMax} remaining image${effectiveMax === 1 ? "" : "s"}).`
        );
      }

      created = accepted.map((file) => {
        const previewUrl = URL.createObjectURL(file);
        previewUrlsRef.current.add(previewUrl);
        return {
          localId: crypto.randomUUID(),
          file,
          previewUrl,
          status: "preparing",
          progress: 0,
          error: null,
          result: null,
        };
      });

      return [...base, ...created];
    });
    // Copy one provider-backed file at a time while the input still holds its
    // selection grant. Uploads and retries then use independent browser-owned files.
    for (const item of created) await prepareQueueItem(item);
  };

  const removeQueueItem = (localId: string) => {
    const controller = controllersRef.current.get(localId);
    if (controller) {
      controller.abort();
      controllersRef.current.delete(localId);
    }

    setQueue((prev) => {
      const target = prev.find((item) => item.localId === localId);
      if (target && previewUrlsRef.current.has(target.previewUrl)) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current.delete(target.previewUrl);
      }
      return prev.filter((item) => item.localId !== localId);
    });
  };

  const cancelQueueItem = (localId: string) => {
    const controller = controllersRef.current.get(localId);
    if (controller) {
      controller.abort();
      controllersRef.current.delete(localId);
    } else {
      setQueue((prev) => prev.map((q) => q.localId === localId && q.status === "preparing"
        ? { ...q, status: "cancelled", needsReselect: true, error: "Reading cancelled. Select the image again." } : q));
    }
  };

  const uploadSingleItem = async (
    item: UploadQueueItem,
    useAltText: string | undefined
  ): Promise<UploadedStudyImage | null> => {
    const controller = new AbortController();
    controllersRef.current.set(item.localId, controller);

    setQueue((prev) =>
      prev.map((q) =>
        q.localId === item.localId
          ? { ...q, status: "uploading", progress: 4, error: null }
          : q
      )
    );

    try {
      const uploaded = await uploadStudyImage(userId, item.file, {
        highDetail,
        altText: useAltText,
        signal: controller.signal,
        onProgress: (percent) => {
          setQueue((prev) =>
            prev.map((q) =>
              q.localId === item.localId ? { ...q, progress: percent } : q
            )
          );
        },
      });

      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? {
                ...q,
                status: "done",
                progress: 100,
                error: null,
                result: uploaded,
              }
            : q
        )
      );

      return uploaded;
    } catch (err) {
      if (isUploadAbortError(err)) {
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? {
                  ...q,
                  status: "cancelled",
                  progress: 0,
                  error: "Upload cancelled.",
                }
              : q
          )
        );
        return null;
      }

      const message = getFriendlyErrorMessage(
        err,
        "Unable to upload image. Please retry."
      );
      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? {
                ...q,
                status: "error",
                needsReselect: err instanceof ImageFileReadError,
                progress: 0,
                error: message,
              }
            : q
        )
      );
      return null;
    } finally {
      controllersRef.current.delete(item.localId);
    }
  };

  const handleRetrySingleItem = async (localId: string) => {
    if (batchUploading) return;
    const item = queueRef.current.find((q) => q.localId === localId);
    if (!item || item.status === "preparing" || item.needsReselect || item.status === "uploading" || item.status === "done") return;

    setBatchUploading(true);
    try {
      const singleAlt =
        queueRef.current.length === 1 ? altText.trim() || undefined : undefined;
      const uploaded = await uploadSingleItem(item, singleAlt);
      if (uploaded) {
        void refreshLibrary();
        // If every item in the queue is now done, insert & close cleanly
        const snapshot = queueRef.current;
        const allDone = snapshot.every(
          (q) => q.localId === localId || (q.status === "done" && q.result)
        );
        if (allDone) {
          const selections: ImageSelection[] = [];
          for (const q of snapshot) {
            const res = q.localId === localId ? uploaded : q.result;
            if (!res) continue;
            selections.push({
              imageId: res.imageId,
              alt:
                snapshot.length === 1 ? altText.trim() || undefined : undefined,
              width: res.width,
              height: res.height,
            });
          }

          if (selections.length === 1 && uploaded.deduplicated) {
            notifyInfo("Reused matching image from your library (0 B added).");
          } else {
            notifySuccess(
              selections.length === 1
                ? `Image compressed (${formatBytes(uploaded.originalByteSize)} → ${formatBytes(uploaded.byteSize)}) and inserted.`
                : `Inserted ${selections.length} images.`
            );
          }
          emitSelectionsAndClose(selections);
        }
      }
    } finally {
      setBatchUploading(false);
    }
  };

  const handleUploadAll = async () => {
    if (batchUploading) return;
    const snapshot = queueRef.current;
    if (snapshot.length === 0) return;
    if (snapshot.some((q) => q.status === "preparing")) return;
    if (snapshot.some((q) => q.needsReselect)) {
      setNotice("Select the unavailable files again before uploading.");
      return;
    }

    const pendingItems = snapshot.filter((q) => q.status !== "done");
    if (pendingItems.length === 0) {
      const readySelections: ImageSelection[] = snapshot
        .filter((q) => q.result)
        .map((q) => ({
          imageId: q.result!.imageId,
          alt: snapshot.length === 1 ? altText.trim() || undefined : undefined,
          width: q.result!.width,
          height: q.result!.height,
        }));
      emitSelectionsAndClose(readySelections);
      return;
    }

    setBatchUploading(true);
    setNotice(null);

    const resultsByLocalId = new Map<string, UploadedStudyImage>();
    for (const existing of snapshot) {
      if (existing.status === "done" && existing.result) {
        resultsByLocalId.set(existing.localId, existing.result);
      }
    }

    let failedCount = 0;
    let deduplicatedCount = 0;

    try {
      const singleAlt =
        snapshot.length === 1 ? altText.trim() || undefined : undefined;

      for (const item of pendingItems) {
        // Re-check item is still in queue before starting
        if (!queueRef.current.some((q) => q.localId === item.localId)) {
          continue;
        }
        const uploaded = await uploadSingleItem(item, singleAlt);
        if (uploaded) {
          resultsByLocalId.set(item.localId, uploaded);
          if (uploaded.deduplicated) deduplicatedCount += 1;
        } else {
          failedCount += 1;
        }
      }

      if (resultsByLocalId.size > 0) {
        void refreshLibrary();
      }

      if (failedCount === 0 && resultsByLocalId.size > 0) {
        const orderedSelections: ImageSelection[] = [];
        for (const item of snapshot) {
          const res = resultsByLocalId.get(item.localId);
          if (res) {
            orderedSelections.push({
              imageId: res.imageId,
              alt:
                snapshot.length === 1 ? altText.trim() || undefined : undefined,
              width: res.width,
              height: res.height,
            });
          }
        }

        if (orderedSelections.length === 1) {
          const only = resultsByLocalId.get(snapshot[0]!.localId)!;
          if (only.deduplicated) {
            notifyInfo("Reused matching image from your library (0 B added).");
          } else {
            notifySuccess(
              `Image compressed (${formatBytes(only.originalByteSize)} → ${formatBytes(
                only.byteSize
              )}) and inserted.`
            );
          }
        } else {
          notifySuccess(
            `Uploaded & inserted ${orderedSelections.length} images${
              deduplicatedCount > 0 ? ` (${deduplicatedCount} reused)` : ""
            }.`
          );
        }

        emitSelectionsAndClose(orderedSelections);
      }
    } finally {
      setBatchUploading(false);
    }
  };

  const handleInsertCompletedOnly = () => {
    const doneItems = queue.filter((q) => q.status === "done" && q.result);
    if (doneItems.length === 0) return;
    emitSelectionsAndClose(
      doneItems.map((q) => ({
        imageId: q.result!.imageId,
        alt: queue.length === 1 ? altText.trim() || undefined : undefined,
        width: q.result!.width,
        height: q.result!.height,
      }))
    );
  };

  const handleConfirmDeleteLibraryImage = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    const res = await deleteStudyImageAction(target.id);
    if (!res.ok) {
      return res;
    }

    await evictLocalStudyImage(userId, target.id);
    setLibraryImages((prev) => prev.filter((img) => img.id !== target.id));
    setUsage((prev) =>
      prev
        ? {
            ...prev,
            usedBytes: Math.max(0, prev.usedBytes - target.sizeBytes),
            imageCount: Math.max(0, prev.imageCount - 1),
          }
        : prev
    );
    setPendingDelete(null);
    notifySuccess("Image deleted permanently", {
      description: `Freed ${formatBytes(res.data?.freedBytes ?? target.sizeBytes)} from private storage.`,
    });
  };

  const quotaBytes = usage?.quotaBytes ?? getUserImageQuotaBytes();
  const usedBytes = usage?.usedBytes ?? 0;
  const usedPct = Math.min(100, Math.round((usedBytes / quotaBytes) * 100));
  const activeMaxStoredBytes = highDetail
    ? HIGH_DETAIL_MAX_STORED_IMAGE_BYTES
    : DEFAULT_MAX_STORED_IMAGE_BYTES;

  const doneCount = queue.filter((q) => q.status === "done").length;
  const preparing = queue.some((q) => q.status === "preparing");
  const needsReselect = queue.some((q) => q.needsReselect);
  const pendingOrRetryCount = queue.filter((q) => q.status !== "done").length;
  const hasFailures = queue.some(
    (q) => q.status === "error" || q.status === "cancelled"
  );

  return (
    <>
      <Dialog open={open} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="w-[calc(100%-1.5rem)] min-w-0 max-w-xl grid-cols-[minmax(0,1fr)] p-4 sm:p-6 [&>button]:right-2 [&>button]:top-2 [&>button]:h-11 [&>button]:w-11">
          <DialogHeader className="min-w-0 pr-10">
            <DialogTitle className="flex min-w-0 items-start gap-2 text-[24px] leading-tight sm:text-[32px]">
              <UploadIcon
                className="mt-1 h-5 w-5 shrink-0 text-brand-text"
                aria-hidden="true"
              />
              <span className="min-w-0 break-words">{title}</span>
            </DialogTitle>
            <DialogDescription className="sr-only">
              Upload or select an image from your library.
            </DialogDescription>
          </DialogHeader>

          {/* Private R2 Storage Quota Meter */}
          <div className="rounded-[12px] border border-border bg-surface-subtle px-3.5 py-2.5">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
              <span className="text-muted-foreground">
                Private image storage
              </span>
              <span className="min-w-0 font-medium tabular-nums text-foreground">
                {formatBytes(usedBytes)} / {formatBytes(quotaBytes)} ({usedPct}%)
              </span>
            </div>
            <div className="mt-1.5 h-0.5 w-full overflow-hidden rounded-full bg-border">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-200",
                  usedPct >= 90 ? "bg-destructive" : "bg-brand"
                )}
                style={{ width: `${usedPct}%` }}
              />
            </div>
          </div>

          <Tabs
            value={tab}
            onValueChange={(v) => setTab(v as "upload" | "library")}
            className="mt-1 min-w-0"
          >
            <TabsList className="grid w-full min-w-0 grid-cols-2 gap-2">
              <TabsTrigger value="upload" className="gap-1.5 text-xs sm:text-sm">
                <UploadIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Upload new
              </TabsTrigger>
              <TabsTrigger value="library" className="gap-1.5 text-xs sm:text-sm">
                <Library className="h-3.5 w-3.5" aria-hidden="true" />
                My library ({libraryImages.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="upload" className="mt-4 min-w-0 space-y-4">
              <input
                ref={reselectInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                aria-label="Select the unavailable image again"
                onChange={async (event) => {
                  const input = event.currentTarget;
                  const file = input.files?.[0];
                  const item = queueRef.current.find((q) => q.localId === reselectItemRef.current);
                  try {
                    if (!file || !item) return;
                    const previewUrl = URL.createObjectURL(file);
                    previewUrlsRef.current.add(previewUrl);
                    URL.revokeObjectURL(item.previewUrl);
                    previewUrlsRef.current.delete(item.previewUrl);
                    const replacement: UploadQueueItem = { ...item, file, previewUrl, status: "preparing", needsReselect: false, error: null, result: null, progress: 0 };
                    setQueue((prev) => prev.map((q) => q.localId === item.localId ? replacement : q));
                    await prepareQueueItem(replacement);
                  } finally {
                    input.value = "";
                    reselectItemRef.current = null;
                  }
                }}
              />
              {/* Drop zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!batchUploading && !preparing) setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  if (batchUploading || preparing) return;
                  void enqueueFiles(Array.from(e.dataTransfer.files));
                }}
                onClick={() => !batchUploading && !preparing && fileInputRef.current?.click()}
                role="button"
                aria-disabled={batchUploading || preparing}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    if (!batchUploading && !preparing) fileInputRef.current?.click();
                  }
                }}
                className={cn(
                  "flex flex-col items-center justify-center rounded-[12px] border-2 border-dashed p-5 text-center transition-colors cursor-pointer",
                  dragging
                    ? "border-brand"
                    : "border-border-strong bg-surface-subtle hover:border-brand/60",
                  (batchUploading || preparing) && "pointer-events-none opacity-60"
                )}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple={allowMultiple}
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={async (event) => {
                    const input = event.currentTarget;
                    const files = Array.from(input.files ?? []);
                    try { await enqueueFiles(files); }
                    finally { input.value = ""; }
                  }}
                />

                <UploadIcon
                  className="mb-2.5 h-8 w-8 text-brand-text"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium text-foreground">
                  {allowMultiple
                    ? "Drop images here or click to browse"
                    : "Drop an image here or click to browse"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  JPG, PNG, or WebP · Max {formatLimitBytes(MAX_RAW_UPLOAD_BYTES)}{" "}
                  file · Saved up to {formatLimitBytes(activeMaxStoredBytes)}
                  {highDetail ? " (high-detail)" : " (auto-compressed)"}
                  {allowMultiple
                    ? ` · Up to ${effectiveMax} remaining slot${effectiveMax === 1 ? "" : "s"}`
                    : ""}
                </p>
              </div>

              {notice ? (
                <p
                  role="status"
                  className="rounded-[12px] border border-border bg-surface-subtle px-3 py-2 text-xs text-muted-foreground"
                >
                  {notice}
                </p>
              ) : null}

              {/* Queued / Uploading / Failed Preview List */}
              {queue.length > 0 ? (
                <div className="max-h-56 space-y-2 overflow-y-auto pr-0.5">
                  {queue.map((item) => (
                    <div
                      key={item.localId}
                      className={cn(
                        "flex min-w-0 items-center gap-3 rounded-[12px] border p-2.5 transition-colors",
                        (item.status === "error" || item.status === "cancelled") && "flex-wrap",
                        item.status === "error" || item.status === "cancelled"
                          ? "border-destructive/40"
                          : item.status === "done"
                            ? "border-emerald-500/30 bg-emerald-500/5"
                            : "border-border bg-surface-subtle"
                      )}
                    >
                      {/* Rounded preview thumbnail */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="h-12 w-12 shrink-0 rounded-[12px] border border-border object-cover bg-muted"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 flex-col items-start gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                          <p className="w-full min-w-0 truncate text-xs font-medium text-foreground sm:w-auto sm:flex-1" title={item.file.name}>
                            {item.file.name}
                          </p>
                          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                            {item.result
                              ? `${formatBytes(item.file.size)} → ${formatBytes(item.result.byteSize)}`
                              : formatBytes(item.file.size)}
                          </span>
                        </div>

                        {item.status === "preparing" ? (
                          <p role="status" className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            Reading image...
                          </p>
                        ) : item.status === "uploading" ? (
                          <div className="mt-1.5 space-y-1">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                              <span className="inline-flex items-center gap-1">
                                <Loader2
                                  className="h-3 w-3 animate-spin text-brand-text"
                                  aria-hidden="true"
                                />
                                {item.progress < 18
                                  ? "Optimizing..."
                                  : item.progress < 90
                                    ? "Uploading to R2..."
                                    : "Verifying..."}
                              </span>
                              <span className="tabular-nums">
                                {item.progress}%
                              </span>
                            </div>
                            <div className="h-0.5 w-full overflow-hidden rounded-full bg-border">
                              <div
                                className="h-full rounded-full bg-brand transition-all duration-150"
                                style={{ width: `${item.progress}%` }}
                              />
                            </div>
                          </div>
                        ) : item.status === "done" ? (
                          <p className="mt-1 inline-flex items-center gap-1 text-xs text-success-text">
                            <CheckCircle2
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            {item.result?.deduplicated
                              ? "Reused from library (0 B added)"
                              : "Ready to insert"}
                          </p>
                        ) : item.status === "error" ||
                          item.status === "cancelled" ? (
                          <p
                            role="alert"
                            className="mt-1 inline-flex items-start gap-1 text-xs text-destructive-text"
                          >
                            <AlertCircle
                              className="mt-0.5 h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span className="break-words">{item.error}</span>
                          </p>
                        ) : (
                          <p className="mt-1 text-xs text-muted-foreground">
                            Queued · Auto-compresses to under{" "}
                            {formatLimitBytes(activeMaxStoredBytes)} on upload
                          </p>
                        )}
                      </div>

                      {/* Per-item action button: Cancel / Retry / Remove */}
                      <div className={cn("flex shrink-0 items-center gap-1", (item.status === "error" || item.status === "cancelled") && "w-full flex-wrap justify-end")}>
                        {item.status === "preparing" || item.status === "uploading" ? (
                          <Button
                            type="button"
                            variant="cancel"
                            size="sm"
                            className="h-11 px-2.5 text-xs"
                            onClick={() => cancelQueueItem(item.localId)}
                          >
                            Cancel
                          </Button>
                        ) : item.status === "error" ||
                          item.status === "cancelled" ? (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-11 gap-1 px-2.5 text-xs"
                              disabled={batchUploading}
                              onClick={() => {
                                if (item.needsReselect) {
                                  reselectItemRef.current = item.localId;
                                  reselectInputRef.current?.click();
                                } else {
                                  void handleRetrySingleItem(item.localId);
                                }
                              }}
                            >
                              <RotateCw
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                              {item.needsReselect ? "Select again" : "Retry"}
                            </Button>
                            <button
                              type="button"
                              onClick={() => removeQueueItem(item.localId)}
                              disabled={batchUploading}
                              aria-label={`Remove ${item.file.name}`}
                              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-destructive-text hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => removeQueueItem(item.localId)}
                            disabled={batchUploading}
                            aria-label={`Remove ${item.file.name}`}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-destructive-text hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              {queue.length <= 1 ? (
                <div className="space-y-2">
                  <Label htmlFor="study-img-alt">
                    Alternative text (optional)
                  </Label>
                  <Input
                    id="study-img-alt"
                    value={altText}
                    onChange={(e) => setAltText(e.target.value)}
                    placeholder="Describe the diagram or photo for accessibility"
                    maxLength={300}
                    disabled={batchUploading}
                  />
                </div>
              ) : null}

              <div className="flex min-w-0 items-center justify-between gap-3 rounded-[12px] border border-border bg-surface-subtle px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-foreground">
                    High-detail scientific diagram mode
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Uses higher resolution &amp; a larger saved limit (up to{" "}
                    {formatLimitBytes(HIGH_DETAIL_MAX_STORED_IMAGE_BYTES)} vs{" "}
                    {formatLimitBytes(DEFAULT_MAX_STORED_IMAGE_BYTES)} standard)
                    to keep dense anatomy, histology, or chart labels sharp.
                  </p>
                </div>
                <Switch
                  checked={highDetail}
                  onCheckedChange={setHighDetail}
                  disabled={batchUploading}
                  aria-label="Enable high-detail diagram compression"
                />
              </div>

              <ModalActionFooter
                layout={!batchUploading && doneCount > 0 && hasFailures ? "auto" : "pair"}
                className="pt-1 max-[359px]:grid-cols-1 [&>*]:min-w-0 [&>*]:whitespace-normal [&>*]:h-auto [&>*]:min-h-11 [&>*]:py-2"
              >
                {batchUploading ? (
                  <Button
                    type="button"
                    variant="cancel"
                    onClick={abortAllActiveUploads}
                  >
                    Cancel upload
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="cancel"
                    onClick={() => handleDialogOpenChange(false)}
                  >
                    Cancel
                  </Button>
                )}

                {!batchUploading && doneCount > 0 && hasFailures ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleInsertCompletedOnly}
                  >
                    Insert {doneCount} uploaded
                  </Button>
                ) : null}

                <Button
                  type="button"
                  onClick={() => void handleUploadAll()}
                  disabled={queue.length === 0 || batchUploading || preparing || needsReselect}
                  loading={batchUploading}
                  loadingText="Uploading..."
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {preparing ? "Reading images..." : needsReselect ? "Select files again" : hasFailures && pendingOrRetryCount > 0
                    ? `Retry failed (${pendingOrRetryCount})`
                    : queue.length > 1
                      ? `Upload & insert ${queue.length} images`
                      : "Insert image"}
                </Button>
              </ModalActionFooter>
            </TabsContent>

            <TabsContent value="library" className="mt-4 min-w-0">
              {libraryLoading ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="folio-skeleton h-32 rounded-[12px]" />
                  ))}
                </div>
              ) : libraryImages.length === 0 ? (
                <div className="rounded-[12px] border border-border bg-surface-subtle p-8 text-center">
                  <p className="text-sm font-medium text-foreground">
                    No uploaded images yet
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Upload your first diagram or visual reference to reuse it
                    across reviewers, flashcards, and quizzes without using
                    extra storage.
                  </p>
                </div>
              ) : (
                <div className="grid max-h-72 grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3">
                  {libraryImages.map((img) => (
                    <LibraryThumbnail
                      key={img.id}
                      userId={userId}
                      image={img}
                      onSelect={() => {
                        emitSelectionsAndClose([
                          {
                            imageId: img.id,
                            alt: img.altText || undefined,
                            width: img.width || undefined,
                            height: img.height || undefined,
                          },
                        ]);
                      }}
                      onRequestDelete={() => setPendingDelete(img)}
                    />
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(next) => {
          if (!next) setPendingDelete(null);
        }}
        tone="destructive"
        icon={DeleteIcon}
        title="Delete image permanently?"
        description={
          pendingDelete ? (
            <>
              This permanently removes{" "}
              <strong className="font-medium text-foreground">
                {pendingDelete.altText ||
                  pendingDelete.originalFilename ||
                  "this image"}
              </strong>{" "}
              ({formatBytes(pendingDelete.sizeBytes)}) from your private
              Cloudflare R2 storage. Deletion is blocked if the image is still
              used in any reviewer, flashcard, or quiz question.
            </>
          ) : null
        }
        confirmLabel="Delete image"
        loadingLabel="Deleting..."
        onConfirm={handleConfirmDeleteLibraryImage}
      />
    </>
  );
}
