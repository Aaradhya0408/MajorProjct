import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  ArrowDownRight,
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  CircleUserRound,
  Clock3,
  Compass,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  Fingerprint,
  Globe2,
  Loader2,
  LockKeyhole,
  LogOut,
  Mail,
  Menu,
  Plus,
  ReceiptText,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  UsersRound,
  X,
} from "lucide-react";
import {
  Link,
  Route,
  Router as WouterRouter,
  Switch,
  useLocation,
} from "wouter";
import {
  getGetCreatorProfileQueryKey,
  getGetCurrentUserQueryKey,
  getListAdminCreatorProfilesQueryKey,
  useGetAdminDashboard,
  useGetCreatorDashboard,
  useGetCreatorProfile,
  useGetCurrentUser,
  useListAdminCreatorProfiles,
  useLogIn,
  useLogOut,
  useResendVerificationLink,
  useSignUp,
  useUpdateCreatorApproval,
  useUpdateCreatorPlatformVerification,
  useUpdateCreatorProfile,
} from "@/lib/api-client";
import type {
  AdminCreatorProfile,
  AdminCreatorProfiles,
  AuthUser,
  CreatorNiche,
  CreatorPlatform,
  CreatorProfile,
  CreatorProfileInput,
} from "@/lib/api-client";
import { ErrorBoundary } from "@/components/error-boundary";
import AdminCampaigns from "@/components/admin-campaigns";
import {
  AdminApplicationsPage,
  CreatorApplicationsPage,
} from "@/components/applications";
import {
  AdminInvoicesPage,
  CreatorInvoicesPage,
} from "@/components/invoices";
import { AdminEmailLogPage } from "@/components/email-log";
import { AdminSubmissionsPage } from "@/components/project-submissions";
import { AdminWinnersPage } from "@/components/winners";
import {
  CampaignDiscovery,
  CreatorCampaignDetail,
} from "@/components/creator-campaigns";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  AuthNoticeBanner,
  AuthPageFrame,
  BrandMark,
  toInternalHref,
  useResendCooldown,
} from "@/components/auth-layout";
import {
  ForgotPasswordPage,
  ResetPasswordPage,
} from "@/components/password-reset";
import { VerifyEmailPage } from "@/components/verify-email";
import { ConfirmEmailChangePage } from "@/components/confirm-email-change";
import { UnsubscribePage } from "@/components/unsubscribe";
import NotFound from "@/pages/not-found";
import { COUNTRY_OPTIONS } from "@/lib/countries";
import { ResponsiveNav } from "@/components/responsive-nav";
import { ListPagination } from "@/components/list-pagination";
import { ThemeFooter, ThemeToggleButton } from "@/components/theme-footer";
import { extractErrorMessage, extractErrorStatus } from "@/lib/errors";
import { useAdminOverview, useCreatorOverview } from "@/lib/overview-api";

const queryClient = new QueryClient();

