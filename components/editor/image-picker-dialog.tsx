"use client";

import * as React from "react";
import { Check, ImagePlus, Library, Loader2, Upload } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  listMyStudyImagesAction,
  type StorageUsageSummary,
} from "@/features/images/actions";
import {
  resolveStudyImageUrl,
  uploadStudyImage,
  type UploadedStudyImage,
} from "@/lib/images/storage";
import { formatBytes, getUserImageQuotaBytes } from "@/lib/images/config";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";
import { notifyInfo, notifySuccess } from "@/lib/ui/toast";
import { cn } from "@/lib/utils";
import type { StudyImageRow } from "@/types/database";

interface ImagePickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  onSelectImage: (selection: {
    imageId: string;
    alt?: string;
    width?: number;
    height?: number;
  }) => void;
  title?: string;
}

function LibraryThumbnail({
  userId,
  image,
  onSelect,
}: {
  userId: string;
  image: StudyImageRow;
  onSelect: () => void;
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

  return (
    <button
      type="button"
      onClick={onSelect}
      className="group relative flex flex-col overflow-hidden rounded-2xl border border-border bg-surface-subtle text-left transition-colors hover:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="aspect-[4/3] w-full overflow-hidden bg-muted flex items-center justify-center">
        {src ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={src}
            alt={image.alt_text || "Uploaded study image"}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="folio-skeleton h-full w-full" />
        )}
      </div>
      <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[11px] text-muted-foreground">
        <span className="truncate font-medium text-foreground">
          {image.alt_text || `${image.width}×${image.height}`}
        </span>
        <span className="shrink-0">{formatBytes(image.byte_size)}</span>
      </div>
    </button>
  );
}

