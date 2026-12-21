import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Eye, Mail, RefreshCw, Send, X } from "lucide-react";
import { Link, useLocation } from "wouter";
import {
  getGetCurrentUserQueryKey,
  getListAdminEmailLogQueryKey,
  useGetCurrentUser,
  useListAdminEmailLog,
  useSendAdminTestEmail,
} from "@/lib/api-client";
import type { AdminEmailLogEntry } from "@/lib/api-client";
import { ResponsiveNav } from "@/components/responsive-nav";
import { ListPagination } from "@/components/list-pagination";
import { ThemeFooter } from "@/components/theme-footer";
import { extractErrorMessage } from "@/lib/errors";

type EmailLogWithPreview = AdminEmailLogEntry & { bodyHtml?: string | null };

function dateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(date);
}

function statusStyle(status: AdminEmailLogEntry["status"]): string {
  if (status === "sent")
    return "bg-[#e7efe6] text-[#315848] dark:bg-[#1d3228] dark:text-[#b4dec4]";
  if (status === "preview" || status === "skipped")
    return "bg-[#f4eddf] text-[#785f44] dark:bg-[#372d1f] dark:text-[#e7cfab]";
  return "bg-[#f7e9e6] text-[#8f463d] dark:bg-[#381d1a] dark:text-[#f0b4ac]";
}

