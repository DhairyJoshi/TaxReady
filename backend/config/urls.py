from django.contrib import admin
from django.urls import path, re_path

from accounts.views import (
    ChangePasswordView,
    ClientListView,
    LoginView,
    LogoutView,
    MeView,
    RefreshView,
    RegisterView,
)
from filings.views import (
    BulkVerifyLineItemsView,
    DashboardMetricsView,
    FilingCommentListCreateView,
    FilingDetailView,
    FilingDocumentDetailView,
    FilingDocumentDownloadView,
    FilingDocumentListCreateView,
    FilingLineItemCreateView,
    FilingLineItemDetailView,
    FilingListCreateView,
    FilingStatusTransitionView,
    HealthCheckView,
    ReminderTaskStatusView,
    SendRemindersView,
)

urlpatterns = [
    path("admin/", admin.site.urls),
    re_path(r"^health/?$", HealthCheckView.as_view(), name="health-check"),
    re_path(r"^auth/register/?$", RegisterView.as_view(), name="auth-register"),
    re_path(r"^auth/login/?$", LoginView.as_view(), name="auth-login"),
    re_path(r"^auth/refresh/?$", RefreshView.as_view(), name="auth-refresh"),
    re_path(r"^auth/me/?$", MeView.as_view(), name="auth-me"),
    re_path(r"^auth/change-password/?$", ChangePasswordView.as_view(), name="auth-change-password"),
    re_path(r"^auth/logout/?$", LogoutView.as_view(), name="auth-logout"),
    re_path(r"^auth/clients/?$", ClientListView.as_view(), name="auth-clients"),
    re_path(r"^dashboard/metrics/?$", DashboardMetricsView.as_view(), name="dashboard-metrics"),
    re_path(r"^filings/?$", FilingListCreateView.as_view(), name="filings-list-create"),
    re_path(r"^filings/send-reminders/?$", SendRemindersView.as_view(), name="filings-send-reminders"),
    re_path(
        r"^filings/reminders/(?P<task_id>[^/]+)/?$",
        ReminderTaskStatusView.as_view(),
        name="filings-reminder-status",
    ),
    re_path(
        r"^filings/(?P<case_id>[^/]+)/comments/?$",
        FilingCommentListCreateView.as_view(),
        name="filing-comments",
    ),
    re_path(
        r"^filings/(?P<case_id>[^/]+)/documents/(?P<doc_id>[^/]+)/download/?$",
        FilingDocumentDownloadView.as_view(),
        name="filing-document-download",
    ),
    re_path(
        r"^filings/(?P<case_id>[^/]+)/documents/(?P<doc_id>[^/]+)/?$",
        FilingDocumentDetailView.as_view(),
        name="filing-document-detail",
    ),
    re_path(
        r"^filings/(?P<case_id>[^/]+)/documents/?$",
        FilingDocumentListCreateView.as_view(),
        name="filing-documents",
    ),
    re_path(
        r"^filings/(?P<case_id>[^/]+)/items/bulk-verify/?$",
        BulkVerifyLineItemsView.as_view(),
        name="filing-items-bulk-verify",
    ),
    re_path(r"^filings/(?P<case_id>[^/]+)/items/?$", FilingLineItemCreateView.as_view(), name="filing-items-create"),
    re_path(
        r"^filings/(?P<case_id>[^/]+)/items/(?P<item_id>[^/]+)/?$",
        FilingLineItemDetailView.as_view(),
        name="filing-item-detail",
    ),
    re_path(r"^filings/(?P<case_id>[^/]+)/status/?$", FilingStatusTransitionView.as_view(), name="filing-status"),
    re_path(r"^filings/(?P<case_id>[^/]+)/?$", FilingDetailView.as_view(), name="filing-detail"),
]
