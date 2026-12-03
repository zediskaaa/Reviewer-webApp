"use client";

import * as React from "react";
import { CheckCircle2, Loader2, Upload, XCircle } from "lucide-react";
import type { SubjectRow, TopicRow } from "@/types/database";
import {
  validateBulkCsvImport,
  validateBulkJsonImport,
  type BulkImportRowResult,
} from "@/lib/validation/bulk-import";
import { bulkImportQuestionsAction } from "@/features/admin/actions";
import {
  invalidateCachedTopicQuestions,
  invalidateCatalogCache,
} from "@/lib/cache/indexed-db";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

interface BulkImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subjects: SubjectRow[];
  topics: TopicRow[];
  onImported: () => void;
}

const SAMPLE_JSON = JSON.stringify(
  [
    {
      type: "multiple_choice",
      question: "Which organelle synthesizes most cellular ATP via oxidative phosphorylation?",
      choices: [
        { id: "a", text: "Golgi apparatus" },
        { id: "b", text: "Mitochondrion" },
        { id: "c", text: "Lysosome" },
      ],
      answer: { correctChoiceId: "b" },
      explanation: "The inner mitochondrial membrane houses the electron transport chain and ATP synthase.",
      is_published: true,
    },
    {
      type: "true_or_false",
      question: "Enzymes raise the activation energy of chemical reactions.",
      choices: null,
      answer: { correct: false },
      explanation: "Enzymes lower activation energy without altering reaction equilibrium.",
      is_published: true,
    },
  ],
  null,
  2
);

const SAMPLE_CSV = [
  "type,question,choices_json,answer_json,explanation,is_published",
  'identification,"What is the SI unit of electrical resistance?",,"{""acceptedAnswers"":[""Ohm"",""Ω""],""caseSensitive"":false}","Resistance R = V / I is measured in ohms.",true',
  'true_or_false,"Binary search requires a sorted collection.",,"{""correct"":true}","Binary search halves the search interval by relying on sorted order.",true',
].join("\n");

export function BulkImportDialog({
  open,
  onOpenChange,
  subjects,
  topics,
  onImported,
}: BulkImportDialogProps) {
  const subjectById = React.useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  const [format, setFormat] = React.useState<"json" | "csv">("json");
  const [defaultTopicId, setDefaultTopicId] = React.useState(topics[0]?.id ?? "");
  const [rawText, setRawText] = React.useState("");
  const [parseError, setParseError] = React.useState<string | null>(null);
  const [previewRows, setPreviewRows] = React.useState<BulkImportRowResult[]>([]);
  const [importing, setImporting] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const handleValidate = () => {
    setParseError(null);
    if (!rawText.trim()) {
      setParseError("Paste JSON/CSV content or upload a file to preview.");
      setPreviewRows([]);
      return;
    }

    const res =
      format === "json"
        ? validateBulkJsonImport(rawText, defaultTopicId)
        : validateBulkCsvImport(rawText, defaultTopicId);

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
    if (file.name.toLowerCase().endsWith(".csv")) {
      setFormat("csv");
    } else if (file.name.toLowerCase().endsWith(".json")) {
      setFormat("json");
    }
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
    if (validItems.length === 0) return;
    setImporting(true);
    try {
      const res = await bulkImportQuestionsAction(validItems);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }

      await invalidateCatalogCache();
      const affectedTopics = new Set(validItems.map((item) => item.topic_id));
      await Promise.all(
        Array.from(affectedTopics).map((tid) => invalidateCachedTopicQuestions(tid))
      );

      toast.success(`Imported ${res.data.insertedCount} questions`);
      onOpenChange(false);
      onImported();
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Bulk import questions</DialogTitle>
          <DialogDescription>
            Validate structured JSON or CSV questions and preview every row before batch-saving to Supabase.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <Tabs
              value={format}
              onValueChange={(v) => {
                setFormat(v as "json" | "csv");
                setPreviewRows([]);
                setParseError(null);
              }}
            >
              <TabsList>
                <TabsTrigger value="json">JSON</TabsTrigger>
                <TabsTrigger value="csv">CSV</TabsTrigger>
              </TabsList>
            </Tabs>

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
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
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
          </div>

          <div className="space-y-2">
            <Label htmlFor="bulk-default-topic">
              Default topic (used when rows omit `topic_id`)
            </Label>
            <Select value={defaultTopicId} onValueChange={setDefaultTopicId}>
              <SelectTrigger id="bulk-default-topic">
                <SelectValue placeholder="Choose default topic" />
              </SelectTrigger>
              <SelectContent>
                {topics.map((t) => {
                  const subj = subjectById.get(t.subject_id);
                  return (
                    <SelectItem key={t.id} value={t.id}>
                      {subj ? `${subj.name} — ${t.name}` : t.name}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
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
                  : "type,question,choices_json,answer_json,explanation,is_published"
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

          <div className="flex items-center justify-between gap-2">
            <Button variant="brand" size="sm" onClick={handleValidate}>
              Validate &amp; preview
            </Button>
            {previewRows.length > 0 ? (
              <div className="flex items-center gap-2 text-xs">
                <Badge variant="success">{validItems.length} valid</Badge>
                {invalidCount > 0 ? (
                  <Badge variant="destructive">{invalidCount} invalid</Badge>
                ) : null}
              </div>
            ) : null}
          </div>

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
                      <p className="mt-0.5 text-muted-foreground">
                        {row.data.type} · {row.data.is_published ? "Published" : "Draft"}
                      </p>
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

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={importing || validItems.length === 0 || invalidCount > 0}
            onClick={handleImport}
          >
            {importing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Importing...
              </>
            ) : (
              `Import ${validItems.length} valid ${
                validItems.length === 1 ? "question" : "questions"
              }`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