export function ImagePickerDialog({
  open,
  onOpenChange,
  userId,
  onSelectImage,
  title = "Insert image",
}: ImagePickerDialogProps) {
  const [tab, setTab] = React.useState<"upload" | "library">("upload");
  const [file, setFile] = React.useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [altText, setAltText] = React.useState("");
  const [highDetail, setHighDetail] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [dragging, setDragging] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [libraryLoading, setLibraryLoading] = React.useState(false);
  const [libraryImages, setLibraryImages] = React.useState<StudyImageRow[]>([]);
  const [usage, setUsage] = React.useState<StorageUsageSummary | null>(null);

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const previewUrlRef = React.useRef<string | null>(null);

  // Revoke any active object URL when component unmounts
  React.useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  const resetUploadForm = React.useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
    setFile(null);
    setAltText("");
    setHighDetail(false);
    setError(null);
    setProgress(0);
    setDragging(false);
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

  const handleDialogOpenChange = (next: boolean) => {
    if (uploading) return;
    if (!next) {
      resetUploadForm();
    } else {
      setLibraryLoading(true);
    }
    onOpenChange(next);
  };

  const handleFilePicked = (picked: File | null | undefined) => {
    if (!picked) return;
    setError(null);
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    const url = URL.createObjectURL(picked);
    previewUrlRef.current = url;
    setPreviewUrl(url);
    setFile(picked);
  };

  const handleUpload = async () => {
    if (!file || uploading) return;
    setUploading(true);
    setError(null);
    setProgress(5);

    try {
      const uploaded: UploadedStudyImage = await uploadStudyImage(userId, file, {
        highDetail,
        altText: altText.trim() || undefined,
        onProgress: setProgress,
      });

      if (uploaded.deduplicated) {
        notifyInfo("Reused matching image from your library (0 B added).");
      } else {
        notifySuccess(
          `Image compressed (${formatBytes(uploaded.originalByteSize)} → ${formatBytes(
            uploaded.byteSize
          )}) and added.`
        );
      }

      onSelectImage({
        imageId: uploaded.imageId,
        alt: altText.trim() || undefined,
        width: uploaded.width,
        height: uploaded.height,
      });
      onOpenChange(false);
    } catch (err) {
      setError(
        getFriendlyErrorMessage(err, "Unable to upload image. Please try again.")
      );
    } finally {
      setUploading(false);
    }
  };

  const quotaBytes = usage?.quotaBytes ?? getUserImageQuotaBytes();
  const usedBytes = usage?.usedBytes ?? 0;
  const usedPct = Math.min(100, Math.round((usedBytes / quotaBytes) * 100));

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ImagePlus className="h-5 w-5 text-brand-text" aria-hidden="true" />
            {title}
          </DialogTitle>
          <DialogDescription>
            Images are automatically compressed in your browser (JPEG, PNG, or WebP) and stored privately for your account.
          </DialogDescription>
        </DialogHeader>

        {/* Quota bar */}
        <div className="rounded-2xl border border-border bg-surface-subtle px-3.5 py-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Private image storage</span>
            <span className="font-medium text-foreground">
              {formatBytes(usedBytes)} / {formatBytes(quotaBytes)} ({usedPct}%)
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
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
          className="mt-1"
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="upload" className="gap-1.5">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Upload new
            </TabsTrigger>
            <TabsTrigger value="library" className="gap-1.5">
              <Library className="h-3.5 w-3.5" aria-hidden="true" />
              My library ({libraryImages.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="upload" className="mt-4 space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) handleFilePicked(dropped);
              }}
              onClick={() => !uploading && fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={cn(
                "flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition-colors cursor-pointer",
                dragging
                  ? "border-brand bg-brand-soft/40"
                  : "border-border-strong bg-surface-subtle hover:border-brand/60"
              )}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => handleFilePicked(e.target.files?.[0])}
              />

              {previewUrl && file ? (
                <div className="space-y-2.5 w-full">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt="Selected upload preview"
                    className="mx-auto max-h-44 rounded-xl border border-border object-contain"
                  />
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">{file.name}</span>{" "}
                    ({formatBytes(file.size)}) · Click to choose a different file
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-soft text-brand-text mb-2.5">
                    <Upload className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-medium text-foreground">
                    Drop an image here or click to browse
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    JPEG, PNG, or WebP · Automatically optimized to ~100–200 KB
                  </p>
                </>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="study-img-alt">Alternative text (optional)</Label>
              <Input
                id="study-img-alt"
                value={altText}
                onChange={(e) => setAltText(e.target.value)}
                placeholder="Describe the diagram or photo for accessibility"
                maxLength={300}
                disabled={uploading}
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface-subtle px-3.5 py-2.5">
              <div>
                <p className="text-xs font-medium text-foreground">
                  High-detail diagram mode
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Keeps finer labels crisp for dense charts or anatomy figures (up to ~450 KB).
                </p>
              </div>
              <Switch
                checked={highDetail}
                onCheckedChange={setHighDetail}
                disabled={uploading}
                aria-label="Enable high-detail diagram compression"
              />
            </div>

            {uploading ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-text" />
                    {progress < 45
                      ? "Optimizing image..."
                      : progress < 85
                        ? "Uploading privately..."
                        : "Finalizing..."}
                  </span>
                  <span>{progress}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-brand transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            ) : null}

            {error ? (
              <p
                role="alert"
                className="rounded-xl border border-destructive/30 bg-destructive-soft px-3 py-2 text-xs text-destructive-text"
              >
                {error}
              </p>
            ) : null}

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={uploading}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleUpload}
                disabled={!file || uploading}
                loading={uploading}
                loadingText="Uploading..."
              >
                <Check className="h-4 w-4" aria-hidden="true" />
                Insert image
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="library" className="mt-4">
            {libraryLoading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="folio-skeleton h-32 rounded-2xl" />
                ))}
              </div>
            ) : libraryImages.length === 0 ? (
              <div className="rounded-2xl border border-border bg-surface-subtle p-8 text-center">
                <p className="text-sm font-medium text-foreground">
                  No uploaded images yet
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Upload your first diagram or visual reference to reuse it across reviewers, flashcards, and quizzes without using extra storage.
                </p>
              </div>
            ) : (
              <div className="grid max-h-72 grid-cols-2 sm:grid-cols-3 gap-3 overflow-y-auto pr-1">
                {libraryImages.map((img) => (
                  <LibraryThumbnail
                    key={img.id}
                    userId={userId}
                    image={img}
                    onSelect={() => {
                      onSelectImage({
                        imageId: img.id,
                        alt: img.alt_text || undefined,
                        width: img.width,
                        height: img.height,
                      });
                      onOpenChange(false);
                    }}
                  />
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
