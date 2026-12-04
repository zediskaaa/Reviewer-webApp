"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { LegalCenterView } from "@/components/legal/legal-center";
import { ThemeToggleButton } from "@/components/ui/theme-toggle-button";
import type { LegalDocId } from "@/lib/legal/policies";

interface LegalStandalonePageProps {
  initialDoc: LegalDocId;
  backHref: string;
  backLabel: string;
}

export function LegalStandalonePage({
  initialDoc,
  backHref,
  backLabel,
}: LegalStandalonePageProps) {
  const router = useRouter();
  const [activeDoc, setActiveDoc] = React.useState<LegalDocId>(initialDoc);

  const handleSwitchDoc = (next: LegalDocId) => {
    setActiveDoc(next);
    const targetPath = next === "terms" ? "/terms" : "/privacy";
    router.replace(targetPath, { scroll: false });
  };

  return (
    <div className="folio-safe-top folio-safe-bottom folio-safe-x flex min-h-[100dvh] flex-col items-center justify-center bg-background sm:px-4 sm:py-6 md:px-6">
      <div className="w-full max-w-[960px]">
        <LegalCenterView
          activeDoc={activeDoc}
          onChangeDoc={handleSwitchDoc}
          mode="page"
          backHref={backHref}
          backLabel={backLabel}
          headerExtra={<ThemeToggleButton size="iconSm" />}
        />
      </div>
    </div>
  );
}
