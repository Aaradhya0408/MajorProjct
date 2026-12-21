import { ApiError } from "@/lib/api-client/custom-fetch";

const UNSAFE_ERROR_PATTERN =
  /(\bat\s.+:\d+:\d+|stack trace|exception:|fetch failed|failed to fetch|network error|econn|timeout|<!doctype|<html)/i;

export function extractErrorMessage(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (error instanceof ApiError && error.data && typeof error.data === "object") {
    const data = error.data as Record<string, unknown>;
    const serverMsg =
      typeof data.error === "string"
        ? data.error
        : typeof data.message === "string"
          ? data.message
          : typeof data.detail === "string"
            ? data.detail
            : null;
    if (serverMsg && serverMsg.trim().length > 0 && serverMsg.length < 240 && !UNSAFE_ERROR_PATTERN.test(serverMsg)) {
      return serverMsg.trim();
    }
  }

  if (error && typeof error === "object" && "message" in error) {
    let message = String((error as { message: unknown }).message).trim();
    message = message.replace(/^HTTP\s+\d{3}(?:\s+[^:]+)?:\s*/i, "").trim();
    if (message.length > 0 && message.length < 240 && !UNSAFE_ERROR_PATTERN.test(message)) {
      return message;
    }
  }

  return fallback;
}

export function extractErrorStatus(error: unknown): number | undefined {
  if (error instanceof ApiError) return error.status;
  if (error && typeof error === "object" && "status" in error && typeof (error as { status: unknown }).status === "number") {
    return (error as { status: number }).status;
  }
  return undefined;
}
