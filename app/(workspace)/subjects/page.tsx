"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowUpDown, Check, Plus, X } from "lucide-react";
import {
  DeleteIcon,
  DiscardIcon,
  SearchIcon,
  SubjectsIcon,
} from "@/components/icons/folion-icons";
import { useCatalog } from "@/components/providers/workspace-provider";
import { useLocalStudy } from "@/hooks/use-local-study";
import {
  createSubjectAction,
  deleteSubjectAction,
  updateSubjectAction,
} from "@/lib/offline/study-actions";
import { invalidateCatalogCache } from "@/lib/cache/indexed-db";
import { uploadStudyImage, isUploadAbortError } from "@/lib/images/storage";
import { subjectInputSchema } from "@/lib/validation/schemas";
import { hasDuplicateByKey } from "@/lib/validation/duplicates";
import { useBeforeUnloadWarning } from "@/hooks/use-unsaved-changes";
import { useBackNavigationLayer } from "@/hooks/use-back-navigation-layer";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import type { z } from "zod";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SubjectGridSkeleton } from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  IncrementalListFooter,
  useIncrementalList,
} from "@/components/ui/incremental-list";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SubjectCard,
  type SubjectCardItem,
} from "@/components/subjects/subject-card";
import {
  SubjectCoverField,
  createInitialCoverDraft,
  type SubjectCoverDraft,
} from "@/components/subjects/subject-cover-field";
import { SubjectColorField } from "@/components/subjects/subject-color-field";
import {
  removeSubjectColor,
  setSubjectColor,
} from "@/lib/storage/local-store";
import { normalizeSubjectHexColor } from "@/lib/subjects/colors";
import {
  CARD_GRID_GAP_CLASS,
  PAGE_STACK_CLASS,
  PageHeader,
  PRIMARY_ACTION_BUTTON_CLASS,
} from "@/components/layout/page-header";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type SubjectFormInput = z.input<typeof subjectInputSchema>;

type SubjectSortMode = "default" | "recent" | "name" | "topics" | "questions";

const SUBJECT_SORT_OPTIONS: ReadonlyArray<{
  id: SubjectSortMode;
  label: string;
}> = [
  { id: "default", label: "Default order" },
  { id: "recent", label: "Recently active" },
  { id: "name", label: "Name (A–Z)" },
  { id: "topics", label: "Most topics" },
  { id: "questions", label: "Most questions" },
];

const ACCENT_TINTS = [
  "text-brand-text",
  "text-highlight-text",
  "text-success-text",
];

