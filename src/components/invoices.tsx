import { useEffect, useMemo, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  CheckCircle2,
  ExternalLink,
  FileText,
  Image,
  LoaderCircle,
  ReceiptText,
  ShieldCheck,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { Link, useLocation } from "wouter";
import { z } from "zod";
import {
  getGetCreatorInvoiceTermsQueryKey,
  getGetCurrentUserQueryKey,
  getListAdminInvoicesQueryKey,
  getListCreatorApplicationsQueryKey,
  getListCreatorInvoicesQueryKey,
  useCreateCreatorInvoice,
  useGetCreatorInvoiceTerms,
  useGetCurrentUser,
  useListCreatorApplications,
  useListCreatorInvoices,
  useMarkAdminInvoicePaid,
  useRequestInvoiceUploadUrl,
} from "@/lib/api-client";
import type {
  AdminInvoice,
  AdminInvoiceList,
  CreatorCampaignApplication,
  CreatorInvoice,
  InvoiceInput,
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
import { ResponsiveNav } from "@/components/responsive-nav";
import { ListPagination } from "@/components/list-pagination";
import { ThemeFooter } from "@/components/theme-footer";
import { extractErrorMessage } from "@/lib/errors";

const invoiceSchema = z.object({
  invoiceNumber: z
    .string()
    .trim()
    .min(1, "Enter an invoice number.")
    .max(80),
  invoiceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the invoice date."),
  amount: z.number().positive("Enter an amount greater than zero."),
  description: z
    .string()
    .trim()
    .min(1, "Add a short description.")
    .max(300, "Keep the description under 300 characters."),
  workUrl: z.string().trim().url("Enter a valid work URL.").max(2048),
  confirmed: z
    .boolean()
    .refine(
      (value) => value,
      "Please confirm that these details are accurate.",
    ),
});

type InvoiceValues = z.infer<typeof invoiceSchema>;

const paidSchema = z.object({
  paidDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the paid date."),
  note: z
    .string()
    .max(300, "Keep the note under 300 characters.")
    .optional(),
});

function shortDate(value: string) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(date);
}

function invoiceStatus(status: string) {
  return status === "PAID" ? "Paid" : "Pending";
}

function invoiceFileUrl(
  role: "creator" | "admin",
  invoiceId: string,
  kind: "invoice" | "work-photo",
) {
  return `/api/${role}/invoices/${encodeURIComponent(invoiceId)}/files/${kind}`;
}

function PrivateInvoiceFileButton({
  url,
  fileName,
  label,
  icon,
  testId,
}: {
  url: string;
  fileName: string;
  label: string;
  icon: "pdf" | "image";
  testId: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState("");

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function handleOpen() {
    setError("");
    setLoading(true);
    try {
      const blob = await customFetch<Blob>(url, { responseType: "blob" });
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const nextUrl = URL.createObjectURL(blob);
      setMimeType(blob.type || (icon === "pdf" ? "application/pdf" : "image/png"));
      setPreviewUrl(nextUrl);
    } catch (problem) {
      setError(extractErrorMessage(problem));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={loading}
        onClick={() => void handleOpen()}
        data-testid={testId}
        className="inline-flex items-center gap-2 rounded-full border border-border px-3.5 py-2 text-xs font-semibold transition hover:bg-muted disabled:opacity-50"
      >
        {loading ? (
          <LoaderCircle size={14} className="animate-spin text-primary" />
        ) : icon === "pdf" ? (
          <FileText size={14} className="text-primary" />
        ) : (
          <Image size={14} className="text-primary" />
        )}
        {loading ? "Opening…" : label}
      </button>
      {error && (
        <span className="text-xs text-[#8f463d] dark:text-[#f0b4ac]" role="alert">
          {error}
        </span>
      )}
      {previewUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={label}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{label}</p>
                <p className="truncate font-mono text-xs text-muted-foreground">
                  {fileName}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={previewUrl}
                  download={fileName}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground"
                >
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(previewUrl);
                    setPreviewUrl(null);
                  }}
                  className="rounded-full border border-border px-3.5 py-1.5 text-xs font-semibold hover:bg-muted"
                >
                  Close
                </button>
              </div>
            </div>
            <div className="min-h-[60dvh] flex-1 overflow-auto bg-muted/40 p-3">
              {mimeType.includes("pdf") ? (
                <iframe
                  src={previewUrl}
                  title={fileName}
                  className="h-[68dvh] w-full rounded-xl border border-border bg-white"
                />
              ) : (
                <img
                  src={previewUrl}
                  alt={label}
                  className="mx-auto max-h-[68dvh] rounded-xl object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function InvoiceStatus({ status, testId }: { status: string; testId: string }) {
  const paid = status === "PAID";
  return (
    <span
      data-testid={testId}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.1em] ${
        paid
          ? "bg-[#e7efe6] text-[#315848] dark:bg-[#1d3228] dark:text-[#b4dec4]"
          : "bg-[#f4eddf] text-[#785f44] dark:bg-[#372d1f] dark:text-[#e7cfab]"
      }`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {invoiceStatus(status)}
    </span>
  );
}

function FilePicker({
  label,
  accept,
  required,
  file,
  onChange,
  testId,
}: {
  label: string;
  accept: string;
  required?: boolean;
  file: File | null;
  onChange: (file: File | null) => void;
  testId: string;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold">
        {label}
        {required ? " · required" : " · optional"}
      </span>
      <span className="flex min-h-[50px] items-center gap-3 rounded-xl border border-dashed border-border bg-background px-3 py-2.5 transition hover:border-primary/50">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#e9e9df] text-primary dark:bg-muted">
          {accept.includes("pdf") ? (
            <FileText size={16} />
          ) : (
            <Image size={16} />
          )}
        </span>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          {file?.name ??
            (accept.includes("pdf")
              ? "Choose a PDF invoice"
              : "Choose a work photo")}
        </span>
        <span className="shrink-0 rounded-full border border-border px-3 py-1.5 text-[10px] font-semibold text-foreground">
          Browse
        </span>
      </span>
      <input
        data-testid={testId}
        type="file"
        accept={accept}
        onChange={(event) => onChange(event.target.files?.[0] ?? null)}
        className="sr-only"
      />
      <span className="mt-1 block text-[10px] text-muted-foreground">
        Maximum file size 5 MB
        {required ? " · PDF only" : " · JPG, PNG or WebP"}
      </span>
    </label>
  );
}

function CreatorInvoiceForm({
  application,
  currency,
  rewardAmount,
  email,
  accountName,
  onCancel,
  onDone,
}: {
  application: CreatorCampaignApplication;
  currency: string;
  rewardAmount: number;
  email: string;
  accountName: string;
  onCancel: () => void;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const requestUrl = useRequestInvoiceUploadUrl();
  const createInvoice = useCreateCreatorInvoice();
  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [workPhoto, setWorkPhoto] = useState<File | null>(null);
  const [submitError, setSubmitError] = useState("");
  const form = useForm<InvoiceValues>({
    resolver: zodResolver(invoiceSchema),
    defaultValues: {
      invoiceNumber: "",
      invoiceDate: new Date().toISOString().slice(0, 10),
      amount: rewardAmount,
      description: "",
      workUrl: application.submission?.projectUrl ?? "",
      confirmed: false,
    },
  });
  const amount = form.watch("amount");

  async function upload(file: File, kind: "INVOICE" | "WORK_PHOTO") {
    const contentType =
      file.type ||
      (kind === "INVOICE" ? "application/pdf" : "application/octet-stream");
    const requested = await requestUrl.mutateAsync({
      applicationId: application.id,
      data: { kind, name: file.name, size: file.size, contentType },
    });
    const response = await fetch(requested.uploadURL, {
      method: "PUT",
      headers: { "Content-Type": contentType },
      body: file,
    });
    if (!response.ok) {
      throw new Error(
        `The ${kind === "INVOICE" ? "invoice PDF" : "work photo"} upload failed (${response.status}). Please try again.`,
      );
    }
    return requested.objectPath;
  }

  async function submit(values: InvoiceValues) {
    setSubmitError("");
    if (!invoiceFile) {
      setSubmitError("Add the required PDF invoice to continue.");
      return;
    }
    if (values.amount > rewardAmount) {
      setSubmitError(
        `The amount cannot be more than the campaign reward of ${new Intl.NumberFormat("en", { style: "currency", currency }).format(rewardAmount)}.`,
      );
      return;
    }
    if (
      invoiceFile.type !== "application/pdf" ||
      invoiceFile.size > 5 * 1024 * 1024
    ) {
      setSubmitError("The invoice must be a PDF no larger than 5 MB.");
      return;
    }
    if (
      workPhoto &&
      (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(
        workPhoto.type,
      ) ||
        workPhoto.size > 5 * 1024 * 1024)
    ) {
      setSubmitError(
        "The work photo must be JPG, PNG, GIF or WebP and no larger than 5 MB.",
      );
      return;
    }
    try {
      const invoiceObjectPath = await upload(invoiceFile, "INVOICE");
      const workPhotoObjectPath = workPhoto
        ? await upload(workPhoto, "WORK_PHOTO")
        : null;
      const payload: InvoiceInput = {
        invoiceNumber: values.invoiceNumber.trim(),
        invoiceDate: values.invoiceDate,
        amount: Number(values.amount),
        currency,
        description: values.description.trim(),
        workUrl: values.workUrl.trim(),
        invoiceObjectPath,
        workPhotoObjectPath,
        confirmed: true,
      };
      await createInvoice.mutateAsync({
        applicationId: application.id,
        data: payload,
      });
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: getListCreatorInvoicesQueryKey(),
        }),
        queryClient.invalidateQueries({
          queryKey: getListCreatorApplicationsQueryKey(),
        }),
        queryClient.invalidateQueries({
          queryKey: getListAdminInvoicesQueryKey(),
        }),
        queryClient.invalidateQueries({ queryKey: ["/api/overview/creator"] }),
        queryClient.invalidateQueries({ queryKey: ["/api/overview/admin"] }),
        queryClient.invalidateQueries({
          predicate: (query) => {
            const key = String(query.queryKey[0] ?? "");
            return (
              key.includes("/api/admin/applications") ||
              key.includes("/api/admin/invoices")
            );
          },
        }),
      ]);
      onDone();
    } catch (error) {
      setSubmitError(extractErrorMessage(error));
    }
  }

  const busy =
    requestUrl.isPending ||
    createInvoice.isPending ||
    form.formState.isSubmitting;

  return (
    <div
      data-testid={`panel-invoice-form-${application.id}`}
      className="mt-4 rounded-2xl border border-border bg-background/70 p-4 sm:p-5"
    >
      <div className="mb-4 grid gap-3 rounded-xl border border-border bg-card p-3.5 sm:grid-cols-3">
        <div>
          <p className="eyebrow text-muted-foreground">Creator</p>
          <p className="mt-1 text-xs font-semibold">{accountName}</p>
        </div>
        <div>
          <p className="eyebrow text-muted-foreground">Account email</p>
          <p className="mt-1 break-all text-xs font-semibold">{email}</p>
        </div>
        <div>
          <p className="eyebrow text-muted-foreground">Campaign reward</p>
          <p className="mt-1 font-mono text-xs font-semibold tabular-nums text-primary">
            {new Intl.NumberFormat("en", {
              style: "currency",
              currency,
            }).format(rewardAmount)}
          </p>
        </div>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(submit)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="invoiceNumber"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs">Invoice number</FormLabel>
                  <FormControl>
                    <input
                      {...field}
                      maxLength={80}
                      data-testid={`input-invoice-number-${application.id}`}
                      className="field !py-2.5"
                      placeholder="INV-2026-004"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="invoiceDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs">Invoice date</FormLabel>
                  <FormControl>
                    <input
                      {...field}
                      type="date"
                      data-testid={`input-invoice-date-${application.id}`}
                      className="field !py-2.5 tabular-nums"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
            <FormField
              control={form.control}
              name="amount"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs">Amount ({currency})</FormLabel>
                  <FormControl>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max={rewardAmount}
                      value={field.value || ""}
                      onChange={(event) =>
                        field.onChange(
                          event.target.value ? Number(event.target.value) : 0,
                        )
                      }
                      data-testid={`input-invoice-amount-${application.id}`}
                      className="field !py-2.5 tabular-nums"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div>
              <span className="mb-1.5 block text-xs font-semibold">
                Currency
              </span>
              <input
                readOnly
                value={currency}
                data-testid={`input-invoice-currency-${application.id}`}
                className="field !py-2.5 bg-muted font-mono font-semibold text-muted-foreground"
              />
            </div>
          </div>

          <FormField
            control={form.control}
            name="workUrl"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs">Published work URL</FormLabel>
                <FormControl>
                  <input
                    {...field}
                    type="url"
                    maxLength={2048}
                    data-testid={`input-invoice-work-url-${application.id}`}
                    className="field !py-2.5"
                    placeholder="https://…"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="description"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs">Description</FormLabel>
                <FormControl>
                  <textarea
                    {...field}
                    rows={3}
                    maxLength={300}
                    data-testid={`input-invoice-description-${application.id}`}
                    className="field resize-y !py-2.5"
                    placeholder="Deliverables covered by this invoice"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <FilePicker
              label="Invoice PDF"
              accept="application/pdf"
              required
              file={invoiceFile}
              onChange={setInvoiceFile}
              testId={`input-invoice-file-${application.id}`}
            />
            <FilePicker
              label="Work photo"
              accept="image/jpeg,image/png,image/webp,image/gif"
              file={workPhoto}
              onChange={setWorkPhoto}
              testId={`input-invoice-photo-${application.id}`}
            />
          </div>

          <FormField
            control={form.control}
            name="confirmed"
            render={({ field }) => (
              <FormItem>
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-card p-3">
                  <FormControl>
                    <input
                      type="checkbox"
                      checked={field.value}
                      onChange={(event) => field.onChange(event.target.checked)}
                      data-testid={`checkbox-invoice-confirm-${application.id}`}
                      className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
                    />
                  </FormControl>
                  <span className="text-xs leading-5 text-foreground/80">
                    I confirm these invoice details are accurate and relate to
                    the work completed for this campaign.
                  </span>
                </label>
                <FormMessage />
              </FormItem>
            )}
          />

          {submitError && (
            <p
              role="alert"
              data-testid={`status-invoice-submit-error-${application.id}`}
              className="rounded-xl border border-[#e3c2bb] bg-[#f7e9e6] px-3.5 py-3 text-xs leading-5 text-[#8f463d] dark:border-[#6a342e] dark:bg-[#381d1a] dark:text-[#f0b4ac]"
            >
              {submitError}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onCancel}
              data-testid={`button-cancel-invoice-${application.id}`}
              className="rounded-full border border-border px-4 py-2.5 text-xs font-semibold text-muted-foreground transition hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !currency}
              data-testid={`button-submit-invoice-${application.id}`}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground transition hover:brightness-95 disabled:cursor-wait disabled:opacity-60"
            >
              {busy ? (
                <>
                  <LoaderCircle size={14} className="animate-spin" />
                  Uploading and submitting…
                </>
              ) : (
                "Submit invoice"
              )}
              {!busy && <CheckCircle2 size={14} />}
            </button>
          </div>
        </form>
      </Form>
      {amount && <span className="sr-only">Entered amount {amount}</span>}
    </div>
  );
}

function CreatorInvoiceCard({ invoice }: { invoice: CreatorInvoice }) {
  return (
    <article
      data-testid={`card-creator-invoice-${invoice.id}`}
      className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5"
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <p className="eyebrow font-mono text-primary">
            Invoice {invoice.invoiceNumber}
          </p>
          <h3
            data-testid={`text-creator-invoice-campaign-${invoice.id}`}
            className="serif mt-1.5 text-lg font-semibold tracking-[-.04em]"
          >
            {invoice.campaignTitle}
          </h3>
        </div>
        <InvoiceStatus
          status={invoice.status}
          testId={`status-creator-invoice-${invoice.id}`}
        />
      </div>
      <div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-3">
        <div>
          <p className="eyebrow text-muted-foreground">Amount</p>
          <p
            data-testid={`text-creator-invoice-amount-${invoice.id}`}
            className="mt-1 font-mono text-sm font-semibold tabular-nums"
          >
            {new Intl.NumberFormat("en", {
              style: "currency",
              currency: invoice.currency,
            }).format(invoice.amount)}
          </p>
        </div>
        <div>
          <p className="eyebrow text-muted-foreground">Invoice date</p>
          <p
            data-testid={`text-creator-invoice-date-${invoice.id}`}
            className="mt-1 font-mono text-sm font-semibold tabular-nums"
          >
            {shortDate(invoice.invoiceDate)}
          </p>
        </div>
        <div>
          <p className="eyebrow text-muted-foreground">Description</p>
          <p
            data-testid={`text-creator-invoice-description-${invoice.id}`}
            className="mt-1 text-sm leading-5 text-muted-foreground"
          >
            {invoice.description}
          </p>
        </div>
      </div>
      {invoice.status === "PAID" && invoice.paidDate && (
        <div className="mt-4 rounded-xl border border-[#bed1c1] bg-[#e7efe6] px-3.5 py-2.5 text-xs text-[#315848] dark:border-[#375c48] dark:bg-[#1d3228] dark:text-[#b4dec4]">
          Paid on <span className="font-mono font-semibold">{shortDate(invoice.paidDate)}</span>
          {invoice.paidNote ? ` · ${invoice.paidNote}` : ""}
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <PrivateInvoiceFileButton
          url={invoiceFileUrl("creator", invoice.id, "invoice")}
          fileName={`${invoice.invoiceNumber || "invoice"}.pdf`}
          label="Invoice PDF"
          icon="pdf"
          testId={`link-creator-invoice-file-${invoice.id}`}
        />
        <a
          href={invoice.workUrl}
          target="_blank"
          rel="noreferrer"
          data-testid={`link-creator-invoice-work-${invoice.id}`}
          className="inline-flex items-center gap-2 rounded-full border border-border px-3.5 py-2 text-xs font-semibold transition hover:bg-muted"
        >
          Published work <ExternalLink size={12} />
        </a>
        {invoice.hasWorkPhoto && (
          <PrivateInvoiceFileButton
            url={invoiceFileUrl("creator", invoice.id, "work-photo")}
            fileName={`${invoice.invoiceNumber || "invoice"}-work-photo`}
            label="Work photo"
            icon="image"
            testId={`link-creator-invoice-photo-${invoice.id}`}
          />
        )}
      </div>
    </article>
  );
}

export function CreatorInvoiceSection({
  applications,
  email,
  accountName,
}: {
  applications: CreatorCampaignApplication[];
  email: string;
  accountName: string;
}) {
  const eligible = applications.filter(
    (application) =>
      application.status === "SUBMISSION_ACCEPTED" ||
      application.status === "WINNER" ||
      application.status === "PAID",
  );
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const invoiceParams = { page, search };
  const invoiceQuery = useListCreatorInvoices(invoiceParams, {
    query: {
      queryKey: getListCreatorInvoicesQueryKey(invoiceParams),
      enabled: eligible.length > 0,
      retry: false,
    },
  });
  const invoices = invoiceQuery.data?.invoices ?? [];
  const invoiceByApplication = useMemo(
    () => new Map(invoices.map((invoice) => [invoice.applicationId, invoice])),
    [invoices],
  );
  if (!eligible.length) return null;

  return (
    <section
      className="mt-12 border-t border-border/80 pt-9"
      data-testid="section-creator-invoices"
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="eyebrow flex items-center gap-2 text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" /> Campaign
            paperwork
          </div>
          <h2 className="serif mt-2 text-3xl font-semibold tracking-[-.05em]">
            Invoices.
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
            Submit paperwork for accepted work and keep track of its payment
            status.
          </p>
        </div>
        <span
          data-testid="text-creator-invoice-count"
          className="inline-flex w-fit items-center gap-2 rounded-full border border-border bg-card px-3.5 py-2 font-mono text-xs font-semibold tabular-nums text-muted-foreground"
        >
          <ReceiptText size={14} className="text-primary" />
          {invoiceQuery.isLoading
            ? "Loading invoices"
            : `${invoiceQuery.data?.pagination.total ?? invoices.length} ${(invoiceQuery.data?.pagination.total ?? invoices.length) === 1 ? "invoice" : "invoices"}`}
        </span>
      </div>
      <label className="mt-5 block">
        <span className="sr-only">Search invoices</span>
        <input
          className="field w-full sm:max-w-sm"
          maxLength={100}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder="Search invoices"
        />
      </label>
      {invoiceQuery.isLoading ? (
        <div
          data-testid="loading-creator-invoices"
          className="mt-5 space-y-3"
        >
          <div className="h-28 animate-pulse rounded-2xl border border-border bg-card/70" />
          <div className="h-28 animate-pulse rounded-2xl border border-border bg-card/70" />
        </div>
      ) : invoiceQuery.isError ? (
        <div
          role="alert"
          data-testid="status-creator-invoices-error"
          className="mt-5 rounded-2xl border border-[#e3c2bb] bg-card p-5 dark:border-[#6a342e]"
        >
          <p className="text-sm font-semibold text-[#8f463d] dark:text-[#f0b4ac]">
            Your invoices couldn’t be loaded.
          </p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {extractErrorMessage(invoiceQuery.error)}
          </p>
          <button
            type="button"
            onClick={() => invoiceQuery.refetch()}
            data-testid="button-retry-creator-invoices"
            className="mt-3 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
          >
            Try again
          </button>
        </div>
      ) : invoices.length ? (
        <div className="mt-5 space-y-3" data-testid="list-creator-invoices">
          {invoices.map((invoice) => (
            <CreatorInvoiceCard key={invoice.id} invoice={invoice} />
          ))}
        </div>
      ) : (
        <div
          data-testid="empty-creator-invoices"
          className="mt-5 rounded-2xl border border-dashed border-border bg-card/60 px-5 py-7"
        >
          <p className="text-sm font-semibold">
            {search
              ? "No invoices match this search."
              : "No invoices submitted yet."}
          </p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {search
              ? "Try a different invoice number or campaign name."
              : "Once you send an invoice, its status and records will appear here."}
          </p>
          {search ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="mt-3 inline-flex min-h-11 items-center rounded-full border border-border px-4 py-2 text-xs font-semibold text-primary hover:bg-muted"
            >
              Clear search
            </button>
          ) : (
            <Link
              href={
                eligible.length
                  ? "#list-invoice-eligible-applications"
                  : "/campaigns"
              }
              className="mt-3 inline-flex min-h-11 items-center rounded-full border border-border px-4 py-2 text-xs font-semibold text-primary hover:bg-muted"
            >
              {eligible.length ? "Review accepted work" : "Browse campaigns"}
            </Link>
          )}
        </div>
      )}
      <ListPagination
        pagination={invoiceQuery.data?.pagination}
        onPageChange={setPage}
        className="mt-4"
      />
      {!!eligible.length && (
        <div
          id="list-invoice-eligible-applications"
          className="mt-7 space-y-3"
          data-testid="list-invoice-eligible-applications"
        >
          <h3 className="eyebrow text-muted-foreground">Ready for invoicing</h3>
          {eligible.map((application) => (
            <CreatorInvoiceEligibleCard
              key={application.id}
              application={application}
              invoice={invoiceByApplication.get(application.id)}
              email={email}
              accountName={accountName}
              canSubmit={
                application.status !== "PAID" &&
                !invoiceQuery.isLoading &&
                !invoiceQuery.isError
              }
            />
          ))}
        </div>
      )}
    </section>
  );
}

function CreatorInvoiceEligibleCard({
  application,
  invoice,
  email,
  accountName,
  canSubmit,
}: {
  application: CreatorCampaignApplication;
  invoice?: CreatorInvoice;
  email: string;
  accountName: string;
  canSubmit: boolean;
}) {
  const termsQuery = useGetCreatorInvoiceTerms(application.id, {
    query: {
      queryKey: getGetCreatorInvoiceTermsQueryKey(application.id),
      retry: false,
    },
  });
  const [open, setOpen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const terms = termsQuery.data;

  return (
    <article
      data-testid={`card-invoice-eligible-${application.id}`}
      className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5"
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <p className="eyebrow text-primary">
            {application.status === "WINNER" ? "Winner" : "Accepted"} campaign
          </p>
          <h4
            data-testid={`text-invoice-eligible-campaign-${application.id}`}
            className="serif mt-1.5 text-lg font-semibold tracking-[-.04em]"
          >
            {application.campaignTitle}
          </h4>
          <p className="mt-1 text-xs text-muted-foreground">
            {terms
              ? `Campaign currency · ${terms.currency}`
              : termsQuery.isLoading
                ? "Loading campaign terms"
                : "Campaign currency unavailable"}
          </p>
        </div>
        {invoice ? (
          <div className="flex flex-wrap items-center gap-2">
            <InvoiceStatus
              status={invoice.status}
              testId={`status-eligible-invoice-${application.id}`}
            />
            <span className="font-mono text-xs text-muted-foreground">
              Submitted · {invoice.invoiceNumber}
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            disabled={!canSubmit || termsQuery.isLoading || !terms}
            data-testid={`button-open-invoice-form-${application.id}`}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground transition hover:brightness-95 disabled:opacity-50"
          >
            {!canSubmit
              ? "Invoices unavailable"
              : open
                ? "Close invoice form"
                : "Upload invoice"}
            <ReceiptText size={14} />
          </button>
        )}
      </div>
      {termsQuery.isError && (
        <div
          role="alert"
          data-testid={`status-invoice-currency-error-${application.id}`}
          className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[#e3c2bb] bg-[#f7e9e6] p-3 text-xs text-[#8f463d] dark:border-[#6a342e] dark:bg-[#381d1a] dark:text-[#f0b4ac]"
        >
          <span>
            Campaign terms couldn’t be loaded, so this invoice can’t be
            submitted yet.
          </span>
          <button
            type="button"
            onClick={() => termsQuery.refetch()}
            data-testid={`button-retry-invoice-currency-${application.id}`}
            className="shrink-0 font-semibold underline"
          >
            Try again
          </button>
        </div>
      )}
      {open && terms && (
        <CreatorInvoiceForm
          application={application}
          currency={terms.currency}
          rewardAmount={terms.rewardAmount}
          email={email}
          accountName={accountName}
          onCancel={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            setSubmitted(true);
          }}
        />
      )}
      {submitted && (
        <div
          role="status"
          data-testid={`status-invoice-success-${application.id}`}
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#bed1c1] bg-[#e7efe6] p-3.5 text-xs leading-5 text-[#315848] dark:border-[#375c48] dark:bg-[#1d3228] dark:text-[#b4dec4]"
        >
          <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
          <span>
            Your invoice was submitted. Its status is now Pending while the
            campaign team reviews it.
          </span>
        </div>
      )}
    </article>
  );
}

export function CreatorInvoicesPage() {
  const [, setLocation] = useLocation();
  const current = useGetCurrentUser({
    query: { queryKey: getGetCurrentUserQueryKey(), retry: false },
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PENDING" | "PAID">(
    "ALL",
  );

  const invoiceParams = { page, search };
  const invoiceQuery = useListCreatorInvoices(invoiceParams, {
    query: {
      queryKey: getListCreatorInvoicesQueryKey(invoiceParams),
      enabled: !!current.data && current.data.role === "CREATOR",
      retry: false,
    },
  });
  const applicationsQuery = useListCreatorApplications(
    { page: 1, search: "" },
    {
      query: {
        queryKey: getListCreatorApplicationsQueryKey({ page: 1, search: "" }),
        enabled: !!current.data && current.data.role === "CREATOR",
        retry: false,
      },
    },
  );

  useEffect(() => {
    if (current.isError) setLocation("/login");
    else if (current.data && current.data.role !== "CREATOR")
      setLocation("/admin/invoices");
  }, [current.isError, current.data, setLocation]);

  if (current.isLoading || (!current.data && !current.isError)) {
    return (
      <main className="min-h-[100dvh] bg-background">
        <CreatorInvoiceHeader />
        <section className="mx-auto max-w-[1120px] px-5 py-10 sm:px-9">
          <InvoiceSkeleton />
        </section>
      </main>
    );
  }
  if (current.isError || current.data?.role !== "CREATOR") return null;

  const allInvoices = invoiceQuery.data?.invoices ?? [];
  const invoices =
    statusFilter === "ALL"
      ? allInvoices
      : allInvoices.filter((inv) => inv.status === statusFilter);
  const invoiceByApp = new Map(
    allInvoices.map((inv) => [inv.applicationId, inv]),
  );
  const eligibleApps = (applicationsQuery.data?.applications ?? []).filter(
    (app) =>
      (app.status === "SUBMISSION_ACCEPTED" || app.status === "WINNER") &&
      !invoiceByApp.has(app.id),
  );

  const pendingTotal = allInvoices
    .filter((i) => i.status === "PENDING")
    .reduce((sum, i) => sum + i.amount, 0);
  const paidTotal = allInvoices
    .filter((i) => i.status === "PAID")
    .reduce((sum, i) => sum + i.amount, 0);

  return (
    <main className="flex min-h-[100dvh] flex-col bg-background">
      <CreatorInvoiceHeader />
      <section className="mx-auto w-full max-w-[1120px] flex-1 px-5 py-8 sm:px-9 sm:py-12">
        <div className="page-enter">
          <div className="eyebrow flex items-center gap-2 text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" /> Creator
            payouts
          </div>
          <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h1 className="serif text-4xl font-semibold tracking-[-.06em] sm:text-5xl">
                Invoices & payouts.
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
                Upload PDF invoices for accepted submissions and monitor payout
                progress across every campaign.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <div className="rounded-2xl border border-border bg-card px-4 py-2.5">
                <span className="eyebrow block text-[10px] text-muted-foreground">
                  Pending
                </span>
                <span className="font-mono text-sm font-semibold tabular-nums">
                  {new Intl.NumberFormat("en", {
                    style: "currency",
                    currency: "USD",
                  }).format(pendingTotal)}
                </span>
              </div>
              <div className="rounded-2xl border border-border bg-card px-4 py-2.5">
                <span className="eyebrow block text-[10px] text-muted-foreground">
                  Paid
                </span>
                <span className="font-mono text-sm font-semibold tabular-nums text-primary">
                  {new Intl.NumberFormat("en", {
                    style: "currency",
                    currency: "USD",
                  }).format(paidTotal)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {eligibleApps.length > 0 && (
          <div
            className="mt-8 space-y-3"
            data-testid="list-invoice-eligible-applications"
          >
            <div className="eyebrow text-primary">
              Ready to invoice ({eligibleApps.length})
            </div>
            {eligibleApps.map((app) => (
              <CreatorInvoiceEligibleCard
                key={app.id}
                application={app}
                email={current.data.email}
                accountName={current.data.name}
                canSubmit={!invoiceQuery.isLoading && !invoiceQuery.isError}
              />
            ))}
          </div>
        )}

        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="block flex-1 sm:max-w-sm">
            <span className="sr-only">Search invoices</span>
            <input
              className="field w-full"
              maxLength={100}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search invoice number or campaign"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["ALL", "All"],
                ["PENDING", "Pending"],
                ["PAID", "Paid"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setStatusFilter(value)}
                data-testid={`filter-creator-invoice-${value.toLowerCase()}`}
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

        {invoiceQuery.isLoading ? (
          <InvoiceSkeleton />
        ) : invoiceQuery.isError ? (
          <div
            role="alert"
            data-testid="status-creator-invoices-error"
            className="mt-7 rounded-2xl border border-[#e3c2bb] bg-card p-6 dark:border-[#6a342e]"
          >
            <p className="text-sm font-semibold text-[#8f463d] dark:text-[#f0b4ac]">
              Your invoices couldn’t be loaded.
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {extractErrorMessage(invoiceQuery.error)}
            </p>
            <button
              type="button"
              onClick={() => invoiceQuery.refetch()}
              className="mt-4 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
            >
              Try again
            </button>
          </div>
        ) : invoices.length === 0 ? (
          <div
            data-testid="empty-creator-invoices"
            className="mt-7 rounded-[24px] border border-dashed border-border bg-card/70 px-6 py-14 text-center"
          >
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#e9e9df] text-primary dark:bg-muted">
              <ReceiptText size={20} />
            </div>
            <div className="eyebrow mt-5 text-primary">
              {search || statusFilter !== "ALL"
                ? "No matches"
                : "No invoices submitted yet"}
            </div>
            <h2 className="serif mt-2 text-2xl font-semibold tracking-[-.04em]">
              {search || statusFilter !== "ALL"
                ? "No invoices match your filter."
                : "Accepted work unlocks invoicing."}
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
              {search || statusFilter !== "ALL"
                ? "Clear your search or switch status filter to see all invoices."
                : "Once your campaign project submission is accepted, you can upload your PDF invoice right here."}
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
                Reset filters
              </button>
            ) : (
              <Link
                href="/my-campaigns"
                className="mt-5 inline-flex min-h-11 items-center rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
              >
                View my applications
              </Link>
            )}
          </div>
        ) : (
          <div
            data-testid="list-creator-invoices"
            className="mt-6 space-y-3"
          >
            {invoices.map((invoice) => (
              <CreatorInvoiceCard key={invoice.id} invoice={invoice} />
            ))}
          </div>
        )}
        <ListPagination
          pagination={invoiceQuery.data?.pagination}
          onPageChange={setPage}
          className="mt-4"
        />
      </section>
      <ThemeFooter section="Creator invoices" />
    </main>
  );
}

function CreatorInvoiceHeader() {
  return (
    <header className="flex min-h-[76px] flex-wrap items-center justify-between gap-3 border-b border-border/80 px-5 py-3 sm:px-9 lg:px-[7vw]">
      <Link
        href="/dashboard"
        data-testid="link-creator-invoice-brand"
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
          { href: "/campaigns", label: "Discover campaigns" },
          { href: "/my-campaigns", label: "My applications" },
          { href: "/dashboard", label: "Dashboard" },
        ]}
        current={{ label: "Invoices", testId: "link-invoices-creator-current" }}
      />
    </header>
  );
}

function MarkPaidForm({
  invoice,
  onCancel,
  onDone,
}: {
  invoice: AdminInvoice;
  onCancel: () => void;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const markPaid = useMarkAdminInvoicePaid();
  const [error, setError] = useState("");
  const form = useForm<z.infer<typeof paidSchema>>({
    resolver: zodResolver(paidSchema),
    defaultValues: {
      paidDate: new Date().toISOString().slice(0, 10),
      note: "",
    },
  });

  async function submit(values: z.infer<typeof paidSchema>) {
    setError("");
    try {
      await markPaid.mutateAsync({
        invoiceId: invoice.id,
        data: {
          paidDate: values.paidDate,
          note: values.note?.trim() || undefined,
        },
      });
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: getListAdminInvoicesQueryKey(),
        }),
        queryClient.invalidateQueries({
          predicate: (query) =>
            String(query.queryKey[0] ?? "").startsWith("/api/admin/invoices"),
        }),
        queryClient.invalidateQueries({
          queryKey: getListCreatorInvoicesQueryKey(),
        }),
        queryClient.invalidateQueries({
          queryKey: getListCreatorApplicationsQueryKey(),
        }),
        queryClient.invalidateQueries({ queryKey: ["/api/overview/admin"] }),
        queryClient.invalidateQueries({ queryKey: ["/api/overview/creator"] }),
        queryClient.invalidateQueries({
          predicate: (query) =>
            String(query.queryKey[0] ?? "").includes("/api/admin/applications"),
        }),
      ]);
      onDone();
    } catch (problem) {
      setError(extractErrorMessage(problem));
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(submit)}
        data-testid={`form-mark-invoice-paid-${invoice.id}`}
        className="mt-4 grid gap-3 rounded-xl border border-[#d9dfd4] bg-[#f5f6f0] p-4 dark:border-border dark:bg-muted/40 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end"
      >
        <FormField
          control={form.control}
          name="paidDate"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-xs">Paid date · required</FormLabel>
              <FormControl>
                <input
                  {...field}
                  data-testid={`input-invoice-paid-date-${invoice.id}`}
                  type="date"
                  className="field !py-2.5 tabular-nums"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="note"
          render={({ field }) => (
            <FormItem>
              <FormLabel className="text-xs">
                Reference note · optional
              </FormLabel>
              <FormControl>
                <input
                  {...field}
                  data-testid={`input-invoice-paid-note-${invoice.id}`}
                  maxLength={300}
                  className="field !py-2.5"
                  placeholder="Transfer reference or internal note"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            data-testid={`button-cancel-mark-paid-${invoice.id}`}
            className="rounded-full border border-border px-4 py-2.5 text-xs font-semibold"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={markPaid.isPending || form.formState.isSubmitting}
            data-testid={`button-confirm-mark-paid-${invoice.id}`}
            className="rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          >
            {markPaid.isPending ? "Saving…" : "Confirm paid"}
          </button>
        </div>
        {error && (
          <div
            role="alert"
            data-testid={`status-mark-paid-error-${invoice.id}`}
            className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#8f463d] dark:text-[#f0b4ac] sm:col-span-3"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={form.handleSubmit(submit)}
              className="font-semibold underline underline-offset-2"
            >
              Try again
            </button>
          </div>
        )}
      </form>
    </Form>
  );
}

function AdminInvoiceCard({
  invoice,
  allowActions = true,
}: {
  invoice: AdminInvoice;
  allowActions?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");

  return (
    <article
      data-testid={`card-admin-invoice-${invoice.id}`}
      className="rounded-[22px] border border-border/80 bg-card p-5"
    >
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <p className="eyebrow font-mono text-primary">
            Invoice {invoice.invoiceNumber}
          </p>
          <h2
            data-testid={`text-admin-invoice-campaign-${invoice.id}`}
            className="serif mt-1.5 text-xl font-semibold tracking-[-.04em]"
          >
            {invoice.campaignTitle}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {invoice.creatorName} · {invoice.creatorEmail}
          </p>
        </div>
        <InvoiceStatus
          status={invoice.status}
          testId={`status-admin-invoice-${invoice.id}`}
        />
      </div>
      <div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-4">
        <div>
          <p className="eyebrow text-muted-foreground">Amount</p>
          <p
            data-testid={`text-admin-invoice-amount-${invoice.id}`}
            className="mt-1 font-mono text-sm font-semibold tabular-nums"
          >
            {new Intl.NumberFormat("en", {
              style: "currency",
              currency: invoice.currency,
            }).format(invoice.amount)}
          </p>
        </div>
        <div>
          <p className="eyebrow text-muted-foreground">Invoice date</p>
          <p
            data-testid={`text-admin-invoice-date-${invoice.id}`}
            className="mt-1 font-mono text-sm font-semibold tabular-nums"
          >
            {shortDate(invoice.invoiceDate)}
          </p>
        </div>
        <div>
          <p className="eyebrow text-muted-foreground">Paid date</p>
          <p
            data-testid={`text-admin-invoice-paid-date-${invoice.id}`}
            className="mt-1 font-mono text-sm font-semibold tabular-nums"
          >
            {invoice.paidDate ? shortDate(invoice.paidDate) : "—"}
          </p>
        </div>
        <div>
          <p className="eyebrow text-muted-foreground">Description</p>
          <p
            data-testid={`text-admin-invoice-description-${invoice.id}`}
            className="mt-1 text-xs leading-5 text-muted-foreground"
          >
            {invoice.description}
          </p>
        </div>
      </div>
      {invoice.paidNote && (
        <p
          data-testid={`text-admin-invoice-paid-note-${invoice.id}`}
          className="mt-3 rounded-xl bg-muted/60 px-3.5 py-2.5 text-xs text-muted-foreground"
        >
          <strong>Payment note:</strong> {invoice.paidNote}
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <PrivateInvoiceFileButton
          url={invoiceFileUrl("admin", invoice.id, "invoice")}
          fileName={`${invoice.invoiceNumber || "invoice"}.pdf`}
          label="Invoice PDF"
          icon="pdf"
          testId={`link-admin-invoice-file-${invoice.id}`}
        />
        <a
          href={invoice.workUrl}
          target="_blank"
          rel="noreferrer"
          data-testid={`link-admin-invoice-work-${invoice.id}`}
          className="inline-flex items-center gap-2 rounded-full border border-border px-3.5 py-2 text-xs font-semibold transition hover:bg-muted"
        >
          Published work <ExternalLink size={12} />
        </a>
        {invoice.hasWorkPhoto && (
          <PrivateInvoiceFileButton
            url={invoiceFileUrl("admin", invoice.id, "work-photo")}
            fileName={`${invoice.invoiceNumber || "invoice"}-work-photo`}
            label="Work photo"
            icon="image"
            testId={`link-admin-invoice-photo-${invoice.id}`}
          />
        )}
        {allowActions && invoice.status === "PENDING" && (
          <button
            type="button"
            onClick={() => setEditing((open) => !open)}
            data-testid={`button-mark-invoice-paid-${invoice.id}`}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:brightness-95"
          >
            <BadgeCheck size={14} />
            {editing ? "Close payment form" : "Mark paid"}
          </button>
        )}
      </div>
      {notice && (
        <p
          role="status"
          data-testid={`status-mark-paid-success-${invoice.id}`}
          className="mt-3 rounded-xl border border-[#bed1c1] bg-[#e7efe6] px-3 py-2.5 text-sm text-[#315848] dark:border-[#375c48] dark:bg-[#1d3228] dark:text-[#b4dec4]"
        >
          {notice}
        </p>
      )}
      {editing && allowActions && invoice.status === "PENDING" && (
        <MarkPaidForm
          invoice={invoice}
          onCancel={() => setEditing(false)}
          onDone={() => {
            setEditing(false);
            setNotice("Invoice marked as Paid.");
          }}
        />
      )}
      {invoice.paidByName && invoice.paidDate && (
        <p
          data-testid={`text-admin-invoice-paid-by-${invoice.id}`}
          className="mt-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground"
        >
          <ShieldCheck size={13} className="text-primary" />
          Recorded by {invoice.paidByName}
        </p>
      )}
    </article>
  );
}

export function AdminInvoicesPage() {
  const [, setLocation] = useLocation();
  const current = useGetCurrentUser({
    query: { queryKey: getGetCurrentUserQueryKey(), retry: false },
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PENDING" | "PAID">(
    "ALL",
  );

  const invoicesQuery = useQuery({
    queryKey: ["/api/admin/invoices", { page, search, status: statusFilter }],
    queryFn: () => {
      const qs = new URLSearchParams();
      qs.set("page", String(page));
      if (search.trim()) qs.set("search", search.trim());
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      return customFetch<AdminInvoiceList>(`/api/admin/invoices?${qs.toString()}`);
    },
    enabled: !!current.data && current.data.role === "ADMIN",
    retry: false,
  });

  useEffect(() => {
    if (current.isError) setLocation("/login");
    else if (current.data && current.data.role !== "ADMIN")
      setLocation("/dashboard");
  }, [current.isError, current.data, setLocation]);

  if (current.isLoading || (!current.data && !current.isError)) {
    return (
      <main className="min-h-[100dvh] bg-background">
        <AdminInvoiceHeader />
        <section className="mx-auto max-w-[1120px] px-5 py-10 sm:px-9">
          <InvoiceSkeleton />
        </section>
      </main>
    );
  }
  if (current.isError || current.data?.role !== "ADMIN") return null;

  const invoices = invoicesQuery.data?.invoices ?? [];

  return (
    <main className="flex min-h-[100dvh] flex-col bg-background">
      <AdminInvoiceHeader />
      <section className="mx-auto w-full max-w-[1120px] flex-1 px-5 py-8 sm:px-9 sm:py-12">
        <div className="page-enter">
          <div className="eyebrow flex items-center gap-2 text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" />{" "}
            Administrator workspace
          </div>
          <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h1 className="serif text-4xl font-semibold tracking-[-.06em] sm:text-5xl">
                Invoice register.
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
                Review creator paperwork and record completed payments.
              </p>
            </div>
            <span
              data-testid="text-admin-invoice-count"
              className="inline-flex w-fit items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 font-mono text-xs font-semibold tabular-nums text-muted-foreground"
            >
              <ReceiptText size={14} className="text-primary" />
              {invoicesQuery.isLoading
                ? "Loading invoices"
                : `${invoicesQuery.data?.pagination.total ?? invoices.length} ${(invoicesQuery.data?.pagination.total ?? invoices.length) === 1 ? "invoice" : "invoices"}`}
            </span>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label className="block flex-1 sm:max-w-sm">
            <span className="sr-only">Search invoices</span>
            <input
              className="field w-full"
              maxLength={100}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search creator, campaign, invoice"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["ALL", "All"],
                ["PENDING", "Pending"],
                ["PAID", "Paid"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setStatusFilter(value);
                  setPage(1);
                }}
                data-testid={`filter-admin-invoice-${value.toLowerCase()}`}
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

        {invoicesQuery.isLoading ? (
          <InvoiceSkeleton />
        ) : invoicesQuery.isError ? (
          <div
            role="alert"
            data-testid="status-admin-invoices-error"
            className="mt-7 rounded-2xl border border-[#e3c2bb] bg-card p-6 dark:border-[#6a342e]"
          >
            <p className="text-sm font-semibold text-[#8f463d] dark:text-[#f0b4ac]">
              The invoice register couldn’t be loaded.
            </p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {extractErrorMessage(invoicesQuery.error)}
            </p>
            <button
              type="button"
              onClick={() => invoicesQuery.refetch()}
              data-testid="button-retry-admin-invoices"
              className="mt-4 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
            >
              Try again
            </button>
          </div>
        ) : !invoices.length ? (
          <div
            data-testid="empty-admin-invoices"
            className="mt-7 rounded-[24px] border border-dashed border-border bg-card/70 px-6 py-14 text-center"
          >
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#e9e9df] text-primary dark:bg-muted">
              <ReceiptText size={20} />
            </div>
            <div className="eyebrow mt-5 text-primary">
              {search || statusFilter !== "ALL"
                ? "No matches"
                : "No invoices received"}
            </div>
            <h2 className="serif mt-2 text-2xl font-semibold tracking-[-.04em]">
              {search || statusFilter !== "ALL"
                ? "No invoices match this filter."
                : "The payment register is clear."}
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-muted-foreground">
              {search || statusFilter !== "ALL"
                ? "Try another creator, campaign, or switch status filter."
                : "Submitted creator invoices will be listed here for review."}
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
                href="/admin/applications"
                className="mt-5 inline-flex min-h-11 items-center rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
              >
                View applications
              </Link>
            )}
          </div>
        ) : (
          <div data-testid="list-admin-invoices" className="mt-7 space-y-3">
            {invoices.map((invoice) => (
              <AdminInvoiceCard
                key={invoice.id}
                invoice={invoice}
                allowActions={invoice.status === "PENDING"}
              />
            ))}
          </div>
        )}
        <ListPagination
          pagination={invoicesQuery.data?.pagination}
          onPageChange={setPage}
          className="mt-4"
        />
      </section>
      <ThemeFooter section="Invoice register" />
    </main>
  );
}

function AdminInvoiceHeader() {
  return (
    <header className="flex min-h-[76px] flex-wrap items-center justify-between gap-3 border-b border-border/80 px-5 py-3 sm:px-9 lg:px-[7vw]">
      <Link
        href="/admin/dashboard"
        data-testid="link-admin-invoice-brand"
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
          {
            href: "/admin/campaigns",
            label: "Campaigns",
            testId: "link-invoices-admin-campaigns",
          },
          {
            href: "/admin/applications",
            label: "Applications",
            testId: "link-invoices-admin-applications",
          },
          { href: "/admin/submissions", label: "Submissions" },
          { href: "/admin/winners", label: "Winners" },
          { href: "/admin/email-log", label: "Email log" },
          { href: "/admin/dashboard", label: "Dashboard" },
        ]}
        current={{ label: "Invoices", testId: "link-invoices-admin-current" }}
      />
    </header>
  );
}

function InvoiceSkeleton() {
  return (
    <div data-testid="loading-invoices" className="mt-7 space-y-3">
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          className="h-32 animate-pulse rounded-2xl border border-border bg-card/70"
        />
      ))}
      <span className="sr-only">Loading invoices</span>
    </div>
  );
}
