import { MessageSquare, Send } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useAddFilingCommentMutation } from "../../store/api/filingsApi";
import type { FilingComment } from "../../types/api";
import { getUserInitials } from "../../utils/user";

interface CaseCommentsPanelProps {
  caseId: string;
  comments: FilingComment[];
  canComment: boolean;
}

export function CaseCommentsPanel({
  caseId,
  comments,
  canComment,
}: CaseCommentsPanelProps) {
  const [addComment, { isLoading: posting }] = useAddFilingCommentMutation();
  const [body, setBody] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = body.trim();
    if (!trimmed || !canComment) return;
    setBody("");
    try {
      await addComment({ caseId, body: trimmed }).unwrap();
    } catch {
      setBody(trimmed);
    }
  };

  return (
    <section aria-label="Case discussion" className="surface-card space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3.5">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-subtle text-accent">
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-ink sm:text-base">Case discussion</h2>
            <p className="text-xs text-muted">
              Two-way messages between client and assigned preparer
            </p>
          </div>
        </div>
        <span className="rounded-full bg-canvas px-2.5 py-0.5 text-xs font-medium text-muted">
          {comments.length} {comments.length === 1 ? "message" : "messages"}
        </span>
      </div>

      {comments.length === 0 ? (
        <p className="py-5 text-center text-xs text-muted">
          No messages yet. Start a thread below to clarify figures or documents.
        </p>
      ) : (
        <ul className="scroll-region max-h-72 space-y-2.5 overflow-y-auto pr-1">
          {comments.map((entry) => {
            const isPreparer = entry.author.role === "PREPARER";
            return (
              <li
                key={entry.id}
                className={`rounded-card border p-3 ${
                  isPreparer
                    ? "border-accent-border bg-accent-subtle/55"
                    : "border-line bg-canvas"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-deep text-[10px] font-semibold text-surface">
                      {getUserInitials(entry.author.name)}
                    </span>
                    <span className="truncate text-xs font-semibold text-ink">
                      {entry.author.name}
                    </span>
                    <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-body">
                      {entry.author.role}
                    </span>
                  </div>
                  <time className="text-[11px] text-muted">
                    {new Date(entry.created_at).toLocaleString()}
                  </time>
                </div>
                <p className="mt-2 text-xs whitespace-pre-line wrap-break-word text-ink sm:text-sm">
                  {entry.body}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      {canComment ? (
        <form onSubmit={handleSubmit} className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label htmlFor="case-comment-input" className="sr-only">
              Case message
            </label>
            <textarea
              id="case-comment-input"
              aria-label="Case message"
              rows={2}
              maxLength={2000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write a reply or question on this filing..."
              className="field-input resize-y"
            />
          </div>
          <button
            type="submit"
            disabled={posting || !body.trim()}
            className="btn-primary btn-compact shrink-0 sm:self-end"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{posting ? "Sending..." : "Send comment"}</span>
          </button>
        </form>
      ) : (
        <p className="rounded-xl bg-canvas px-3 py-2 text-xs text-muted">
          Case is filed and discussion is closed.
        </p>
      )}
    </section>
  );
}
