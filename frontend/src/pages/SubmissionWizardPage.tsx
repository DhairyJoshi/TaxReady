import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  Calculator,
  Check,
  CheckCircle2,
  Pencil,
  PiggyBank,
  Plus,
  Receipt,
  ShieldCheck,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate, useParams } from "react-router-dom";
import { DocumentPanel } from "../components/filings/DocumentPanel";
import { CategoryBadge } from "../components/ui/CategoryBadge";
import { ErrorBanner, FieldError } from "../components/ui/ErrorBanner";
import { StatusBadge } from "../components/ui/StatusBadge";
import { WizardStepper, type WizardStepConfig } from "../components/ui/WizardStepper";
import type { RootState } from "../store";
import {
  useAddLineItemMutation,
  useDeleteLineItemMutation,
  useGetFilingByIdQuery,
  useUpdateFilingMetadataMutation,
  useUpdateFilingStatusMutation,
  useUpdateLineItemMutation,
} from "../store/api/filingsApi";
import { pushToast } from "../store/notificationsSlice";
import type { FilingLineItem, LineItemCategory } from "../types/api";
import { parseApiError } from "../utils/errors";
import { calculateTaxBreakdown, formatCurrency } from "../utils/tax";

const WIZARD_STEPS: WizardStepConfig[] = [
  { title: "Basic filing details", subtitle: "Title & tax year" },
  { title: "Line-item builder", subtitle: "Income, deductions & credits" },
  { title: "Review and submit", subtitle: "Summary & final send" },
];

const CATEGORY_OPTIONS: Array<{
  value: LineItemCategory;
  label: string;
  placeholder: string;
  Icon: typeof TrendingUp;
}> = [
  { value: "INCOME", label: "Income", placeholder: "1099-NEC consulting retainer", Icon: TrendingUp },
  { value: "DEDUCTION", label: "Deduction", placeholder: "Traditional IRA contribution", Icon: PiggyBank },
  { value: "EXPENSE", label: "Expense", placeholder: "Home office utilities", Icon: Receipt },
  { value: "CREDIT", label: "Credit", placeholder: "Clean energy home credit", Icon: Award },
];

