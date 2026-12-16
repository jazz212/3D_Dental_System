"use client";
import Dialog, { dialogBodyClass, dialogFooterClass } from "./Dialog";
import { dangerButtonClass, secondaryButtonClass } from "./staffStyles";
import { REASON_MAX_LENGTH } from "@/lib/patientEmails";

// "Reason (optional)" for a cancel or decline: sent to the patient in the
// email, and not stored anywhere.
export function ReasonField({ id, value, onChange, disabled }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-gray-900">
        Reason (optional)
      </label>
      <p id={`${id}-hint`} className="text-sm text-gray-500">
        Included in the email to the patient. Leave out medical details.
      </p>
      <textarea
        id={id}
        rows={3}
        maxLength={REASON_MAX_LENGTH}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-describedby={`${id}-hint ${id}-count`}
        className="mt-1.5 w-full resize-none rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-[#00685F] focus:ring-1 focus:ring-[#00685F] disabled:bg-gray-50"
      />
      <p id={`${id}-count`} className="text-right text-xs text-gray-500 tabular-nums">
        {value.length}/{REASON_MAX_LENGTH}
      </p>
    </div>
  );
}

// A yes/no question before something that can't easily be undone (Delete,
// Cancel appointment): the message, a quiet way out and a red confirm button.
//
// message: what will happen, with the key words in <strong> or a bold span.
// confirmLabel / icon: the red button's words and its lucide icon.
// cancelLabel: the way out ("Cancel", or "Keep appointment" when "Cancel"
//   would be confusing next to "Cancel appointment").
// loading / loadingLabel: while the action runs, the red button shows
//   loadingLabel, both buttons are disabled and the pop-up can't be closed.
// error: shown inside the pop-up, so a failed action can be tried again.
// closeOnBackdropClick: passed to Dialog.
// children: optional extra fields under the message (ReasonField below).
export default function ConfirmModal({
  title,
  message,
  confirmLabel,
  icon: Icon,
  cancelLabel = "Cancel",
  onConfirm,
  onClose,
  loading = false,
  loadingLabel,
  error = null,
  closeOnBackdropClick = false,
  children,
}) {
  // Dialog's X button, Escape and backdrop click close the pop-up too, so
  // they are ignored while the action runs, like the two buttons below:
  // otherwise the pop-up could vanish halfway, before its outcome is shown.
  const closeUnlessLoading = () => {
    if (!loading) onClose();
  };

  return (
    <Dialog title={title} onClose={closeUnlessLoading} closeOnBackdropClick={closeOnBackdropClick}>
      <div className={dialogBodyClass}>
        <p className="text-gray-600">{message}</p>
        {children}
        {error && (
          <p role="alert" className="text-sm text-red-600 bg-red-50 p-3 rounded">
            {error}
          </p>
        )}
      </div>

      <div className={dialogFooterClass}>
        <button type="button" onClick={onClose} disabled={loading} className={secondaryButtonClass}>
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className={`${dangerButtonClass} flex items-center gap-2`}
        >
          {Icon && <Icon aria-hidden="true" className="w-4 h-4" />}
          {loading && loadingLabel ? loadingLabel : confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
