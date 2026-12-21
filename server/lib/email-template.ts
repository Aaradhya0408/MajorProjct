import { getEmailBaseUrl } from "./config.ts";

export interface TransactionalEmailContent {
  title: string;
  paragraphs: string[];
  buttonLabel: string;
  buttonUrl: string;
  expiryNotice?: string;
  ignoreNotice?: string;
  unsubscribeUrl?: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function appUrl(path: string, baseUrl?: string | null): string {
  const resolvedBase = baseUrl ?? getEmailBaseUrl();
  if (!resolvedBase) return path;
  return new URL(path, resolvedBase).toString();
}

export function renderTransactionalEmail(
  content: TransactionalEmailContent,
): string {
  const paragraphs = content.paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px;color:#3d4d46;font-size:15px;line-height:1.65;white-space:pre-wrap">${escapeHtml(paragraph)}</p>`,
    )
    .join("");

  const expiry = content.expiryNotice
    ? `<p style="margin:22px 0 0;padding:12px 14px;border-radius:10px;background:#f4f2eb;color:#31423a;font-size:13px;line-height:1.5">${escapeHtml(content.expiryNotice)}</p>`
    : "";

  const ignore = content.ignoreNotice
    ? `<p style="margin:18px 0 0;color:#627069;font-size:13px;line-height:1.6">${escapeHtml(content.ignoreNotice)}</p>`
    : "";

  const unsubscribe = content.unsubscribeUrl
    ? `<p style="margin:18px 0 0;color:#627069;font-size:12px;line-height:1.6">No longer want these alerts? <a href="${escapeHtml(content.unsubscribeUrl)}" style="color:#2d6a54;text-decoration:underline">Turn off alerts</a>.</p>`
    : "";

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${escapeHtml(content.title)} — Tech Sponsor Network</title>
  </head>
  <body style="margin:0;background:#f4f2eb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1b2c25">
    <div style="max-width:580px;margin:0 auto;padding:32px 16px">
      <div style="padding:20px 26px;border-radius:16px 16px 0 0;background:#1f3830;color:#f6f3ea;font-size:17px;font-weight:700;letter-spacing:-0.3px">Tech Sponsor Network</div>
      <div style="padding:32px 26px;background:#ffffff;border:1px solid #e4e1d8;border-top:0;border-radius:0 0 16px 16px">
        <h1 style="margin:0 0 18px;color:#1b2c25;font-size:24px;line-height:1.25;letter-spacing:-0.4px">${escapeHtml(content.title)}</h1>
        ${paragraphs}
        <p style="margin:24px 0 0">
          <a href="${escapeHtml(content.buttonUrl)}" style="display:inline-block;padding:13px 24px;border-radius:10px;background:#2d6a54;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none">${escapeHtml(content.buttonLabel)}</a>
        </p>
        ${expiry}
        ${ignore}
        ${unsubscribe}
      </div>
      <p style="margin:18px 0 0;text-align:center;color:#627069;font-size:12px;line-height:1.6">Sent by Tech Sponsor Network</p>
    </div>
  </body>
</html>`;
}

export function renderUnsubscribeResult(success: boolean): string {
  const heading = success
    ? "Campaign alerts turned off"
    : "This link is invalid or expired";
  const message = success
    ? "You will no longer receive new campaign alerts. You can turn them back on in your profile settings."
    : "We could not update your campaign alert preference. Sign in and change it from your profile settings.";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${heading}</title></head><body style="margin:0;background:#f4f2eb;font-family:Arial,Helvetica,sans-serif;color:#213a32"><main style="max-width:560px;margin:48px auto;padding:32px 24px;background:#fff;border:1px solid #e4e2d9;border-radius:18px"><p style="margin:0 0 18px;font-weight:700">Tech Sponsor Network</p><h1 style="margin:0 0 14px;font-size:26px">${heading}</h1><p style="color:#52615a;line-height:1.7">${message}</p></main></body></html>`;
}
