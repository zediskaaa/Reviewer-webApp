"use client";

import * as React from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { DiscardIcon, UploadIcon } from "@/components/icons/folion-icons";
import {
  validateBulkCsvImport,
  validateBulkJsonImport,
  type BulkImportRowResult,
} from "@/lib/validation/bulk-import";
import { bulkImportQuestionsAction } from "@/lib/offline/study-actions";
import {
  invalidateCachedTopicQuestions,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
import { useBeforeUnloadWarning } from "@/hooks/use-unsaved-changes";
import { useBackNavigationLayer } from "@/hooks/use-back-navigation-layer";
import { playSound } from "@/lib/audio/sound-engine";
import { notifyError, notifySuccess } from "@/lib/ui/toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EditorActionBar } from "@/components/editor/editor-action-bar";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OfflineEditNotice } from "@/components/ui/offline-edit-notice";

interface BulkImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId: string;
  topicId: string;
  topicName: string;
  onImported: () => void;
}

const SAMPLE_JSON = JSON.stringify(
  [
    {
      type: "multiple_choice",
      question:
        "Which organelle synthesizes most cellular ATP via oxidative phosphorylation?",
      choices: [
        { id: "a", text: "Golgi apparatus" },
        { id: "b", text: "Mitochondrion" },
        { id: "c", text: "Lysosome" },
      ],
      answer: { correctChoiceId: "b" },
      explanation:
        "The inner mitochondrial membrane houses the electron transport chain and ATP synthase.",
    },
    {
      type: "modified_true_or_false",
      question: "Enzymes raise the activation energy of chemical reactions.",
      choices: { underlinedTerm: "raise" },
      answer: { isTrue: false, acceptedCorrections: ["lower"] },
      explanation:
        "Enzymes lower activation energy without altering reaction equilibrium.",
    },
  ],
  null,
  2
);

const SAMPLE_CSV = [
  "type,question,choices_json,answer_json,explanation",
  'identification,"What is the SI unit of electrical resistance?",,"{""acceptedAnswers"":[""Ohm"",""Ω""],""caseSensitive"":false}","Resistance R = V / I is measured in ohms."',
  'modified_true_or_false,"Binary search requires a sorted collection.","{""underlinedTerm"":""sorted""}","{""isTrue"":true}","Binary search halves the search interval using sorted order."',
].join("\n");

