"use client";

import type { ReactNode } from "react";
import { Button } from "./button";
import { Dialog } from "./dialog";

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  loading?: boolean;
  children?: ReactNode;
}

/** Accessible confirmation modal for destructive actions. */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  loading = false,
  children,
}: ConfirmDialogProps) {
  function handleClose() {
    if (!loading) onClose();
  }

  return (
    <Dialog open={open} onClose={handleClose} title={title} description={description} size="sm">
      {children ? <div className="text-sm text-slate-600 dark:text-slate-400">{children}</div> : null}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={handleClose} disabled={loading} data-dialog-autofocus>
          {cancelLabel}
        </Button>
        <Button variant="danger" onClick={onConfirm} loading={loading}>
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}
