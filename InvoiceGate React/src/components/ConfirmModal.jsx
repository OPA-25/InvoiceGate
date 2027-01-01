import React from 'react';
import { X } from 'lucide-react';

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  loading = false,
  onConfirm,
  onClose,
  children,
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-md border border-[#E5E5E0] dark:border-[#333333] bg-white dark:bg-[#1E1E1E] p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-base font-semibold text-[#171717] dark:text-[#EAEAEA]">{title}</h3>
          <button
            onClick={onClose}
            className="text-[#737373] hover:text-[#171717] dark:text-[#A1A1AA] dark:hover:text-[#EAEAEA]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {description && (
          <p className="mt-2 text-sm text-[#525252] dark:text-[#A1A1AA]">{description}</p>
        )}
        {children && <div className="mt-4">{children}</div>}
        <div className="mt-5 flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="ig-btn-secondary" disabled={loading}>
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={danger ? 'ig-btn-danger' : 'ig-btn-primary'}
          >
            {loading ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
