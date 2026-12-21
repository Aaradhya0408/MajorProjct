import { useEffect, useMemo, useState, type ReactNode } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  CheckCircle2,
  CircleCheck,
  Filter,
  Globe2,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  UsersRound,
  XCircle,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useParams } from "wouter";
import { z } from "zod";
import {
  getGetCreatorCampaignQueryKey,
  getGetCreatorProfileQueryKey,
  getGetCurrentUserQueryKey,
  getListCreatorApplicationsQueryKey,
  useCreateCreatorCampaignApplication,
  useGetCreatorCampaign,
  useGetCreatorProfile,
  useGetCurrentUser,
  useListCreatorApplications,
} from "@/lib/api-client";
import type {
  AdminCampaign,
  AdminCampaignList,
  CampaignApplicationInput,
  CampaignWinner,
  CreatorNiche,
  CreatorPlatform,
  CreatorProfile,
  Pagination,
} from "@/lib/api-client";
import { customFetch } from "@/lib/api-client/custom-fetch";
import { Form } from "@/components/ui/form";
import { COUNTRY_OPTIONS } from "@/lib/countries";
import { CreatorProjectLifecycle } from "@/components/project-submissions";
import { ResponsiveNav } from "@/components/responsive-nav";
import { ListPagination } from "@/components/list-pagination";
import { ThemeFooter } from "@/components/theme-footer";
import { extractErrorMessage } from "@/lib/errors";

const NICHE_VALUES: CreatorNiche[] = [
  "Technology",
  "AI",
  "Developer tools",
  "Gaming",
  "Education",
  "Business",
  "Other",
];
const PLATFORM_VALUES: CreatorPlatform[] = [
  "Instagram",
  "YouTube",
  "LinkedIn",
  "X",
  "TikTok",
  "GitHub",
];

function reward(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency }).format(
      amount,
    );
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function dateLabel(value: string) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en", {
        month: "long",
        day: "numeric",
        year: "numeric",
      }).format(date);
}

function countryName(code: string) {
  return COUNTRY_OPTIONS.find((country) => country.code === code)?.name ?? code;
}

function rejectionReasonLabel(reason?: string | null) {
  const labels: Record<string, string> = {
    FOLLOWERS_BELOW_REQUIREMENT: "Followers below the requirement",
    NICHE_NOT_A_FIT: "Niche is not a fit",
    PROFILE_INCOMPLETE: "Profile is incomplete",
    APPLICATION_MESSAGE_TOO_WEAK: "Application message is too weak",
    TOO_MANY_APPLICANTS: "Too many applicants for this campaign",
    OTHER: "Other",
  };
  return reason ? labels[reason] ?? reason : "";
}

function applicationStatusLabel(status: string) {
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

function applicationStatusTone(status: string) {
  if (
    status === "UNDER_REVIEW" ||
    status === "IN_PROGRESS" ||
    status === "SUBMITTED"
  ) {
    return "border-[#e2d2b8] bg-[#f4eddf] text-[#785f44] dark:border-[#5e4a31] dark:bg-[#372d1f] dark:text-[#e7cfab]";
  }
  if (status === "NOT_SELECTED" || status === "SUBMISSION_REJECTED") {
    return "border-[#e5c2bb] bg-[#f7e9e6] text-[#8f463d] dark:border-[#6a342e] dark:bg-[#381d1a] dark:text-[#f0b4ac]";
  }
  return "border-[#bed1c1] bg-[#e7efe6] text-[#315848] dark:border-[#375c48] dark:bg-[#1d3228] dark:text-[#b4dec4]";
}

function eligibility(campaign: AdminCampaign, profile: CreatorProfile) {
  const reasons: string[] = [];
  const anyCountry = campaign.allowedCountries.includes("Any");
  if (!anyCountry) {
    if (!profile.country.trim()) {
      reasons.push(
        "Complete your country in your creator profile to check eligibility.",
      );
    } else if (!campaign.allowedCountries.includes(profile.country)) {
      reasons.push("Your country is not in the allowed list.");
    }
  }
  if (!profile.niche.trim()) {
    reasons.push(
      "Complete your niche in your creator profile to check eligibility.",
    );
  } else if (!campaign.niches.includes(profile.niche as never)) {
    reasons.push(
      `Your ${profile.niche || "unspecified"} niche is not included. This campaign is looking for ${campaign.niches.join(", ")} creators.`,
    );
  }
  const linked = profile.platforms.filter(
    (item) =>
      item.url.trim() && campaign.acceptedPlatforms.includes(item.platform),
  );
  const qualified = linked.filter(
    (item) => item.followers >= campaign.minimumFollowers,
  );
  if (qualified.length === 0) {
    if (!linked.length) {
      reasons.push(
        `Add a public ${campaign.acceptedPlatforms.join(" or ")} profile link to your creator profile.`,
      );
    } else {
      const needed = new Intl.NumberFormat("en").format(
        campaign.minimumFollowers,
      );
      reasons.push(
        `You need at least ${needed} followers on ${linked.map((item) => item.platform).join(" or ")}.`,
      );
    }
  }
  return { eligible: reasons.length === 0, reasons };
}

function LoadingBlock() {
  return (
    <div
      className="mt-8 animate-pulse space-y-4"
      data-testid="loading-creator-campaigns"
    >
      <div className="h-36 rounded-[22px] bg-muted" />
      <div className="grid gap-4 md:grid-cols-2">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="h-64 rounded-[22px] bg-muted" />
        ))}
      </div>
    </div>
  );
}

