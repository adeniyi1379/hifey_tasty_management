import { NextResponse } from "next/server";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function messageOf(error: unknown): string | null {
  if (error instanceof Error) return error.message;
  // Supabase/PostgREST reject with plain objects that still carry `message`.
  if (error && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return null;
}

/** Maps DB/API failures to the error contract in v1.2 §11.7. */
export function apiFailure(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  const message = messageOf(error) ?? "Unexpected error";
  let status = 400;
  if (/insufficient stock/i.test(message)) status = 409;
  else if (/already decided|already authorized|invalid state/i.test(message)) status = 422;
  else if (/duplicate key|already exists/i.test(message)) status = 409;
  return NextResponse.json({ error: message }, { status });
}

export function ok<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status });
}

/**
 * Bounded limit/offset window for list endpoints. Caps runaway reads on the
 * server even if a caller asks for everything.
 */
export function pageWindow(
  params: URLSearchParams,
  options: { defaultLimit?: number; maxLimit?: number } = {},
): { limit: number; offset: number } {
  const { defaultLimit = 100, maxLimit = 500 } = options;
  const requestedLimit = Number(params.get("limit") ?? defaultLimit);
  const requestedOffset = Number(params.get("offset") ?? 0);
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(Math.max(Math.trunc(requestedLimit), 1), maxLimit)
    : defaultLimit;
  const offset = Number.isFinite(requestedOffset)
    ? Math.max(Math.trunc(requestedOffset), 0)
    : 0;
  return { limit, offset };
}
