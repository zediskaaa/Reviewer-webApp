"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/providers/theme-provider";
import { LegalCenterView } from "@/components/legal/legal-center";
import { Button } from "@/components/ui/button";
import type { LegalDocId } from "@/lib/legal/policies";

const noopSubscribe = () => () => {};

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
  const { resolvedTheme, toggleTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
  const [activeDoc, setActiveDoc] = React.useState<LegalDocId>(initialDoc);

  const handleSwitchDoc = (next: LegalDocId) => {
    setActiveDoc(next);
    const targetPath = next === "terms" ? "/terms" : "/privacy";
    router.replace(targetPath, { scroll: false });
  };

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-background sm:px-4 sm:py-6 md:px-6">
      <div className="w-full max-w-[960px]">
        <LegalCenterView
          activeDoc={activeDoc}
          onChangeDoc={handleSwitchDoc}
          mode="page"
          backHref={backHref}
          backLabel={backLabel}
          headerExtra={
            <Button
              variant="outline"
              size="iconSm"
              onClick={toggleTheme}
              aria-label={
                mounted && resolvedTheme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
            >
              {mounted && resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          }
        />
      </div>
    </div>
  );
}
