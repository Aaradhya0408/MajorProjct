import { useEffect, useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  BriefcaseBusiness,
  CalendarDays,
  CircleCheck,
  Clock3,
  ExternalLink,
  History,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { Link, useLocation } from "wouter";
import { z } from "zod";
import {
  getGetCurrentUserQueryKey,
  getListAdminCampaignApplicationsQueryKey,
  getListCreatorApplicationsQueryKey,
  useGetCurrentUser,
  useListCreatorApplications,
  useUpdateAdminCampaignApplicationDecision,
} from "@/lib/api-client";
import type {
  AdminCampaignApplication,
  AdminCampaignApplicationList,
  CampaignApplicationDecisionInput,
  CampaignApplicationStatus,
} from "@/lib/api-client";
import { customFetch } from "@/lib/api-client/custom-fetch";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { ListPagination } from "@/components/list-pagination";
import { CreatorInvoiceSection } from "@/components/invoices";
import { CreatorProjectLifecycle } from "@/components/project-submissions";
import { ResponsiveNav } from "@/components/responsive-nav";
import { ThemeFooter } from "@/components/theme-footer";
import { extractErrorMessage } from "@/lib/errors";

const REJECTION_REASONS = [
  {
    value: "FOLLOWERS_BELOW_REQUIREMENT",
    label: "Followers below the requirement",
  },
  { value: "NICHE_NOT_A_FIT", label: "Niche is not a fit" },
  { value: "PROFILE_INCOMPLETE", label: "Profile is incomplete" },
  {
    value: "APPLICATION_MESSAGE_TOO_WEAK",
    label: "Application message is too weak",
  },
  {
    value: "TOO_MANY_APPLICANTS",
    label: "Too many applicants for this campaign",
  },
  { value: "OTHER", label: "Other" },
] as const;

const ADMIN_STATUS_FILTERS: Array<{
  value: "ALL" | CampaignApplicationStatus;
  label: string;
}> = [
  { value: "ALL", label: "All" },
  { value: "UNDER_REVIEW", label: "Under review" },
  { value: "ACCEPTED", label: "Accepted" },
  { value: "IN_PROGRESS", label: "In progress" },
  { value: "SUBMITTED", label: "Submitted" },
  { value: "SUBMISSION_ACCEPTED", label: "Work accepted" },
  { value: "SUBMISSION_REJECTED", label: "Submission rejected" },
  { value: "WINNER", label: "Winner" },
  { value: "PAID", label: "Paid" },
  { value: "NOT_SELECTED", label: "Rejected" },
];

const decisionSchema = z
  .object({
    status: z.enum(["ACCEPTED", "NOT_SELECTED", "WINNER", "SUBMISSION_ACCEPTED"]),
    rejectionReason: z
      .enum([
        "FOLLOWERS_BELOW_REQUIREMENT",
        "NICHE_NOT_A_FIT",
        "PROFILE_INCOMPLETE",
        "APPLICATION_MESSAGE_TOO_WEAK",
        "TOO_MANY_APPLICANTS",
        "OTHER",
      ])
      .optional(),
    note: z.string().max(500, "Keep the note under 500 characters.").optional(),
    changeReason: z
      .string()
      .max(500, "Keep the reason under 500 characters.")
      .optional(),
  })
  .superRefine((value, context) => {
    if (value.status === "NOT_SELECTED" && !value.rejectionReason) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rejectionReason"],
        message: "Choose a reason for not selecting this application.",
      });
    }
    if (
      value.status === "NOT_SELECTED" &&
      value.rejectionReason === "OTHER" &&
      !value.note?.trim()
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["note"],
        message: "Add a short note when the reason is Other.",
      });
    }
  });

type DecisionValues = z.infer<typeof decisionSchema>;
type FormMode = "accept" | "reject" | "change" | "winner";

function appliedDate(value: string, withTime = false) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(
    "en",
    withTime
      ? {
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
        }
      : { month: "short", day: "numeric", year: "numeric" },
  ).format(date);
}