function SubjectsContent() {
  const searchParams = useSearchParams();
  const autoNew = searchParams.get("new") === "1";

  const {
    userId,
    catalog,
    loading,
    refreshCatalog,
    topicsBySubject,
    reviewerCountBySubject,
    questionCountBySubject,
  } = useCatalog();

  const [filter, setFilter] = React.useState("");
  const [dialogOpen, setDialogOpen] = React.useState(autoNew);
  const [discardDialogOpen, setDiscardDialogOpen] = React.useState(false);
  const [editingSubject, setEditingSubject] =
    React.useState<SubjectCardItem | null>(null);
  const [deleteTarget, setDeleteTarget] =
    React.useState<SubjectCardItem | null>(null);
  const [coverDraft, setCoverDraft] = React.useState<SubjectCoverDraft>(() =>
    createInitialCoverDraft(null)
  );
  const [selectedColor, setSelectedColor] = React.useState<string | null>(null);
  const [colorPickerOpen, setColorPickerOpen] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState<number | null>(
    null
  );
  const uploadAbortRef = React.useRef<AbortController | null>(null);
  const previewUrlRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    previewUrlRef.current = coverDraft.pendingPreviewUrl;
  }, [coverDraft.pendingPreviewUrl]);

  React.useEffect(() => {
    return () => {
      uploadAbortRef.current?.abort();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const resetCoverDraft = React.useCallback(
    (subject?: SubjectCardItem | null) => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
      setUploadProgress(null);
      setCoverDraft(createInitialCoverDraft(subject));
    },
    []
  );

  const form = useForm<SubjectFormInput>({
    resolver: zodResolver(subjectInputSchema),
    defaultValues: { name: "", description: "" },
  });

  const watchedName = useWatch({ control: form.control, name: "name" });
  const watchedDescription = useWatch({
    control: form.control,
    name: "description",
  });

  const isCoverDirty = React.useMemo(() => {
    const initialImageId = editingSubject?.cover_image_id ?? null;
    const initialX = editingSubject?.cover_position_x ?? 50;
    const initialY = editingSubject?.cover_position_y ?? 50;
    return (
      coverDraft.pendingCompressed !== null ||
      coverDraft.existingImageId !== initialImageId ||
      coverDraft.positionX !== initialX ||
      coverDraft.positionY !== initialY
    );
  }, [coverDraft, editingSubject]);

  const isColorDirty = React.useMemo(() => {
    const initialColor = normalizeSubjectHexColor(editingSubject?.color);
    return normalizeSubjectHexColor(selectedColor) !== initialColor;
  }, [selectedColor, editingSubject]);

  const isFormDirty =
    dialogOpen && (form.formState.isDirty || isCoverDirty || isColorDirty);
  useBeforeUnloadWarning(isFormDirty);

  const openCreate = React.useCallback(() => {
    setEditingSubject(null);
    form.reset({ name: "", description: "" });
    resetCoverDraft(null);
    setSelectedColor(null);
    setColorPickerOpen(false);
    setDialogOpen(true);
  }, [form, resetCoverDraft]);

  const openEdit = (subject: SubjectCardItem) => {
    setEditingSubject(subject);
    form.reset({
      name: subject.name,
      description: subject.description ?? "",
    });
    resetCoverDraft(subject);
    setSelectedColor(normalizeSubjectHexColor(subject.color));
    setColorPickerOpen(false);
    setDialogOpen(true);
  };

  const requestCloseForm = (): "close" | "stay" => {
    if (form.formState.isSubmitting) return "stay";
    if (colorPickerOpen) {
      setColorPickerOpen(false);
      return "stay";
    }
    if (form.formState.isDirty || isCoverDirty || isColorDirty) {
      setDiscardDialogOpen(true);
      return "stay";
    }
    resetCoverDraft(null);
    setSelectedColor(null);
    setDialogOpen(false);
    return "close";
  };

  useBackNavigationLayer(dialogOpen, () => {
    if (colorPickerOpen) {
      setColorPickerOpen(false);
      return "stay";
    }
    if (discardDialogOpen) {
      setDiscardDialogOpen(false);
      return "stay";
    }
    return requestCloseForm();
  });

  const onSubmit = async (values: SubjectFormInput) => {
    if (
      hasDuplicateByKey(
        values.name,
        catalog?.subjects ?? [],
        (s) => s.name,
        editingSubject?.id
      )
    ) {
      const msg = `A subject named "${values.name.trim()}" already exists.`;
      form.setError("name", { type: "manual", message: msg });
      return;
    }
    try {
      let finalCoverImageId = coverDraft.existingImageId;

      if (coverDraft.pendingCompressed) {
        const controller = new AbortController();
        uploadAbortRef.current = controller;
        setUploadProgress(10);
        try {
          const uploaded = await uploadStudyImage(
            userId,
            coverDraft.pendingCompressed.blob,
            {
              precompressed: coverDraft.pendingCompressed,
              originalFilename: coverDraft.pendingFilename ?? undefined,
              altText: values.name?.trim()
                ? `${values.name.trim().slice(0, 260)} cover`
                : "Subject cover",
              onProgress: (pct) => setUploadProgress(pct),
              signal: controller.signal,
            }
          );
          finalCoverImageId = uploaded.imageId;
        } finally {
          uploadAbortRef.current = null;
          setUploadProgress(null);
        }
      }

      const normalizedColor = normalizeSubjectHexColor(selectedColor);
      const payload: SubjectFormInput = {
        name: values.name,
        description: values.description,
        color: normalizedColor,
        cover_image_id: finalCoverImageId,
        cover_position_x: finalCoverImageId ? coverDraft.positionX : 50,
        cover_position_y: finalCoverImageId ? coverDraft.positionY : 50,
      };

      const res = editingSubject
        ? await updateSubjectAction(editingSubject.id, payload)
        : await createSubjectAction(payload);

      if (!res.ok) {
        if (res.error.toLowerCase().includes("already exists")) {
          form.setError("name", { type: "manual", message: res.error });
        } else {
          notifyError(
            editingSubject ? "Unable to update subject" : "Unable to create subject",
            res.error
          );
        }
        return;
      }

      const savedSubjectId = editingSubject?.id ?? res.data?.id;
      if (savedSubjectId) {
        setSubjectColor(userId, savedSubjectId, normalizedColor);
      }

      await invalidateCatalogCache(userId);
      await refreshCatalog();
      notifySuccess(editingSubject ? "Subject updated" : "Subject created", {
        description: editingSubject
          ? "Your changes have been saved."
          : "You can now add topics, notes, and questions.",
      });
      form.reset({ name: values.name, description: values.description });
      resetCoverDraft(null);
      setSelectedColor(null);
      setColorPickerOpen(false);
      setDialogOpen(false);
    } catch (err) {
      if (isUploadAbortError(err)) return;
      notifyError("Unable to save subject", err);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const res = await deleteSubjectAction(deleteTarget.id);
    if (!res.ok) {
      return res;
    }
    removeSubjectColor(userId, deleteTarget.id);
    await invalidateCatalogCache(userId);
    await refreshCatalog();
    notifySuccess("Subject deleted", {
      description: `"${deleteTarget.name}" and its contents were permanently removed.`,
    });
    setDeleteTarget(null);
  };

  const study = useLocalStudy();
  const [sortMode, setSortMode] = React.useState<SubjectSortMode>("default");

  const filteredSubjects = React.useMemo(() => {
    const subjects = catalog?.subjects ?? [];
    const q = filter.trim().toLowerCase();
    const matched = !q
      ? [...subjects]
      : subjects.filter((subject) => {
          if (
            subject.name.toLowerCase().includes(q) ||
            (subject.description ?? "").toLowerCase().includes(q)
          ) {
            return true;
          }
          const topics = topicsBySubject.get(subject.id) ?? [];
          return topics.some((t) => t.name.toLowerCase().includes(q));
        });

    if (sortMode === "name") {
      matched.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortMode === "topics") {
      matched.sort(
        (a, b) =>
          (topicsBySubject.get(b.id)?.length ?? 0) -
            (topicsBySubject.get(a.id)?.length ?? 0) ||
          a.name.localeCompare(b.name)
      );
    } else if (sortMode === "questions") {
      matched.sort(
        (a, b) =>
          (questionCountBySubject.get(b.id) ?? 0) -
            (questionCountBySubject.get(a.id) ?? 0) ||
          a.name.localeCompare(b.name)
      );
    } else if (sortMode === "recent") {
      const recentRank = new Map<string, number>();
      for (const entry of study.recentSubjects) {
        recentRank.set(entry.subjectId, entry.openedAt);
      }
      matched.sort(
        (a, b) =>
          (recentRank.get(b.id) ?? 0) - (recentRank.get(a.id) ?? 0) ||
          a.name.localeCompare(b.name)
      );
    }

    return matched;
  }, [
    catalog,
    filter,
    sortMode,
    topicsBySubject,
    questionCountBySubject,
    study.recentSubjects,
  ]);

  const subjectsList = useIncrementalList(filteredSubjects, {
    pageSize: 18,
    resetKey: `${filter}|${sortMode}`,
  });

  const deleteTopicCount = deleteTarget
    ? (topicsBySubject.get(deleteTarget.id)?.length ?? 0)
    : 0;
  const deleteReviewerCount = deleteTarget
    ? (reviewerCountBySubject.get(deleteTarget.id) ?? 0)
    : 0;
  const deleteQuestionCount = deleteTarget
    ? (questionCountBySubject.get(deleteTarget.id) ?? 0)
    : 0;

  return (
    <div className={PAGE_STACK_CLASS}>
      <PageHeader
        title="Subjects"
        actions={
          (catalog?.subjects.length ?? 0) > 0 ? (
            <Button data-requires-online onClick={openCreate} className={PRIMARY_ACTION_BUTTON_CLASS}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New subject
            </Button>
          ) : undefined
        }
      />

      <Card>
        <CardContent className="flex items-center justify-between gap-2.5 p-3.5 sm:p-4">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <SearchIcon
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search subjects or topics..."
              aria-label="Search subjects or topics"
              className="h-10 sm:h-9 rounded-full pl-9 pr-8 text-sm"
            />
            {filter ? (
              <button
                type="button"
                onClick={() => setFilter("")}
                aria-label="Clear subject search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-surface-subtle hover:text-foreground transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant={sortMode !== "default" ? "soft" : "outline"}
                  size="sm"
                  aria-label="Sort subjects"
                  className="h-10 sm:h-9 rounded-full px-3 gap-1.5 text-xs"
                >
                  <ArrowUpDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">
                    {SUBJECT_SORT_OPTIONS.find((o) => o.id === sortMode)?.label ??
                      "Sort"}
                  </span>
                  <span className="sm:hidden">Sort</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                {SUBJECT_SORT_OPTIONS.map((opt) => (
                  <DropdownMenuItem
                    key={opt.id}
                    onSelect={() => setSortMode(opt.id)}
                    className="justify-between"
                  >
                    <span>{opt.label}</span>
                    {sortMode === opt.id ? (
                      <Check
                        className="h-3.5 w-3.5 text-brand-text"
                        aria-hidden="true"
                      />
                    ) : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <p className="hidden min-[380px]:block shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
              {filteredSubjects.length}{" "}
              {filteredSubjects.length === 1 ? "subject" : "subjects"}
            </p>
          </div>
        </CardContent>
      </Card>

      {loading && !catalog ? (
        <SubjectGridSkeleton count={6} />
      ) : filteredSubjects.length === 0 ? (
        <EmptyState
          icon={SubjectsIcon}
          title={filter ? "No matching subjects" : "Create your first subject"}
          description={
            filter
              ? `Nothing matched "${filter}".`
              : "Create a subject to organize topics, notes, and questions."
          }
          action={
            filter ? (
              <Button variant="outline" onClick={() => setFilter("")}>
                Clear search
              </Button>
            ) : (
              <Button data-requires-online onClick={openCreate}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New subject
              </Button>
            )
          }
        />
      ) : (
        <div className="space-y-4">
          <div className={cn("grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3", CARD_GRID_GAP_CLASS)}>
            {subjectsList.visibleItems.map((subject, idx) => (
              <SubjectCard
                key={subject.id}
                userId={userId}
                subject={subject}
                topicCount={topicsBySubject.get(subject.id)?.length ?? 0}
                reviewerCount={reviewerCountBySubject.get(subject.id) ?? 0}
                questionCount={questionCountBySubject.get(subject.id) ?? 0}
                accentTintClass={ACCENT_TINTS[idx % ACCENT_TINTS.length]!}
                onEdit={() => openEdit(subject)}
                onDelete={() => setDeleteTarget(subject)}
              />
            ))}
          </div>
          <IncrementalListFooter
            visibleCount={subjectsList.visibleItems.length}
            totalCount={subjectsList.totalCount}
            remainingCount={subjectsList.remainingCount}
            pageSize={subjectsList.pageSize}
            itemLabel="subjects"
            onShowMore={subjectsList.showMore}
            onShowAll={subjectsList.showAll}
          />
        </div>
      )}

      {/* Create / Edit Subject Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            requestCloseForm();
          } else {
            setDialogOpen(true);
          }
        }}
      >
        <DialogContent
          className="max-h-[92dvh] overflow-y-auto"
          onEscapeKeyDown={(event) => {
            if (form.formState.isSubmitting) {
              event.preventDefault();
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {editingSubject ? "Edit subject" : "New subject"}
            </DialogTitle>
            <DialogDescription className="sr-only">
              {editingSubject ? "Edit subject details." : "Create a new subject."}
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(event) => {
              void form.handleSubmit(onSubmit)(event);
            }}
            className="space-y-3.5"
            noValidate
          >
            <div className="space-y-2">
              <Label htmlFor="subj-name">
                Subject name{" "}
                <span className="text-destructive-text" aria-hidden="true">
                  *
                </span>
                <span className="sr-only"> (required)</span>
              </Label>
              <Input
                id="subj-name"
                placeholder="e.g., Cell & Molecular Biology"
                aria-invalid={Boolean(form.formState.errors.name)}
                disabled={form.formState.isSubmitting}
                {...form.register("name")}
              />
              {form.formState.errors.name ? (
                <p className="text-xs text-destructive-text">
                  {form.formState.errors.name.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="subj-desc">Description (optional)</Label>
              <Textarea
                id="subj-desc"
                rows={2}
                placeholder="Scope or exam syllabus summary..."
                aria-invalid={Boolean(form.formState.errors.description)}
                disabled={form.formState.isSubmitting}
                {...form.register("description")}
              />
              {form.formState.errors.description ? (
                <p className="text-xs text-destructive-text">
                  {form.formState.errors.description.message}
                </p>
              ) : null}
            </div>

            <SubjectColorField
              value={selectedColor}
              onChange={setSelectedColor}
              previewTitle={watchedName ?? ""}
              hasCoverImage={Boolean(
                coverDraft.pendingPreviewUrl || coverDraft.existingImageId
              )}
              disabled={form.formState.isSubmitting}
              open={colorPickerOpen}
              onOpenChange={setColorPickerOpen}
            />

            <SubjectCoverField
              userId={userId}
              draft={coverDraft}
              onChange={setCoverDraft}
              previewTitle={watchedName ?? ""}
              previewSubtitle={watchedDescription ?? ""}
              disabled={form.formState.isSubmitting}
              uploadProgress={uploadProgress}
            />

            <DialogFooter>
              <Button
                variant="cancel"
                disabled={form.formState.isSubmitting}
                onClick={requestCloseForm}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                loading={form.formState.isSubmitting}
                loadingText={
                  uploadProgress !== null
                    ? "Uploading..."
                    : editingSubject
                      ? "Saving..."
                      : "Creating..."
                }
              >
                {editingSubject ? "Save changes" : "Create subject"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Unsaved Changes Confirmation */}
      <ConfirmDialog
        open={discardDialogOpen}
        onOpenChange={setDiscardDialogOpen}
        tone="destructive"
        icon={DiscardIcon}
        title="Discard unsaved changes?"
        description="Your edits to this subject have not been saved yet and will be lost if you close this dialog."
        cancelLabel="Keep editing"
        confirmLabel="Discard changes"
        onConfirm={() => {
          form.reset();
          resetCoverDraft(null);
          setSelectedColor(null);
          setColorPickerOpen(false);
          setDialogOpen(false);
        }}
      />

      {/* Delete Subject Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        tone="destructive"
        icon={DeleteIcon}
        title={`Delete subject "${deleteTarget?.name ?? ""}"?`}
        description={
          <>
            This permanently deletes this subject along with{" "}
            <strong className="font-medium text-foreground">
              {deleteTopicCount} {deleteTopicCount === 1 ? "topic" : "topics"},{" "}
              {deleteReviewerCount}{" "}
              {deleteReviewerCount === 1 ? "reviewer note" : "reviewer notes"},
              and {deleteQuestionCount}{" "}
              {deleteQuestionCount === 1 ? "question" : "questions"}
            </strong>
            . This action cannot be undone.
          </>
        }
        confirmLabel="Delete subject"
        loadingLabel="Deleting..."
        onConfirm={confirmDelete}
      />
    </div>
  );
}

export default function SubjectsPage() {
  return (
    <React.Suspense
      fallback={
        <div className={PAGE_STACK_CLASS}>
          <div className="space-y-2">
            <Skeleton className="h-9 w-36" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <SubjectGridSkeleton count={6} />
        </div>
      }
    >
      <SubjectsContent />
    </React.Suspense>
  );
}