function formatUsd(amount: number) {
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

function Brand({ light = false }: { light?: boolean }) {
  return <BrandMark light={light} />;
}

function Header() {
  return (
    <header className="relative z-10 flex h-[76px] items-center justify-between border-b border-border/70 px-5 sm:px-9 lg:px-[7vw]">
      <Brand />
      <ResponsiveNav
        label="Main navigation"
        items={[
          { href: "/#how-it-works", label: "How it works" },
          { href: "/login", label: "Log in", testId: "link-login" },
          { href: "/signup", label: "Sign up", testId: "link-join" },
        ]}
      />
    </header>
  );
}

function Landing() {
  const current = useGetCurrentUser({
    query: { queryKey: getGetCurrentUserQueryKey(), retry: false },
  });
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (current.data) {
      setLocation(
        current.data.role === "ADMIN" ? "/admin/dashboard" : "/dashboard",
      );
    }
  }, [current.data, setLocation]);

  return (
    <main className="grain min-h-[100dvh] overflow-hidden bg-background">
      <Header />
      <section className="relative mx-auto grid max-w-[1440px] items-center gap-10 px-5 pb-20 pt-14 sm:px-9 sm:pt-20 lg:min-h-[690px] lg:grid-cols-[1.05fr_.95fr] lg:px-[7vw] lg:pb-24 lg:pt-10">
        <div className="page-enter relative z-[1] max-w-[650px]">
          <div className="eyebrow mb-7 flex items-center gap-2 text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" /> A considered
            community for creators
          </div>
          <h1 className="serif max-w-[660px] text-[clamp(3rem,7.4vw,6.7rem)] font-semibold leading-[.99] tracking-[-.065em] text-foreground">
            Find brand
            <br />
            partnerships
            <br />
            that fit your work.
          </h1>
          <p className="mt-7 max-w-[470px] text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
            A focused network connecting thoughtful creators with technology
            brands that belong in their work.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <Link
              href="/signup"
              data-testid="link-hero-signup"
              className="group inline-flex items-center gap-3 rounded-full bg-primary px-6 py-3.5 text-sm font-semibold text-primary-foreground transition hover:-translate-y-0.5"
            >
              Sign up{" "}
              <ArrowRight
                size={16}
                className="transition-transform group-hover:translate-x-1"
              />
            </Link>
            <Link
              href="/login"
              data-testid="link-hero-login"
              className="rounded-full px-5 py-3.5 text-sm font-semibold text-foreground transition hover:bg-muted"
            >
              Log in
            </Link>
          </div>
          <div className="mt-12 flex items-center gap-4 border-t border-border/80 pt-5">
            <div className="flex -space-x-2">
              {["M", "J", "A", "R"].map((letter, i) => (
                <span
                  key={letter}
                  className={`grid h-9 w-9 place-items-center rounded-full border-2 border-background text-xs font-bold ${
                    [
                      "bg-[#d6e4d6] text-[#315848]",
                      "bg-[#ead9c2] text-[#794f2f]",
                      "bg-[#d4dde8] text-[#3f5673]",
                      "bg-[#e6d5d0] text-[#82554b]",
                    ][i]
                  }`}
                >
                  {letter}
                </span>
              ))}
            </div>
            <p className="text-xs leading-5 text-muted-foreground">
              <strong className="font-semibold text-foreground">
                Creator-first, always.
              </strong>
              <br />
              Built around the people who make.
            </p>
          </div>
        </div>
        <div className="relative mx-auto flex min-h-[360px] w-full max-w-[560px] items-center justify-center sm:min-h-[450px] lg:min-h-[570px]">
          <div className="absolute inset-[8%] rounded-[48%] bg-[#e8e5d9] dark:bg-card/80 lg:inset-[4%]" />
          <div className="absolute inset-[14%] rounded-[48%] border border-[#c9cdbd] dark:border-border lg:inset-[10%]" />
          <div className="absolute left-[12%] top-[13%] h-2.5 w-2.5 rounded-full bg-[#bd7c59]" />
          <div className="absolute right-[12%] top-[32%] h-2 w-2 rounded-full bg-primary" />
          <div className="absolute bottom-[17%] left-[20%] h-1.5 w-1.5 rounded-full bg-[#bd7c59]" />
          <div className="relative z-[1] flex aspect-[.83] w-[64%] max-w-[350px] flex-col justify-between overflow-hidden rounded-[180px_180px_28px_28px] bg-[#c4d2c2] px-7 pb-7 pt-12 shadow-[0_26px_55px_-28px_rgba(44,70,58,.38)] dark:bg-[#273f33] sm:pt-16">
            <div className="absolute -right-12 top-20 h-40 w-40 rounded-full border border-[#75927b]/40" />
            <div className="absolute -left-9 top-28 h-36 w-36 rounded-full border border-[#75927b]/30" />
            <div className="relative">
              <div className="eyebrow text-[#426451] dark:text-[#a9c9b4]">
                Independent by nature
              </div>
              <div className="serif mt-3 text-3xl font-semibold leading-[1.05] tracking-[-.06em] text-[#263f34] dark:text-[#eef3ec] sm:text-4xl">
                Make room
                <br />
                for better.
              </div>
            </div>
            <div className="relative flex items-end justify-between">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[.15em] text-[#426451] dark:text-[#a9c9b4]">
                01 — 04
              </span>
              <span className="grid h-10 w-10 place-items-center rounded-full border border-[#426451]/40 text-[#315848] dark:border-[#a9c9b4]/40 dark:text-[#cfe3d4]">
                <ArrowDownRight size={17} />
              </span>
            </div>
            <div className="absolute bottom-[28%] right-[19%] h-[22%] w-[26%] rounded-t-full bg-[#8fa88e] opacity-80" />
            <div className="absolute bottom-[27%] right-[25%] h-[21%] w-[2px] rotate-[8deg] bg-[#54765e]" />
            <div className="absolute bottom-[35%] right-[17%] h-[8%] w-[16%] -rotate-12 rounded-[100%_0_100%_0] bg-[#6e8c72]" />
          </div>
          <div className="absolute bottom-[12%] right-[2%] z-[2] max-w-[185px] rounded-2xl border border-border/70 bg-card/95 p-4 shadow-[0_12px_30px_-18px_rgba(34,48,42,.35)] sm:right-0">
            <div className="flex items-center gap-2 text-primary">
              <ShieldCheck size={16} />
              <span className="eyebrow !tracking-[.12em]">
                Vetted, not crowded
              </span>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              A focused community for people building thoughtful partnerships.
            </p>
          </div>
          <div className="absolute left-[1%] top-[26%] z-[2] hidden rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground shadow-sm sm:block">
            People before placements
          </div>
        </div>
      </section>

      <section
        id="network"
        className="border-y border-border/80 bg-[#eae9df] px-5 py-12 dark:bg-card/50 sm:px-9 lg:px-[7vw]"
      >
        <div className="mx-auto grid max-w-[1240px] gap-8 md:grid-cols-[.8fr_1.2fr] md:items-center">
          <div>
            <div className="eyebrow text-primary">A better kind of network</div>
            <h2 className="serif mt-3 max-w-sm text-3xl font-semibold leading-tight tracking-[-.05em] text-foreground sm:text-4xl">
              Built for the long game.
            </h2>
          </div>
          <div className="grid gap-6 sm:grid-cols-3">
            <ValueItem
              icon={<Fingerprint size={19} />}
              number="01"
              title="Selective by design"
              text="We keep the room small enough for real trust."
            />
            <ValueItem
              icon={<UsersRound size={19} />}
              number="02"
              title="Creator-led"
              text="Your voice and your standards stay yours."
            />
            <ValueItem
              icon={<Compass size={19} />}
              number="03"
              title="Better-fit work"
              text="Partnerships begin with relevance, not reach."
            />
          </div>
        </div>
      </section>

      <section
        id="how-it-works"
        className="mx-auto max-w-[1240px] px-5 py-16 sm:px-9 lg:px-[7vw] lg:py-20"
      >
        <div className="grid gap-8 md:grid-cols-[.8fr_1.2fr] md:items-end">
          <div>
            <div className="eyebrow text-primary">The process</div>
            <h2 className="serif mt-3 max-w-sm text-3xl font-semibold leading-tight tracking-[-.05em] sm:text-4xl">
              Three clear steps.
            </h2>
            <p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">
              No guesswork about how a partnership begins or what happens next.
            </p>
          </div>
          <ol className="grid gap-3 sm:grid-cols-3">
            {[
              [
                "01",
                "Sign up",
                "Create your creator profile and share the work you make.",
              ],
              [
                "02",
                "Apply",
                "Find relevant technology campaigns and apply with a clear brief.",
              ],
              [
                "03",
                "Get paid if accepted",
                "Complete the work, then submit your invoice for review.",
              ],
            ].map(([number, title, text]) => (
              <li
                key={number}
                className="rounded-2xl border border-border/80 bg-card p-5"
              >
                <span className="eyebrow font-mono text-primary">
                  {number} / 03
                </span>
                <h3 className="serif mt-3 text-xl font-semibold tracking-[-.04em]">
                  {title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {text}
                </p>
              </li>
            ))}
          </ol>
        </div>
        <p className="mt-6 rounded-2xl border border-[#d7d7c7] bg-[#f0efe7] px-5 py-4 text-sm font-semibold text-foreground dark:border-border dark:bg-card">
          Payment is made only if your submission is accepted.
        </p>
      </section>

      <section className="mx-auto flex max-w-[1240px] flex-col items-start justify-between gap-6 px-5 py-16 sm:px-9 md:flex-row md:items-end lg:px-[7vw] lg:py-24">
        <div>
          <div className="eyebrow text-primary">
            Your next chapter starts here
          </div>
          <h2 className="serif mt-4 max-w-xl text-4xl font-semibold leading-[1.08] tracking-[-.06em] sm:text-5xl">
            A network that takes your work seriously.
          </h2>
        </div>
        <Link
          href="/signup"
          data-testid="link-footer-signup"
          className="group inline-flex shrink-0 items-center gap-3 rounded-full border border-primary/35 px-6 py-3.5 text-sm font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground"
        >
          Request access{" "}
          <ArrowRight
            size={16}
            className="transition-transform group-hover:translate-x-1"
          />
        </Link>
      </section>

      <footer className="flex flex-col gap-4 border-t border-border/80 px-5 py-7 text-xs text-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-9 lg:px-[7vw]">
        <Brand />
        <p>Tech Sponsor Network · Thoughtful technology partnerships, by design.</p>
        <div className="flex flex-wrap items-center gap-4">
          <a
            href="mailto:support@techsponsor.network"
            className="inline-flex min-h-11 items-center font-medium transition hover:text-foreground"
          >
            Contact: support@techsponsor.network
          </a>
          <Link
            href="/admin/dashboard"
            data-testid="link-admin-entry"
            className="inline-flex min-h-11 items-center font-medium transition hover:text-foreground"
          >
            Administrator sign in
          </Link>
          <ThemeToggleButton />
        </div>
      </footer>
    </main>
  );
}

function ValueItem({
  icon,
  number,
  title,
  text,
}: {
  icon: ReactNode;
  number: string;
  title: string;
  text: string;
}) {
  return (
    <div className="flex gap-3">
      <div className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#dce4d9] text-primary dark:bg-secondary">
        {icon}
      </div>
      <div>
        <div className="eyebrow text-muted-foreground">
          {number} / {title}
        </div>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">{text}</p>
      </div>
    </div>
  );
}

function AuthFrame({
  children,
  title,
  kicker,
  description,
  mode,
}: {
  children: ReactNode;
  title: string;
  kicker: string;
  description: string;
  mode: "login" | "signup";
}) {
  return (
    <AuthPageFrame
      kicker={kicker}
      title={title}
      description={description}
      cardEyebrow={mode === "login" ? "Member access" : "Join the network"}
      cardTitle={mode === "login" ? "Sign in to your account" : "Create your account"}
      cardSubtitle={
        mode === "login"
          ? "Enter your email and password to open your portal."
          : "Verify your email address after signing up to activate access."
      }
      asideExtras={
        <div className="mt-8 border-t border-border/80 pt-5">
          <p className="text-sm font-semibold text-foreground">
            Built for creator sponsorships
          </p>
          <p className="mt-1.5 text-xs leading-6 text-muted-foreground">
            Creator-led · Transparent briefs · Direct invoice payouts
          </p>
        </div>
      }
    >
      {children}
    </AuthPageFrame>
  );
}

function Login() {
  const login = useLogIn();
  const logout = useLogOut();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const current = useGetCurrentUser({
    query: { queryKey: getGetCurrentUserQueryKey(), retry: false },
  });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [verificationRequired, setVerificationRequired] = useState(false);
  const [resendMessage, setResendMessage] = useState("");
  const [resendError, setResendError] = useState("");
  const [verificationUrl, setVerificationUrl] = useState("");
  const resendVerification = useResendVerificationLink();
  const { secondsLeft, isCoolingDown, startCooldown } = useResendCooldown(0);

  function performLogin(rawEmail: string, rawPassword: string) {
    const trimmedEmail = rawEmail.trim();
    if (!trimmedEmail || !rawPassword) {
      setError("Enter both your email address and password.");
      return;
    }
    setError("");
    setVerificationRequired(false);
    setResendMessage("");
    setResendError("");
    setVerificationUrl("");
    login.mutate(
      { data: { email: trimmedEmail, password: rawPassword } },
      {
        onSuccess: (user) => {
          queryClient.clear();
          queryClient.setQueryData(getGetCurrentUserQueryKey(), user);
          setLocation(
            user.role === "ADMIN" ? "/admin/dashboard" : "/dashboard",
          );
        },
        onError: (err) => {
          setError(extractErrorMessage(err));
          setVerificationRequired(extractErrorStatus(err) === 403);
        },
      },
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    performLogin(email, password);
  }

  return (
    <AuthFrame
      mode="login"
      kicker="Member portal"
      title="Welcome back to Tech Sponsor Network."
      description="Sign in to manage creator partnerships, review briefs, and track project submissions."
    >
      {current.data && (
        <div
          data-testid="panel-existing-session"
          className="mb-5 rounded-xl border border-[#9ec2a7] bg-[#ebf4ed] p-3.5 text-xs leading-5 text-[#214737] dark:border-[#375c48] dark:bg-[#1a3025] dark:text-[#c7ebd4]"
        >
          <p className="font-semibold">
            Currently signed in as {current.data.name || current.data.email}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Link
              href={
                current.data.role === "ADMIN"
                  ? "/admin/dashboard"
                  : "/dashboard"
              }
              data-testid="link-continue-dashboard"
              className="inline-flex min-h-9 items-center gap-1 font-semibold text-primary underline underline-offset-4"
            >
              Continue to dashboard <ArrowRight size={13} />
            </Link>
            <button
              type="button"
              disabled={logout.isPending}
              data-testid="button-login-switch-logout"
              onClick={() => {
                logout.mutate(undefined, {
                  onSuccess: () => {
                    queryClient.clear();
                    queryClient.invalidateQueries({
                      queryKey: getGetCurrentUserQueryKey(),
                    });
                  },
                });
              }}
              className="min-h-9 font-semibold underline underline-offset-4 opacity-85 hover:opacity-100"
            >
              {logout.isPending ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      )}
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormField
          label="Email address"
          name="email"
          type="email"
          value={email}
          onChange={setEmail}
          placeholder="name@company.com"
          autoComplete="email"
          icon={<Mail size={16} />}
        />
        <FormField
          label="Password"
          name="password"
          type={showPassword ? "text" : "password"}
          value={password}
          onChange={setPassword}
          placeholder="Enter your password"
          autoComplete="current-password"
          icon={<LockKeyhole size={16} />}
          rightSlot={
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              data-testid="button-toggle-login-password"
              className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground transition hover:text-foreground"
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          }
        />
        {error && <Notice kind="error" text={error} />}
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <Link
            href={
              email.trim()
                ? `/verify-email?email=${encodeURIComponent(email.trim())}`
                : "/verify-email"
            }
            data-testid="link-verify-email"
            className="font-medium text-muted-foreground transition hover:text-foreground hover:underline"
          >
            Verify email
          </Link>
          <Link
            href="/forgot-password"
            data-testid="link-forgot-password"
            className="font-semibold text-primary hover:underline"
          >
            Forgot your password?
          </Link>
        </div>
        {verificationRequired && (
          <div className="space-y-3 rounded-xl border border-border bg-muted/40 p-3.5">
            <button
              type="button"
              data-testid="button-resend-verification"
              disabled={resendVerification.isPending || isCoolingDown}
              onClick={() => {
                if (isCoolingDown || resendVerification.isPending) return;
                setResendMessage("");
                setResendError("");
                setVerificationUrl("");
                if (!email.trim() || !email.includes("@")) {
                  setResendError(
                    "Enter a valid email address above to resend your verification email.",
                  );
                  return;
                }
                resendVerification.mutate(
                  {
                    data: {
                      email: email.trim(),
                    },
                  },
                  {
                    onSuccess: (response) => {
                      setResendMessage(response.message);
                      setVerificationUrl(response.verificationUrl ?? "");
                      startCooldown(60);
                    },
                    onError: (err) =>
                      setResendError(extractErrorMessage(err)),
                  },
                );
              }}
              className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-primary underline underline-offset-4 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {resendVerification.isPending ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  Sending verification email…
                </>
              ) : isCoolingDown ? (
                `Resend email in ${secondsLeft}s`
              ) : (
                "Resend verification email"
              )}
            </button>
            {resendMessage && <Notice kind="success" text={resendMessage} />}
            {resendError && <Notice kind="error" text={resendError} />}
            {verificationUrl && (
              <DevelopmentVerificationLink url={verificationUrl} />
            )}
          </div>
        )}
        <button
          type="submit"
          data-testid="button-login"
          disabled={login.isPending}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:brightness-95 disabled:cursor-wait disabled:opacity-65"
        >
          {login.isPending ? (
            <>
              <Loader2 size={16} className="animate-spin" aria-hidden="true" />
              Signing in…
            </>
          ) : (
            <>
              Sign in <ArrowRight size={16} aria-hidden="true" />
            </>
          )}
        </button>

        <p className="pt-2 text-center text-sm text-muted-foreground">
          New to Tech Sponsor Network?{" "}
          <Link
            href="/signup"
            data-testid="link-create-account"
            className="font-semibold text-primary hover:underline"
          >
            Create an account
          </Link>
        </p>
      </form>
    </AuthFrame>
  );
}

function Signup() {
  const signup = useSignUp();
  const resend = useResendVerificationLink();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [message, setMessage] = useState("");
  const [verificationUrl, setVerificationUrl] = useState("");
  const [error, setError] = useState("");
  const [resendError, setResendError] = useState("");
  const { secondsLeft, isCoolingDown, startCooldown } = useResendCooldown(0);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setVerificationUrl("");
    setError("");
    setResendError("");
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName) {
      setError("Enter your full name.");
      return;
    }
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 10) {
      setError("Use at least 10 characters for your password.");
      return;
    }
    signup.mutate(
      {
        data: {
          name: trimmedName,
          email: trimmedEmail,
          password,
        },
      },
      {
        onSuccess: (response) => {
          setSubmittedEmail(trimmedEmail);
          setMessage(response.message);
          setVerificationUrl(response.verificationUrl ?? "");
          startCooldown(60);
        },
        onError: (err) => setError(extractErrorMessage(err)),
      },
    );
  }

  function handleResend() {
    if (!submittedEmail || isCoolingDown || resend.isPending) return;
    setResendError("");
    resend.mutate(
      { data: { email: submittedEmail } },
      {
        onSuccess: (response) => {
          setMessage(response.message);
          setVerificationUrl(response.verificationUrl ?? "");
          startCooldown(60);
        },
        onError: (err) =>
          setResendError(
            extractErrorMessage(
              err,
              "Could not resend the verification email. Please try again.",
            ),
          ),
      },
    );
  }

  return (
    <AuthFrame
      mode="signup"
      kicker="Join the network"
      title="Create your Tech Sponsor Network account."
      description="Apply to technology brand sponsorships, share completed deliverables, and submit invoices in one place."
    >
      {submittedEmail ? (
        <div className="space-y-4">
          <AuthNoticeBanner kind="success" testId="status-success">
            {message ||
              "If an account exists for that email and needs verification, we've sent a verification link. Please check your inbox and your spam folder."}
          </AuthNoticeBanner>
          <p className="text-sm leading-6 text-muted-foreground">
            We sent a verification email to{" "}
            <strong className="font-semibold text-foreground">
              {submittedEmail}
            </strong>
            . Open the link inside to activate your account before signing in.
          </p>
          {verificationUrl && (
            <DevelopmentVerificationLink url={verificationUrl} />
          )}
          {resendError && (
            <AuthNoticeBanner kind="error" testId="status-error">
              {resendError}
            </AuthNoticeBanner>
          )}
          <button
            type="button"
            onClick={handleResend}
            disabled={resend.isPending || isCoolingDown}
            data-testid="button-signup-resend-email"
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-65"
          >
            {resend.isPending ? (
              <>
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                Sending email…
              </>
            ) : isCoolingDown ? (
              <span data-testid="text-signup-resend-cooldown">
                Resend email in {secondsLeft}s
              </span>
            ) : (
              <>
                Resend email <Mail size={16} aria-hidden="true" />
              </>
            )}
          </button>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-sm">
            <button
              type="button"
              onClick={() => {
                setSubmittedEmail("");
                setMessage("");
                setVerificationUrl("");
                setResendError("");
              }}
              className="font-medium text-muted-foreground transition hover:text-foreground hover:underline"
            >
              Use another email
            </button>
            <Link
              href="/login"
              data-testid="link-existing-account"
              className="font-semibold text-primary hover:underline"
            >
              Back to sign in
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <FormField
            label="Full name"
            name="name"
            type="text"
            value={name}
            onChange={setName}
            placeholder="Your name or studio"
            autoComplete="name"
            icon={<CircleUserRound size={16} />}
          />
          <FormField
            label="Email address"
            name="email"
            type="email"
            value={email}
            onChange={setEmail}
            placeholder="name@company.com"
            autoComplete="email"
            icon={<Mail size={16} />}
          />
          <div>
            <FormField
              label="Password"
              name="password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={setPassword}
              placeholder="At least 10 characters"
              autoComplete="new-password"
              icon={<LockKeyhole size={16} />}
              minLength={10}
              rightSlot={
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  data-testid="button-toggle-signup-password"
                  className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground transition hover:text-foreground"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              }
            />
            <p className="mt-1.5 text-xs text-muted-foreground">
              Use 10–128 characters.
            </p>
          </div>
          {error && <Notice kind="error" text={error} />}
          <button
            type="submit"
            data-testid="button-signup"
            disabled={signup.isPending}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:brightness-95 disabled:cursor-wait disabled:opacity-65"
          >
            {signup.isPending ? (
              <>
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                Creating account…
              </>
            ) : (
              <>
                Create account <ArrowRight size={16} aria-hidden="true" />
              </>
            )}
          </button>
          <p className="pt-1 text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link
              href="/login"
              data-testid="link-existing-account"
              className="font-semibold text-primary hover:underline"
            >
              Sign in
            </Link>
          </p>
        </form>
      )}
    </AuthFrame>
  );
}

