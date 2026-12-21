import { useEffect, useRef, useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { Link, useSearch } from "wouter";
import { AuthNoticeBanner, AuthPageFrame } from "@/components/auth-layout";

export function UnsubscribePage() {
  const search = useSearch();
  const searchQuery =
    search || (typeof window !== "undefined" ? window.location.search : "");
  const params = new URLSearchParams(searchQuery);
  const userId = params.get("userId") ?? "";
  const token = params.get("token") ?? "";
  const requestKey = `${userId}:${token}`;

  const startedRef = useRef("");
  const [state, setState] = useState<"loading" | "success" | "error">(
    userId && token ? "loading" : "error",
  );
  const [message, setMessage] = useState(
    userId && token
      ? ""
      : "This unsubscribe link is missing required details or has expired.",
  );

  useEffect(() => {
    if (!userId || !token) {
      setState("error");
      setMessage(
        "This unsubscribe link is missing required details or has expired.",
      );
      return;
    }
    if (startedRef.current === requestKey) return;
    startedRef.current = requestKey;

    const url = new URL(
      "/api/email/campaign-alerts/unsubscribe",
      window.location.origin,
    );
    url.searchParams.set("userId", userId);
    url.searchParams.set("token", token);
    url.searchParams.set("format", "json");

    fetch(url.toString(), {
      method: "GET",
      headers: { Accept: "application/json" },
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as {
          ok?: boolean;
          message?: string;
          error?: string;
        } | null;
        if (!res.ok || !body?.ok) {
          setState("error");
          setMessage(
            body?.error || "This unsubscribe link is invalid or expired.",
          );
          return;
        }
        setState("success");
        setMessage(
          body.message ||
            "You have been unsubscribed from new campaign alerts.",
        );
      })
      .catch(() => {
        setState("error");
        setMessage(
          "We could not update your email preferences right now. Please try again later.",
        );
      });
  }, [requestKey, token, userId]);

  return (
    <AuthPageFrame
      kicker="Email preferences"
      title={
        state === "success"
          ? "Campaign alerts turned off."
          : "Manage campaign alerts."
      }
      description="Control whether Tech Sponsor Network emails you when new campaigns match your creator profile."
      cardEyebrow="Unsubscribe"
      cardTitle={
        state === "loading"
          ? "Updating preferences…"
          : state === "success"
            ? "You're unsubscribed"
            : "Link unavailable"
      }
      cardSubtitle={
        state === "loading"
          ? "Turning off new campaign alert emails for your account."
          : state === "success"
            ? "You can re-enable alerts anytime from your dashboard profile."
            : "Sign in to manage alert preferences directly from your profile."
      }
      headerLinkHref="/login"
      headerLinkLabel="Sign in"
      headerLinkTestId="link-unsubscribe-login"
    >
      <div className="space-y-4">
        {state === "loading" ? (
          <div
            data-testid="status-unsubscribe-loading"
            className="flex items-center gap-3 rounded-xl border border-border bg-muted/50 p-4 text-sm text-foreground"
          >
            <Loader2
              size={18}
              className="animate-spin text-primary"
              aria-hidden="true"
            />
            <span>Updating your email preference…</span>
          </div>
        ) : state === "success" ? (
          <AuthNoticeBanner kind="success" testId="status-unsubscribe-success">
            {message}
          </AuthNoticeBanner>
        ) : (
          <AuthNoticeBanner kind="error" testId="status-unsubscribe-error">
            {message}
          </AuthNoticeBanner>
        )}

        <Link
          href="/dashboard"
          data-testid="link-unsubscribe-dashboard"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:brightness-95"
        >
          Go to dashboard <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </AuthPageFrame>
  );
}
