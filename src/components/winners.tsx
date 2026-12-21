import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Award } from "lucide-react";
import { Link, useLocation } from "wouter";
import { getGetCurrentUserQueryKey, useGetCurrentUser } from "@/lib/api-client";
import type { AdminWinnerEntry, AdminWinnerList } from "@/lib/api-client";
import { customFetch } from "@/lib/api-client/custom-fetch";
import { ListPagination } from "@/components/list-pagination";
import { ResponsiveNav } from "@/components/responsive-nav";
import { ThemeFooter } from "@/components/theme-footer";
import { extractErrorMessage } from "@/lib/errors";

function awardedDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function winnerStatusLabel(status: AdminWinnerEntry["status"]): string {
  return status === "PAID" ? "Paid" : "Winner";
}

function winnerRewardLabel(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

function WinnersHeader() {
  return (
    <header className="flex min-h-[76px] items-center justify-between border-b border-border/80 px-5 sm:px-9 lg:px-[7vw]">
      <Link
        href="/admin/dashboard"
        data-testid="link-winners-brand"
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
          { href: "/admin/invoices", label: "Invoices" },
          { href: "/admin/email-log", label: "Email log" },
          {
            href: "/admin/dashboard",
            label: "Dashboard",
            testId: "link-winners-back",
          },
        ]}
        current={{ label: "Winners", testId: "link-admin-winners-current" }}
      />
    </header>
  );
}

function WinnersSkeleton() {
  return (
    <div data-testid="loading-winners" className="space-y-3 p-5 sm:p-7">
      {[0, 1, 2].map((row) => (
        <div
          key={row}
          className="h-14 animate-pulse rounded-xl bg-muted/70"
        />
      ))}
      <span className="sr-only">Loading winners leaderboard</span>
    </div>
  );
}