function FormField({
  label,
  name,
  type,
  value,
  onChange,
  placeholder,
  autoComplete,
  icon,
  minLength,
  rightSlot,
}: {
  label: string;
  name: string;
  type: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoComplete: string;
  icon: ReactNode;
  minLength?: number;
  rightSlot?: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-foreground">
        {label}
      </span>
      <span className="relative block">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
        >
          {icon}
        </span>
        <input
          className={`field !pl-10 ${rightSlot ? "!pr-11" : ""}`}
          data-testid={`input-${name}`}
          required
          name={name}
          type={type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          minLength={minLength}
        />
        {rightSlot && (
          <span className="absolute right-1.5 top-1/2 -translate-y-1/2">
            {rightSlot}
          </span>
        )}
      </span>
    </label>
  );
}

function Notice({ kind, text }: { kind: "success" | "error"; text: string }) {
  return (
    <AuthNoticeBanner kind={kind} testId={`status-${kind}`}>
      {text}
    </AuthNoticeBanner>
  );
}

function DevelopmentVerificationLink({ url }: { url: string }) {
  return (
    <div
      className="rounded-xl border border-[#9ec2a7] bg-[#ebf4ed] p-4 dark:border-[#375c48] dark:bg-[#1a3025]"
      data-testid="panel-dev-verification-link"
    >
      <p className="text-xs font-semibold text-[#214737] dark:text-[#c7ebd4]">
        Development verification link
      </p>
      <Link
        href={toInternalHref(url)}
        data-testid="link-dev-verification"
        className="mt-2 inline-flex items-center gap-2 break-all text-sm font-semibold text-primary underline underline-offset-4"
      >
        Verify your email <ArrowRight size={15} className="shrink-0" />
      </Link>
    </div>
  );
}

function DashboardShell({
  user,
  admin = false,
  onLogout,
  children,
}: {
  user: AuthUser;
  admin?: boolean;
  onLogout: () => void;
  children: ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <main className="flex min-h-[100dvh] flex-col bg-background">
      <header className="relative z-20 flex min-h-[76px] flex-wrap items-center justify-between gap-3 border-b border-border/80 px-5 py-3 sm:px-9 lg:px-[7vw]">
        <Brand />
        <button
          type="button"
          aria-label={
            menuOpen ? "Close navigation menu" : "Open navigation menu"
          }
          aria-expanded={menuOpen}
          aria-controls="member-navigation"
          onClick={() => setMenuOpen((open) => !open)}
          className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card sm:hidden"
          data-testid="button-mobile-menu"
        >
          {menuOpen ? <X size={19} /> : <Menu size={19} />}
        </button>
        <nav
          id="member-navigation"
          aria-label={admin ? "Administrator navigation" : "Creator navigation"}
          className={`${
            menuOpen ? "flex" : "hidden"
          } absolute left-0 right-0 top-full flex-col items-stretch gap-2 border-b border-border bg-background px-5 py-4 shadow-lg sm:static sm:flex sm:flex-row sm:items-center sm:justify-end sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none`}
        >
          {admin ? (
            <>
              <Link
                href="/admin/campaigns"
                data-testid="link-admin-campaigns"
                className="shrink-0 whitespace-nowrap rounded-full border border-primary/30 px-4 py-2.5 text-xs font-semibold text-primary transition hover:bg-primary/5"
                onClick={() => setMenuOpen(false)}
              >
                Campaigns
              </Link>
              <Link
                href="/admin/applications"
                data-testid="link-admin-applications"
                className="shrink-0 whitespace-nowrap rounded-full border border-border px-4 py-2.5 text-xs font-semibold text-muted-foreground transition hover:bg-muted"
                onClick={() => setMenuOpen(false)}
              >
                Applications
              </Link>
              <Link
                href="/admin/submissions"
                data-testid="link-admin-submissions"
                className="shrink-0 whitespace-nowrap rounded-full border border-border px-4 py-2.5 text-xs font-semibold text-muted-foreground transition hover:bg-muted"
                onClick={() => setMenuOpen(false)}
              >
                Submissions
              </Link>
              <Link
                href="/admin/winners"
                data-testid="link-admin-winners"
                className="shrink-0 whitespace-nowrap rounded-full border border-border px-4 py-2.5 text-xs font-semibold text-muted-foreground transition hover:bg-muted"
                onClick={() => setMenuOpen(false)}
              >
                Winners
              </Link>
              <Link
                href="/admin/invoices"
                data-testid="link-admin-invoices"
                className="shrink-0 whitespace-nowrap rounded-full border border-border px-4 py-2.5 text-xs font-semibold text-muted-foreground transition hover:bg-muted"
                onClick={() => setMenuOpen(false)}
              >
                Invoices
              </Link>
              <Link
                href="/admin/email-log"
                data-testid="link-admin-email-log"
                className="shrink-0 whitespace-nowrap rounded-full border border-border px-4 py-2.5 text-xs font-semibold text-muted-foreground transition hover:bg-muted"
                onClick={() => setMenuOpen(false)}
              >
                Email log
              </Link>
            </>
          ) : (
            <>
              <Link
                href="/campaigns"
                data-testid="link-creator-campaigns"
                className="shrink-0 whitespace-nowrap rounded-full border border-primary/30 px-4 py-2.5 text-xs font-semibold text-primary transition hover:bg-primary/5"
                onClick={() => setMenuOpen(false)}
              >
                Discover campaigns
              </Link>
              <Link
                href="/my-campaigns"
                data-testid="link-creator-applications"
                className="shrink-0 whitespace-nowrap rounded-full border border-border px-4 py-2.5 text-xs font-semibold text-muted-foreground transition hover:bg-muted"
                onClick={() => setMenuOpen(false)}
              >
                My applications
              </Link>
              <Link
                href="/invoices"
                data-testid="link-creator-invoices"
                className="shrink-0 whitespace-nowrap rounded-full border border-border px-4 py-2.5 text-xs font-semibold text-muted-foreground transition hover:bg-muted"
                onClick={() => setMenuOpen(false)}
              >
                Invoices
              </Link>
            </>
          )}
          <span className="hidden whitespace-nowrap px-2 text-xs text-muted-foreground lg:block">
            {admin ? "Network administration" : "Creator member"}
          </span>
          <button
            type="button"
            onClick={onLogout}
            data-testid="button-logout"
            className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-border px-4 py-2.5 text-xs font-semibold transition hover:bg-muted"
          >
            <LogOut size={14} />
            Sign out
          </button>
        </nav>
      </header>
      <section className="mx-auto w-full max-w-[1120px] flex-1 px-5 py-10 sm:px-9 sm:py-14">
        <div className="page-enter">
          <div className="eyebrow flex items-center gap-2 text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />{" "}
            {admin ? "Administrator area" : "Member space"}
          </div>
          <h1 className="serif mt-3 text-4xl font-semibold tracking-[-.06em] sm:text-5xl">
            {admin
              ? "Good to have you here."
              : `Welcome, ${typeof user?.name === "string" && user.name.trim() ? user.name.trim().split(/\s+/)[0] : "Creator"}.`}
          </h1>
          <p className="mt-3 max-w-xl leading-7 text-muted-foreground">
            {admin
              ? "Your administrator access is verified. Review creators, briefs, deliverables, and payouts from one operational console."
              : "Your account is ready. Manage your public creator profile, track active campaign work, and submit invoices."}
          </p>
        </div>
        {children}
      </section>
      <ThemeFooter section="Member access" />
    </main>
  );
}

function OverviewMetricCard({
  label,
  value,
  sublabel,
  href,
  icon,
  onClick,
  testId,
}: {
  label: string;
  value: string | number;
  sublabel: string;
  href?: string;
  icon: ReactNode;
  onClick?: () => void;
  testId: string;
}) {
  const inner = (
    <div className="flex h-full flex-col justify-between rounded-[20px] border border-border/80 bg-card p-5 transition hover:border-primary/40">
      <div className="flex items-center justify-between gap-3">
        <span className="eyebrow text-muted-foreground">{label}</span>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-secondary text-primary">
          {icon}
        </span>
      </div>
      <div className="mt-3">
        <p className="serif font-mono text-3xl font-semibold tabular-nums tracking-[-.04em] text-foreground">
          {value}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{sublabel}</p>
      </div>
    </div>
  );

  if (href) {
    return (
      <Link href={href} data-testid={testId} className="block h-full">
        {inner}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        data-testid={testId}
        className="block h-full w-full text-left"
      >
        {inner}
      </button>
    );
  }
  return <div data-testid={testId}>{inner}</div>;
}

function CreatorOverviewStrip({ enabled }: { enabled: boolean }) {
  const overview = useCreatorOverview(enabled);
  if (overview.isLoading) {
    return (
      <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-28 animate-pulse rounded-[20px] border border-border bg-card/60"
          />
        ))}
      </div>
    );
  }
  if (!overview.data) return null;
  const stats = overview.data;

  return (
    <div
      data-testid="panel-creator-overview"
      className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      <OverviewMetricCard
        testId="metric-creator-open-campaigns"
        label="Open campaigns"
        value={stats.openCampaigns}
        sublabel="Browse live opportunities →"
        href="/campaigns"
        icon={<Compass size={16} />}
      />
      <OverviewMetricCard
        testId="metric-creator-active-projects"
        label="Active projects"
        value={stats.activeProjects}
        sublabel={`${stats.totalApplications} total applications →`}
        href="/my-campaigns"
        icon={<BriefcaseBusiness size={16} />}
      />
      <OverviewMetricCard
        testId="metric-creator-pending-invoices"
        label="Pending payout"
        value={formatUsd(stats.pendingAmount)}
        sublabel={`${stats.pendingInvoicesCount} pending ${stats.pendingInvoicesCount === 1 ? "invoice" : "invoices"} →`}
        href="/invoices"
        icon={<Clock3 size={16} />}
      />
      <OverviewMetricCard
        testId="metric-creator-paid-earnings"
        label="Total paid"
        value={formatUsd(stats.paidAmount)}
        sublabel={`${stats.paidInvoicesCount} settled ${stats.paidInvoicesCount === 1 ? "invoice" : "invoices"} →`}
        href="/invoices"
        icon={<ReceiptText size={16} />}
      />
    </div>
  );
}

