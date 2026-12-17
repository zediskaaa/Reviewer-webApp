"use client";

import { LogoutIcon } from "@/components/icons/folion-icons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

interface LogoutConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Performs the actual sign-out once the user confirms. */
  onConfirm: () => Promise<void> | void;
}

/** "Are you sure?" step shown before every logout. */
export function LogoutConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
}: LogoutConfirmDialogProps) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Log out of Folionz?"
      description="You'll need to sign in again to continue studying."
      confirmLabel="Log out"
      loadingLabel="Logging out..."
      tone="destructive"
      icon={LogoutIcon}
      onConfirm={onConfirm}
    />
  );
}