export function AdminWinnersPage() {
  const [, setLocation] = useLocation();
  const current = useGetCurrentUser({
    query: { queryKey: getGetCurrentUserQueryKey(), retry: false },
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");

  const winnersQuery = useQuery({
    queryKey: ["/api/admin/winners", { page, search }],
    queryFn: () => {
      const qs = new URLSearchParams();
      qs.set("page", String(page));
      if (search.trim()) qs.set("search", search.trim());
      return customFetch<AdminWinnerList>(
        `/api/admin/winners?${qs.toString()}`,
      );
    },
    enabled: !!current.data && current.data.role === "ADMIN",
    retry: false,
  });

  useEffect(() => {
    if (current.isError) setLocation("/login");
    else if (current.data && current.data.role !== "ADMIN") {
      setLocation("/dashboard");
    }
  }, [current.data, current.isError, setLocation]);

  if (current.isLoading || (!current.data && !current.isError)) {
    return (
      <main className="min-h-[100dvh] bg-background">
        <WinnersHeader />
        <section className="mx-auto max-w-[1120px] px-5 py-10 sm:px-9">
          <div className="overflow-hidden rounded-[22px] border border-border bg-card">
            <WinnersSkeleton />
          </div>
        </section>
      </main>
    );
  }
  if (current.isError || current.data?.role !== "ADMIN") return null;

  const winners = winnersQuery.data?.winners ?? [];
  const totalWinners = winnersQuery.data?.pagination.total ?? winners.length;

  return (
    <main className="flex min-h-[100dvh] flex-col bg-background">
      <WinnersHeader />
      <section className="mx-auto w-full max-w-[1120px] flex-1 px-5 py-8 sm:px-9 sm:py-12">
        <div className="page-enter">
          <div className="eyebrow text-primary">Administrator workspace</div>
          <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h1 className="serif text-4xl font-semibold tracking-[-.06em] sm:text-5xl">
                Winners leaderboard.
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
                Campaign winners selected from accepted submissions, ordered by
                most recent award date.
              </p>
            </div>
            <div
              data-testid="text-admin-winner-count"
              className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 font-mono text-xs font-semibold tabular-nums text-muted-foreground"
            >
              <Award size={14} className="text-primary" />
              {winnersQuery.isLoading
                ? "Loading winners"
                : `${totalWinners} ${totalWinners === 1 ? "winner" : "winners"}`}
            </div>
          </div>
        </div>

        <label className="mt-6 block">
          <span className="sr-only">Search winners</span>
          <input
            className="field w-full sm:max-w-sm"
            maxLength={100}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search campaigns, creators, status"
          />
        </label>

        <div className="mt-7 overflow-hidden rounded-[22px] border border-border bg-card">
          {winnersQuery.isLoading ? (
            <WinnersSkeleton />
          ) : winnersQuery.isError ? (
            <div role="alert" data-testid="status-admin-winners-error" className="p-6">
              <p className="text-sm font-semibold text-[#8f463d] dark:text-[#f0b4ac]">
                Winners leaderboard could not be loaded.
              </p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                {extractErrorMessage(winnersQuery.error)}
              </p>
              <button
                type="button"
                onClick={() => winnersQuery.refetch()}
                data-testid="button-retry-admin-winners"
                className="mt-4 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
              >
                Try again
              </button>
            </div>
          ) : winners.length === 0 ? (
            <div
              data-testid="empty-admin-winners"
              className="px-6 py-14 text-center"
            >
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#e9e9df] text-primary dark:bg-muted">
                <Award size={20} />
              </div>
              <div className="eyebrow mt-5 text-primary">
                {search ? "No matches" : "No winners recorded yet"}
              </div>
              <h2 className="serif mt-2 text-2xl font-semibold tracking-[-.04em]">
                {search
                  ? "No winners match this search."
                  : "Selected winners will appear here."}
              </h2>
              <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
                {search
                  ? "Try another campaign title, creator name, or clear your search."
                  : "Accept a project submission and mark the application as Winner to publish it to the leaderboard."}
              </p>
              {search ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setPage(1);
                  }}
                  className="mt-5 inline-flex min-h-11 items-center rounded-full border border-border px-5 py-3 text-sm font-semibold text-primary"
                >
                  Clear search
                </button>
              ) : (
                <Link
                  href="/admin/applications"
                  className="mt-5 inline-flex min-h-11 items-center rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
                >
                  Review applications
                </Link>
              )}
            </div>
          ) : (
            <div data-testid="list-admin-winners">
              <div className="hidden grid-cols-[1.4fr_1.1fr_.7fr_.8fr] gap-4 border-b border-border bg-muted/40 px-6 py-3 text-[10px] font-bold uppercase tracking-[.1em] text-muted-foreground md:grid">
                <span>Campaign</span>
                <span>Creator</span>
                <span>Status</span>
                <span className="text-right">Date</span>
              </div>
              <ul className="divide-y divide-border">
                {winners.map((winner) => (
                  <li
                    key={winner.id}
                    data-testid={`row-admin-winner-${winner.id}`}
                    className="grid gap-3 px-5 py-4 transition hover:bg-muted/20 sm:px-6 md:grid-cols-[1.4fr_1.1fr_.7fr_.8fr] md:items-center md:gap-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {winner.campaignTitle}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {winner.organizerName} ·{" "}
                        <span className="font-mono tabular-nums">
                          {winnerRewardLabel(
                            winner.rewardAmount,
                            winner.currency,
                          )}
                        </span>
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {winner.creatorName}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {winner.creatorNiche}
                        {winner.creatorCountry
                          ? ` · ${winner.creatorCountry}`
                          : ""}
                      </p>
                    </div>
                    <div>
                      <span
                        data-testid={`status-admin-winner-${winner.id}`}
                        className="text-xs font-semibold text-[#315848] dark:text-[#b4dec4]"
                      >
                        {winnerStatusLabel(winner.status)}
                      </span>
                    </div>
                    <p
                      data-testid={`date-admin-winner-${winner.id}`}
                      className="font-mono text-xs tabular-nums text-muted-foreground md:text-right"
                    >
                      {awardedDate(winner.awardedAt)}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <ListPagination
          pagination={winnersQuery.data?.pagination}
          onPageChange={setPage}
          className="mt-5"
        />
      </section>
      <ThemeFooter section="Winners leaderboard" />
    </main>
  );
}
