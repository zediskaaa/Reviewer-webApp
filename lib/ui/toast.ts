"use client";

import { toast } from "sonner";
import { getFriendlyErrorMessage } from "@/lib/ui/errors";

interface ToastDetails {
  description?: string;
  id?: string | number;
  duration?: number;
}

export function notifySuccess(title: string, details?: ToastDetails) {
  return toast.success(title, {
    description: details?.description,
    id: details?.id,
    duration: details?.duration ?? 3200,
  });
}

export function notifyError(
  title: string,
  errorOrDescription?: unknown,
  details?: Omit<ToastDetails, "description">
) {
  const description =
    errorOrDescription !== undefined
      ? getFriendlyErrorMessage(
          errorOrDescription,
          "Please check your connection and try again."
        )
      : undefined;

  return toast.error(title, {
    description: description && description !== title ? description : undefined,
    id: details?.id,
    duration: details?.duration ?? 4500,
  });
}

export function notifyWarning(title: string, details?: ToastDetails) {
  return toast.warning(title, {
    description: details?.description,
    id: details?.id,
    duration: details?.duration ?? 4000,
  });
}

export function notifyInfo(title: string, details?: ToastDetails) {
  return toast.info(title, {
    description: details?.description,
    id: details?.id,
    duration: details?.duration ?? 3200,
  });
}