export function AdminEmailLogPage() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const current = useGetCurrentUser({
    query: { queryKey: getGetCurrentUserQueryKey(), retry: false },
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [previewEmail, setPreviewEmail] = useState<EmailLogWithPreview | null>(null);
  const listParams = { page, search };
  const logQuery = useListAdminEmailLog(listParams, {
    query: {
      queryKey: getListAdminEmailLogQueryKey(listParams),
      enabled: !!current.data && current.data.role === "ADMIN",
      retry: false,
      refetchInterval: 15_000,
    },
  });
  const sendTest = useSendAdminTestEmail();
  const [feedback, setFeedback] = useState("");
  const [feedbackError, setFeedbackError] = useState(false);

  useEffect(() => {
    if (current.isError) setLocation("/login");
    else if (current.data && current.data.role !== "ADMIN") {
      setLocation("/dashboard");
    }
  }, [current.data, current.isError, setLocation]);

  if (current.isLoading || (!current.data && !current.isError)) {
    return (
      <main className="min-h-[100dvh] bg-background">
        <EmailLogHeader />
        <section className="mx-auto max-w-[1120px] px-5 py-10 sm:px-9">
          <div className="h-40 animate-pulse rounded-[22px] border border-border bg-card/70" />
        </section>
      </main>
    );
  }
  if (current.isError || current.data?.role !== "ADMIN") return null;

  const emails = (logQuery.data?.emails ?? []) as EmailLogWithPreview[];

  async function handleTestEmail() {
    setFeedback("");
    setFeedbackError(false);
    try {
      const result = await sendTest.mutateAsync();
      setFeedback(result.message);
      setFeedbackError(result.status === "failed" || result.status === "skipped");
      await queryClient.invalidateQueries({
        queryKey: getListAdminEmailLogQueryKey(listParams),
      });
    } catch (err) {
      setFeedback(
        extractErrorMessage(
          err,
          "The test email could not be attempted. Check the email log.",
        ),
      );
      setFeedbackError(true);
    }
  }

  return (
    <main className="flex min-h-[100dvh] flex-col bg-background">
      <EmailLogHeader />
      <section className="mx-auto w-full max-w-[1120px] flex-1 px-5 py-8 sm:px-9 sm:py-12">
        <div className="page-enter">
          <div className="eyebrow flex items-center gap-2 text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />
            Administrator workspace
          </div>
          <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h1 className="serif text-4xl font-semibold tracking-[-.06em] sm:text-5xl">
                Email log.
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
                Review transactional delivery attempts, inspect rendered email previews, and send a test message.
              </p>
            </div>
            <button
              type="button"
              onClick={handleTestEmail}
              disabled={sendTest.isPending}
              data-testid="button-send-test-email"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground transition hover:brightness-95 disabled:opacity-55"
            >
              {sendTest.isPending ? (
                <RefreshCw size={14} className="animate-spin" />
              ) : (
                <Send size={14} />
              )}
              Send test email
            </button>
          </div>
          {feedback && (
            <p
              role={feedbackError ? "alert" : "status"}
              data-testid="status-test-email"
              className={`mt-4 rounded-xl border p-3 text-sm ${
                feedbackError
                  ? "border-[#e3c2bb] bg-[#f7e9e6] text-[#8f463d] dark:border-[#6a342e] dark:bg-[#381d1a] dark:text-[#f0b4ac]"
                  : "border-[#bed1c1] bg-[#e7efe6] text-[#315848] dark:border-[#375c48] dark:bg-[#1d3228] dark:text-[#b4dec4]"
              }`}
            >
              {feedback}
            </p>
          )}
        </div>

        <label className="mt-6 block">
          <span className="sr-only">Search email log</span>
          <input
            className="field w-full sm:max-w-sm"
            maxLength={100}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search recipients, subjects, status"
          />
        </label>

        <div className="mt-7 overflow-hidden rounded-[22px] border border-border bg-card">
          {logQuery.isLoading ? (
            <div data-testid="loading-email-log" className="space-y-3 p-5 sm:p-7">
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="h-14 animate-pulse rounded-xl bg-muted/70"
                />
              ))}
            </div>
          ) : logQuery.isError ? (
            <div role="alert" data-testid="status-email-log-error" className="p-6">
              <p className="text-sm font-semibold text-[#8f463d] dark:text-[#f0b4ac]">
                The email log could not be loaded.
              </p>
              <button
                type="button"
                onClick={() => logQuery.refetch()}
                data-testid="button-retry-email-log"
                className="mt-3 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
              >
                Try again
              </button>
            </div>
          ) : emails.length === 0 ? (
            <div data-testid="empty-email-log" className="px-6 py-14 text-center">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#e9e9df] text-primary dark:bg-muted">
                <Mail size={20} />
              </div>
              <div className="eyebrow mt-5 text-primary">No messages yet</div>
              <h2 className="serif mt-2 text-2xl font-semibold tracking-[-.04em]">
                Email attempts will appear here.
              </h2>
              <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
                Send a test email or wait for an application, decision, payment,
                or matching campaign alert.
              </p>
            </div>
          ) : (
            <div data-testid="list-admin-email-log">
              <div className="hidden grid-cols-[1.2fr_.9fr_1.4fr_auto_auto] gap-4 border-b border-border bg-muted/40 px-5 py-3 text-[10px] font-bold uppercase tracking-[.1em] text-muted-foreground md:grid">
                <span>Time and recipient</span>
                <span>Type</span>
                <span>Subject and result</span>
                <span>Status</span>
                <span className="text-right">Preview</span>
              </div>
              <ul className="divide-y divide-border">
                {emails.map((email) => (
                  <li
                    key={email.id}
                    data-testid={`row-email-log-${email.id}`}
                    className="grid gap-3 px-4 py-4 sm:px-5 md:grid-cols-[1.2fr_.9fr_1.4fr_auto_auto] md:items-center md:gap-4"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold tabular-nums text-foreground">
                        {dateTime(email.createdAt)}
                      </p>
                      <p className="mt-1 break-all text-xs text-muted-foreground">
                        {email.toEmail}
                      </p>
                    </div>
                    <p className="text-xs font-medium capitalize text-muted-foreground">
                      {email.type.replaceAll("_", " ").toLowerCase()}
                    </p>
                    <div className="min-w-0">
                      <p className="break-words text-xs font-semibold">
                        {email.subject}
                      </p>
                      {email.status === "preview" ? (
                        <p
                          data-testid={`text-email-preview-note-${email.id}`}
                          className="mt-1 break-words text-xs leading-5 text-[#785f44] dark:text-[#e7cfab]"
                        >
                          Not delivered, email service not configured
                        </p>
                      ) : (
                        email.errorMessage && (
                          <p
                            data-testid={`text-email-error-${email.id}`}
                            className="mt-1 break-words text-xs leading-5 text-[#8f463d] dark:text-[#f0b4ac]"
                          >
                            {email.errorMessage}
                          </p>
                        )
                      )}
                    </div>
                    <span
                      data-testid={`status-email-${email.id}`}
                      className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.08em] ${statusStyle(email.status)}`}
                    >
                      {email.status === "sent" && <CheckCircle2 size={12} />}
                      {email.status}
                    </span>
                    <div className="flex justify-end">
                      {email.bodyHtml ? (
                        <button
                          type="button"
                          onClick={() => setPreviewEmail(email)}
                          data-testid={`button-preview-email-${email.id}`}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-foreground transition hover:bg-muted"
                        >
                          <Eye size={13} />
                          Preview
                        </button>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">—</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <ListPagination
          pagination={logQuery.data?.pagination}
          onPageChange={setPage}
          className="mt-4"
        />
        <p className="mt-3 text-xs text-muted-foreground">
          Showing 20 email attempts per page. The list refreshes automatically.
        </p>
      </section>

      {previewEmail && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Email preview"
          data-testid="dialog-email-preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          onClick={() => setPreviewEmail(null)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-[24px] border border-border bg-card shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
              <div className="min-w-0">
                <div className="eyebrow text-primary">
                  {previewEmail.type.replaceAll("_", " ")}
                </div>
                <h2 className="serif mt-1 truncate text-lg font-semibold">
                  {previewEmail.subject}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  To: {previewEmail.toEmail} · {dateTime(previewEmail.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewEmail(null)}
                aria-label="Close email preview"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-[#f6f4ee] p-3">
              <iframe
                title={`Email preview: ${previewEmail.subject}`}
                sandbox=""
                srcDoc={previewEmail.bodyHtml ?? ""}
                className="h-[460px] w-full rounded-xl border border-border bg-white"
              />
            </div>
          </div>
        </div>
      )}

      <ThemeFooter section="Email log" />
    </main>
  );
}

function EmailLogHeader() {
  return (
    <header className="flex min-h-[76px] flex-wrap items-center justify-between gap-3 border-b border-border/80 px-5 py-3 sm:px-9 lg:px-[7vw]">
      <Link
        href="/admin/dashboard"
        data-testid="link-email-log-brand"
        className="brand-mark text-foreground"
      >
        <span className="brand-symbol">
          <span />
          <span />
          <span />
        </span>
        <span className="font-semibold tracking-[-.04em]">
          tech sponsor<span className="text-primary">.</span>
        </span>
      </Link>
      <ResponsiveNav
        label="Administrator navigation"
        items={[
          { href: "/admin/campaigns", label: "Campaigns" },
          { href: "/admin/applications", label: "Applications" },
          { href: "/admin/submissions", label: "Submissions" },
          { href: "/admin/winners", label: "Winners" },
          { href: "/admin/invoices", label: "Invoices" },
          {
            href: "/admin/dashboard",
            label: "Dashboard",
            testId: "link-email-log-back",
          },
        ]}
        current={{ label: "Email log" }}
      />
    </header>
  );
}
