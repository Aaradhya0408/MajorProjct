import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { Link } from "wouter";
import { ThemeFooter } from "@/components/theme-footer";

export function toInternalHref(url: string): string {
  try {
    const parsed = new URL(url, window.location.origin);
    return `${parsed.pathname}${parsed.search}${parsed.hash}` || "/";
  } catch {
    return url;
  }
}

export function BrandMark({
  light = false,
  href = "/",
  testId = "link-home",
}: {
  light?: boolean;
  href?: string;
  testId?: string;
}) {
  return (
    <Link
      href={href}
      data-testid={testId}
      className={`brand-mark ${light ? "text-[#f6f2e8]" : "text-foreground"}`}
    >
      <span className="brand-symbol" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      <span className="font-semibold tracking-[-.03em]">
        Tech Sponsor Network
      </span>
    </Link>
  );
}

export function AuthPageFrame({
  children,
  kicker,
  title,
  description,
  cardEyebrow,
  cardTitle,
  cardSubtitle,
  headerLinkHref = "/",
  headerLinkLabel = "Back to home",
  headerLinkTestId = "link-back-home",
  asideExtras,
}: {
  children: ReactNode;
  kicker: string;
  title: string;
  description: string;
  cardEyebrow: string;
  cardTitle: string;
  cardSubtitle?: string;
  headerLinkHref?: string;
  headerLinkLabel?: string;
  headerLinkTestId?: string;
  asideExtras?: ReactNode;
}) {
  return (
    <main className="grain flex min-h-[100dvh] flex-col bg-background">
      <header className="flex min-h-[72px] items-center justify-between gap-4 border-b border-border/70 px-4 py-3 sm:px-9 lg:px-[7vw]">
        <BrandMark />
        <Link
          href={headerLinkHref}
          data-testid={headerLinkTestId}
          className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-lg px-2 text-sm font-medium text-muted-foreground transition hover:text-foreground"
        >
          {headerLinkLabel}
        </Link>
      </header>

      <div className="mx-auto grid w-full max-w-[1120px] flex-1 items-center gap-10 px-4 py-8 sm:px-9 sm:py-12 lg:grid-cols-[1fr_.9fr] lg:gap-20 lg:px-14">
        <section className="page-enter order-2 max-w-[470px] lg:order-1">
          <p className="eyebrow text-primary">{kicker}</p>
          <h1 className="serif mt-4 text-balance text-3xl font-semibold leading-[1.1] tracking-[-.04em] text-foreground sm:text-5xl">
            {title}
          </h1>
          <p className="mt-4 max-w-md text-sm leading-7 text-muted-foreground sm:text-base">
            {description}
          </p>
          {asideExtras}
        </section>

        <section className="page-enter order-1 mx-auto w-full max-w-[440px] rounded-[22px] border border-border/80 bg-card px-5 py-6 shadow-[0_20px_60px_-42px_rgba(36,52,43,.28)] sm:px-8 sm:py-8 lg:order-2">
          <div className="mb-6">
            <p className="eyebrow text-muted-foreground">{cardEyebrow}</p>
            <h2 className="serif mt-2 text-2xl font-semibold tracking-[-.03em] text-foreground">
              {cardTitle}
            </h2>
            {cardSubtitle && (
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {cardSubtitle}
              </p>
            )}
          </div>
          {children}
        </section>
      </div>

      <ThemeFooter section="Creator & partner portal" />
    </main>
  );
}

export function AuthNoticeBanner({
  kind,
  children,
  testId,
}: {
  kind: "success" | "error" | "info";
  children: ReactNode;
  testId?: string;
}) {
  const styles = {
    success:
      "border-[#9ec2a7] bg-[#ebf4ed] text-[#214737] dark:border-[#375c48] dark:bg-[#1a3025] dark:text-[#c7ebd4]",
    error:
      "border-[#dfada4] bg-[#fbeeee] text-[#7c2f26] dark:border-[#783831] dark:bg-[#381b18] dark:text-[#f8c4bd]",
    info: "border-border bg-muted/60 text-foreground/85",
  };
  const Icon =
    kind === "success" ? CheckCircle2 : kind === "error" ? AlertCircle : Info;

  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      data-testid={testId}
      className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-sm leading-5 ${styles[kind]}`}
    >
      <Icon size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function useResendCooldown(initialSeconds = 0) {
  const [deadline, setDeadline] = useState<number | null>(() =>
    initialSeconds > 0 ? Date.now() + initialSeconds * 1000 : null,
  );
  const [secondsLeft, setSecondsLeft] = useState<number>(initialSeconds);

  useEffect(() => {
    if (!deadline) {
      setSecondsLeft(0);
      return;
    }

    const update = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0) {
        setDeadline(null);
      }
    };

    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);

  const startCooldown = useCallback((seconds = 60) => {
    setDeadline(Date.now() + seconds * 1000);
    setSecondsLeft(seconds);
  }, []);

  return { secondsLeft, isCoolingDown: secondsLeft > 0, startCooldown };
}
