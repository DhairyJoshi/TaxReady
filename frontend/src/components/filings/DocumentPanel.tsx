import { Download, FileText, Paperclip, Trash2, Upload } from "lucide-react";
import { useState, type ChangeEvent } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { RootState } from "../../store";
import {
  useDeleteDocumentMutation,
  useUploadDocumentMutation,
} from "../../store/api/filingsApi";
import { pushToast } from "../../store/notificationsSlice";
import type { FilingDocument, FilingLineItem } from "../../types/api";
import {
  downloadFilingDocument,
  formatFileSize,
  validateClientDocumentFile,
} from "../../utils/documents";
import { parseApiError } from "../../utils/errors";
import { ErrorBanner } from "../ui/ErrorBanner";

interface DocumentPanelProps {
  caseId: string;
  documents: FilingDocument[];
  lineItems?: FilingLineItem[];
  canEdit: boolean;
}

export function DocumentPanel({
  caseId,
  documents,
  lineItems = [],
  canEdit,
}: DocumentPanelProps) {
  const dispatch = useDispatch();
  const accessToken = useSelector((state: RootState) => state.auth.accessToken);
  const [uploadDocument, { isLoading: uploading }] = useUploadDocumentMutation();
  const [deleteDocument, { isLoading: deleting }] = useDeleteDocumentMutation();

  const [selectedLineItemId, setSelectedLineItemId] = useState("");
  const [panelError, setPanelError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const lineItemLookup = new Map(lineItems.map((item) => [item.id, item]));

  const handleFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const clientError = validateClientDocumentFile(file);
    if (clientError) {
      setPanelError(clientError);
      return;
    }

    setPanelError(null);
    try {
      await uploadDocument({
        caseId,
        file,
        lineItemId: selectedLineItemId || null,
      }).unwrap();
      setSelectedLineItemId("");
      dispatch(
        pushToast({
          type: "success",
          title: "Document uploaded",
          message: `${file.name} attached to filing case.`,
        })
      );
    } catch (err) {
      setPanelError(parseApiError(err, "Unable to upload supporting document.").message);
    }
  };

  const handleDownload = async (doc: FilingDocument) => {
    setPanelError(null);
    setDownloadingId(doc.id);
    try {
      await downloadFilingDocument(caseId, doc, accessToken);
    } catch (err) {
      setPanelError(
        err instanceof Error ? err.message : "Unable to download supporting document."
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDelete = async (doc: FilingDocument) => {
    setPanelError(null);
    try {
      await deleteDocument({ caseId, docId: doc.id }).unwrap();
      dispatch(
        pushToast({
          type: "success",
          title: "Document removed",
          message: `${doc.original_name} deleted from filing.`,
        })
      );
    } catch (err) {
      setPanelError(parseApiError(err, "Unable to remove supporting document.").message);
    }
  };

  return (
    <section aria-label="Supporting documents" className="surface-card space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3.5">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-subtle text-accent">
            <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-ink sm:text-base">Supporting documents</h2>
            <p className="text-xs text-muted">
              PDF, PNG, JPG, or CSV receipts and tax forms (up to 10 MB)
            </p>
          </div>
        </div>
        <span className="rounded-full bg-accent-subtle px-2.5 py-0.5 text-xs font-medium text-accent">
          {documents.length} {documents.length === 1 ? "file" : "files"}
        </span>
      </div>

      {panelError && <ErrorBanner message={panelError} />}

      {canEdit && (
        <div className="flex flex-col gap-2.5 rounded-card border border-line bg-canvas p-3 sm:flex-row sm:items-center sm:justify-between">
          {lineItems.length > 0 ? (
            <select
              aria-label="Link document to line item"
              value={selectedLineItemId}
              onChange={(e) => setSelectedLineItemId(e.target.value)}
              className="field-input min-h-9 py-1.5 text-xs sm:max-w-xs"
            >
              <option value="">General case attachment</option>
              {lineItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.category}: {item.description}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-body">Attach W-2, 1099, or deduction receipts</span>
          )}

          <label
            className={`btn-secondary btn-compact shrink-0 ${
              uploading ? "cursor-not-allowed opacity-60" : "cursor-pointer"
            }`}
          >
            <Upload className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>{uploading ? "Uploading..." : "Upload document"}</span>
            <input
              type="file"
              aria-label="Upload supporting document"
              accept=".pdf,.png,.jpg,.jpeg,.csv"
              disabled={uploading}
              onChange={handleFileSelected}
              className="sr-only"
            />
          </label>
        </div>
      )}

      {documents.length === 0 ? (
        <p className="py-5 text-center text-xs text-muted">
          No supporting documents uploaded yet.
        </p>
      ) : (
        <ul className="scroll-region max-h-64 space-y-2.5 overflow-y-auto pr-1">
          {documents.map((doc) => {
            const linkedItem = doc.line_item_id ? lineItemLookup.get(doc.line_item_id) : undefined;
            return (
              <li
                key={doc.id}
                className="flex flex-col justify-between gap-2.5 rounded-card border border-line bg-surface p-3 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-subtle text-accent">
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-ink sm:text-sm" title={doc.original_name}>
                      {doc.original_name}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted">
                      <span>{formatFileSize(doc.file_size)}</span>
                      <span>by {doc.uploaded_by.name}</span>
                      {linkedItem && (
                        <span className="rounded-full bg-subtle px-2 py-0.5 text-[10px] font-medium text-body">
                          {linkedItem.description}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center justify-end gap-1.5">
                  <button
                    type="button"
                    aria-label={`Download ${doc.original_name}`}
                    disabled={downloadingId === doc.id}
                    onClick={() => handleDownload(doc)}
                    className="btn-secondary btn-compact"
                  >
                    <Download className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    <span>{downloadingId === doc.id ? "Downloading..." : "Download"}</span>
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      aria-label={`Delete ${doc.original_name}`}
                      disabled={deleting}
                      onClick={() => handleDelete(doc)}
                      className="inline-flex min-h-8.5 min-w-8.5 items-center justify-center rounded-full border border-line bg-surface p-1.5 text-muted transition-colors duration-150 hover:bg-danger-bg hover:text-danger-text"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
