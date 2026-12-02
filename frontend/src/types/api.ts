export type UserRole = "PREPARER" | "CLIENT";

export type FilingStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "IN_REVIEW"
  | "CHANGES_REQUESTED"
  | "FILED";

export type LineItemCategory = "INCOME" | "DEDUCTION" | "EXPENSE" | "CREDIT";

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  created_at: string;
}

export interface AuthResponse {
  user: UserSummary;
  access: string;
  refresh: string;
}

export interface FilingLineItem {
  id: string;
  filing_case_id: string;
  category: LineItemCategory;
  description: string;
  amount: string;
  is_verified: boolean;
  created_at: string;
}

export interface AuditActivityLog {
  id: string;
  filing_case_id: string;
  actor: UserSummary;
  action: string;
  previous_status: string;
  new_status: string;
  created_at: string;
}

export interface FilingDocument {
  id: string;
  filing_case_id: string;
  line_item_id: string | null;
  uploaded_by: UserSummary;
  original_name: string;
  content_type: string;
  file_size: number;
  created_at: string;
}

export interface FilingComment {
  id: string;
  filing_case_id: string;
  author: UserSummary;
  body: string;
  created_at: string;
}

export interface FilingCaseListItem {
  id: string;
  preparer: UserSummary;
  client: UserSummary;
  tax_year: number;
  title: string;
  status: FilingStatus;
  estimated_tax: string;
  reviewer_notes: string;
  line_items_count: number;
  verified_items_count: number;
  updated_at: string;
  created_at: string;
}

export interface FilingCaseDetail {
  id: string;
  preparer: UserSummary;
  client: UserSummary;
  tax_year: number;
  title: string;
  status: FilingStatus;
  estimated_tax: string;
  reviewer_notes: string;
  line_items: FilingLineItem[];
  documents?: FilingDocument[];
  comments?: FilingComment[];
  audit_logs: AuditActivityLog[];
  updated_at: string;
  created_at: string;
}

export interface PaginatedFilingsResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: FilingCaseListItem[];
}

export interface DashboardMetrics {
  total_cases: number;
  counts_by_status: Record<FilingStatus, number>;
  pending_review_count: number;
  changes_requested_count: number;
  filed_count: number;
  total_verified_deductions: string;
  cached_at: string;
}

export interface SendRemindersResponse {
  task_id: string;
  queued_count: number;
  status: "QUEUED";
}

export interface BulkVerifyLineItemsResponse {
  items: FilingLineItem[];
  updated_count: number;
  estimated_tax: string;
}

export interface ReminderTaskStatusResponse {
  task_id: string;
  state: string;
  result: { dispatched_count: number } | null;
}

export interface ApiErrorBody {
  code:
    | "INVALID_STATUS_TRANSITION"
    | "UNAUTHORIZED_CASE_ACCESS"
    | "VALIDATION_ERROR"
    | "CASE_NOT_FOUND"
    | "AUTHENTICATION_FAILED";
  message: string;
  details: Record<string, unknown>;
}

export interface WsFilingUpdatedEvent {
  type: "FILING_UPDATED";
  event:
    | "CASE_CREATED"
    | "CASE_UPDATED"
    | "LINE_ITEM_UPDATED"
    | "LINE_ITEM_VERIFIED"
    | "DOCUMENT_UPDATED"
    | "COMMENT_ADDED"
    | "STATUS_CHANGED"
    | "REMINDER_SENT";
  case_id: string;
  title: string;
  previous_status: string;
  new_status: FilingStatus;
  reviewer_notes: string;
  actor_id: string;
  actor_name: string;
  timestamp: string;
}
