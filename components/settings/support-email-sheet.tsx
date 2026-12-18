"use client";

import { Copy, ExternalLink, Mail } from "lucide-react";
import { AdaptiveSheet } from "@/components/ui/adaptive-sheet";
import { Button } from "@/components/ui/button";
import { copyTextWithFallback } from "@/lib/import/clipboard";
import {
  SUPPORT_EMAIL,
  buildSupportGmailUrl,
  buildSupportMailto,
  type SupportTopic,
} from "@/lib/support";
import { notifyError, notifySuccess } from "@/lib/ui/toast";

/** Ways to email support; a mail app alone isn't enough, many computers have none. */
export function SupportEmailSheet({
  open,
  topic,
  onClose,
}: {
  open: boolean;
  topic: SupportTopic;
  onClose: () => void;
}) {
  return (
    <AdaptiveSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={topic === "bug" ? "Report a bug" : "Send a suggestion"}
      description={`Email ${SUPPORT_EMAIL}. Nothing is sent until you press Send.`}
      size="sm"
    >
      <SupportEmailOptions topic={topic} onClose={onClose} />
    </AdaptiveSheet>
  );
}

function SupportEmailOptions({
  topic,
  onClose,
}: {
  topic: SupportTopic;
  onClose: () => void;
}) {
  const userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent;

  const handleCopy = async () => {
    const result = await copyTextWithFallback(SUPPORT_EMAIL);
    if (result.ok) {
      notifySuccess("Email address copied");
      onClose();
    } else {
      notifyError("Couldn't copy", `The address is ${SUPPORT_EMAIL}`);
    }
  };

  return (
    <div className="flex flex-col gap-2.5">
      <Button asChild className="h-11 w-full">
        <a href={buildSupportMailto(topic, userAgent)} onClick={onClose}>
          <Mail className="h-4 w-4" aria-hidden="true" />
          Open email app
        </a>
      </Button>
      <Button asChild variant="outline" className="h-11 w-full">
        <a
          href={buildSupportGmailUrl(topic, userAgent)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onClose}
        >
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          Open Gmail in browser
        </a>
      </Button>
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full"
        onClick={() => void handleCopy()}
      >
        <Copy className="h-4 w-4" aria-hidden="true" />
        Copy email address
      </Button>
    </div>
  );
}
