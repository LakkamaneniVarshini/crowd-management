import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { expiredSessionResponse } from "../../lib/session-response";

const API_BASE = "https://hiring-dev.internal.kloudspot.com/api";

async function getToken() {
  return (await cookies()).get("cm_session")?.value;
}

async function readJson(response: Response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function GET() {
  const token = await getToken();
  if (!token) return expiredSessionResponse();

  try {
    const response = await fetch(`${API_BASE}/sites`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store",
    });
    const data = await readJson(response);
    if (response.status === 401 || response.status === 403) return expiredSessionResponse();
    if (!response.ok) {
      return NextResponse.json({ error: response.status === 401 ? "Your session has expired. Please sign in again." : "We couldn’t load your venues." }, { status: response.status });
    }
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: "We couldn’t reach the venue service." }, { status: 502 });
  }
}

export async function POST(request: NextRequest) {
  const token = await getToken();
  if (!token) return expiredSessionResponse();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid entry search request." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Invalid entry search request." }, { status: 400 });
  }

  const input = body as Record<string, unknown>;
  const { siteId, fromUtc, toUtc, pageSize, pageNumber } = input;
  if (
    typeof siteId !== "string" || !siteId ||
    typeof fromUtc !== "number" || !Number.isFinite(fromUtc) || fromUtc <= 0 ||
    typeof toUtc !== "number" || !Number.isFinite(toUtc) || toUtc <= fromUtc ||
    typeof pageSize !== "number" || !Number.isInteger(pageSize) || pageSize < 1 ||
    typeof pageNumber !== "number" || !Number.isInteger(pageNumber) || pageNumber < 1
  ) {
    return NextResponse.json({ error: "A valid venue, date range, and page are required." }, { status: 400 });
  }

  try {
    const response = await fetch(`${API_BASE}/analytics/entry-exit`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ siteId, fromUtc, toUtc, pageSize, pageNumber }),
      cache: "no-store",
    });
    const data = await readJson(response);
    if (response.status === 401) return expiredSessionResponse();
    if (!response.ok) {
      const message = typeof data === "object" && data !== null && "errorMessage" in data && typeof data.errorMessage === "string"
        ? data.errorMessage
        : response.status === 401
          ? "Your session has expired. Please sign in again."
          : "We couldn’t load the visitor entries.";
      return NextResponse.json({ error: message }, { status: response.status });
    }
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: "We couldn’t reach the visitor entries service." }, { status: 502 });
  }
}
