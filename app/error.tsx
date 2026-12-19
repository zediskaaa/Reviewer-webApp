"use client";

import * as React from "react";
import Link from "next/link";
import { Home, RotateCcw } from "lucide-react";
import { ErrorIcon } from "@/components/icons/folion-icons";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const safeMessage = getFriendlyErrorMessage(
    error,
    "An unexpected error occurred while loading this page. Your saved data is safe."
  );

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <Card className="max-w-md w-full">
        <CardContent className="flex flex-col items-center p-8 text-center">
          <ErrorIcon
            className="mb-3.5 h-10 w-10 text-destructive-text"
            aria-hidden="true"
          />
          <h2 className="font-editorial text-[28px] sm:text-[36px] font-normal leading-[1.08] tracking-[-0.015em] text-foreground">
            Something went wrong
          </h2>
          <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
            {safeMessage}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <Button onClick={reset}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Try again
            </Button>
            <Button asChild variant="outline">
              <Link href="/" prefetch={false}>
                <Home className="h-4 w-4" aria-hidden="true" />
                Back to overview
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
