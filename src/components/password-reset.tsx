import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, Eye, EyeOff, KeyRound, Loader2, Mail } from "lucide-react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useSearch } from "wouter";
import { z } from "zod";
import {
  useRequestPasswordReset,
  useResetPassword,
} from "@/lib/api-client";
import {
  AuthNoticeBanner,
  AuthPageFrame,
  toInternalHref,
  useResendCooldown,
} from "@/components/auth-layout";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { extractErrorMessage } from "@/lib/errors";

const FORGOT_PASSWORD_MESSAGE =
  "If an account exists for that email, we've sent a password reset link. Please check your inbox and your spam folder.";

const requestSchema = z.object({
  email: z.string().email("Enter a valid email address.").max(320),
});

type RequestValues = z.infer<typeof requestSchema>;

export function ForgotPasswordPage() {
  const requestReset = useRequestPasswordReset();
  const [submitted, setSubmitted] = useState(false);
  const [resetUrl, setResetUrl] = useState("");
  const { secondsLeft, isCoolingDown, startCooldown } = useResendCooldown(0);
  const form = useForm<RequestValues>({
    resolver: zodResolver(requestSchema),
    defaultValues: { email: "" },
  });

  function submit(values: RequestValues) {
    if (isCoolingDown || requestReset.isPending) return;
    requestReset.mutate(
      { data: { email: values.email.trim() } },
      {
        onSuccess: (response) => {
          setSubmitted(true);
          setResetUrl(response.resetUrl ?? "");
          startCooldown(60);
        },
      },
    );
  }

  return (
    <AuthPageFrame
      kicker="Account recovery"
      title="Reset access to your account."
      description="Enter the email address connected to your Tech Sponsor Network account and we will send password reset instructions."
      cardEyebrow="Password reset"
      cardTitle="Forgot your password?"
      cardSubtitle="We'll email you a secure, one-time link to set a new password."
      headerLinkHref="/login"
      headerLinkLabel="Back to sign in"
      headerLinkTestId="link-back-login"
    >
      <Form {...form}>
        <form onSubmit={form.handleSubmit(submit)} className="space-y-4">
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Email address</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    data-testid="input-reset-email"
                    type="email"
                    autoComplete="email"
                    placeholder="name@company.com"
                    className="min-h-11 bg-background/50"
                    required
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {submitted && (
            <>
              <AuthNoticeBanner
                kind="success"
                testId="status-password-reset-success"
              >
                {FORGOT_PASSWORD_MESSAGE}
              </AuthNoticeBanner>
              {resetUrl && (
                <div
                  className="rounded-xl border border-[#9ec2a7] bg-[#ebf4ed] p-4 dark:border-[#375c48] dark:bg-[#1a3025]"
                  data-testid="panel-dev-password-reset-link"
                >
                  <p className="text-xs font-semibold text-[#214737] dark:text-[#c7ebd4]">
                    Development password reset link
                  </p>
                  <Link
                    href={toInternalHref(resetUrl)}
                    data-testid="link-dev-password-reset"
                    className="mt-2 inline-flex items-center gap-2 break-all text-sm font-semibold text-primary underline underline-offset-4"
                  >
                    Open password reset page{" "}
                    <ArrowRight size={15} className="shrink-0" />
                  </Link>
                </div>
              )}
            </>
          )}

          {requestReset.isError && (
            <AuthNoticeBanner
              kind="error"
              testId="status-password-reset-error"
            >
              {extractErrorMessage(
                requestReset.error,
                "Could not request a password reset. Please try again.",
              )}
            </AuthNoticeBanner>
          )}

          <Button
            type="submit"
            data-testid="button-request-password-reset"
            disabled={requestReset.isPending || isCoolingDown}
            className="min-h-11 w-full rounded-xl font-semibold"
          >
            {requestReset.isPending ? (
              <>
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                Sending reset link…
              </>
            ) : isCoolingDown ? (
              <span data-testid="text-reset-cooldown">
                Resend available in {secondsLeft}s
              </span>
            ) : submitted ? (
              <>
                Resend reset link <Mail aria-hidden="true" />
              </>
            ) : (
              <>
                Send reset link <Mail aria-hidden="true" />
              </>
            )}
          </Button>

          {submitted && isCoolingDown && (
            <p className="text-center text-xs text-muted-foreground">
              Need another link? You can request one again in{" "}
              <span className="font-mono tabular-nums font-semibold text-foreground">
                {secondsLeft}s
              </span>
              .
            </p>
          )}

          <p className="pt-2 text-center text-sm text-muted-foreground">
            Remembered your password?{" "}
            <Link
              href="/login"
              data-testid="link-reset-sign-in"
              className="font-semibold text-primary hover:underline"
            >
              Sign in
            </Link>
          </p>
        </form>
      </Form>
    </AuthPageFrame>
  );
}

