import { X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useDispatch } from "react-redux";
import { useCreateFilingMutation, useGetClientsQuery } from "../../store/api/filingsApi";
import { pushToast } from "../../store/notificationsSlice";
import { parseApiError } from "../../utils/errors";
import { ErrorBanner, FieldError } from "../ui/ErrorBanner";

interface CreateCaseModalProps {
  open: boolean;
  onClose: () => void;
}

export function CreateCaseModal({ open, onClose }: CreateCaseModalProps) {
  const dispatch = useDispatch();
  const { data: clients = [], isLoading: loadingClients } = useGetClientsQuery(undefined, {
    skip: !open,
  });
  const [createFiling, { isLoading }] = useCreateFilingMutation();

  const [clientId, setClientId] = useState("");
  const [taxYear, setTaxYear] = useState(2025);
  const [title, setTitle] = useState("");
  const [reviewerNotes, setReviewerNotes] = useState("");
  const [errorBanner, setErrorBanner] = useState<{ code?: string; message: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    setFieldErrors({});

    try {
      const created = await createFiling({
        client_id: clientId,
        tax_year: Number(taxYear),
        title,
        reviewer_notes: reviewerNotes,
      }).unwrap();
      dispatch(
        pushToast({
          type: "success",
          title: "Filing case created",
          message: `"${created.title}" assigned to ${created.client.name}`,
        })
      );
      setClientId("");
      setTitle("");
      setReviewerNotes("");
      onClose();
    } catch (err) {
      const parsed = parseApiError(err, "Failed to create filing case.");
      setErrorBanner({ code: parsed.code, message: parsed.message });
      setFieldErrors(parsed.fieldErrors);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-case-heading"
      className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-ink/40 p-3 sm:p-4"
    >
      <div className="popover-surface scroll-region max-h-[92vh] w-full max-w-lg overflow-y-auto p-4 sm:p-6">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <h2 id="create-case-heading" className="text-base font-semibold text-ink">
            Create filing case
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="icon-circle-btn"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {errorBanner && <ErrorBanner code={errorBanner.code} message={errorBanner.message} />}

          <div>
            <label htmlFor="case-client" className="block text-xs font-medium text-body">
              Client
            </label>
            <select
              id="case-client"
              required
              disabled={loadingClients}
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="field-input mt-1 cursor-pointer"
            >
              <option value="">{loadingClients ? "Loading clients..." : "Select a client"}</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.email})
                </option>
              ))}
            </select>
            <FieldError message={fieldErrors.client_id} />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="case-title" className="block text-xs font-medium text-body">
                Filing title
              </label>
              <input
                id="case-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="2025 Individual Form 1040"
                className="field-input mt-1"
              />
              <FieldError message={fieldErrors.title} />
            </div>

            <div>
              <label htmlFor="case-year" className="block text-xs font-medium text-body">
                Tax year
              </label>
              <input
                id="case-year"
                type="number"
                min={2000}
                max={2035}
                required
                value={taxYear}
                onChange={(e) => setTaxYear(Number(e.target.value))}
                className="field-input mt-1"
              />
              <FieldError message={fieldErrors.tax_year} />
            </div>
          </div>

          <div>
            <label htmlFor="case-notes" className="block text-xs font-medium text-body">
              Initial instructions (optional)
            </label>
            <textarea
              id="case-notes"
              rows={2}
              value={reviewerNotes}
              onChange={(e) => setReviewerNotes(e.target.value)}
              placeholder="List schedules or figures needed from the client"
              className="field-input mt-1"
            />
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} className="btn-secondary w-full sm:w-auto">
              Cancel
            </button>
            <button type="submit" disabled={isLoading} className="btn-primary w-full sm:w-auto">
              {isLoading ? "Creating..." : "Create filing case"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
