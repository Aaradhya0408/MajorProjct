import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Loader2, Mail } from "lucide-react";
import { Link, useSearch } from "wouter";
import {
  useResendVerificationLink,
  useVerifyEmail,
} from "@/lib/api-client";
import {
  AuthNoticeBanner,
  AuthPageFrame,
  toInternalHref,
  useResendCooldown,
} from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { extractErrorMessage } from "@/lib/errors";

const VERIFICATION_SENT_MESSAGE =
  "If an account exists for that email and needs verification, we've sent a verification link. Please check your inbox and your spam folder.";

export function VerifyEmailPage() {
  const search = useSearch();
  const searchQuery =
    search || (typeof window !== "undefined" ? window.location.search : "");
  const params = new URLSearchParams(searchQuery);
  const token = params.get("token") ?? params.get("verify") ?? "";
  const initialEmail = params.get("email") ?? "";
  const initialSent = params.get("sent") === "1";

  const verify = useVerifyEmail();
  const resend = useResendVerificationLink();
  const { mutate: verifyEmail } = verify;
  const verifiedTokenRef = useRef("");

  const [tokenState, setTokenState] = useState<
    "idle" | "verifying" | "verified" | "error"
  >(token ? "verifying" : "idle");
  const [tokenMessage, setTokenMessage] = useState("");
  const [email, setEmail] = useState(initialEmail);
  const [resendSubmitted, setResendSubmitted] = useState(initialSent);
  const [resendError, setResendError] = useState("");
  const [devVerificationUrl, setDevVerificationUrl] = useState("");
  const { secondsLeft, isCoolingDown, startCooldown } = useResendCooldown(
    initialSent ? 60 : 0,
  );

  useEffect(() => {
    if (!token) {
      setTokenState("idle");
      return;
    }
    if (verifiedTokenRef.current === token) return;
    verifiedTokenRef.current = token;
    setTokenState("verifying");
    setTokenMessage("");
    verifyEmail(
      { data: { token } },
      {
        onSuccess: (response) => {
          setTokenState("verified");
          setTokenMessage(
            response.message ||
              "Your email is verified. You can now sign in.",
          );
        },
        onError: (err) => {
          setTokenState("error");
          setTokenMessage(
            extractErrorMessage(
              err,
              "This verification link is invalid or expired.",
            ),
          );
        },
      },
    );
  }, [token, verifyEmail]);

  function handleResend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isCoolingDown || resend.isPending) return;
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setResendError("Enter a valid email address.");
      return;
    }
    setResendError("");
    setDevVerificationUrl("");
    resend.mutate(
      { data: { email: trimmedEmail } },
      {
        onSuccess: (response) => {
          setResendSubmitted(true);
          setDevVerificationUrl(response.verificationUrl ?? "");
          startCooldown(60);
        },
        onError: (err) => {
          setResendError(
            extractErrorMessage(
              err,
              "We could not resend the verification email right now. Please try again.",
            ),
          );
        },
      },
    );
  }

  return (
    <AuthPageFrame
      kicker="Email verification"
      title={
        tokenState === "verified"
          ? "You're verified."
          : "Confirm your email address."
      }
      description={
        tokenState === "verified"
          ? "Your Tech Sponsor Network account is ready. Sign in to complete your profile and explore open campaigns."
          : "Verify your email to unlock your Tech Sponsor Network account. Links stay active for 24 hours."
      }
      cardEyebrow="Account activation"
      cardTitle={
        tokenState === "verified"
          ? "Email verified"
          : tokenState === "verifying"
            ? "Verifying your email"
            : "Verify your email"
      }
      cardSubtitle={
        tokenState === "verifying"
          ? "Confirming your verification link…"
          : tokenState === "verified"
            ? "Your account has been activated."
            : "Check your inbox for the verification button, or request a fresh email below."
      }
      headerLinkHref="/login"
      headerLinkLabel="Back to sign in"
      headerLinkTestId="link-back-login"
    >
      {tokenState === "verifying" ? (
        <div
          data-testid="status-verification-pending"
          className="flex items-center gap-3 rounded-xl border border-border bg-muted/50 p-4 text-sm text-foreground"
        >
          <Loader2 size={18} className="animate-spin text-primary" aria-hidden="true" />
          <span>Verifying your email address…</span>
        </div>
      ) : tokenState === "verified" ? (
        <div className="space-y-4">
          <AuthNoticeBanner kind="success" testId="status-verify-success">
            {tokenMessage}
          </AuthNoticeBanner>
          <Link
            href="/login?verified=1"
            data-testid="button-verify-sign-in"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:brightness-95"
          >
            Sign in <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <form onSubmit={handleResend} noValidate className="space-y-4">
          {tokenState === "error" && tokenMessage && (
            <AuthNoticeBanner kind="error" testId="status-verify-error">
              {tokenMessage}
            </AuthNoticeBanner>
          )}

          {resendSubmitted && (
            <AuthNoticeBanner kind="success" testId="status-resend-success">
              {VERIFICATION_SENT_MESSAGE}
            </AuthNoticeBanner>
          )}

          {devVerificationUrl && (
            <div
              className="rounded-xl border border-[#9ec2a7] bg-[#ebf4ed] p-4 dark:border-[#375c48] dark:bg-[#1a3025]"
              data-testid="panel-dev-verification-link"
            >
              <p className="text-xs font-semibold text-[#214737] dark:text-[#c7ebd4]">
                Development verification link
              </p>
              <Link
                href={toInternalHref(devVerificationUrl)}
                data-testid="link-dev-verification"
                className="mt-2 inline-flex items-center gap-2 break-all text-sm font-semibold text-primary underline underline-offset-4"
              >
                Verify your email <ArrowRight size={15} className="shrink-0" />
              </Link>
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="block text-sm font-medium text-foreground">
              Email address
            </span>
            <Input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@company.com"
              autoComplete="email"
              data-testid="input-verify-email"
              className="min-h-11 bg-background/50"
              required
            />
          </label>

          {resendError && (
            <AuthNoticeBanner kind="error" testId="status-resend-error">
              {resendError}
            </AuthNoticeBanner>
          )}

          <Button
            type="submit"
            data-testid="button-resend-verification-email"
            disabled={resend.isPending || isCoolingDown}
            className="min-h-11 w-full rounded-xl font-semibold"
          >
            {resend.isPending ? (
              <>
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                Sending email…
              </>
            ) : isCoolingDown ? (
              <span data-testid="text-verify-cooldown">
                Resend email in {secondsLeft}s
              </span>
            ) : (
              <>
                Resend email <Mail aria-hidden="true" />
              </>
            )}
          </Button>

          {isCoolingDown && (
            <p className="text-center text-xs text-muted-foreground">
              You can request another verification email in{" "}
              <span className="font-mono tabular-nums font-semibold text-foreground">
                {secondsLeft}s
              </span>
              .
            </p>
          )}

          <p className="pt-2 text-center text-sm text-muted-foreground">
            Already verified?{" "}
            <Link
              href="/login"
              data-testid="link-verify-sign-in"
              className="font-semibold text-primary hover:underline"
            >
              Sign in
            </Link>
          </p>
        </form>
      )}
    </AuthPageFrame>
  );
}
