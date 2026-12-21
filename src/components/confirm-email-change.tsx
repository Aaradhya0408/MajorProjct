import { ArrowRight } from "lucide-react";
import { Link, useSearch } from "wouter";
import { AuthNoticeBanner, AuthPageFrame } from "@/components/auth-layout";

export function ConfirmEmailChangePage() {
  const search = useSearch();
  const searchQuery =
    search || (typeof window !== "undefined" ? window.location.search : "");
  const token = new URLSearchParams(searchQuery).get("token") ?? "";

  return (
    <AuthPageFrame
      kicker="Account security"
      title="Confirm your new email."
      description="Use the confirmation link sent to your new address to finish updating your Tech Sponsor Network account."
      cardEyebrow="Email change"
      cardTitle="Confirm email change"
      cardSubtitle={
        token
          ? "Manage your account email from your dashboard."
          : "This confirmation link is missing or invalid."
      }
      headerLinkHref="/login"
      headerLinkLabel="Back to sign in"
      headerLinkTestId="link-confirm-email-login"
    >
      <div className="space-y-4">
        {token ? (
          <AuthNoticeBanner kind="info" testId="status-email-change-info">
            Email change confirmation is not enabled on this server yet. Please
            sign in to review your account details.
          </AuthNoticeBanner>
        ) : (
          <AuthNoticeBanner kind="error" testId="status-email-change-error">
            This email change confirmation link is missing or invalid. Please
            request a new link from your account settings.
          </AuthNoticeBanner>
        )}

        <Link
          href="/login"
          data-testid="button-confirm-email-sign-in"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:brightness-95"
        >
          Go to sign in <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </AuthPageFrame>
  );
}