function CampaignHeader({ back = false }: { back?: boolean }) {
  return (
    <header className="flex min-h-[76px] items-center justify-between border-b border-border/80 px-5 sm:px-9 lg:px-[7vw]">
      <Link
        href="/dashboard"
        data-testid="link-campaign-brand-dashboard"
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
        label="Creator navigation"
        items={[
          {
            href: back ? "/campaigns" : "/dashboard",
            label: back ? "All opportunities" : "Creator dashboard",
            testId: back ? "link-back-campaigns" : "link-campaign-dashboard",
          },
          { href: "/my-campaigns", label: "My applications" },
          { href: "/invoices", label: "Invoices" },
        ]}
        current={!back ? { label: "Campaigns" } : undefined}
      />
    </header>
  );
}

function PaymentRule({
  campaign,
  compact = false,
}: {
  campaign: AdminCampaign;
  compact?: boolean;
}) {
  return (
    <div
      data-testid={`panel-payment-rule-${campaign.id}`}
      className={`flex gap-3 rounded-xl border border-[#d7d7c7] bg-[#f0efe7] dark:border-border dark:bg-muted/40 ${compact ? "p-3.5" : "p-4 sm:p-5"}`}
    >
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#dce4d9] text-primary dark:bg-secondary">
        <ShieldCheck size={17} />
      </div>
      <div className="min-w-0">
        <div className="eyebrow text-primary">Payment rule · fixed</div>
        <p className="mt-1 text-xs leading-5 text-foreground sm:text-sm sm:leading-6">
          {campaign.paymentRule}
        </p>
      </div>
    </div>
  );
}

