import { describe, expect, it } from "vitest";
import { ApiError, apiFailure } from "@/lib/api";

async function body(response: Response) {
  return (await response.json()) as { error: string };
}

describe("apiFailure error contract", () => {
  it("keeps ApiError status and message", async () => {
    const response = apiFailure(new ApiError(403, "Forbidden"));
    expect(response.status).toBe(403);
    expect(await body(response)).toEqual({ error: "Forbidden" });
  });

  it("reads Supabase/PostgREST plain error objects", async () => {
    const response = apiFailure({ message: "Insufficient stock", code: "P0003" });
    expect(response.status).toBe(409);
    expect(await body(response)).toEqual({ error: "Insufficient stock" });
  });

  it("maps already-decided conflicts to 422", async () => {
    const response = apiFailure({ message: "Release already decided", code: "P0002" });
    expect(response.status).toBe(422);
  });

  it("falls back without leaking unknown objects", async () => {
    const response = apiFailure({ code: "XX000" });
    expect(response.status).toBe(400);
    expect(await body(response)).toEqual({ error: "Unexpected error" });
  });
});