function statusLabel(status: CampaignApplicationStatus) {
  if (status === "UNDER_REVIEW") return "Applied";
  if (status === "NOT_SELECTED") return "Rejected";
  if (status === "IN_PROGRESS") return "In progress";
  if (status === "SUBMITTED") return "Submitted";
  if (status === "SUBMISSION_ACCEPTED") return "Submission accepted";
  if (status === "SUBMISSION_REJECTED") return "Submission rejected";
  return status
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function reasonLabel(reason?: string | null) {
  return (
    REJECTION_REASONS.find((item) => item.value === reason)?.label ??
    reason ??
    ""
  );
}

function StatusBadge({
  status,
  testId,
}: {
  status: CampaignApplicationStatus;
  testId?: string;
}) {
  const amber =
    status === "UNDER_REVIEW" ||
    status === "IN_PROGRESS" ||
    status === "SUBMITTED";
  const positive =
    status === "ACCEPTED" ||
    status === "SUBMISSION_ACCEPTED" ||
    status === "WINNER" ||
    status === "PAID";
  return (
    <span
      data-testid={testId ?? `status-application-${status.toLowerCase()}`}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.08em] ${
        amber
          ? "bg-[#f4eddf] text-[#785f44] dark:bg-[#372d1f] dark:text-[#e7cfab]"
          : positive
            ? "bg-[#e7efe6] text-[#315848] dark:bg-[#1d3228] dark:text-[#b4dec4]"
            : "bg-[#f7e9e6] text-[#8f463d] dark:bg-[#381d1a] dark:text-[#f0b4ac]"
      }`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {statusLabel(status)}
    </span>
  );
}

function ApplicationsHeader({ admin = false }: { admin?: boolean }) {
  return (
    <header className="flex min-h-[76px] items-center justify-between border-b border-border/80 px-5 sm:px-9 lg:px-[7vw]">
      <Link
        href={admin ? "/admin/dashboard" : "/dashboard"}
        data-testid="link-applications-brand"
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
        label={admin ? "Administrator navigation" : "Creator navigation"}
        items={
          admin
            ? [
                {
                  href: "/admin/campaigns",
                  label: "Campaigns",
                  testId: "link-applications-back",
                },
                { href: "/admin/submissions", label: "Submissions" },
                { href: "/admin/winners", label: "Winners" },
                { href: "/admin/invoices", label: "Invoices" },
                { href: "/admin/email-log", label: "Email log" },
                { href: "/admin/dashboard", label: "Dashboard" },
              ]
            : [
                {
                  href: "/campaigns",
                  label: "Discover campaigns",
                  testId: "link-applications-back",
                },
                { href: "/invoices", label: "Invoices" },
                { href: "/dashboard", label: "Dashboard" },
              ]
        }
        current={{ label: admin ? "Applications" : "My applications" }}
      />
    </header>
  );
}

function ApplicationsSkeleton({ admin = false }: { admin?: boolean }) {
  return (
    <div className="mt-8 space-y-3" data-testid="loading-applications">
      {[0, 1, 2].map((row) => (
        <div
          key={row}
          className="h-28 animate-pulse rounded-[20px] border border-border bg-card/70"
        />
      ))}
      <span className="sr-only">
        {admin
          ? "Loading campaign applications"
          : "Loading your applications"}
      </span>
    </div>
  );
}

export function CreatorApplicationsPage() {
  const [, setLocation] = useLocation();
  const current = useGetCurrentUser({
    query: { queryKey: getGetCurrentUserQueryKey(), retry: false },
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "PAST">(
    "ALL",
  );
  const listParams = { page, search };
  const applicationsQuery = useListCreatorApplications(listParams, {
    query: {
      queryKey: getListCreatorApplicationsQueryKey(listParams),
      enabled: !!current.data && current.data.role === "CREATOR",
      retry: false,
    },
  });

  useEffect(() => {
    if (current.isError) setLocation("/login");
    else if (current.data && current.data.role !== "CREATOR")
      setLocation("/admin/applications");
  }, [current.isError, current.data, setLocation]);

  if (current.isLoading || (!current.data && !current.isError)) {
    return (
      <main className="min-h-[100dvh] bg-background">
        <ApplicationsHeader />
        <section className="mx-auto max-w-[1040px] px-5 py-10 sm:px-9">
          <ApplicationsSkeleton />
        </section>
      </main>
    );
  }
  if (current.isError || current.data?.role !== "CREATOR") return null;

  const allApplications = applicationsQuery.data?.applications ?? [];
  const applications = allApplications.filter((app) => {
    if (statusFilter === "ACTIVE") {
      return [
        "UNDER_REVIEW",
        "ACCEPTED",
        "IN_PROGRESS",
        "SUBMITTED",
        "SUBMISSION_ACCEPTED",
        "SUBMISSION_REJECTED",
        "WINNER",
      ].includes(app.status);
    }
    if (statusFilter === "PAST") {
      return ["PAID", "NOT_SELECTED"].includes(app.status);
    }
    return true;
  });

  return (
    <main className="flex min-h-[100dvh] flex-col bg-background">
      <ApplicationsHeader />
      <section className="mx-auto w-full max-w-[1040px] flex-1 px-5 py-8 sm:px-9 sm:py-12">
        <div className="page-enter">
          <div className="eyebrow flex items-center gap-2 text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" /> Creator
            applications
          </div>
          <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h1 className="serif text-4xl font-semibold tracking-[-.06em] sm:text-5xl">
                Where you've leaned in.
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
                Every campaign brief you have applied to, kept together with its
                current review state.
              </p>
            </div>
            <div
              data-testid="text-creator-application-count"
              className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 font-mono text-xs font-semibold tabular-nums text-muted-foreground"
            >
              <BriefcaseBusiness size={14} className="text-primary" />
              {applicationsQuery.isLoading
                ? "Loading applications"
                : `${applicationsQuery.data?.pagination.total ?? allApplications.length} ${(applicationsQuery.data?.pagination.total ?? allApplications.length) === 1 ? "application" : "applications"}`}
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="block flex-1 sm:max-w-sm">
            <span className="sr-only">Search your applications</span>
            <input
              className="field w-full"
              maxLength={100}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search applications"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["ALL", "All"],
                ["ACTIVE", "Active"],
                ["PAST", "Completed / Rejected"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setStatusFilter(value)}
                data-testid={`filter-creator-app-${value.toLowerCase()}`}
                className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
                  statusFilter === value
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {applicationsQuery.isLoading ? (
          <ApplicationsSkeleton />
        ) : applicationsQuery.isError ? (
          <div
            role="alert"
            data-testid="status-creator-applications-error"
            className="mt-8 rounded-[22px] border border-[#e3c2bb] bg-card p-6 dark:border-[#6a342e]"
          >
            <p className="text-sm font-semibold text-[#8f463d] dark:text-[#f0b4ac]">
              Your applications couldn’t be loaded.
            </p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {extractErrorMessage(applicationsQuery.error)}
            </p>
            <button
              type="button"
              onClick={() => applicationsQuery.refetch()}
              data-testid="button-retry-creator-applications"
              className="mt-4 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
            >
              Try again
            </button>
          </div>
        ) : applications.length === 0 ? (
          <div
            data-testid="empty-creator-applications"
            className="mt-8 rounded-[24px] border border-dashed border-border bg-card/70 px-6 py-14 text-center"
          >
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#e9e9df] text-primary dark:bg-muted">
              <BriefcaseBusiness size={20} />
            </div>
            <div className="eyebrow mt-5 text-primary">
              {search || statusFilter !== "ALL"
                ? "No matches"
                : "Nothing submitted yet"}
            </div>
            <h2 className="serif mt-2 text-2xl font-semibold tracking-[-.04em]">
              {search || statusFilter !== "ALL"
                ? "No applications match this filter."
                : "Your next opportunity starts here."}
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
              {search || statusFilter !== "ALL"
                ? "Try a different campaign name or reset the filter."
                : "When you apply to a campaign, you’ll find its status and submission details here."}
            </p>
            {search || statusFilter !== "ALL" ? (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("ALL");
                }}
                className="mt-5 inline-flex min-h-11 items-center rounded-full border border-border px-5 py-3 text-sm font-semibold text-primary"
              >
                Clear filters
              </button>
            ) : (
              <Link
                href="/campaigns"
                data-testid="link-discover-from-applications"
                className="mt-5 inline-flex rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
              >
                Explore campaigns
              </Link>
            )}
          </div>
        ) : (
          <div
            className="mt-7 space-y-3"
            data-testid="list-creator-applications"
          >
            {applications.map((application) => (
              <article
                key={application.id}
                data-testid={`card-creator-application-${application.id}`}
                className="rounded-[20px] border border-border/80 bg-card p-4 sm:p-5"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="eyebrow text-primary">
                      Campaign application
                    </div>
                    <h2
                      className="serif mt-2 text-xl font-semibold leading-tight tracking-[-.04em]"
                      data-testid={`text-application-campaign-${application.id}`}
                    >
                      {application.campaignTitle}
                    </h2>
                    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
                      <span
                        data-testid={`text-application-applied-date-${application.id}`}
                        className="inline-flex items-center gap-1.5 font-mono tabular-nums"
                      >
                        <CalendarDays size={13} className="text-primary" />
                        Applied {appliedDate(application.appliedAt)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock3 size={13} className="text-primary" />
                        Payment rule acknowledged
                      </span>
                    </div>
                  </div>
                  <StatusBadge
                    status={application.status}
                    testId={`status-creator-application-${application.id}`}
                  />
                </div>
                <p
                  data-testid={`text-application-message-${application.id}`}
                  className="mt-4 whitespace-pre-wrap border-t border-border pt-4 text-sm leading-6 text-foreground/80"
                >
                  {application.personalMessage}
                </p>
                {application.status === "NOT_SELECTED" && (
                  <div
                    data-testid={`panel-application-decision-${application.id}`}
                    className="mt-4 rounded-xl border border-[#e5cfc4] bg-[#f7eee8] p-4 dark:border-[#6a342e] dark:bg-[#381d1a]"
                  >
                    <p className="eyebrow text-[#8b573d] dark:text-[#f0b4ac]">
                      Decision details
                    </p>
                    <p
                      data-testid={`text-application-rejection-reason-${application.id}`}
                      className="mt-2 text-sm font-semibold text-[#704832] dark:text-[#f0b4ac]"
                    >
                      {reasonLabel(application.rejectionReason) ||
                        "Reason not provided"}
                    </p>
                    {application.decisionNote && (
                      <p
                        data-testid={`text-application-decision-note-${application.id}`}
                        className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#704832] dark:text-[#f0b4ac]"
                      >
                        {application.decisionNote}
                      </p>
                    )}
                  </div>
                )}
                <CreatorProjectLifecycle application={application} />
              </article>
            ))}
          </div>
        )}
        <ListPagination
          pagination={applicationsQuery.data?.pagination}
          onPageChange={setPage}
          className="mt-5"
        />
        <CreatorInvoiceSection
          applications={allApplications}
          email={current.data.email}
          accountName={current.data.name}
        />
      </section>
      <ThemeFooter section="Your applications" />
    </main>
  );
}

function DecisionForm({
  application,
  mode,
  pending,
  onCancel,
  onSubmit,
  showRetry = false,
}: {
  application: AdminCampaignApplication;
  mode: FormMode;
  pending: boolean;
  onCancel: () => void;
  onSubmit: (data: CampaignApplicationDecisionInput) => void;
  showRetry?: boolean;
}) {
  const defaultStatus =
    mode === "accept"
      ? "ACCEPTED"
      : mode === "reject"
        ? "NOT_SELECTED"
        : mode === "winner"
          ? "WINNER"
          : application.status === "WINNER"
            ? "SUBMISSION_ACCEPTED"
            : application.status === "NOT_SELECTED"
              ? "ACCEPTED"
              : "NOT_SELECTED";
  const form = useForm<DecisionValues>({
    resolver: zodResolver(
      mode === "change" || mode === "winner"
        ? decisionSchema.superRefine((value, context) => {
            if (!value.changeReason?.trim()) {
              context.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["changeReason"],
                message: "Explain why this decision is changing.",
              });
            }
          })
        : decisionSchema,
    ),
    defaultValues: {
      status: defaultStatus,
      rejectionReason: undefined,
      note: "",
      changeReason: "",
    },
  });
  const status = form.watch("status");
  const chosenReason = form.watch("rejectionReason");

  const submit = (values: DecisionValues) => {
    onSubmit({
      status: values.status,
      ...(values.status === "NOT_SELECTED"
        ? {
            rejectionReason: values.rejectionReason,
            note: values.note?.trim() || undefined,
          }
        : { note: values.note?.trim() || undefined }),
      ...(mode === "change" || mode === "winner"
        ? { changeReason: values.changeReason?.trim() }
        : {}),
    });
  };

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(submit)}
        data-testid={`form-decision-${application.id}`}
        className="mt-4 space-y-3 rounded-xl border border-border bg-background/80 p-4"
      >
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-foreground">
            {mode === "change"
              ? "Change this decision"
              : mode === "winner"
                ? "Mark application as Winner"
                : mode === "accept"
                  ? "Accept application"
                  : "Record a decision"}
          </p>
          <button
            type="button"
            onClick={onCancel}
            data-testid={`button-cancel-decision-${application.id}`}
            className="text-xs font-semibold text-muted-foreground underline underline-offset-2"
          >
            Cancel
          </button>
        </div>
        {mode === "change" && (
          <FormField
            control={form.control}
            name="status"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs">New decision</FormLabel>
                <FormControl>
                  <select
                    {...field}
                    data-testid={`select-change-status-${application.id}`}
                    className="field !py-2.5"
                  >
                    {application.status === "WINNER" ? (
                      <option value="SUBMISSION_ACCEPTED">
                        Submission accepted
                      </option>
                    ) : (
                      <>
                        {application.status !== "ACCEPTED" && (
                          <option value="ACCEPTED">Accepted</option>
                        )}
                        {application.status !== "NOT_SELECTED" && (
                          <option value="NOT_SELECTED">Not selected</option>
                        )}
                      </>
                    )}
                  </select>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        )}
        {status === "NOT_SELECTED" && (
          <FormField
            control={form.control}
            name="rejectionReason"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs">
                  Reason for not selecting
                </FormLabel>
                <FormControl>
                  <select
                    {...field}
                    value={field.value ?? ""}
                    onChange={(event) =>
                      field.onChange(event.target.value || undefined)
                    }
                    data-testid={`select-rejection-reason-${application.id}`}
                    className="field !py-2.5"
                  >
                    <option value="">Choose a reason</option>
                    {REJECTION_REASONS.map((reason) => (
                      <option key={reason.value} value={reason.value}>
                        {reason.label}
                      </option>
                    ))}
                  </select>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        )}
        {(mode === "change" || mode === "winner") && (
          <FormField
            control={form.control}
            name="changeReason"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs">
                  Reason for changing this decision
                </FormLabel>
                <FormControl>
                  <textarea
                    {...field}
                    maxLength={500}
                    rows={2}
                    data-testid={`textarea-change-reason-${application.id}`}
                    className="field min-h-[72px] resize-y !py-2.5"
                    placeholder="Record why the prior decision is being updated."
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        )}
        <FormField
          control={form.control}
          name="note"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-xs">
                {chosenReason === "OTHER"
                  ? "Note · required for Other"
                  : "Optional note"}
              </FormLabel>
              <FormControl>
                <textarea
                  {...field}
                  maxLength={500}
                  rows={2}
                  data-testid={`textarea-decision-note-${application.id}`}
                  className="field min-h-[72px] resize-y !py-2.5"
                  placeholder="Optional context to display to the creator and audit trail."
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="submit"
            disabled={pending}
            data-testid={`button-confirm-decision-${application.id}`}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground transition hover:brightness-95 disabled:opacity-50"
          >
            {pending ? "Saving…" : showRetry ? "Retry" : "Save decision"}
          </button>
        </div>
      </form>
    </Form>
  );
}

function ApplicationReviewCard({
  application,
}: {
  application: AdminCampaignApplication;
}) {
  const queryClient = useQueryClient();
  const decision = useUpdateAdminCampaignApplicationDecision();
  const [mode, setMode] = useState<FormMode | null>(null);
  const [mutationError, setMutationError] = useState("");

  const decide = (data: CampaignApplicationDecisionInput) => {
    setMutationError("");
    decision.mutate(
      { applicationId: application.id, data },
      {
        onSuccess: () => {
          setMode(null);
          void queryClient.invalidateQueries({
            queryKey: getListAdminCampaignApplicationsQueryKey(),
          });
          void queryClient.invalidateQueries({
            predicate: (query) =>
              String(query.queryKey[0] ?? "").startsWith(
                "/api/admin/applications",
              ),
          });
          void queryClient.invalidateQueries({
            queryKey: getListCreatorApplicationsQueryKey(),
          });
          void queryClient.invalidateQueries({
            queryKey: ["/api/overview/admin"],
          });
          void queryClient.invalidateQueries({
            queryKey: ["/api/overview/creator"],
          });
          void queryClient.invalidateQueries({
            predicate: (query) =>
              String(query.queryKey[0] ?? "").startsWith("/api/admin/winners"),
          });
          void queryClient.invalidateQueries({
            predicate: (query) =>
              String(query.queryKey[0] ?? "").startsWith(
                "/api/creator/campaigns",
              ),
          });
        },
        onError: (err) => setMutationError(extractErrorMessage(err)),
      },
    );
  };

  return (
    <article
      data-testid={`row-admin-application-${application.id}`}
      className="p-5 sm:p-6"
    >
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              data-testid={`text-admin-application-creator-${application.id}`}
              className="serif text-lg font-semibold tracking-[-.03em]"
            >
              {application.creatorName}
            </h3>
            <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-semibold text-secondary-foreground">
              {application.creatorNiche}
            </span>
            <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
              {application.creatorCountry}
            </span>
          </div>
          <p className="mt-1.5 font-mono text-xs tabular-nums text-muted-foreground">
            Applied {appliedDate(application.appliedAt, true)}
          </p>
        </div>
        <StatusBadge
          status={application.status}
          testId={`status-admin-application-${application.id}`}
        />
      </div>

      <p
        data-testid={`text-admin-application-message-${application.id}`}
        className="mt-4 whitespace-pre-wrap text-sm leading-6 text-foreground/85"
      >
        {application.personalMessage}
      </p>

      {application.platforms.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {application.platforms.map((platform) => (
            <a
              key={platform.platform}
              href={platform.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/70 px-3 py-1.5 text-xs font-medium tabular-nums transition hover:bg-muted"
            >
              <span>{platform.platform}</span>
              <span className="text-muted-foreground">
                ·{" "}
                {new Intl.NumberFormat("en", { notation: "compact" }).format(
                  platform.followers,
                )}
              </span>
              {platform.verified && (
                <BadgeCheck size={13} className="text-primary" />
              )}
              <ExternalLink size={11} className="text-muted-foreground" />
            </a>
          ))}
        </div>
      )}

      {(application.rejectionReason ||
        application.decisionNote ||
        application.decidedByName) && (
        <div className="mt-4 rounded-xl border border-border bg-background/60 p-3.5 text-xs leading-5">
          {application.rejectionReason && (
            <p className="font-semibold text-[#8f463d] dark:text-[#f0b4ac]">
              Reason: {reasonLabel(application.rejectionReason)}
            </p>
          )}
          {application.decisionNote && (
            <p className="mt-1 text-foreground/85">
              {application.decisionNote}
            </p>
          )}
          {application.decidedByName && application.decidedAt && (
            <p className="mt-1.5 flex items-center gap-1.5 text-muted-foreground">
              <UserRound size={12} /> Decided by {application.decidedByName} on{" "}
              {appliedDate(application.decidedAt, true)}
            </p>
          )}
        </div>
      )}

      {application.decisionHistory.length > 1 && (
        <details className="mt-3 text-xs text-muted-foreground">
          <summary className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-primary">
            <History size={13} /> Decision history (
            {application.decisionHistory.length})
          </summary>
          <ul className="mt-2 space-y-1.5 border-l-2 border-border pl-3">
            {application.decisionHistory.map((item) => (
              <li key={item.id}>
                <span className="font-semibold text-foreground">
                  {statusLabel(item.status)}
                </span>{" "}
                by {item.decidedByName} ({appliedDate(item.decidedAt, true)})
                {item.changeReason ? ` · ${item.changeReason}` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}

      {mutationError && (
        <p
          role="alert"
          data-testid={`status-admin-decision-error-${application.id}`}
          className="mt-4 rounded-xl border border-[#e3c2bb] bg-[#f7e9e6] p-3 text-xs text-[#8f463d] dark:border-[#6a342e] dark:bg-[#381d1a] dark:text-[#f0b4ac]"
        >
          {mutationError}
        </p>
      )}

      {application.status === "UNDER_REVIEW" ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={decision.isPending}
            onClick={() => setMode("accept")}
            data-testid={`button-accept-application-${application.id}`}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground transition hover:brightness-95 disabled:opacity-50"
          >
            <CircleCheck size={14} />
            Accept
          </button>
          <button
            type="button"
            disabled={decision.isPending}
            onClick={() => setMode("reject")}
            data-testid={`button-reject-application-${application.id}`}
            className="inline-flex items-center justify-center gap-2 rounded-full border border-[#c99783] px-4 py-2.5 text-xs font-semibold text-[#8b573d] transition hover:bg-[#f7eee8] disabled:opacity-50 dark:border-[#6a4434] dark:text-[#e3a88d] dark:hover:bg-[#38231b]"
          >
            Reject
          </button>
        </div>
      ) : [
          "ACCEPTED",
          "NOT_SELECTED",
          "SUBMISSION_ACCEPTED",
          "WINNER",
        ].includes(application.status) ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {(application.status as string) === "SUBMISSION_ACCEPTED" && (
            <button
              type="button"
              disabled={decision.isPending}
              onClick={() => setMode("winner")}
              data-testid={`button-mark-winner-${application.id}`}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#e7efe6] px-4 py-2.5 text-xs font-semibold text-[#315848] transition hover:bg-[#dce8dc] disabled:opacity-50 dark:bg-[#1d3228] dark:text-[#b4dec4]"
            >
              <CircleCheck size={14} />
              Mark winner
            </button>
          )}
          {["ACCEPTED", "NOT_SELECTED", "WINNER"].includes(
            application.status,
          ) && (
            <button
              type="button"
              disabled={decision.isPending}
              onClick={() => setMode("change")}
              data-testid={`button-change-decision-${application.id}`}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-border px-4 py-2.5 text-xs font-semibold text-foreground transition hover:bg-muted disabled:opacity-50"
            >
              Change decision
            </button>
          )}
        </div>
      ) : null}

      {mode && (
        <DecisionForm
          application={application}
          mode={mode}
          pending={decision.isPending}
          showRetry={!!mutationError}
          onCancel={() => setMode(null)}
          onSubmit={decide}
        />
      )}
    </article>
  );
}

export function AdminApplicationsPage() {
  const [, setLocation] = useLocation();
  const current = useGetCurrentUser({
    query: { queryKey: getGetCurrentUserQueryKey(), retry: false },
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | CampaignApplicationStatus
  >("ALL");

  const applicationsQuery = useQuery({
    queryKey: [
      "/api/admin/applications",
      { page, search, status: statusFilter },
    ],
    queryFn: () => {
      const qs = new URLSearchParams();
      qs.set("page", String(page));
      if (search.trim()) qs.set("search", search.trim());
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      return customFetch<AdminCampaignApplicationList>(
        `/api/admin/applications?${qs.toString()}`,
      );
    },
    enabled: !!current.data && current.data.role === "ADMIN",
    retry: false,
  });

  useEffect(() => {
    if (current.isError) setLocation("/login");
    else if (current.data && current.data.role !== "ADMIN")
      setLocation("/dashboard");
  }, [current.isError, current.data, setLocation]);

  const groupedApplications = useMemo(() => {
    const groups = new Map<string, AdminCampaignApplication[]>();
    for (const application of applicationsQuery.data?.applications ?? []) {
      const existing = groups.get(application.campaignId) ?? [];
      existing.push(application);
      groups.set(application.campaignId, existing);
    }
    return [...groups.entries()].map(([campaignId, applications]) => ({
      campaignId,
      title: applications[0]?.campaignTitle ?? "Campaign",
      applications,
    }));
  }, [applicationsQuery.data?.applications]);

  if (current.isLoading || (!current.data && !current.isError)) {
    return (
      <main className="min-h-[100dvh] bg-background">
        <ApplicationsHeader admin />
        <section className="mx-auto max-w-[1120px] px-5 py-10 sm:px-9">
          <ApplicationsSkeleton admin />
        </section>
      </main>
    );
  }
  if (current.isError || current.data?.role !== "ADMIN") return null;

  const applications = applicationsQuery.data?.applications ?? [];

  return (
    <main className="flex min-h-[100dvh] flex-col bg-background">
      <ApplicationsHeader admin />
      <section className="mx-auto w-full max-w-[1120px] flex-1 px-5 py-8 sm:px-9 sm:py-12">
        <div className="page-enter">
          <div className="eyebrow flex items-center gap-2 text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />{" "}
            Administrator workspace
          </div>
          <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h1 className="serif text-4xl font-semibold tracking-[-.06em] sm:text-5xl">
                Campaign applications.
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
                A considered, traceable review of every creator application,
                organized by campaign.
              </p>
            </div>
            <div
              data-testid="text-admin-application-count"
              className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 font-mono text-xs font-semibold tabular-nums text-muted-foreground"
            >
              <ShieldCheck size={14} className="text-primary" />
              {applicationsQuery.isLoading
                ? "Loading applications"
                : `${applicationsQuery.data?.pagination.total ?? applications.length} ${(applicationsQuery.data?.pagination.total ?? applications.length) === 1 ? "application" : "applications"}`}
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-3">
          <label className="block sm:max-w-sm">
            <span className="sr-only">Search campaign applications</span>
            <input
              className="field w-full"
              maxLength={100}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search campaigns, creators, messages"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {ADMIN_STATUS_FILTERS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => {
                  setStatusFilter(item.value);
                  setPage(1);
                }}
                data-testid={`filter-admin-app-${item.value.toLowerCase()}`}
                className={`rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                  statusFilter === item.value
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {applicationsQuery.isLoading ? (
          <ApplicationsSkeleton admin />
        ) : applicationsQuery.isError ? (
          <div
            role="alert"
            data-testid="status-admin-applications-error"
            className="mt-8 rounded-[22px] border border-[#e3c2bb] bg-card p-6 dark:border-[#6a342e]"
          >
            <p className="text-sm font-semibold text-[#8f463d] dark:text-[#f0b4ac]">
              Applications couldn’t be loaded.
            </p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {extractErrorMessage(applicationsQuery.error)}
            </p>
            <button
              type="button"
              onClick={() => applicationsQuery.refetch()}
              data-testid="button-retry-admin-applications"
              className="mt-4 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
            >
              Try again
            </button>
          </div>
        ) : !applications.length ? (
          <div
            data-testid="empty-admin-applications"
            className="mt-8 rounded-[24px] border border-dashed border-border bg-card/70 px-6 py-14 text-center"
          >
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#e9e9df] text-primary dark:bg-muted">
              <CircleCheck size={20} />
            </div>
            <div className="eyebrow mt-5 text-primary">
              {search || statusFilter !== "ALL"
                ? "No matches"
                : "No applications yet"}
            </div>
            <h2 className="serif mt-2 text-2xl font-semibold tracking-[-.04em]">
              {search || statusFilter !== "ALL"
                ? "No applications match this filter."
                : "The campaign inbox is clear."}
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
              {search || statusFilter !== "ALL"
                ? "Try another creator, campaign, or clear the status filter."
                : "Creator applications will appear here, grouped under their campaign."}
            </p>
            {search || statusFilter !== "ALL" ? (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("ALL");
                  setPage(1);
                }}
                className="mt-5 inline-flex min-h-11 items-center rounded-full border border-border px-5 py-3 text-sm font-semibold text-primary"
              >
                Clear filters
              </button>
            ) : (
              <Link
                href="/admin/campaigns"
                className="mt-5 inline-flex min-h-11 items-center rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
              >
                Review campaign listings
              </Link>
            )}
          </div>
        ) : (
          <div
            className="mt-8 space-y-7"
            data-testid="list-admin-applications"
          >
            {groupedApplications.map((group) => (
              <section
                key={group.campaignId}
                data-testid={`group-admin-applications-${group.campaignId}`}
                className="overflow-hidden rounded-[22px] border border-border/80 bg-card"
              >
                <header className="flex flex-col gap-2 border-b border-border bg-[#f0efe7] px-5 py-4 dark:bg-muted/40 sm:flex-row sm:items-end sm:justify-between sm:px-6">
                  <div>
                    <div className="eyebrow text-primary">Campaign</div>
                    <h2
                      className="serif mt-1 text-xl font-semibold tracking-[-.04em]"
                      data-testid={`text-admin-application-campaign-${group.campaignId}`}
                    >
                      {group.title}
                    </h2>
                  </div>
                  <span
                    data-testid={`text-admin-campaign-count-${group.campaignId}`}
                    className="font-mono text-xs font-medium tabular-nums text-muted-foreground"
                  >
                    {group.applications.length}{" "}
                    {group.applications.length === 1 ? "creator" : "creators"}
                  </span>
                </header>
                <div className="divide-y divide-border">
                  {group.applications.map((application) => (
                    <ApplicationReviewCard
                      key={application.id}
                      application={application}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
        <ListPagination
          pagination={applicationsQuery.data?.pagination}
          onPageChange={setPage}
          className="mt-5"
        />
      </section>
      <ThemeFooter section="Application register" />
    </main>
  );
}
