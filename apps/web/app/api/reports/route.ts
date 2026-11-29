import type { NextRequest } from "next/server";
import { getDb } from "@needcode/db";
import { withAuthErrors } from "@/lib/auth/roles";
import { requireOnboardedUser } from "@/lib/auth/server";
import {
  createReport,
  REPORT_PROBLEMS,
  REPORT_REASONS,
  REPORT_TARGETS,
  type ReportProblem,
} from "@/lib/moderation/reports";
import { rateLimitRequest } from "@/lib/security/rate-limit";

const headers = { "cache-control": "no-store" };

function problem(code: ReportProblem | "invalid", message?: string): Response {
  const { status, message: fallback } =
    code === "invalid" ? { status: 400, message: "Choose a reason." } : REPORT_PROBLEMS[code];
  return Response.json({ error: code, message: message ?? fallback }, { status, headers });
}

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  list.includes(value as T);

/**
 * `POST /api/reports` with `{ targetType: "ARTICLE" | "COMMENT", targetId, reason, note? }` files a
 * report for the moderation queue. 201 `{ status: "created" }`, or 200 `{ status:
 * "already_reported" }` when you already have an open one. Needs a username; same-origin only
 * (proxy.ts); rate limited by the `report` policy. See docs/moderation.md.
 */
export const POST = withAuthErrors(async (request: NextRequest) => {
  const user = await requireOnboardedUser();
  const limited = await rateLimitRequest(request, "report", { userId: user.id });
  if (limited) return limited;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !isOneOf(REPORT_TARGETS, body?.targetType) ||
    typeof body.targetId !== "string" ||
    !body.targetId ||
    !isOneOf(REPORT_REASONS, body.reason) ||
    (body.note != null && typeof body.note !== "string")
  ) {
    return problem("invalid");
  }

  const result = await createReport(getDb(), user.id, {
    targetType: body.targetType,
    targetId: body.targetId,
    reason: body.reason,
    note: body.note as string | null | undefined,
  });
  if ("problem" in result) return problem(result.problem);
  return Response.json(result, { status: result.status === "created" ? 201 : 200, headers });
});
