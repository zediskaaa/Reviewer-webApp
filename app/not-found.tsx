import Link from "next/link";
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
          <h1 className="font-editorial text-[34px] sm:text-[44px] font-normal leading-[1.05] tracking-[-0.015em] text-foreground">Page not found</h1>
          <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
            The study resource or route you requested could not be found.
          </p>
          <Button asChild className="mt-6">
            <Link href="/">Go to Overview</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
