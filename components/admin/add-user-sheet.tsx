"use client";

import * as React from "react";
import { createUserAction } from "@/features/admin/user-actions";
import { forgotPasswordSchema } from "@/lib/validation/schemas";
import { notifySuccess } from "@/lib/ui/toast";
import { AdaptiveSheet } from "@/components/ui/adaptive-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface AddUserSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}

/** Creates an account by email. Its owner activates it and sets the password. */
export function AddUserSheet({
  open,
  onOpenChange,
  onCreated,
}: AddUserSheetProps) {
  const [email, setEmail] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);

  const handleOpenChange = (next: boolean) => {
    if (sending) return;
    if (!next) {
      setEmail("");
      setError(null);
    }
    onOpenChange(next);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (sending) return;

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid email address.");
      return;
    }

    setError(null);
    setSending(true);
    try {
      const result = await createUserAction(parsed.data.email);
      if (!result.ok) {
        setError(result.error ?? "Unable to create the account right now.");
        return;
      }
      notifySuccess("Activation email sent", { description: result.message });
      setEmail("");
      onOpenChange(false);
      onCreated();
    } catch {
      setError("Unable to create the account. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <AdaptiveSheet
      open={open}
      onOpenChange={handleOpenChange}
      title="Add user"
      description="They get an email to activate the account and choose their own password."
      size="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div className="space-y-2">
          <Label htmlFor="add-user-email">Email address</Label>
          <Input
            id="add-user-email"
            type="email"
            inputMode="email"
            autoComplete="off"
            autoCapitalize="none"
            value={email}
            disabled={sending}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="student@example.com"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "add-user-error" : undefined}
          />
          {error ? (
            <p
              id="add-user-error"
              role="alert"
              className="text-sm text-destructive-text"
            >
              {error}
            </p>
          ) : null}
        </div>
        <Button
          type="submit"
          size="lg"
          loading={sending}
          loadingText="Sending email..."
          className="w-full min-h-[44px]"
        >
          Send activation email
        </Button>
      </form>
    </AdaptiveSheet>
  );
}