function AdminOverviewStrip({
  enabled,
  onSelectPendingCreators,
}: {
  enabled: boolean;
  onSelectPendingCreators: () => void;
}) {
  const overview = useAdminOverview(enabled);
  if (overview.isLoading) {
    return (
      <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-28 animate-pulse rounded-[20px] border border-border bg-card/60"
          />
        ))}
      </div>
    );
  }
  if (!overview.data) return null;
  const stats = overview.data;

  return (
    <div
      data-testid="panel-admin-overview"
      className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      <OverviewMetricCard
        testId="metric-admin-pending-creators"
        label="Creator queue"
        value={stats.pendingCreators}
        sublabel={`${stats.approvedCreators} approved creators`}
        onClick={onSelectPendingCreators}
        icon={<UsersRound size={16} />}
      />
      <OverviewMetricCard
        testId="metric-admin-pending-applications"
        label="Applications to review"
        value={stats.pendingApplications}
        sublabel={`${stats.publishedCampaigns} live campaigns →`}
        href="/admin/applications"
        icon={<BriefcaseBusiness size={16} />}
      />
      <OverviewMetricCard
        testId="metric-admin-pending-submissions"
        label="Work awaiting review"
        value={stats.pendingSubmissions}
        sublabel="Inspect submissions →"
        href="/admin/submissions"
        icon={<FileCheck2 size={16} />}
      />
      <OverviewMetricCard
        testId="metric-admin-pending-payouts"
        label="Pending payouts"
        value={formatUsd(stats.pendingPayoutAmount)}
        sublabel={`${stats.pendingInvoicesCount} awaiting · ${formatUsd(stats.paidPayoutAmount)} paid →`}
        href="/admin/invoices"
        icon={<ReceiptText size={16} />}
      />
    </div>
  );
}

