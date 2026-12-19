"use client";

import * as React from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { ErrorIcon, OverviewIcon } from "@/components/icons/folion-icons";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const safeMessage = getFriendlyErrorMessage(
    error,
    "Unable to load administrator data right now. Please try again."
  );

  return (
    <div className="flex min-h-[50vh] items-center justify-center py-8">
      <Card className="max-w-md w-full">
        <CardContent className="flex flex-col items-center p-8 text-center">
          <ErrorIcon
            className="mb-3.5 h-10 w-10 text-destructive-text"
            aria-hidden="true"
          />
          <h2 className="font-editorial text-[28px] sm:text-[36px] font-normal leading-[1.08] tracking-[-0.015em] text-foreground">
            Administration error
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
              <Link href="/admin" prefetch={false}>
                <OverviewIcon className="h-4 w-4" aria-hidden="true" />
                Admin overview
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