export function SubmissionWizardPage() {
  const { id: caseId = "" } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const user = useSelector((state: RootState) => state.auth.user);
  const isClient = !user || user.role === "CLIENT";

  const { data: filingCase, isLoading, error } = useGetFilingByIdQuery(caseId, {
    skip: !caseId,
  });
  const [updateMetadata, { isLoading: savingMeta }] = useUpdateFilingMetadataMutation();
  const [addLineItem, { isLoading: addingItem }] = useAddLineItemMutation();
  const [updateLineItem, { isLoading: updatingItem }] = useUpdateLineItemMutation();
  const [deleteLineItem] = useDeleteLineItemMutation();
  const [updateStatus, { isLoading: submitting }] = useUpdateFilingStatusMutation();

  const [step, setStep] = useState(0);
  const [title, setTitle] = useState("");
  const [taxYear, setTaxYear] = useState(2025);
  const [step1Errors, setStep1Errors] = useState<Record<string, string>>({});

  const [category, setCategory] = useState<LineItemCategory>("INCOME");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [itemError, setItemError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState<LineItemCategory>("INCOME");
  const [editDescription, setEditDescription] = useState("");
  const [editAmount, setEditAmount] = useState("");

  useEffect(() => {
    if (filingCase) {
      setTitle(filingCase.title);
      setTaxYear(filingCase.tax_year);
    }
  }, [filingCase]);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-14 rounded-card bg-subtle" />
        <div className="h-64 rounded-card bg-subtle" />
      </div>
    );
  }

  if (error || !filingCase) {
    const parsed = parseApiError(error, "Unable to load filing case.");
    return (
      <div className="space-y-4">
        <ErrorBanner code={parsed.code} message={parsed.message} />
        <Link to="/dashboard" className="cursor-pointer text-sm font-medium text-accent hover:underline">
          Back to dashboard
        </Link>
      </div>
    );
  }

  const isStatusEditable =
    filingCase.status === "DRAFT" || filingCase.status === "CHANGES_REQUESTED";
  const isEditable = isClient && isStatusEditable;

  const breakdown = calculateTaxBreakdown(filingCase.line_items);
  const selectedCategoryMeta =
    CATEGORY_OPTIONS.find((opt) => opt.value === category) ?? CATEGORY_OPTIONS[0];

  const handleStep1Continue = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!title.trim()) {
      errs.title = "Please enter a filing title.";
    }
    if (!Number.isInteger(taxYear) || taxYear < 2000 || taxYear > 2035) {
      errs.tax_year = "Tax year must be between 2000 and 2035.";
    }
    if (Object.keys(errs).length > 0) {
      setStep1Errors(errs);
      return;
    }
    setStep1Errors({});

    if (title.trim() !== filingCase.title || taxYear !== filingCase.tax_year) {
      try {
        await updateMetadata({ caseId: filingCase.id, title: title.trim(), tax_year: taxYear }).unwrap();
      } catch (err) {
        const parsed = parseApiError(err, "Unable to save filing details.");
        setStep1Errors({ ...parsed.fieldErrors, form: parsed.message });
        return;
      }
    }
    setStep(1);
  };

  const handleAddItem = async (e: FormEvent) => {
    e.preventDefault();
    setItemError(null);
    const numeric = Number.parseFloat(amount);
    if (!description.trim()) {
      setItemError("Please provide a line-item description.");
      return;
    }
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setItemError("Amount must be greater than zero.");
      return;
    }

    try {
      await addLineItem({
        caseId: filingCase.id,
        category,
        description: description.trim(),
        amount: numeric.toFixed(2),
      }).unwrap();
      setDescription("");
      setAmount("");
    } catch (err) {
      setItemError(parseApiError(err, "Could not add line item.").message);
    }
  };

  const startEditingItem = (item: FilingLineItem) => {
    setItemError(null);
    setEditingItemId(item.id);
    setEditCategory(item.category);
    setEditDescription(item.description);
    setEditAmount(item.amount);
  };

  const handleSaveEdit = async (itemId: string) => {
    setItemError(null);
    const numeric = Number.parseFloat(editAmount);
    if (!editDescription.trim()) {
      setItemError("Please provide a line-item description.");
      return;
    }
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setItemError("Amount must be greater than zero.");
      return;
    }

    try {
      await updateLineItem({
        caseId: filingCase.id,
        itemId,
        patch: {
          category: editCategory,
          description: editDescription.trim(),
          amount: numeric.toFixed(2),
        },
      }).unwrap();
      setEditingItemId(null);
    } catch (err) {
      setItemError(parseApiError(err, "Could not update line item.").message);
    }
  };

  const handleFinalSubmit = async () => {
    setSubmitError(null);
    try {
      await updateStatus({ caseId: filingCase.id, status: "SUBMITTED" }).unwrap();
      dispatch(
        pushToast({
          type: "success",
          title: "Filing submitted",
          message: `"${filingCase.title}" has been sent to your preparer for review.`,
        })
      );
      navigate(`/filings/${filingCase.id}`);
    } catch (err) {
      setSubmitError(parseApiError(err, "Submission failed.").message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="surface-card flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <div className="min-w-0 flex-1">
          <Link
            to={`/filings/${filingCase.id}`}
            className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-accent hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to case workspace
          </Link>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5 sm:gap-3">
            <h1 className="text-xl font-semibold text-ink sm:text-2xl">
              Filing submission wizard
            </h1>
            <StatusBadge status={filingCase.status} />
          </div>
          <p className="mt-1 text-xs wrap-break-word text-muted">
            {filingCase.title} · Tax year {filingCase.tax_year} · Preparer:{" "}
            <strong className="font-medium text-ink">{filingCase.preparer.name}</strong>
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="rounded-full bg-accent-subtle px-3 py-1 text-xs font-medium text-accent">
            {filingCase.line_items.length}{" "}
            {filingCase.line_items.length === 1 ? "line item" : "line items"}
          </span>
        </div>
      </div>

      {!isClient && (
        <ErrorBanner
          code="UNAUTHORIZED_CASE_ACCESS"
          message="The multi-step submission wizard is available for assigned client accounts only."
        />
      )}

      {isClient && !isStatusEditable && (
        <ErrorBanner
          code="INVALID_STATUS_TRANSITION"
          message={`This case is currently ${filingCase.status}. Line items can only be edited in DRAFT or CHANGES_REQUESTED status.`}
        />
      )}

      {filingCase.status === "CHANGES_REQUESTED" && filingCase.reviewer_notes && (
        <div className="flex items-start gap-3.5 rounded-card border border-warning-border bg-warning-bg p-4 text-sm text-ink sm:p-5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface text-warning-text">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold text-warning-text">Preparer feedback</p>
              <span className="rounded-full bg-surface px-2 py-0.5 text-[11px] font-medium text-warning-text">
                Action required
              </span>
            </div>
            <div className="scroll-region mt-1 max-h-36 overflow-y-auto pr-1">
              <p className="max-w-[70ch] whitespace-pre-line wrap-break-word text-sm text-ink">
                {filingCase.reviewer_notes}
              </p>
            </div>
          </div>
        </div>
      )}

      <WizardStepper
        steps={WIZARD_STEPS}
        currentStep={step}
        onStepClick={(target) => {
          if (target < step) setStep(target);
        }}
      />

      {step === 0 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleStep1Continue}
            className="surface-card min-w-0 space-y-5 p-4 sm:p-6 lg:col-span-8"
          >
            <h2 className="text-base font-semibold text-ink">
              Step 1: Confirm filing details and tax year
            </h2>
            {step1Errors.form && <ErrorBanner message={step1Errors.form} />}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="wizard-title" className="block text-xs font-medium text-body">
                  Filing title
                </label>
                <input
                  id="wizard-title"
                  type="text"
                  disabled={!isEditable}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="field-input mt-1"
                />
                <FieldError message={step1Errors.title} />
              </div>

              <div>
                <label htmlFor="wizard-year" className="block text-xs font-medium text-body">
                  Tax year
                </label>
                <input
                  id="wizard-year"
                  type="number"
                  disabled={!isEditable}
                  value={taxYear}
                  onChange={(e) => setTaxYear(Number(e.target.value))}
                  className="field-input mt-1"
                />
                <FieldError message={step1Errors.tax_year} />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button type="submit" disabled={savingMeta} className="btn-primary w-full sm:w-auto">
                <span>{savingMeta ? "Saving..." : "Continue to line items"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </form>

          <aside className="hero-blue-card relative h-fit min-w-0 overflow-hidden p-5 sm:p-6 lg:col-span-4">
            <svg
              viewBox="0 0 180 140"
              fill="none"
              aria-hidden="true"
              className="pointer-events-none absolute -right-8 -bottom-8 h-32 w-40 text-surface/10"
            >
              <circle cx="120" cy="95" r="68" stroke="currentColor" strokeWidth="1.5" />
              <circle cx="120" cy="95" r="46" stroke="currentColor" strokeWidth="1.5" />
            </svg>
            <p className="text-xs font-medium text-accent-border">Assigned preparer</p>
            <p className="mt-1.5 text-base font-semibold text-surface">
              {filingCase.preparer.name}
            </p>
            <p className="text-xs text-surface/75">{filingCase.preparer.email}</p>
            <div className="mt-4 space-y-2 border-t border-surface/15 pt-4 text-xs text-surface/85">
              <p className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 text-accent-border" aria-hidden="true" />
                <span>Changes sync automatically once submitted</span>
              </p>
            </div>
          </aside>
        </div>
      )}

      {step === 1 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="surface-card min-w-0 space-y-5 p-4 sm:p-6 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Step 2: Add income, deductions, expenses, and credits
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Enter new figures or update existing rows before final submission.
                </p>
              </div>
            </div>

            {itemError && <ErrorBanner message={itemError} />}

            {isEditable && (
              <form
                onSubmit={handleAddItem}
                className="space-y-3.5 rounded-card border border-line bg-canvas p-3.5 sm:p-4"
              >
                <div>
                  <span className="block text-xs font-medium text-body">Category</span>
                  <div
                    role="radiogroup"
                    aria-label="Line item category"
                    className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4"
                  >
                    {CATEGORY_OPTIONS.map(({ value, label, Icon }) => {
                      const active = category === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setCategory(value)}
                          className={`flex min-h-9.5 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                            active
                              ? "border-brand-deep bg-brand-deep text-surface"
                              : "border-line bg-surface text-body hover:bg-subtle hover:text-ink"
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                  <div className="sm:col-span-6">
                    <label htmlFor="item-desc" className="block text-xs font-medium text-body">
                      Description
                    </label>
                    <input
                      id="item-desc"
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={selectedCategoryMeta.placeholder}
                      className="field-input mt-1"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label htmlFor="item-amount" className="block text-xs font-medium text-body">
                      Amount ($)
                    </label>
                    <input
                      id="item-amount"
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="0.00"
                      className="field-input mt-1"
                    />
                  </div>

                  <div className="flex items-end sm:col-span-3">
                    <button
                      type="submit"
                      disabled={addingItem}
                      className="btn-primary w-full whitespace-nowrap"
                    >
                      <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{addingItem ? "Adding..." : "Add item"}</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div className="scroll-region max-h-104 overflow-y-auto pr-0.5 sm:overflow-x-auto">
              <table className="block min-w-full text-sm sm:table sm:divide-y sm:divide-line">
                <thead className="sticky top-0 z-10 hidden bg-subtle text-xs font-medium text-muted sm:table-header-group">
                  <tr>
                    <th className="rounded-l-lg px-3.5 py-2.5 text-left">Category</th>
                    <th className="px-3.5 py-2.5 text-left">Description</th>
                    <th className="px-3.5 py-2.5 text-right">Amount</th>
                    {isEditable && <th className="rounded-r-lg px-3.5 py-2.5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="block space-y-2.5 sm:table-row-group sm:space-y-0 sm:divide-y sm:divide-line">
                  {filingCase.line_items.length === 0 ? (
                    <tr className="block sm:table-row">
                      <td colSpan={4} className="block px-3 py-8 text-center text-muted sm:table-cell">
                        No line items added yet. Use the form above to enter figures.
                      </td>
                    </tr>
                  ) : (
                    filingCase.line_items.map((item) => {
                      const isRowEditing = editingItemId === item.id;
                      return isRowEditing ? (
                        <tr
                          key={item.id}
                          className="block rounded-card border border-accent-border bg-accent-subtle/40 p-3.5 sm:table-row sm:rounded-none sm:border-0 sm:p-0"
                        >
                          <td className="block py-1 sm:table-cell sm:px-3.5 sm:py-2.5">
                            <select
                              aria-label="Edit category"
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value as LineItemCategory)}
                              className="field-input min-h-9 cursor-pointer py-1 text-xs"
                            >
                              {CATEGORY_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="block py-1 sm:table-cell sm:px-3.5 sm:py-2.5">
                            <input
                              type="text"
                              aria-label="Edit description"
                              value={editDescription}
                              onChange={(e) => setEditDescription(e.target.value)}
                              className="field-input min-h-9 py-1 text-xs"
                            />
                          </td>
                          <td className="block py-1 sm:table-cell sm:px-3.5 sm:py-2.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              aria-label="Edit amount"
                              value={editAmount}
                              onChange={(e) => setEditAmount(e.target.value)}
                              className="field-input min-h-9 py-1 text-right text-xs"
                            />
                          </td>
                          <td className="mt-2 flex items-center justify-end gap-1.5 sm:mt-0 sm:table-cell sm:px-3.5 sm:py-2.5 sm:text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                aria-label="Save item changes"
                                disabled={updatingItem}
                                onClick={() => handleSaveEdit(item.id)}
                                className="inline-flex min-h-8.5 min-w-8.5 cursor-pointer items-center justify-center rounded-full bg-brand-deep p-1.5 text-surface transition-colors duration-150 hover:bg-brand-deep-hover"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Cancel item edit"
                                onClick={() => setEditingItemId(null)}
                                className="inline-flex min-h-8.5 min-w-8.5 cursor-pointer items-center justify-center rounded-full border border-line bg-surface p-1.5 text-body transition-colors duration-150 hover:bg-subtle"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        <tr
                          key={item.id}
                          className="block rounded-card border border-line bg-surface p-3.5 hover:bg-canvas sm:table-row sm:rounded-none sm:border-0 sm:p-0"
                        >
                          <td className="flex items-center justify-between py-1 sm:table-cell sm:px-3.5 sm:py-3">
                            <span className="text-xs font-medium text-muted sm:hidden">Category</span>
                            <CategoryBadge category={item.category} />
                          </td>
                          <td className="flex items-center justify-between gap-2 py-1 text-ink sm:table-cell sm:px-3.5 sm:py-3">
                            <span className="shrink-0 text-xs font-medium text-muted sm:hidden">Description</span>
                            <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 sm:justify-start">
                              <span className="wrap-break-word">{item.description}</span>
                              {item.is_verified && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-success-bg px-2 py-0.5 text-[10px] font-medium text-success-text">
                                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                  Verified
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="flex items-center justify-between py-1 font-semibold tabular-nums text-ink sm:table-cell sm:px-3.5 sm:py-3 sm:text-right">
                            <span className="text-xs font-medium text-muted sm:hidden">Amount</span>
                            <span>{formatCurrency(item.amount)}</span>
                          </td>
                          {isEditable && (
                            <td className="mt-1 flex items-center justify-between border-t border-line pt-2 sm:mt-0 sm:table-cell sm:border-t-0 sm:px-3.5 sm:py-3 sm:text-right">
                              <span className="text-xs font-medium text-muted sm:hidden">Actions</span>
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  aria-label={`Edit ${item.description}`}
                                  onClick={() => startEditingItem(item)}
                                  className="inline-flex min-h-8.5 min-w-8.5 cursor-pointer items-center justify-center rounded-full p-1.5 text-muted transition-colors duration-150 hover:bg-accent-subtle hover:text-accent"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Remove ${item.description}`}
                                  onClick={() => deleteLineItem({ caseId: filingCase.id, itemId: item.id })}
                                  className="inline-flex min-h-8.5 min-w-8.5 cursor-pointer items-center justify-center rounded-full p-1.5 text-muted transition-colors duration-150 hover:bg-danger-bg hover:text-danger-text"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-between">
              <button type="button" onClick={() => setStep(0)} className="btn-secondary w-full sm:w-auto">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </button>
              <button type="button" onClick={() => setStep(2)} className="btn-primary w-full sm:w-auto">
                Review summary
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <DocumentPanel
              caseId={filingCase.id}
              documents={filingCase.documents ?? []}
              lineItems={filingCase.line_items}
              canEdit={isEditable}
            />
          </div>

          <aside className="hero-blue-card relative h-fit min-w-0 overflow-hidden p-5 sm:p-6 lg:col-span-4">
            <svg
              viewBox="0 0 180 140"
              fill="none"
              aria-hidden="true"
              className="pointer-events-none absolute -right-8 -bottom-8 h-32 w-40 text-surface/10"
            >
              <circle cx="120" cy="95" r="68" stroke="currentColor" strokeWidth="1.5" />
              <circle cx="120" cy="95" r="46" stroke="currentColor" strokeWidth="1.5" />
            </svg>

            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-surface">
                <Calculator className="h-4 w-4 text-accent-border" aria-hidden="true" />
                <span>Live tax calculation</span>
              </h3>
              <span className="rounded-full bg-surface/15 px-2.5 py-0.5 text-[11px] font-medium text-surface">
                22% rate
              </span>
            </div>

            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-surface/80">Total income</dt>
                <dd className="font-medium tabular-nums text-surface">
                  {formatCurrency(breakdown.totalIncome)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-surface/80">Total deductions</dt>
                <dd className="font-medium tabular-nums text-accent-border">
                  −{formatCurrency(breakdown.totalDeductions)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-surface/80">Total expenses</dt>
                <dd className="font-medium tabular-nums text-accent-border">
                  −{formatCurrency(breakdown.totalExpenses)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-surface/15 pt-2.5">
                <dt className="font-semibold text-surface">Net taxable income</dt>
                <dd className="font-semibold tabular-nums text-surface">
                  {formatCurrency(breakdown.netTaxable)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-surface/80">Tax credits</dt>
                <dd className="font-medium tabular-nums text-accent-border">
                  −{formatCurrency(breakdown.totalCredits)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between border-t border-surface/15 pt-3">
                <dt className="text-sm font-semibold text-surface">Estimated tax (22%)</dt>
                <dd className="text-xl font-semibold tabular-nums text-surface">
                  {formatCurrency(breakdown.estimatedTax)}
                </dd>
              </div>
            </dl>

            <button
              type="button"
              onClick={() => setStep(2)}
              className="mt-5 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-surface/15 px-4 py-2 text-xs font-medium text-surface transition-colors duration-150 hover:bg-surface/25"
            >
              <span>Proceed to final review</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </aside>
        </div>
      )}

      {step === 2 && (
        <div className="surface-card space-y-5 p-4 sm:space-y-6 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-ink">Step 3: Review summary and submit</h2>
              <p className="mt-0.5 text-xs text-muted">
                Ready for review by {filingCase.preparer.name} ({filingCase.preparer.email}).
              </p>
            </div>
          </div>

          {submitError && <ErrorBanner message={submitError} />}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
            <div className="rounded-card border border-line bg-canvas p-4">
              <p className="text-xs font-medium text-muted">Filing title</p>
              <p className="mt-1.5 font-semibold wrap-break-word text-ink">{filingCase.title}</p>
            </div>
            <div className="rounded-card border border-line bg-canvas p-4">
              <p className="text-xs font-medium text-muted">Tax year and items</p>
              <p className="mt-1.5 font-semibold text-ink">
                {filingCase.tax_year} ({filingCase.line_items.length} items · {(filingCase.documents ?? []).length} docs)
              </p>
            </div>
            <div className="hero-blue-card p-4">
              <p className="text-xs font-medium text-accent-border">Estimated tax</p>
              <p className="mt-1.5 text-xl font-semibold tabular-nums text-surface">
                {formatCurrency(breakdown.estimatedTax)}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-card border border-line bg-surface p-3.5">
              <dt className="text-xs text-muted">Income</dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-ink">
                {formatCurrency(breakdown.totalIncome)}
              </dd>
            </div>
            <div className="rounded-card border border-line bg-surface p-3.5">
              <dt className="text-xs text-muted">Deductions</dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-success-text">
                {formatCurrency(breakdown.totalDeductions)}
              </dd>
            </div>
            <div className="rounded-card border border-line bg-surface p-3.5">
              <dt className="text-xs text-muted">Expenses</dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-success-text">
                {formatCurrency(breakdown.totalExpenses)}
              </dd>
            </div>
            <div className="rounded-card border border-line bg-surface p-3.5">
              <dt className="text-xs text-muted">Credits</dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-accent">
                {formatCurrency(breakdown.totalCredits)}
              </dd>
            </div>
            <div className="col-span-2 rounded-card border border-line bg-canvas p-3.5 sm:col-span-1">
              <dt className="text-xs text-muted">Net taxable</dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-ink">
                {formatCurrency(breakdown.netTaxable)}
              </dd>
            </div>
          </dl>

          <div className="scroll-region max-h-96 overflow-y-auto sm:overflow-x-auto sm:rounded-card sm:border sm:border-line">
            <table className="block min-w-full text-sm sm:table sm:divide-y sm:divide-line">
              <thead className="sticky top-0 z-10 hidden border-b border-line bg-subtle text-xs font-medium text-muted sm:table-header-group">
                <tr>
                  <th className="px-3.5 py-2.5 text-left">Category</th>
                  <th className="px-3.5 py-2.5 text-left">Description</th>
                  <th className="px-3.5 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="block space-y-2.5 bg-surface sm:table-row-group sm:space-y-0 sm:divide-y sm:divide-line">
                {filingCase.line_items.length === 0 ? (
                  <tr className="block sm:table-row">
                    <td colSpan={3} className="block px-3.5 py-6 text-center text-xs text-muted sm:table-cell">
                      Add at least one line item in Step 2 before submitting for review.
                    </td>
                  </tr>
                ) : (
                  filingCase.line_items.map((item) => (
                    <tr
                      key={item.id}
                      className="block rounded-card border border-line p-3.5 sm:table-row sm:rounded-none sm:border-0 sm:p-0"
                    >
                      <td className="flex items-center justify-between py-1 sm:table-cell sm:px-3.5 sm:py-2.5">
                        <span className="text-xs font-medium text-muted sm:hidden">Category</span>
                        <CategoryBadge category={item.category} />
                      </td>
                      <td className="flex items-center justify-between gap-2 py-1 text-ink sm:table-cell sm:px-3.5 sm:py-2.5">
                        <span className="shrink-0 text-xs font-medium text-muted sm:hidden">Description</span>
                        <span className="min-w-0 text-right wrap-break-word sm:text-left">{item.description}</span>
                      </td>
                      <td className="flex items-center justify-between py-1 font-semibold tabular-nums text-ink sm:table-cell sm:px-3.5 sm:py-2.5 sm:text-right">
                        <span className="text-xs font-medium text-muted sm:hidden">Amount</span>
                        <span>{formatCurrency(item.amount)}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-between">
            <button type="button" onClick={() => setStep(1)} className="btn-secondary w-full sm:w-auto">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Edit line items
            </button>

            <button
              type="button"
              disabled={!isEditable || submitting || filingCase.line_items.length === 0}
              onClick={handleFinalSubmit}
              className="btn-primary w-full sm:w-auto"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {submitting ? "Submitting..." : "Submit filing for review"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