function Dashboard({ admin = false }: { admin?: boolean }) {
  const me = useGetCurrentUser({
    query: { queryKey: getGetCurrentUserQueryKey(), retry: false },
  });
  const creator = useGetCreatorDashboard({
    query: {
      enabled: !!me.data && !admin,
      retry: false,
      queryKey: ["/api/auth/creator/dashboard"],
    },
  });
  const adminData = useGetAdminDashboard({
    query: {
      enabled: !!me.data && admin,
      retry: false,
      queryKey: ["/api/auth/admin/dashboard"],
    },
  });
  const creatorProfile = useGetCreatorProfile({
    query: {
      enabled: !!me.data && !admin,
      queryKey: getGetCreatorProfileQueryKey(),
      retry: false,
    },
  });
  const [creatorPage, setCreatorPage] = useState(1);
  const [creatorSearch, setCreatorSearch] = useState("");
  const [creatorFilter, setCreatorFilter] = useState<
    "ALL" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED"
  >("PENDING_APPROVAL");
  const creatorListParams = {
    page: creatorPage,
    search: creatorSearch,
    ...(creatorFilter !== "ALL" ? { approvalStatus: creatorFilter } : {}),
  };
  const adminProfiles = useListAdminCreatorProfiles(creatorListParams, {
    query: {
      enabled: !!me.data && admin && !adminData.isError,
      queryKey: getListAdminCreatorProfilesQueryKey(creatorListParams),
      retry: false,
    },
  });
  const logout = useLogOut();
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    if (me.isError) setLocation("/login");
    else if (!admin && me.data?.role === "ADMIN") setLocation("/admin/dashboard");
  }, [me.isError, me.data?.role, admin, setLocation]);

  const accountQuery = admin ? adminData : creator;

  useEffect(() => {
    if (accountQuery.isError && extractErrorStatus(accountQuery.error) === 401) {
      queryClient.clear();
      setLocation("/login");
    }
  }, [accountQuery.isError, accountQuery.error, queryClient, setLocation]);

  if (me.isLoading || (!me.data && !me.isError)) return <LoadingPage />;
  if (me.isError || !me.data) return <LoadingPage />;
  if (!admin && me.data.role === "ADMIN") return <LoadingPage />;

  if (accountQuery.isLoading) return <LoadingPage />;
  if (admin && accountQuery.isError) {
    return (
      <AccessDenied
        message={extractErrorMessage(accountQuery.error)}
        onLogout={() => {
          logout.mutate(undefined, {
            onSuccess: () => {
              queryClient.clear();
              setLocation("/login");
            },
          });
        }}
      />
    );
  }
  const user =
    accountQuery.data &&
    typeof accountQuery.data === "object" &&
    "id" in accountQuery.data &&
    "name" in accountQuery.data
      ? accountQuery.data
      : null;
  if (!user) {
    return <ErrorPage onRetry={() => accountQuery.refetch()} />;
  }
  const handleLogout = () => {
    setLogoutError("");
    logout.mutate(undefined, {
      onSuccess: () => {
        queryClient.clear();
        setLocation("/login");
      },
      onError: (err) => setLogoutError(extractErrorMessage(err)),
    });
  };

  return (
    <DashboardShell user={user} admin={admin} onLogout={handleLogout}>
      {logoutError && (
        <div className="mt-6">
          <Notice kind="error" text={logoutError} />
        </div>
      )}
      {admin ? (
        <>
          <AdminOverviewStrip
            enabled={!!adminData.data}
            onSelectPendingCreators={() => {
              setCreatorFilter("PENDING_APPROVAL");
              setCreatorPage(1);
            }}
          />
          <AdminReview
            query={adminProfiles}
            page={creatorPage}
            onPageChange={setCreatorPage}
            search={creatorSearch}
            onSearchChange={(value) => {
              setCreatorSearch(value);
              setCreatorPage(1);
            }}
            filter={creatorFilter}
            onFilterChange={(value) => {
              setCreatorFilter(value);
              setCreatorPage(1);
            }}
          />
        </>
      ) : (
        <>
          <CreatorOverviewStrip enabled={!!creator.data} />
          <CreatorProfileEditor query={creatorProfile} />
        </>
      )}
    </DashboardShell>
  );
}

const NICHE_OPTIONS: CreatorNiche[] = [
  "Technology",
  "AI",
  "Developer tools",
  "Gaming",
  "Education",
  "Business",
  "Other",
];
const PLATFORM_OPTIONS: CreatorPlatform[] = [
  "Instagram",
  "YouTube",
  "LinkedIn",
  "X",
  "TikTok",
  "GitHub",
];
type PlatformDraft = {
  platform: CreatorPlatform;
  url: string;
  followers: string;
};
type CreatorProfileQuery = UseQueryResult<CreatorProfile, Error>;