function EligibilityPanel({
  campaign,
  profile,
}: {
  campaign: AdminCampaign;
  profile?: CreatorProfile;
}) {
  if (!profile) {
    return (
      <div
        className="rounded-xl border border-border bg-muted/60 p-4 text-sm leading-6 text-muted-foreground"
        data-testid={`status-eligibility-unavailable-${campaign.id}`}
      >
        Your profile details could not be loaded, so eligibility cannot be
        calculated right now.
      </div>
    );
  }
  if (profile.approvalStatus === "PENDING_APPROVAL") {
    return (
      <div
        className="flex gap-3 rounded-xl border border-[#e2d2b8] bg-[#f4eddf] p-4 dark:border-[#5e4a31] dark:bg-[#372d1f]"
        data-testid={`status-eligibility-pending-${campaign.id}`}
      >
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#eadcc4] text-[#805a36] dark:bg-[#493a27] dark:text-[#e7cfab]">
          <BadgeCheck size={17} />
        </div>
        <div>
          <span className="inline-flex rounded-full bg-[#eadcc4] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[.08em] text-[#664b30] dark:bg-[#493a27] dark:text-[#e7cfab]">
            Eligibility pending
          </span>
          <p className="mt-2 text-xs leading-5 text-[#785f44] dark:text-[#e7cfab]">
            You can browse this opportunity now. We’ll show your eligibility
            once your creator profile is approved.
          </p>
        </div>
      </div>
    );
  }
  if (profile.approvalStatus !== "APPROVED") {
    return (
      <div
        className="rounded-xl border border-border bg-muted/60 p-4 text-sm leading-6 text-muted-foreground"
        data-testid={`status-eligibility-unavailable-${campaign.id}`}
      >
        <span className="inline-flex rounded-full bg-muted px-2.5 py-1 text-[10px] font-bold uppercase tracking-[.08em]">
          Approval required
        </span>
        <p className="mt-2">
          Creator profile approval is needed before eligibility can be
          calculated.
        </p>
      </div>
    );
  }

  const result = eligibility(campaign, profile);
  return result.eligible ? (
    <div
      className="flex gap-3 rounded-xl border border-[#bed1c1] bg-[#e7efe6] p-4 dark:border-[#375c48] dark:bg-[#1d3228]"
      data-testid={`status-eligible-${campaign.id}`}
    >
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#d3dfd2] text-[#315848] dark:bg-[#2a4939] dark:text-[#b4dec4]">
        <CheckCircle2 size={18} />
      </div>
      <div>
        <p className="text-sm font-semibold text-[#315848] dark:text-[#b4dec4]">
          You are eligible
        </p>
        <p className="mt-1 text-xs leading-5 text-[#426451] dark:text-[#a1d0b3]">
          Your current profile meets the listed country, niche, and audience
          requirements.
        </p>
      </div>
    </div>
  ) : (
    <div
      className="flex gap-3 rounded-xl border border-[#e3c2bb] bg-[#f7e9e6] p-4 dark:border-[#6a342e] dark:bg-[#381d1a]"
      data-testid={`status-not-eligible-${campaign.id}`}
    >
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#efd8d2] text-[#8f463d] dark:bg-[#4c2621] dark:text-[#f0b4ac]">
        <XCircle size={18} />
      </div>
      <div>
        <p className="text-sm font-semibold text-[#8f463d] dark:text-[#f0b4ac]">
          Not eligible
        </p>
        <ul className="mt-1 list-disc space-y-1 pl-4 text-xs leading-5 text-[#8f463d] dark:text-[#f0b4ac]">
          {result.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function StatusForProfile({
  profile,
  campaign,
}: {
  profile?: CreatorProfile;
  campaign: AdminCampaign;
}) {
  if (!profile) {
    return (
      <p className="text-xs text-muted-foreground">
        Eligibility is not available until your creator profile loads.
      </p>
    );
  }
  if (profile.approvalStatus === "PENDING_APPROVAL") {
    return (
      <div className="space-y-1.5">
        <span className="inline-flex rounded-full bg-[#f4eddf] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[.08em] text-[#664b30] dark:bg-[#372d1f] dark:text-[#e7cfab]">
          Eligibility pending
        </span>
        <p className="text-xs leading-5 text-[#785f44] dark:text-[#e7cfab]">
          Eligibility will be shown after profile approval.
        </p>
      </div>
    );
  }
  if (profile.approvalStatus !== "APPROVED") {
    return (
      <div className="space-y-1.5">
        <span className="inline-flex rounded-full bg-muted px-2.5 py-1 text-[10px] font-bold uppercase tracking-[.08em]">
          Approval required
        </span>
        <p className="text-xs text-muted-foreground">
          Creator profile approval is needed before eligibility can be
          calculated.
        </p>
      </div>
    );
  }

  const result = eligibility(campaign, profile);
  return result.eligible ? (
    <div className="space-y-1.5">
      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#315848] dark:text-[#b4dec4]">
        <CheckCircle2 size={14} /> You are eligible
      </p>
    </div>
  ) : (
    <div className="space-y-1.5">
      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8f463d] dark:text-[#f0b4ac]">
        <XCircle size={14} /> Not eligible
      </p>
      <ul className="list-disc space-y-1 pl-4 text-[11px] leading-5 text-[#8f463d] dark:text-[#f0b4ac]">
        {result.reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
    </div>
  );
}

function CampaignCard({
  campaign,
  profile,
  applied,
}: {
  campaign: AdminCampaign;
  profile?: CreatorProfile;
  applied: boolean;
}) {
  return (
    <article
      data-testid={`card-creator-campaign-${campaign.id}`}
      className="flex h-full flex-col overflow-hidden rounded-[22px] border border-border/80 bg-card transition duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-[0_16px_40px_-32px_rgba(36,52,43,.42)]"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow text-primary">{campaign.organizerName}</p>
            <h2
              data-testid={`text-creator-campaign-title-${campaign.id}`}
              className="serif mt-2 text-[1.4rem] font-semibold leading-tight tracking-[-.045em]"
            >
              {campaign.title}
            </h2>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2">
            <span
              className="rounded-full bg-[#e5ebe1] px-3 py-1.5 font-mono text-sm font-semibold tabular-nums text-[#315848] dark:bg-[#1d3228] dark:text-[#b4dec4]"
              data-testid={`text-creator-campaign-reward-${campaign.id}`}
            >
              {reward(campaign.rewardAmount, campaign.currency)}
            </span>
            {applied && (
              <span
                data-testid={`status-applied-card-${campaign.id}`}
                className="inline-flex items-center gap-1 rounded-full bg-[#e7efe6] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[.08em] text-[#315848] dark:bg-[#1d3228] dark:text-[#b4dec4]"
              >
                <CircleCheck size={12} /> Applied
              </span>
            )}
          </div>
        </div>
        <p className="mt-3 line-clamp-3 text-sm leading-6 text-muted-foreground">
          {campaign.shortDescription}
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          {campaign.niches.map((niche) => (
            <span
              key={niche}
              className="rounded-full bg-secondary px-3 py-1.5 text-[11px] font-semibold text-secondary-foreground"
            >
              {niche}
            </span>
          ))}
        </div>
        <div className="mt-5 grid gap-2 border-t border-border pt-4 text-xs text-muted-foreground sm:grid-cols-2">
          <span className="inline-flex items-center gap-2">
            <CalendarDays size={14} className="shrink-0 text-primary" />
            Due {dateLabel(campaign.deadline)}
          </span>
          <span className="inline-flex items-center gap-2 tabular-nums">
            <UsersRound size={14} className="shrink-0 text-primary" />
            {new Intl.NumberFormat("en").format(campaign.minimumFollowers)}+ followers
          </span>
          <span className="inline-flex items-center gap-2">
            <Globe2 size={14} className="shrink-0 text-primary" />
            {campaign.allowedCountries.includes("Any")
              ? "Any country"
              : campaign.allowedCountries.map(countryName).join(", ")}
          </span>
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal size={14} className="shrink-0 text-primary" />
            {campaign.acceptedPlatforms.join(", ")}
          </span>
        </div>
        <div className="mt-4 min-h-8">
          <StatusForProfile campaign={campaign} profile={profile} />
        </div>
      </div>
      <div className="mt-auto space-y-3 border-t border-border bg-background/45 p-4 sm:p-5">
        <PaymentRule campaign={campaign} compact />
        <Link
          href={`/campaigns/${encodeURIComponent(campaign.id)}`}
          data-testid={`link-campaign-detail-${campaign.id}`}
          className="group inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:brightness-95"
        >
          View campaign details{" "}
          <ArrowRight
            size={15}
            className="transition-transform group-hover:translate-x-1"
          />
        </Link>
      </div>
    </article>
  );
}

export function CampaignDiscovery() {
  const [, setLocation] = useLocation();
  const current = useGetCurrentUser({
    query: { queryKey: getGetCurrentUserQueryKey(), retry: false },
  });
  const profileQuery = useGetCreatorProfile({
    query: {
      queryKey: getGetCreatorProfileQueryKey(),
      enabled: !!current.data && current.data.role === "CREATOR",
      retry: false,
    },
  });

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [niche, setNiche] = useState("All niches");
  const [platform, setPlatform] = useState("All platforms");
  const [country, setCountry] = useState("All countries");
  const [sort, setSort] = useState("deadline_asc");
  const [eligibleOnly, setEligibleOnly] = useState(false);

  const campaignsQuery = useQuery({
    queryKey: [
      "/api/creator/campaigns",
      { page, search, niche, platform, sort },
    ],
    queryFn: () => {
      const qs = new URLSearchParams();
      qs.set("page", String(page));
      if (search.trim()) qs.set("search", search.trim());
      if (niche !== "All niches") qs.set("niche", niche);
      if (platform !== "All platforms") qs.set("platform", platform);
      qs.set("sort", sort);
      return customFetch<AdminCampaignList>(
        `/api/creator/campaigns?${qs.toString()}`,
      );
    },
    enabled: !!current.data && current.data.role === "CREATOR",
    retry: false,
  });

  const campaigns = campaignsQuery.data?.campaigns ?? [];
  const profile = profileQuery.data;

  useEffect(() => {
    if (current.isError) setLocation("/login");
  }, [current.isError, setLocation]);

  const todayUtc = new Date().toISOString().slice(0, 10);
  const published = useMemo(
    () =>
      campaigns.filter(
        (campaign) =>
          campaign.status === "PUBLISHED" && campaign.deadline >= todayUtc,
      ),
    [campaigns, todayUtc],
  );

  useEffect(() => {
    if (profile && profile.approvalStatus !== "APPROVED") {
      setEligibleOnly(false);
    }
  }, [profile?.approvalStatus]);

  const visible = useMemo(
    () =>
      published.filter((campaign) => {
        const matchesCountry =
          country === "All countries" ||
          campaign.allowedCountries.includes("Any") ||
          campaign.allowedCountries.includes(country);
        const matchesEligibility =
          !eligibleOnly ||
          (!!profile &&
            profile.approvalStatus === "APPROVED" &&
            eligibility(campaign, profile).eligible);
        return matchesCountry && matchesEligibility;
      }),
    [published, country, eligibleOnly, profile],
  );

  if (current.isError) return null;
  if (current.isLoading || !current.data) {
    return (
      <main className="min-h-[100dvh] bg-background">
        <CampaignHeader />
        <div className="mx-auto max-w-[1160px] px-5 py-10 sm:px-9">
          <LoadingBlock />
        </div>
      </main>
    );
  }
  if (current.data.role !== "CREATOR") {
    return (
      <main className="min-h-[100dvh] bg-background">
        <CampaignHeader />
        <section className="mx-auto max-w-3xl px-5 py-16 text-center">
          <h1 className="serif text-3xl font-semibold">
            Creator opportunities are for members.
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Sign in with a creator account to explore campaigns.
          </p>
          <Link
            href="/dashboard"
            className="mt-6 inline-flex rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
          >
            Return to dashboard
          </Link>
        </section>
      </main>
    );
  }

  const hasActiveFilter =
    search.trim() !== "" ||
    niche !== "All niches" ||
    platform !== "All platforms" ||
    country !== "All countries" ||
    eligibleOnly;

  const clearFilters = () => {
    setSearch("");
    setNiche("All niches");
    setPlatform("All platforms");
    setCountry("All countries");
    setEligibleOnly(false);
    setPage(1);
  };

  return (
    <main className="flex min-h-[100dvh] flex-col bg-background">
      <CampaignHeader />
      <section className="mx-auto w-full max-w-[1160px] flex-1 px-5 py-8 sm:px-9 sm:py-12">
        <div className="page-enter">
          <div className="eyebrow flex items-center gap-2 text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" /> Open
            opportunities
          </div>
          <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h1 className="serif text-4xl font-semibold tracking-[-.06em] sm:text-5xl">
                Campaigns worth your time.
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
                Published briefs with transparent rewards, clear deliverables,
                and eligibility rules shown upfront.
              </p>
            </div>
            <Link
              href="/my-campaigns"
              className="inline-flex shrink-0 items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 text-xs font-semibold text-foreground transition hover:bg-muted"
            >
              View my applications <ArrowRight size={14} />
            </Link>
          </div>
        </div>

        <div
          className="mt-7 rounded-[22px] border border-border/80 bg-card p-4 sm:p-5"
          data-testid="panel-campaign-filters"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <label className="sm:col-span-2 lg:col-span-2">
              <span className="sr-only">Search opportunities</span>
              <input
                className="field !py-2.5"
                value={search}
                maxLength={100}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Search title, organizer, brief"
                data-testid="input-campaign-search"
              />
            </label>
            <label>
              <span className="sr-only">Filter by niche</span>
              <select
                data-testid="select-campaign-niche"
                className="field !py-2.5"
                value={niche}
                onChange={(event) => {
                  setNiche(event.target.value);
                  setPage(1);
                }}
              >
                <option value="All niches">All niches</option>
                {NICHE_VALUES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Filter by platform</span>
              <select
                data-testid="select-campaign-platform"
                className="field !py-2.5"
                value={platform}
                onChange={(event) => {
                  setPlatform(event.target.value);
                  setPage(1);
                }}
              >
                <option value="All platforms">All platforms</option>
                {PLATFORM_VALUES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Filter by country</span>
              <select
                data-testid="select-campaign-country"
                className="field !py-2.5"
                value={country}
                onChange={(event) => setCountry(event.target.value)}
              >
                <option value="All countries">All countries</option>
                {COUNTRY_OPTIONS.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Sort campaigns</span>
              <select
                data-testid="select-campaign-sort"
                className="field !py-2.5"
                value={sort}
                onChange={(event) => {
                  setSort(event.target.value);
                  setPage(1);
                }}
              >
                <option value="deadline_asc">Closing soon</option>
                <option value="reward_desc">Highest reward</option>
                <option value="newest">Newest</option>
              </select>
            </label>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3 text-xs text-muted-foreground">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                aria-pressed={eligibleOnly}
                disabled={profile?.approvalStatus !== "APPROVED"}
                title={
                  profile?.approvalStatus !== "APPROVED"
                    ? "Available after creator profile approval"
                    : undefined
                }
                onClick={() => setEligibleOnly((value) => !value)}
                data-testid="button-eligible-only"
                className={`inline-flex min-h-9 items-center justify-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  eligibleOnly
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
                }`}
              >
                {eligibleOnly ? (
                  <CheckCircle2 size={14} />
                ) : (
                  <Filter size={14} />
                )}{" "}
                Eligible only
              </button>
              <span
                className="font-mono tabular-nums"
                data-testid="text-campaign-results"
              >
                {visible.length}{" "}
                {visible.length === 1 ? "opportunity" : "opportunities"}
              </span>
            </div>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={clearFilters}
                data-testid="button-clear-campaign-filters"
                className="font-semibold text-primary underline underline-offset-2"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>

        {campaignsQuery.isLoading ? (
          <LoadingBlock />
        ) : campaignsQuery.isError ? (
          <div
            className="mt-8 rounded-[22px] border border-[#e3c2bb] bg-card p-6 dark:border-[#6a342e]"
            data-testid="status-campaign-list-error"
          >
            <p className="text-sm font-semibold text-[#8f463d] dark:text-[#f0b4ac]">
              Opportunities couldn’t be loaded.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {extractErrorMessage(campaignsQuery.error)}
            </p>
            <button
              type="button"
              onClick={() => campaignsQuery.refetch()}
              data-testid="button-retry-creator-campaigns"
              className="mt-4 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
            >
              Try again
            </button>
          </div>
        ) : campaigns.length === 0 || published.length === 0 ? (
          <div
            className="mt-8 rounded-[22px] border border-dashed border-border bg-card/70 px-6 py-14 text-center"
            data-testid="empty-creator-campaigns"
          >
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#e9e9df] text-primary dark:bg-muted">
              <Search size={20} />
            </div>
            <div className="eyebrow mt-5 text-primary">
              {hasActiveFilter ? "No matching campaigns" : "The board is quiet"}
            </div>
            <h2 className="serif mt-2 text-2xl font-semibold tracking-[-.04em]">
              {hasActiveFilter
                ? "Try widening your search or filters."
                : "No live campaigns right now."}
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
              {hasActiveFilter
                ? "Clear active filters to browse every open opportunity."
                : "New opportunities will show here when they open."}
            </p>
            {hasActiveFilter ? (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-5 inline-flex min-h-11 items-center rounded-full border border-border px-5 py-3 text-sm font-semibold text-primary hover:bg-muted"
              >
                Clear filters
              </button>
            ) : (
              <button
                type="button"
                onClick={() => campaignsQuery.refetch()}
                className="mt-5 inline-flex min-h-11 items-center rounded-full border border-border px-5 py-3 text-sm font-semibold text-primary hover:bg-muted"
              >
                Refresh campaigns
              </button>
            )}
          </div>
        ) : !visible.length ? (
          <div
            className="mt-8 rounded-[22px] border border-dashed border-border bg-card/70 px-6 py-12 text-center"
            data-testid="empty-filtered-campaigns"
          >
            <div className="eyebrow text-primary">No matches this time</div>
            <h2 className="serif mt-2 text-xl font-semibold">
              Try a wider selection.
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Adjust the filters to see more opportunities.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 inline-flex min-h-11 items-center rounded-full border border-border px-4 py-2 text-sm font-semibold text-primary hover:bg-muted"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div
            className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3"
            data-testid="list-creator-campaigns"
          >
            {visible.map((campaign) => (
              <CampaignCard
                key={campaign.id}
                campaign={campaign}
                profile={profile}
                applied={campaign.hasApplied === true}
              />
            ))}
          </div>
        )}
        <ListPagination
          pagination={campaignsQuery.data?.pagination}
          onPageChange={setPage}
          className="mt-5"
        />
      </section>
      <ThemeFooter section="Creator opportunity board" />
    </main>
  );
}

export function CreatorCampaignDetail() {
  const params = useParams<{ campaignId: string }>();
  const id = params.campaignId ?? "";
  const [, setLocation] = useLocation();
  const current = useGetCurrentUser({
    query: { queryKey: getGetCurrentUserQueryKey(), retry: false },
  });
  const profileQuery = useGetCreatorProfile({
    query: {
      queryKey: getGetCreatorProfileQueryKey(),
      enabled: !!current.data && current.data.role === "CREATOR",
      retry: false,
    },
  });
  const campaignQuery = useGetCreatorCampaign(id, {
    query: {
      queryKey: getGetCreatorCampaignQueryKey(id),
      enabled: !!id && !!current.data && current.data.role === "CREATOR",
      retry: false,
    },
  });
  const applicationParams = { campaignId: id, page: 1, search: "" };
  const applicationsQuery = useListCreatorApplications(applicationParams, {
    query: {
      queryKey: getListCreatorApplicationsQueryKey(applicationParams),
      enabled: !!id && !!current.data && current.data.role === "CREATOR",
      retry: false,
    },
  });
  const [winnersPage, setWinnersPage] = useState(1);
  useEffect(() => {
    setWinnersPage(1);
  }, [id]);
  const winnersQuery = useQuery({
    queryKey: [`/api/creator/campaigns/${id}/winners`, { page: winnersPage }],
    queryFn: () =>
      customFetch<{ winners: CampaignWinner[]; pagination: Pagination }>(
        `/api/creator/campaigns/${encodeURIComponent(id)}/winners?page=${winnersPage}`,
      ),
    enabled: !!id && !!current.data && current.data.role === "CREATOR",
    retry: false,
  });

  useEffect(() => {
    if (current.isError) setLocation("/login");
  }, [current.isError, setLocation]);

  if (current.isError) return null;
  if (current.isLoading || !current.data) return <LoadingBlock />;
  if (current.data.role !== "CREATOR") {
    return (
      <main className="min-h-[100dvh] bg-background">
        <CampaignHeader back />
        <section className="mx-auto max-w-3xl px-5 py-16 text-center">
          <h1 className="serif text-3xl font-semibold">
            Creator opportunities are for members.
          </h1>
          <Link
            href="/dashboard"
            className="mt-6 inline-flex rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
          >
            Return to dashboard
          </Link>
        </section>
      </main>
    );
  }
  if (campaignQuery.isLoading || profileQuery.isLoading) {
    return (
      <main className="min-h-[100dvh] bg-background">
        <CampaignHeader back />
        <div className="mx-auto max-w-[1040px] animate-pulse px-5 py-10 sm:px-9">
          <div className="h-3 w-36 rounded bg-muted" />
          <div className="mt-5 h-12 max-w-lg rounded bg-muted" />
          <div className="mt-4 h-28 rounded-[22px] bg-muted" />
          <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_.72fr]">
            <div className="h-96 rounded-[22px] bg-muted" />
            <div className="h-64 rounded-[22px] bg-muted" />
          </div>
        </div>
      </main>
    );
  }
  if (campaignQuery.isError || !campaignQuery.data) {
    return (
      <main className="min-h-[100dvh] bg-background">
        <CampaignHeader back />
        <div className="mx-auto max-w-2xl px-5 py-14">
          <div className="rounded-[22px] border border-[#e3c2bb] bg-card p-6 dark:border-[#6a342e]">
            <div className="eyebrow text-[#8f463d] dark:text-[#f0b4ac]">
              Could not open campaign
            </div>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {extractErrorMessage(campaignQuery.error)}
            </p>
            <button
              type="button"
              onClick={() => campaignQuery.refetch()}
              data-testid="button-retry-campaign-detail"
              className="mt-4 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
            >
              Try again
            </button>
          </div>
        </div>
      </main>
    );
  }

  const campaign = campaignQuery.data;
  const profile = profileQuery.data;
  const application = (applicationsQuery.data?.applications ?? []).find(
    (item) => item.campaignId === campaign.id,
  );
  const eligible =
    profile?.approvalStatus === "APPROVED" &&
    eligibility(campaign, profile).eligible;

  return (
    <main className="flex min-h-[100dvh] flex-col bg-background">
      <CampaignHeader back />
      <section className="mx-auto w-full max-w-[1040px] flex-1 px-5 py-8 sm:px-9 sm:py-12">
        <div className="page-enter">
          <div className="eyebrow text-primary">{campaign.organizerName}</div>
          <h1
            data-testid={`text-detail-title-${campaign.id}`}
            className="serif mt-2 text-3xl font-semibold tracking-[-.05em] sm:text-5xl"
          >
            {campaign.title}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground">
            {campaign.shortDescription}
          </p>

          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <DetailMetric
              icon={<CircleCheck size={15} />}
              label="Reward"
              value={reward(campaign.rewardAmount, campaign.currency)}
            />
            <DetailMetric
              icon={<CalendarDays size={15} />}
              label="Deadline"
              value={dateLabel(campaign.deadline)}
            />
            <DetailMetric
              icon={<SlidersHorizontal size={15} />}
              label="Platforms"
              value={campaign.acceptedPlatforms.join(", ")}
            />
            <DetailMetric
              icon={<Globe2 size={15} />}
              label="Eligible regions"
              value={
                campaign.allowedCountries.includes("Any")
                  ? "Any country"
                  : campaign.allowedCountries.map(countryName).join(", ")
              }
            />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_.78fr] lg:items-start">
            <div className="space-y-5">
              <PaymentRule campaign={campaign} />
              <section className="rounded-[22px] border border-border/80 bg-card p-5 sm:p-7">
                <div className="eyebrow text-primary">Campaign brief</div>
                <h2 className="serif mt-2 text-2xl font-semibold tracking-[-.04em]">
                  Objectives
                </h2>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-foreground/85">
                  {campaign.objectives}
                </p>
                <div className="mt-6 border-t border-border pt-6">
                  <h2 className="serif text-2xl font-semibold tracking-[-.04em]">
                    Content requirements
                  </h2>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-foreground/85">
                    {campaign.contentRequirements}
                  </p>
                </div>
              </section>
              {((winnersQuery.data?.pagination.total ?? 0) > 0 ||
                (campaign.winners && campaign.winners.length > 0)) && (
                <section
                  data-testid={`section-campaign-winners-${campaign.id}`}
                  className="rounded-[22px] border border-border/80 bg-card p-5 sm:p-7"
                >
                  <div className="eyebrow text-primary">Campaign outcomes</div>
                  <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="serif text-2xl font-semibold tracking-[-.04em]">
                      Winners
                    </h2>
                    {winnersQuery.data?.pagination && (
                      <span className="font-mono text-xs tabular-nums text-muted-foreground">
                        {winnersQuery.data.pagination.total}{" "}
                        {winnersQuery.data.pagination.total === 1
                          ? "winner"
                          : "winners"}
                      </span>
                    )}
                  </div>
                  {winnersQuery.isError ? (
                    <div
                      role="alert"
                      className="mt-4 rounded-xl border border-[#e3c2bb] p-3 text-xs text-[#8f463d] dark:border-[#6a342e] dark:text-[#f0b4ac]"
                    >
                      <p>Winners could not be loaded.</p>
                      <button
                        type="button"
                        onClick={() => winnersQuery.refetch()}
                        className="mt-1.5 font-semibold underline underline-offset-2"
                      >
                        Try again
                      </button>
                    </div>
                  ) : (
                    <>
                      <ul className="mt-4 divide-y divide-border">
                        {(
                          winnersQuery.data?.winners ??
                          campaign.winners ??
                          []
                        ).map((winner) => (
                          <li
                            key={winner.id}
                            data-testid={`row-campaign-winner-${winner.id}`}
                            className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                          >
                            <div>
                              <p className="text-sm font-semibold text-foreground">
                                {winner.creatorName}
                              </p>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {winner.status === "PAID" ? "Paid" : "Winner"} ·{" "}
                                <span className="font-mono tabular-nums">
                                  {dateLabel(winner.awardedAt)}
                                </span>
                              </p>
                            </div>
                          </li>
                        ))}
                      </ul>
                      <ListPagination
                        pagination={winnersQuery.data?.pagination}
                        onPageChange={setWinnersPage}
                        className="mt-4"
                      />
                    </>
                  )}
                </section>
              )}
            </div>

            <aside className="space-y-4">
              <EligibilityPanel campaign={campaign} profile={profile} />
              {applicationsQuery.isLoading ? (
                <div
                  data-testid={`loading-application-${campaign.id}`}
                  className="h-24 animate-pulse rounded-[22px] bg-muted"
                />
              ) : application ? (
                <div
                  data-testid={`status-applied-detail-${campaign.id}`}
                  className={`flex items-start gap-3 rounded-[22px] border p-5 ${applicationStatusTone(application.status)}`}
                >
                  <CircleCheck size={20} className="mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p
                      data-testid={`status-campaign-application-${campaign.id}`}
                      className="text-sm font-semibold"
                    >
                      {applicationStatusLabel(application.status)}
                    </p>
                    <p className="mt-1 text-xs leading-5">
                      {application.status === "UNDER_REVIEW"
                        ? `Your application for ${campaign.title} is under review. We will email you when there is an update.`
                        : application.status === "NOT_SELECTED"
                          ? "Thank you for putting yourself forward. The decision details are below."
                          : `Your application for ${campaign.title} has been reviewed.`}
                    </p>
                    {application.status === "NOT_SELECTED" && (
                      <div
                        data-testid={`panel-campaign-rejection-${campaign.id}`}
                        className="mt-4 rounded-xl border border-[#e5c2bb] bg-card/70 p-4 dark:border-[#6a342e]"
                      >
                        <p className="eyebrow text-[#8f463d] dark:text-[#f0b4ac]">
                          Decision details
                        </p>
                        <p
                          data-testid={`text-campaign-rejection-reason-${campaign.id}`}
                          className="mt-2 text-sm font-semibold"
                        >
                          {rejectionReasonLabel(application.rejectionReason) ||
                            "Reason not provided"}
                        </p>
                        {application.decisionNote && (
                          <p
                            data-testid={`text-campaign-decision-note-${campaign.id}`}
                            className="mt-2 whitespace-pre-wrap text-sm leading-6"
                          >
                            {application.decisionNote}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : applicationsQuery.isError ? (
                <div
                  role="alert"
                  data-testid={`status-campaign-application-check-error-${campaign.id}`}
                  className="rounded-[22px] border border-[#e3c2bb] bg-card p-4 text-xs leading-5 text-[#8f463d] dark:border-[#6a342e] dark:text-[#f0b4ac]"
                >
                  <p>We couldn’t confirm your application status.</p>
                  <button
                    type="button"
                    onClick={() => applicationsQuery.refetch()}
                    data-testid={`button-retry-application-status-${campaign.id}`}
                    className="mt-2 font-semibold underline underline-offset-2"
                  >
                    Try again
                  </button>
                </div>
              ) : (
                eligible && (
                  <ApplicationForm
                    campaignId={campaign.id}
                    campaignTitle={campaign.title}
                  />
                )
              )}
              {application && (
                <CreatorProjectLifecycle application={application} />
              )}
              <section className="rounded-[22px] border border-border/80 bg-card p-5 sm:p-6">
                <div className="eyebrow text-muted-foreground">Niches</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {campaign.niches.map((item) => (
                    <span
                      key={item}
                      className="rounded-full bg-secondary px-3 py-1.5 text-xs font-semibold text-secondary-foreground"
                    >
                      {item}
                    </span>
                  ))}
                </div>
                <div className="mt-5 border-t border-border pt-4">
                  <p className="eyebrow text-muted-foreground">
                    Audience requirement
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                    {new Intl.NumberFormat("en").format(
                      campaign.minimumFollowers,
                    )}{" "}
                    followers minimum
                  </p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    On at least one linked{" "}
                    {campaign.acceptedPlatforms.join(" or ")} profile.
                  </p>
                </div>
              </section>
            </aside>
          </div>
          <div className="mt-6 flex justify-start">
            <Link
              href="/campaigns"
              data-testid="link-back-campaign-discovery"
              className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2.5 text-xs font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground"
            >
              <ArrowLeft size={14} /> Back to opportunities
            </Link>
          </div>
        </div>
      </section>
      <ThemeFooter section="Campaign details" />
    </main>
  );
}

const applicationSchema = z.object({
  personalMessage: z
    .string()
    .trim()
    .min(20, "Please write at least 20 characters.")
    .max(1000, "Please keep your message to 1,000 characters or fewer."),
  paymentRuleAcknowledged: z
    .boolean()
    .refine(
      (value) => value,
      "Please acknowledge the payment rule to continue.",
    ),
});

type ApplicationFormValues = z.infer<typeof applicationSchema>;

function ApplicationForm({
  campaignId,
  campaignTitle,
}: {
  campaignId: string;
  campaignTitle: string;
}) {
  const queryClient = useQueryClient();
  const apply = useCreateCreatorCampaignApplication();
  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");
  const form = useForm<ApplicationFormValues>({
    resolver: zodResolver(applicationSchema),
    defaultValues: { personalMessage: "", paymentRuleAcknowledged: false },
    mode: "onSubmit",
  });

  const onSubmit = form.handleSubmit((values) => {
    setError("");
    const data: CampaignApplicationInput = values;
    apply.mutate(
      { campaignId, data },
      {
        onSuccess: () => {
          setSuccess(
            `Application submitted. Your application for ${campaignTitle} is now under review. We will email you when there is an update.`,
          );
          void queryClient.invalidateQueries({
            queryKey: getListCreatorApplicationsQueryKey({
              campaignId,
              page: 1,
              search: "",
            }),
          });
          void queryClient.invalidateQueries({
            predicate: (query) =>
              String(query.queryKey[0] ?? "").startsWith(
                "/api/creator/campaigns",
              ),
          });
          void queryClient.invalidateQueries({
            queryKey: getGetCreatorCampaignQueryKey(campaignId),
          });
          void queryClient.invalidateQueries({
            queryKey: ["/api/overview/creator"],
          });
        },
        onError: (mutationError) =>
          setError(extractErrorMessage(mutationError)),
      },
    );
  });

  if (success) {
    return (
      <div
        role="status"
        data-testid="status-application-submitted"
        className="rounded-[22px] border border-[#bed1c1] bg-[#e7efe6] p-5 text-sm leading-6 text-[#315848] dark:border-[#375c48] dark:bg-[#1d3228] dark:text-[#b4dec4]"
      >
        {success}
      </div>
    );
  }

  return (
    <section
      className="rounded-[22px] border border-border/80 bg-card p-5 sm:p-6"
      data-testid="panel-apply-campaign"
    >
      <div className="eyebrow text-primary">Take the next step</div>
      <h2 className="serif mt-2 text-2xl font-semibold tracking-[-.04em]">
        Apply to this campaign
      </h2>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        Tell the brand why this partnership fits your work.
      </p>
      <Form {...form}>
        <form noValidate onSubmit={onSubmit} className="mt-5 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold">
              Personal message
            </span>
            <textarea
              data-testid="input-application-message"
              className="field min-h-32 resize-y"
              maxLength={1000}
              placeholder="Introduce your perspective and how you would approach the brief."
              aria-invalid={!!form.formState.errors.personalMessage}
              {...form.register("personalMessage")}
            />
            <span className="mt-1 block text-right font-mono text-[11px] tabular-nums text-muted-foreground">
              {form.watch("personalMessage").length}/1000
            </span>
            {form.formState.errors.personalMessage && (
              <span role="alert" className="mt-1 block text-xs text-destructive">
                {form.formState.errors.personalMessage.message}
              </span>
            )}
          </label>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background p-3.5 text-xs leading-5">
            <input
              data-testid="checkbox-payment-rule-acknowledged"
              type="checkbox"
              className="mt-1 h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
              {...form.register("paymentRuleAcknowledged")}
            />
            <span>
              I have read the payment rule: payment is made only if my
              submission is accepted.
            </span>
          </label>
          {form.formState.errors.paymentRuleAcknowledged && (
            <p role="alert" className="-mt-2 text-xs text-destructive">
              {form.formState.errors.paymentRuleAcknowledged.message}
            </p>
          )}
          {error && (
            <div
              role="alert"
              data-testid="status-application-error"
              className="rounded-xl border border-[#e3c2bb] bg-[#f7e9e6] p-3 text-xs leading-5 text-[#8f463d] dark:border-[#6a342e] dark:bg-[#381d1a] dark:text-[#f0b4ac]"
            >
              {error}
            </div>
          )}
          <button
            type="submit"
            disabled={apply.isPending}
            data-testid="button-submit-application"
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition hover:brightness-95 disabled:cursor-wait disabled:opacity-60"
          >
            <Send size={15} />
            {apply.isPending ? "Submitting…" : "Submit application"}
          </button>
        </form>
      </Form>
    </section>
  );
}

function DetailMetric({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-0 rounded-2xl border border-border/80 bg-card px-4 py-3.5">
      <div className="flex items-center gap-2 text-primary">
        {icon}
        <span className="eyebrow !text-[9px] text-muted-foreground">
          {label}
        </span>
      </div>
      <p className="mt-2 break-words text-sm font-semibold leading-5">{value}</p>
    </div>
  );
}