export function BulkImportDialog({
  open,
  onOpenChange,
  userId,
  topicId,
  topicName,
  onImported,
}: BulkImportDialogProps) {
  const [format, setFormat] = React.useState<"json" | "csv">("json");
  const [rawText, setRawText] = React.useState("");
  const [parseError, setParseError] = React.useState<string | null>(null);
  const [previewRows, setPreviewRows] = React.useState<BulkImportRowResult[]>([]);
  const [importing, setImporting] = React.useState(false);
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const hasUnsavedPayload = rawText.trim().length > 0;
  useBeforeUnloadWarning(open && hasUnsavedPayload);

  const requestClose = (): "close" | "stay" => {
    if (importing) return "stay";
    if (hasUnsavedPayload) {
      setDiscardOpen(true);
      return "stay";
    }
    onOpenChange(false);
    return "close";
  };

  useBackNavigationLayer(open, () => {
    if (discardOpen) {
      setDiscardOpen(false);
      return "stay";
    }
    return requestClose();
  });

  const handleValidate = () => {
    setParseError(null);
    if (!rawText.trim()) {
      setParseError("Paste JSON/CSV content or upload a file to preview.");
      setPreviewRows([]);
      return;
    }

    const res =
      format === "json"
        ? validateBulkJsonImport(rawText, topicId)
        : validateBulkCsvImport(rawText, topicId);

    if (res.parseError) {
      setParseError(res.parseError);
      setPreviewRows([]);
      return;
    }

    setPreviewRows(res.rows);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.name.toLowerCase().endsWith(".csv")) setFormat("csv");
    else if (file.name.toLowerCase().endsWith(".json")) setFormat("json");
    const text = await file.text();
    setRawText(text);
    setPreviewRows([]);
    setParseError(null);
  };

  const validItems = previewRows
    .filter((r) => r.valid && r.data)
    .map((r) => r.data!);
  const invalidCount = previewRows.length - validItems.length;

  const handleImport = async () => {
    if (importing || validItems.length === 0) return;
    setImporting(true);
    try {
      const res = await bulkImportQuestionsAction(validItems);
      if (!res.ok) {
        playSound("error");
        notifyError("Unable to import questions", res.error);
        return;
      }

      await invalidateCatalogCache(userId);
      const affectedTopics = new Set(validItems.map((item) => item.topic_id));
      await Promise.all(
        Array.from(affectedTopics).map((tid) =>
          invalidateCachedTopicQuestions(userId, tid)
        )
      );

      playSound("success");
      notifySuccess(
        `Imported ${res.data.insertedCount} ${
          res.data.insertedCount === 1 ? "question" : "questions"
        }`,
        { description: `Added to ${topicName}.` }
      );
      setRawText("");
      setPreviewRows([]);
      onOpenChange(false);
      onImported();
    } catch (err) {
      playSound("error");
      notifyError("Unable to import questions", err);
    } finally {
      setImporting(false);
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) requestClose();
          else onOpenChange(true);
        }}
      >
        <DialogContent
          className="max-w-3xl"
          onEscapeKeyDown={(event) => {
            if (importing) event.preventDefault();
          }}
        >
        <DialogHeader>
          <DialogTitle>Bulk import into {topicName}</DialogTitle>
          <DialogDescription className="sr-only">
            Import structured JSON or CSV questions.
          </DialogDescription>
        </DialogHeader>

        <OfflineEditNotice />

        <div className="space-y-3.5">
          <EditorActionBar
            left={
              <Tabs
                value={format}
                onValueChange={(v) => {
                  setFormat(v as "json" | "csv");
                  setPreviewRows([]);
                  setParseError(null);
                }}
              >
                <TabsList className="grid w-full grid-cols-2 sm:inline-flex sm:w-auto p-1">
                  <TabsTrigger
                    value="json"
                    className="h-8 px-3.5 py-0 text-xs sm:text-sm"
                  >
                    JSON
                  </TabsTrigger>
                  <TabsTrigger
                    value="csv"
                    className="h-8 px-3.5 py-0 text-xs sm:text-sm"
                  >
                    CSV
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            }
            center={
              previewRows.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <Badge variant="success">{validItems.length} valid</Badge>
                  {invalidCount > 0 ? (
                    <Badge variant="destructive">{invalidCount} invalid</Badge>
                  ) : null}
                </div>
              ) : null
            }
            onCancel={requestClose}
            cancelDisabled={importing}
            submitType="button"
            onSubmitClick={handleImport}
            submitting={importing}
            submitLoadingText="Importing..."
            submitDisabled={validItems.length === 0 || invalidCount > 0}
            submitLabel={
              validItems.length > 0
                ? `Import ${validItems.length} ${
                    validItems.length === 1 ? "question" : "questions"
                  }`
                : "Import questions"
            }
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setRawText(format === "json" ? SAMPLE_JSON : SAMPLE_CSV);
                  setPreviewRows([]);
                  setParseError(null);
                }}
              >
                Load sample {format.toUpperCase()}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => fileRef.current?.click()}
              >
                <UploadIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Upload file
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,.csv,application/json,text/csv"
                onChange={handleFileUpload}
                className="sr-only"
                aria-label="Upload JSON or CSV question file"
              />
            </div>
            <Button variant="brand" size="sm" onClick={handleValidate}>
              Validate &amp; preview
            </Button>
          </div>

          <div className="space-y-2">
            <Label htmlFor="bulk-textarea">
              {format === "json" ? "JSON array payload" : "CSV content"}
            </Label>
            <Textarea
              id="bulk-textarea"
              rows={9}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setPreviewRows([]);
              }}
              placeholder={
                format === "json"
                  ? '[{"type":"multiple_choice","question":"...","choices":[...],"answer":{...}}]'
                  : "type,question,choices_json,answer_json,explanation"
              }
              className="font-mono text-xs leading-relaxed"
            />
          </div>

          {parseError ? (
            <div
              role="alert"
              className="rounded-[12px] border border-destructive/30 bg-destructive-soft px-3.5 py-2.5 text-sm text-destructive-text"
            >
              {parseError}
            </div>
          ) : null}

          {previewRows.length > 0 ? (
            <div className="max-h-60 overflow-y-auto rounded-[16px] border border-border divide-y divide-border">
              {previewRows.map((row) => (
                <div
                  key={row.index}
                  className="flex items-start justify-between gap-3 px-4 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-foreground truncate">
                      #{row.index}: {row.rawPreview}
                    </p>
                    {row.valid && row.data ? (
                      <p className="mt-0.5 text-muted-foreground">{row.data.type}</p>
                    ) : (
                      <ul className="mt-1 space-y-0.5 text-destructive-text">
                        {row.errors.map((err, i) => (
                          <li key={i}>• {err}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {row.valid ? (
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-success mt-0.5"
                      aria-label="Valid row"
                    />
                  ) : (
                    <XCircle
                      className="h-4 w-4 shrink-0 text-destructive mt-0.5"
                      aria-label="Invalid row"
                    />
                  )}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>

    <ConfirmDialog
      open={discardOpen}
      onOpenChange={setDiscardOpen}
      tone="destructive"
      icon={DiscardIcon}
      title="Discard import draft?"
      description="Your pasted or uploaded questions have not been imported yet and will be cleared."
      cancelLabel="Keep reviewing"
      confirmLabel="Discard draft"
      onConfirm={() => {
        setRawText("");
        setPreviewRows([]);
        setParseError(null);
        onOpenChange(false);
      }}
    />
    </>
  );
}