function CreatorProfileEditor({ query }: { query: CreatorProfileQuery }) {
  const queryClient = useQueryClient();
  const saveProfile = useUpdateCreatorProfile();
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [country, setCountry] = useState("");
  const [niche, setNiche] = useState<CreatorNiche>("Technology");
  const [platforms, setPlatforms] = useState<PlatformDraft[]>([]);
  const [campaignAlertsEnabled, setCampaignAlertsEnabled] = useState(true);
  const [initialized, setInitialized] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");

  useEffect(() => {
    if (!query.data || initialized) return;
    setDisplayName(query.data.displayName);
    setBio(query.data.bio);
    setCountry(query.data.country);
    setNiche(
      (NICHE_OPTIONS.includes(query.data.niche as CreatorNiche)
        ? query.data.niche
        : "Technology") as CreatorNiche,
    );
    setPlatforms(
      query.data.platforms.map((item) => ({
        platform: item.platform,
        url: item.url,
        followers: String(item.followers),
      })),
    );
    setCampaignAlertsEnabled(query.data.campaignAlertsEnabled ?? true);
    setInitialized(true);
  }, [query.data, initialized]);

  if (query.isLoading) return <ProfileLoading />;
  if (query.isError || !query.data) {
    return (
      <div className="mt-8">
        <InlineError
          message={extractErrorMessage(query.error)}
          onRetry={() => query.refetch()}
          testId="button-retry-profile"
        />
      </div>
    );
  }

  const profile = query.data;
  const ready = Boolean(displayName.trim() && bio.trim() && country && niche);
  const hasCompletePlatform = platforms.some((item) => {
    const url = item.url.trim();
    const followersValue = item.followers.trim();
    const followers = Number(followersValue);
    if (
      !url ||
      !followersValue ||
      !Number.isInteger(followers) ||
      followers < 0 ||
      followers > 2147483647
    ) {
      return false;
    }
    try {
      const parsedUrl = new URL(url);
      return (
        ["http:", "https:"].includes(parsedUrl.protocol) &&
        Boolean(parsedUrl.hostname) &&
        !parsedUrl.username &&
        !parsedUrl.password
      );
    } catch {
      return false;
    }
  });
  const completionItems = [
    Boolean(displayName.trim()),
    Boolean(bio.trim()),
    Boolean(country),
    Boolean(niche),
    hasCompletePlatform,
  ];
  const completeness = initialized
    ? completionItems.filter(Boolean).length * 20
    : profile.completeness;
  const addablePlatforms = PLATFORM_OPTIONS.filter(
    (platform) => !platforms.some((item) => item.platform === platform),
  );
  const updatePlatform = (
    index: number,
    key: keyof PlatformDraft,
    value: string,
  ) =>
    setPlatforms((items) =>
      items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [key]: value } : item,
      ),
    );

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaveError("");
    setSaveMessage("");
    const submittedPlatforms: CreatorProfileInput["platforms"] = [];
    for (const item of platforms) {
      const url = item.url.trim();
      const followersValue = item.followers.trim();
      if (!url && !followersValue) continue;
      if (!url || !followersValue) {
        setSaveError(
          `Add both a profile link and follower count for ${item.platform}, or remove that channel.`,
        );
        return;
      }
      const followers = Number(followersValue);
      if (
        !Number.isInteger(followers) ||
        followers < 0 ||
        followers > 2147483647
      ) {
        setSaveError(
          `Enter a whole follower count from 0 to 2,147,483,647 for ${item.platform}.`,
        );
        return;
      }
      try {
        const parsedUrl = new URL(url);
        if (
          !["http:", "https:"].includes(parsedUrl.protocol) ||
          !parsedUrl.hostname ||
          parsedUrl.username ||
          parsedUrl.password
        ) {
          setSaveError(`Enter a valid public ${item.platform} profile link.`);
          return;
        }
      } catch {
        setSaveError(`Enter a valid public ${item.platform} profile link.`);
        return;
      }
      submittedPlatforms.push({ platform: item.platform, url, followers });
    }
    const input: CreatorProfileInput = {
      displayName: displayName.trim(),
      bio: bio.trim(),
      country,
      niche,
      platforms: submittedPlatforms,
      campaignAlertsEnabled,
    };
    saveProfile.mutate(
      { data: input },
      {
        onSuccess: () => {
          setSaveMessage(
            profile.approvalStatus === "REJECTED"
              ? "Your updated profile is saved and back in the review queue."
              : "Your profile is saved.",
          );
          queryClient.invalidateQueries({
            queryKey: getGetCreatorProfileQueryKey(),
          });
          queryClient.invalidateQueries({
            queryKey: getListAdminCreatorProfilesQueryKey(),
          });
        },
        onError: (error) => setSaveError(extractErrorMessage(error)),
      },
    );
  };

  return (
    <div className="page-enter mt-8 space-y-5">
      <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-stretch">
        <div className="rounded-[22px] border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="eyebrow text-muted-foreground">
                Creator profile
              </div>
              <h2 className="serif mt-2 text-2xl font-semibold tracking-[-.04em]">
                {profile.displayName || "Your profile, your terms"}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                A clear snapshot helps the right technology partners find you.
              </p>
            </div>
            <ApprovalBadge status={profile.approvalStatus} />
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <div>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold">Profile completeness</span>
                <span
                  data-testid="text-completeness"
                  className="font-mono font-semibold tabular-nums text-primary"
                >
                  {completeness}%
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{ width: `${completeness}%` }}
                />
              </div>
            </div>
            <div className="rounded-xl bg-[#e9e9df] px-4 py-3 dark:bg-muted">
              <p className="eyebrow text-muted-foreground">Authenticity code</p>
              <p
                className="mt-1 font-mono text-sm font-bold tracking-[.12em] text-foreground"
                data-testid="text-proof-code"
              >
                {profile.proofCode}
              </p>
              <p className="mt-1 max-w-[230px] text-[10px] leading-4 text-muted-foreground">
                Paste this code into the bio of the social accounts you want
                verified.
              </p>
            </div>
          </div>
          {profile.approvalStatus === "REJECTED" &&
            profile.rejectionReason && (
              <div
                className="mt-4 rounded-xl border border-[#e3c2bb] bg-[#f7e9e6] p-4 text-sm leading-6 text-[#8f463d] dark:border-[#6a342e] dark:bg-[#381d1a] dark:text-[#f0b4ac]"
                data-testid="text-rejection-reason"
              >
                <strong>Review note:</strong> {profile.rejectionReason}
              </div>
            )}
          {profile.approvalStatus === "PENDING_APPROVAL" && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-secondary/70 p-3.5 text-xs leading-5 text-secondary-foreground">
              <Clock3 size={16} className="mt-0.5 shrink-0" />
              <span>
                Your profile is in the review queue. You can continue refining
                it while it is pending.
              </span>
            </div>
          )}
        </div>
        <aside className="flex min-w-[190px] flex-col justify-between rounded-[22px] bg-[#213a32] p-5 text-[#f4f0e5] sm:p-6">
          <div>
            <div className="eyebrow text-[#a9c9b4]">A good profile</div>
            <p className="serif mt-3 text-2xl font-semibold leading-tight tracking-[-.04em]">
              Specific beats impressive.
            </p>
            <p className="mt-2 text-xs leading-5 text-[#d3ddd4]">
              Tell us what you make, who you reach, and where to see the work.
            </p>
          </div>
          <div className="mt-6 flex items-center gap-2 text-xs font-semibold text-[#b8d4bd]">
            <ShieldCheck size={15} /> Private until approved
          </div>
        </aside>
      </div>

      <form
        onSubmit={submit}
        className="rounded-[22px] border border-border bg-card p-5 sm:p-8"
      >
        <div className="flex flex-col justify-between gap-3 border-b border-border pb-5 sm:flex-row sm:items-end">
          <div>
            <div className="eyebrow text-primary">Profile details</div>
            <h2 className="serif mt-2 text-2xl font-semibold tracking-[-.04em]">
              Make the introduction count.
            </h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Fields marked with * are required
          </p>
        </div>
        <div className="mt-6 grid gap-x-6 gap-y-5 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold">
              Display name *
            </span>
            <input
              className="field"
              data-testid="input-display-name"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              maxLength={120}
              required
              placeholder="Name your audience knows"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold">
              Primary niche *
            </span>
            <select
              className="field"
              data-testid="select-niche"
              value={niche}
              onChange={(event) => setNiche(event.target.value as CreatorNiche)}
              required
            >
              {NICHE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1.5 block text-xs font-semibold">
              Short bio *
            </span>
            <textarea
              className="field min-h-[112px] resize-y"
              data-testid="input-bio"
              value={bio}
              onChange={(event) => setBio(event.target.value.slice(0, 300))}
              maxLength={300}
              required
              placeholder="What do you create, and who is it for?"
            />
            <span
              className="mt-1.5 block text-right font-mono text-[11px] tabular-nums text-muted-foreground"
              data-testid="text-bio-count"
            >
              {bio.length}/300
            </span>
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1.5 block text-xs font-semibold">
              Country or region *
            </span>
            <select
              className="field"
              data-testid="select-country"
              value={country}
              onChange={(event) => setCountry(event.target.value)}
              required
            >
              <option value="">Choose your location</option>
              {COUNTRY_OPTIONS.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-8 border-t border-border pt-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="eyebrow text-muted-foreground">Channels</div>
              <h3 className="serif mt-1 text-xl font-semibold tracking-[-.04em]">
                Where your work lives
              </h3>
            </div>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              {platforms.length} of 6 added
            </span>
          </div>
          <div className="mt-4 space-y-3">
            {platforms.map((item, index) => (
              <div
                key={item.platform}
                className="grid gap-3 rounded-2xl border border-border bg-background/60 p-3 sm:grid-cols-[145px_1fr_145px_38px] sm:items-center"
                data-testid={`row-platform-${item.platform.toLowerCase().replaceAll(" ", "-")}`}
              >
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-secondary text-primary">
                    <Globe2 size={15} />
                  </span>
                  {item.platform}
                </div>
                <label className="sr-only" htmlFor={`profile-url-${index}`}>
                  {item.platform} profile URL
                </label>
                <input
                  id={`profile-url-${index}`}
                  className="field !py-2.5"
                  data-testid={`input-platform-url-${index}`}
                  type="url"
                  maxLength={2048}
                  value={item.url}
                  onChange={(event) =>
                    updatePlatform(index, "url", event.target.value)
                  }
                  placeholder="https://…"
                />
                <label
                  className="sr-only"
                  htmlFor={`profile-followers-${index}`}
                >
                  {item.platform} audience size
                </label>
                <input
                  id={`profile-followers-${index}`}
                  className="field !py-2.5 tabular-nums"
                  data-testid={`input-platform-followers-${index}`}
                  type="number"
                  min="0"
                  max="2147483647"
                  step="1"
                  value={item.followers}
                  onChange={(event) =>
                    updatePlatform(index, "followers", event.target.value)
                  }
                  placeholder="Followers"
                />
                <button
                  type="button"
                  onClick={() =>
                    setPlatforms((items) =>
                      items.filter((_, itemIndex) => itemIndex !== index),
                    )
                  }
                  aria-label={`Remove ${item.platform}`}
                  data-testid={`button-remove-platform-${index}`}
                  className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground transition hover:bg-[#f7e9e6] hover:text-[#8f463d] dark:hover:bg-[#381d1a] dark:hover:text-[#f0b4ac]"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            {platforms.length === 0 && (
              <div className="rounded-2xl border border-dashed border-border px-5 py-7 text-center">
                <Globe2 size={20} className="mx-auto text-primary" />
                <p className="mt-2 text-sm font-semibold">
                  Add a channel to get started
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Share a public profile link and your current audience size.
                </p>
              </div>
            )}
          </div>
          {platforms.length < 6 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {addablePlatforms.map((platform) => (
                <button
                  key={platform}
                  type="button"
                  onClick={() =>
                    setPlatforms((items) => [
                      ...items,
                      { platform, url: "", followers: "" },
                    ])
                  }
                  data-testid={`button-add-platform-${platform.toLowerCase().replaceAll(" ", "-")}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-2 text-xs font-semibold transition hover:border-primary/40 hover:bg-secondary/60"
                >
                  <Plus size={14} /> {platform}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="mt-8 border-t border-border pt-6">
          <label
            htmlFor="campaign-alerts-enabled"
            className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl bg-secondary/50 p-4 sm:p-5"
          >
            <span className="flex items-start gap-3">
              <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-card text-primary">
                <Mail size={16} />
              </span>
              <span>
                <span className="block text-sm font-semibold">
                  Email me about new campaigns
                </span>
                <span className="mt-1 block max-w-lg text-xs leading-5 text-muted-foreground">
                  Get an email when a published campaign matches your profile.
                  This setting is saved with your profile and can be changed at
                  any time.
                </span>
              </span>
            </span>
            <input
              id="campaign-alerts-enabled"
              data-testid="toggle-campaign-alerts"
              type="checkbox"
              role="switch"
              checked={campaignAlertsEnabled}
              onChange={(event) =>
                setCampaignAlertsEnabled(event.target.checked)
              }
              className="h-5 w-5 shrink-0 accent-primary"
            />
          </label>
        </div>
        {saveError && (
          <div className="mt-5">
            <Notice kind="error" text={saveError} />
          </div>
        )}
        {saveMessage && (
          <div className="mt-5">
            <Notice kind="success" text={saveMessage} />
          </div>
        )}
        <div className="mt-6 flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-5 text-muted-foreground">
            Saving edits after rejection sends your profile back for review.
          </p>
          <button
            type="submit"
            data-testid="button-save-profile"
            disabled={!ready || saveProfile.isPending}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-55"
          >
            <Save size={15} />
            {saveProfile.isPending
              ? "Saving profile…"
              : profile.approvalStatus === "REJECTED"
                ? "Save and resubmit"
                : "Save profile"}
          </button>
        </div>
      </form>
    </div>
  );
}

function AdminReview({
  query,
  page,
  onPageChange,
  search,
  onSearchChange,
  filter,
  onFilterChange,
}: {
  query: UseQueryResult<AdminCreatorProfiles, Error>;
  page: number;
  onPageChange: (page: number) => void;
  search: string;
  onSearchChange: (value: string) => void;
  filter: "ALL" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED";
  onFilterChange: (
    value: "ALL" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED",
  ) => void;
}) {
  const queryClient = useQueryClient();
  const approval = useUpdateCreatorApproval();
  const verification = useUpdateCreatorPlatformVerification();
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const creators = query.data?.creators ?? [];
  const visible = creators;
  const shownCount = query.data?.pagination.total ?? creators.length;
  const refresh = () => {
    void query.refetch();
    void queryClient.invalidateQueries({ queryKey: ["/api/overview/admin"] });
  };

  const decide = (
    person: AdminCreatorProfile,
    status: "APPROVED" | "REJECTED",
    rejectionReason?: string,
  ) => {
    setActionError("");
    setActionMessage("");
    approval.mutate(
      {
        userId: person.userId,
        data:
          status === "REJECTED" ? { status, reason: rejectionReason } : { status },
      },
      {
        onSuccess: (response) => {
          setActionMessage(response.message);
          setRejecting(null);
          setReason("");
          refresh();
        },
        onError: (error) => setActionError(extractErrorMessage(error)),
      },
    );
  };

  const verifyPlatform = (
    person: AdminCreatorProfile,
    platform: CreatorPlatform,
    verified: boolean,
  ) => {
    setActionError("");
    setActionMessage("");
    verification.mutate(
      { userId: person.userId, platform, data: { verified } },
      {
        onSuccess: (response) => {
          setActionMessage(response.message);
          refresh();
        },
        onError: (error) => setActionError(extractErrorMessage(error)),
      },
    );
  };

  if (query.isLoading) return <ProfileLoading />;
  if (query.isError) {
    return (
      <div className="mt-8">
        <InlineError
          message={extractErrorMessage(query.error)}
          onRetry={() => query.refetch()}
          testId="button-retry-admin-profiles"
        />
      </div>
    );
  }

  return (
    <div className="page-enter mt-8 space-y-5">
      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <div className="rounded-[22px] border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="eyebrow text-primary">Review desk</div>
              <h2 className="serif mt-2 text-2xl font-semibold tracking-[-.04em]">
                Creator profiles
              </h2>
              <p className="mt-1 max-w-lg text-sm leading-6 text-muted-foreground">
                Review profile context, verify platform links manually, and
                record a clear decision.
              </p>
            </div>
            <span
              className="rounded-full bg-[#f0e6d8] px-3 py-1.5 font-mono text-xs font-bold tabular-nums text-[#805a36] dark:bg-[#372d1f] dark:text-[#e7cfab]"
              data-testid="text-pending-count"
            >
              {shownCount}{" "}
              {filter === "PENDING_APPROVAL"
                ? "awaiting review"
                : filter === "ALL"
                  ? "profiles"
                  : filter.toLowerCase()}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-[22px] bg-[#213a32] px-5 py-4 text-[#f4f0e5] sm:min-w-[210px]">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-white/10 text-[#b8d4bd]">
            <ShieldCheck size={19} />
          </div>
          <div>
            <p className="eyebrow text-[#a9c9b4]">Network trust</p>
            <p className="mt-1 text-sm font-semibold">Manual review only</p>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-[18px] border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            className="field !py-2.5 !pl-10"
            data-testid="input-search-creators"
            value={search}
            maxLength={100}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search name, email, code"
          />
        </div>
        <div className="flex gap-1 overflow-x-auto">
          {(["PENDING_APPROVAL", "ALL", "APPROVED", "REJECTED"] as const).map(
            (value) => (
              <button
                key={value}
                type="button"
                onClick={() => onFilterChange(value)}
                data-testid={`button-filter-${value.toLowerCase()}`}
                className={`shrink-0 rounded-full px-3 py-2 text-xs font-semibold transition ${
                  filter === value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted"
                }`}
              >
                {value === "PENDING_APPROVAL"
                  ? "Pending"
                  : value === "ALL"
                    ? "All profiles"
                    : value === "APPROVED"
                      ? "Approved"
                      : "Rejected"}
              </button>
            ),
          )}
        </div>
      </div>

      {actionError && <Notice kind="error" text={actionError} />}
      {actionMessage && <Notice kind="success" text={actionMessage} />}

      {!visible.length ? (
        <div
          className="rounded-[22px] border border-dashed border-border bg-card px-6 py-14 text-center"
          data-testid="empty-admin-profiles"
        >
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-secondary text-primary">
            <Search size={20} />
          </div>
          <h3 className="serif mt-4 text-xl font-semibold">
            No profiles in this view.
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {search
              ? "Try another search term or filter."
              : "New creator profiles will appear here when submitted."}
          </p>
          {search || filter !== "ALL" ? (
            <button
              type="button"
              onClick={() => {
                onSearchChange("");
                onFilterChange("ALL");
              }}
              className="mt-4 inline-flex min-h-11 items-center rounded-full border border-border px-5 py-3 text-sm font-semibold text-primary hover:bg-muted"
            >
              Show all profiles
            </button>
          ) : (
            <Link
              href="/admin/campaigns"
              className="mt-4 inline-flex min-h-11 items-center rounded-full border border-border px-5 py-3 text-sm font-semibold text-primary hover:bg-muted"
            >
              Manage campaigns
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {visible.map((person) => (
            <AdminCreatorCard
              key={person.userId}
              person={person}
              rejecting={rejecting === person.userId}
              reason={reason}
              onRejectStart={() => {
                setRejecting(person.userId);
                setReason("");
              }}
              onRejectCancel={() => setRejecting(null)}
              onReasonChange={setReason}
              onApprove={() => decide(person, "APPROVED")}
              onReject={() => decide(person, "REJECTED", reason.trim())}
              onToggleVerification={(platform, verified) =>
                verifyPlatform(person, platform, verified)
              }
              busy={approval.isPending || verification.isPending}
            />
          ))}
        </div>
      )}
      <ListPagination
        pagination={query.data?.pagination}
        onPageChange={onPageChange}
        className="mt-5"
      />
    </div>
  );
}

function AdminCreatorCard({
  person,
  rejecting,
  reason,
  onRejectStart,
  onRejectCancel,
  onReasonChange,
  onApprove,
  onReject,
  onToggleVerification,
  busy,
}: {
  person: AdminCreatorProfile;
  rejecting: boolean;
  reason: string;
  onRejectStart: () => void;
  onRejectCancel: () => void;
  onReasonChange: (value: string) => void;
  onApprove: () => void;
  onReject: () => void;
  onToggleVerification: (platform: CreatorPlatform, verified: boolean) => void;
  busy: boolean;
}) {
  return (
    <article
      className="overflow-hidden rounded-[22px] border border-border bg-card"
      data-testid={`card-creator-${person.userId}`}
    >
      <div className="grid gap-4 border-b border-border p-5 sm:grid-cols-[1fr_auto] sm:items-start sm:p-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3
              className="serif text-xl font-semibold tracking-[-.04em]"
              data-testid={`text-creator-name-${person.userId}`}
            >
              {person.displayName || person.userName}
            </h3>
            <ApprovalBadge
              status={person.approvalStatus}
              testId={`status-approval-${person.userId}`}
            />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {person.userName} <span className="px-1">·</span> {person.email}
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-xl bg-background px-3 py-2">
          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary"
              style={{ width: `${person.completeness}%` }}
            />
          </div>
          <span
            className="font-mono text-xs font-semibold tabular-nums"
            data-testid={`text-creator-completeness-${person.userId}`}
          >
            {person.completeness}% complete
          </span>
        </div>
      </div>
      <div className="grid gap-5 p-5 sm:grid-cols-[1fr_.9fr] sm:p-6">
        <div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-secondary px-3 py-1.5 font-semibold text-secondary-foreground">
              {person.niche || "Niche not set"}
            </span>
            <span className="rounded-full bg-muted px-3 py-1.5 font-medium text-muted-foreground">
              {countryLabel(person.country)}
            </span>
            <span className="rounded-full border border-border px-3 py-1.5 font-mono font-semibold">
              {person.proofCode}
            </span>
          </div>
          <p
            className="mt-4 whitespace-pre-wrap text-sm leading-6 text-foreground/85"
            data-testid={`text-creator-bio-${person.userId}`}
          >
            {person.bio || "No bio has been added yet."}
          </p>
          {person.rejectionReason && person.approvalStatus === "REJECTED" && (
            <p className="mt-3 rounded-xl bg-[#f7e9e6] p-3 text-xs leading-5 text-[#8f463d] dark:bg-[#381d1a] dark:text-[#f0b4ac]">
              <strong>Previous review note:</strong> {person.rejectionReason}
            </p>
          )}
        </div>
        <div>
          <div className="eyebrow text-muted-foreground">
            Platform links · manual check
          </div>
          {!person.platforms.length ? (
            <p className="mt-3 rounded-xl bg-background p-3 text-xs text-muted-foreground">
              No platforms submitted.
            </p>
          ) : (
            <div className="mt-2 space-y-2">
              {person.platforms.map((platform, index) => (
                <div
                  key={`${platform.platform}-${index}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background/70 px-3 py-2.5"
                  data-testid={`row-admin-platform-${person.userId}-${index}`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">
                      {platform.platform}{" "}
                      <span className="font-mono font-normal tabular-nums text-muted-foreground">
                        · {formatAudience(platform.followers)}
                      </span>
                    </p>
                    <a
                      className="mt-1 inline-flex max-w-full items-center gap-1 break-all text-[11px] text-primary underline underline-offset-2"
                      data-testid={`link-platform-${person.userId}-${index}`}
                      href={platform.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <span className="line-clamp-1">{platform.url}</span>
                      <ExternalLink size={11} className="shrink-0" />
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onToggleVerification(
                        platform.platform,
                        !platform.verified,
                      )
                    }
                    disabled={busy}
                    data-testid={`button-verify-${person.userId}-${index}`}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[10px] font-bold transition disabled:opacity-50 ${
                      platform.verified
                        ? "bg-[#e7efe6] text-[#315848] dark:bg-[#1d3228] dark:text-[#b4dec4]"
                        : "border border-border text-muted-foreground hover:bg-secondary"
                    }`}
                  >
                    {platform.verified ? (
                      <>
                        <BadgeCheck size={13} /> Verified
                      </>
                    ) : (
                      <>
                        <RotateCcw size={12} /> Mark verified
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {person.approvalStatus === "PENDING_APPROVAL" && (
        <div className="flex flex-col gap-3 border-t border-border bg-background/55 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          {rejecting ? (
            <div className="flex w-full flex-col gap-2 sm:flex-row">
              <input
                className="field !py-2.5"
                data-testid={`input-rejection-reason-${person.userId}`}
                value={reason}
                onChange={(event) =>
                  onReasonChange(event.target.value.slice(0, 300))
                }
                maxLength={300}
                placeholder="A clear note for the creator is required"
                aria-label="Rejection reason"
              />
              <button
                type="button"
                onClick={onRejectCancel}
                data-testid={`button-cancel-rejection-${person.userId}`}
                className="inline-flex items-center justify-center gap-1 rounded-full border border-border px-4 py-2 text-xs font-semibold"
              >
                <X size={14} /> Cancel
              </button>
              <button
                type="button"
                onClick={onReject}
                disabled={!reason.trim() || busy}
                data-testid={`button-confirm-rejection-${person.userId}`}
                className="rounded-full bg-destructive px-4 py-2 text-xs font-semibold text-destructive-foreground disabled:opacity-50"
              >
                Confirm rejection
              </button>
            </div>
          ) : (
            <>
              <p className="text-xs leading-5 text-muted-foreground">
                Review the submitted details before making a decision.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onRejectStart}
                  data-testid={`button-reject-${person.userId}`}
                  disabled={busy}
                  className="rounded-full border border-border px-4 py-2.5 text-xs font-semibold transition hover:bg-[#f7e9e6] hover:text-[#8f463d] disabled:opacity-50 dark:hover:bg-[#381d1a] dark:hover:text-[#f0b4ac]"
                >
                  Reject
                </button>
                <button
                  type="button"
                  onClick={onApprove}
                  data-testid={`button-approve-${person.userId}`}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground transition hover:brightness-95 disabled:opacity-50"
                >
                  <Check size={14} /> Approve creator
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </article>
  );
}

function ApprovalBadge({
  status,
  testId,
}: {
  status: string;
  testId?: string;
}) {
  const styles =
    status === "APPROVED"
      ? "bg-[#e7efe6] text-[#315848] dark:bg-[#1d3228] dark:text-[#b4dec4]"
      : status === "REJECTED"
        ? "bg-[#f7e9e6] text-[#8f463d] dark:bg-[#381d1a] dark:text-[#f0b4ac]"
        : "bg-[#f0e6d8] text-[#805a36] dark:bg-[#372d1f] dark:text-[#e7cfab]";
  const label =
    status === "PENDING_APPROVAL"
      ? "Pending approval"
      : status === "APPROVED"
        ? "Approved"
        : "Rejected";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold ${styles}`}
      data-testid={testId ?? `status-approval-${status.toLowerCase()}`}
    >
      {status === "APPROVED" ? (
        <CheckCircle2 size={12} />
      ) : (
        <Clock3 size={12} />
      )}
      {label}
    </span>
  );
}

function ProfileLoading() {
  return (
    <div className="mt-8 animate-pulse space-y-4" data-testid="loading-profile">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="h-44 rounded-[22px] bg-muted" />
        <div className="h-44 rounded-[22px] bg-muted" />
      </div>
      <div className="h-[460px] rounded-[22px] bg-muted" />
    </div>
  );
}

function InlineError({
  message,
  onRetry,
  testId,
}: {
  message: string;
  onRetry: () => void;
  testId: string;
}) {
  return (
    <div className="rounded-[22px] border border-[#e3c2bb] bg-card p-6 dark:border-[#6a342e]">
      <Notice kind="error" text={message} />
      <button
        type="button"
        onClick={onRetry}
        data-testid={testId}
        className="mt-4 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
      >
        Try again
      </button>
    </div>
  );
}

function countryLabel(code: string) {
  return (
    COUNTRY_OPTIONS.find((option) => option.code === code)?.name ??
    (code || "Location not set")
  );
}

function formatAudience(value: number) {
  return new Intl.NumberFormat("en", {
    notation: value >= 10000 ? "compact" : "standard",
    maximumFractionDigits: 1,
  }).format(value);
}

function LoadingPage() {
  return (
    <main className="min-h-[100dvh] bg-background">
      <div className="flex h-[76px] items-center border-b border-border/80 px-5 sm:px-9">
        <Brand />
      </div>
      <div className="mx-auto max-w-[1120px] animate-pulse px-5 py-14 sm:px-9">
        <div className="h-3 w-32 rounded bg-muted" />
        <div className="mt-5 h-10 w-72 max-w-full rounded-lg bg-muted" />
        <div className="mt-4 h-4 w-96 max-w-full rounded bg-muted" />
        <div className="mt-10 grid gap-5 lg:grid-cols-2">
          <div className="h-80 rounded-[22px] bg-muted" />
          <div className="h-80 rounded-[22px] bg-muted" />
        </div>
      </div>
    </main>
  );
}

function AccessDenied({
  message,
  onLogout,
}: {
  message: string;
  onLogout: () => void;
}) {
  const [, setLocation] = useLocation();
  return (
    <main className="grid min-h-[100dvh] place-items-center bg-background px-5">
      <div className="page-enter max-w-md rounded-[24px] border border-border bg-card p-8 text-center shadow-sm sm:p-10">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#f4e5df] text-[#9c5041] dark:bg-[#381d1a] dark:text-[#f0b4ac]">
          <ShieldCheck size={24} />
        </div>
        <div className="eyebrow mt-6 text-[#9c5041] dark:text-[#f0b4ac]">
          Restricted area
        </div>
        <h1 className="serif mt-2 text-3xl font-semibold tracking-[-.05em]">
          Access not available.
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          The server could not authorize administrator access for this account.
          Your account remains secure.
        </p>
        <p
          className="mt-3 text-xs text-muted-foreground"
          data-testid="text-access-denied"
        >
          {message}
        </p>
        <div className="mt-7 flex flex-col gap-2 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => setLocation("/dashboard")}
            data-testid="button-return-dashboard"
            className="rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
          >
            Return to my dashboard
          </button>
          <button
            type="button"
            onClick={onLogout}
            data-testid="button-denied-logout"
            className="rounded-full border border-border px-5 py-3 text-sm font-semibold"
          >
            Sign out
          </button>
        </div>
      </div>
    </main>
  );
}

function ErrorPage({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="grid min-h-[100dvh] place-items-center bg-background px-5">
      <div className="max-w-md rounded-[24px] border border-border bg-card p-8 text-center">
        <div className="eyebrow text-destructive">A momentary interruption</div>
        <h1 className="serif mt-3 text-3xl font-semibold">
          We couldn't load your account.
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Please try again. If the issue continues, sign out and sign in once
          more.
        </p>
        <button
          type="button"
          onClick={onRetry}
          data-testid="button-retry-dashboard"
          className="mt-6 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
        >
          Try again
        </button>
      </div>
    </main>
  );
}

function AuthNotice() {
  const [location, setLocation] = useLocation();
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const verifiedNoticeShown = useRef(false);

  useEffect(() => {
    const params = new URLSearchParams(
      typeof window !== "undefined" ? window.location.search : "",
    );
    const legacyToken = params.get("verify");
    if (legacyToken) {
      setLocation(`/verify-email?token=${encodeURIComponent(legacyToken)}`);
      return;
    }
    if (
      params.get("verified") === "1" &&
      !verifiedNoticeShown.current &&
      location === "/login"
    ) {
      verifiedNoticeShown.current = true;
      setNotice({
        type: "success",
        text: "Your email is verified. You can now sign in.",
      });
    } else if (params.get("verified") !== "1") {
      verifiedNoticeShown.current = false;
    }
  }, [location, setLocation]);

  const currentLocation = location ?? "";
  if (
    !notice ||
    currentLocation.startsWith("/dashboard") ||
    currentLocation.startsWith("/admin") ||
    currentLocation.startsWith("/verify-email")
  ) {
    return null;
  }
  return (
    <div className="fixed bottom-5 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 shadow-lg">
      <div className="relative">
        <Notice kind={notice.type} text={notice.text} />
        <button
          type="button"
          onClick={() => setNotice(null)}
          aria-label="Dismiss notification"
          className="absolute right-2.5 top-2.5 rounded p-1 opacity-70 transition hover:opacity-100"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}

function Router() {
  const [location] = useLocation();
  return (
    <>
      <AuthNotice />
      <ErrorBoundary resetKey={location}>
        <Switch>
          <Route path="/" component={Landing} />
          <Route path="/signup" component={Signup} />
          <Route path="/login" component={Login} />
          <Route path="/verify" component={VerifyEmailPage} />
          <Route path="/verify-email" component={VerifyEmailPage} />
          <Route
            path="/confirm-email-change"
            component={ConfirmEmailChangePage}
          />
          <Route path="/unsubscribe" component={UnsubscribePage} />
          <Route path="/forgot-password" component={ForgotPasswordPage} />
          <Route path="/reset-password" component={ResetPasswordPage} />
          <Route path="/dashboard">
            <Dashboard />
          </Route>
          <Route path="/admin/dashboard">
            <Dashboard admin />
          </Route>
          <Route path="/campaigns" component={CampaignDiscovery} />
          <Route
            path="/campaigns/:campaignId"
            component={CreatorCampaignDetail}
          />
          <Route path="/admin/campaigns" component={AdminCampaigns} />
          <Route path="/my-campaigns" component={CreatorApplicationsPage} />
          <Route path="/invoices" component={CreatorInvoicesPage} />
          <Route
            path="/admin/applications"
            component={AdminApplicationsPage}
          />
          <Route path="/admin/submissions" component={AdminSubmissionsPage} />
          <Route path="/admin/winners" component={AdminWinnersPage} />
          <Route path="/admin/invoices" component={AdminInvoicesPage} />
          <Route path="/admin/email-log" component={AdminEmailLogPage} />
          <Route component={NotFound} />
        </Switch>
      </ErrorBoundary>
    </>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={(import.meta.env.BASE_URL ?? "/").replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
