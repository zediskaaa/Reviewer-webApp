import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SubjectsIcon } from "@/components/icons/folion-icons";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <Card className="max-w-md w-full">
        <CardContent className="flex flex-col items-center p-8 text-center">
          <SubjectsIcon
            className="mb-3.5 h-10 w-10 text-brand-text"
            aria-hidden="true"
          />
          <h1 className="text-2xl font-semibold text-foreground">Page not found</h1>
          <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
            The study resource or route you requested could not be found.
          </p>
          <Button asChild className="mt-6">
            <Link href="/">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Overview
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