const resetSchema = z
  .object({
    newPassword: z
      .string()
      .min(10, "Use at least 10 characters.")
      .max(128, "Use no more than 128 characters."),
    confirmPassword: z.string(),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

type ResetValues = z.infer<typeof resetSchema>;

export function ResetPasswordPage() {
  const resetPassword = useResetPassword();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const searchQuery =
    search || (typeof window !== "undefined" ? window.location.search : "");
  const token = new URLSearchParams(searchQuery).get("token") ?? "";
  const [success, setSuccess] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const form = useForm<ResetValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: { newPassword: "", confirmPassword: "" },
  });

  function submit(values: ResetValues) {
    resetPassword.mutate(
      { data: { token, newPassword: values.newPassword } },
      {
        onSuccess: () => setSuccess(true),
      },
    );
  }

  return (
    <AuthPageFrame
      kicker="Account recovery"
      title="Choose a new password."
      description="Create a strong password with at least 10 characters. Resetting your password ends any previous sessions."
      cardEyebrow="Set new password"
      cardTitle="Reset your password"
      cardSubtitle={
        success
          ? "Your new password is active."
          : token
            ? "Use 10–128 characters that you haven't used elsewhere."
            : "This reset link appears incomplete or expired."
      }
      headerLinkHref="/login"
      headerLinkLabel="Back to sign in"
      headerLinkTestId="link-back-login"
    >
      {success ? (
        <div className="space-y-4">
          <AuthNoticeBanner kind="success" testId="status-password-reset-success">
            Your password has been updated. You can now sign in with your new
            password.
          </AuthNoticeBanner>
          <Button
            type="button"
            data-testid="button-reset-password-sign-in"
            onClick={() => setLocation("/login")}
            className="min-h-11 w-full rounded-xl font-semibold"
          >
            Go to sign in <ArrowRight aria-hidden="true" />
          </Button>
        </div>
      ) : !token ? (
        <div className="space-y-4">
          <AuthNoticeBanner kind="error" testId="status-password-reset-error">
            This password reset link is missing or invalid. Request a new link
            to continue.
          </AuthNoticeBanner>
          <Link
            href="/forgot-password"
            data-testid="link-request-another-reset"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:brightness-95"
          >
            Request another link <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <Form {...form}>
          <form onSubmit={form.handleSubmit(submit)} className="space-y-4">
            <FormField
              control={form.control}
              name="newPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>New password</FormLabel>
                  <FormControl>
                    <div className="relative">
                      <Input
                        {...field}
                        data-testid="input-new-password"
                        type={showNewPassword ? "text" : "password"}
                        autoComplete="new-password"
                        minLength={10}
                        maxLength={128}
                        placeholder="At least 10 characters"
                        className="min-h-11 bg-background/50 pr-11"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((v) => !v)}
                        aria-label={
                          showNewPassword ? "Hide password" : "Show password"
                        }
                        className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground transition hover:text-foreground"
                      >
                        {showNewPassword ? (
                          <EyeOff size={16} />
                        ) : (
                          <Eye size={16} />
                        )}
                      </button>
                    </div>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="confirmPassword"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Confirm new password</FormLabel>
                  <FormControl>
                    <div className="relative">
                      <Input
                        {...field}
                        data-testid="input-confirm-new-password"
                        type={showConfirmPassword ? "text" : "password"}
                        autoComplete="new-password"
                        placeholder="Re-enter your new password"
                        className="min-h-11 bg-background/50 pr-11"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((v) => !v)}
                        aria-label={
                          showConfirmPassword
                            ? "Hide password"
                            : "Show password"
                        }
                        className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground transition hover:text-foreground"
                      >
                        {showConfirmPassword ? (
                          <EyeOff size={16} />
                        ) : (
                          <Eye size={16} />
                        )}
                      </button>
                    </div>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {resetPassword.isError && (
              <AuthNoticeBanner
                kind="error"
                testId="status-password-reset-error"
              >
                {extractErrorMessage(
                  resetPassword.error,
                  "This password reset link is invalid or expired.",
                )}
              </AuthNoticeBanner>
            )}

            <Button
              type="submit"
              data-testid="button-reset-password"
              disabled={resetPassword.isPending}
              className="min-h-11 w-full rounded-xl font-semibold"
            >
              {resetPassword.isPending ? (
                <>
                  <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  Updating password…
                </>
              ) : (
                <>
                  Set new password <KeyRound aria-hidden="true" />
                </>
              )}
            </Button>
          </form>
        </Form>
      )}
    </AuthPageFrame>
  );
}
