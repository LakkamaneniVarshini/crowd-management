import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { expiredSessionResponse } from "../../lib/session-response";

const API_BASE = "https://hiring-dev.internal.kloudspot.com/api";

type Site = { siteId: string; name?: string; city?: string; timezone?: string };

async function readResponse(response: Response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function fetchMetric(path: string, headers: Record<string, string>, body: string) {
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body,
      cache: "no-store",
    });
    const data = await readResponse(response);
    if (response.status === 401) return { error: "Your session has expired.", unauthorized: true } as const;
    if (!response.ok) return { error: `Request failed (${response.status})` } as const;
    return { data } as const;
  } catch {
    return { error: "Could not reach this data service." } as const;
  }
}

export async function GET(request: NextRequest) {
  const token = (await cookies()).get("cm_session")?.value;
  if (!token) return expiredSessionResponse();

  const fromUtc = Number(request.nextUrl.searchParams.get("fromUtc"));
  const toUtc = Number(request.nextUrl.searchParams.get("toUtc"));
  const comparisonFromUtc = Number(request.nextUrl.searchParams.get("comparisonFromUtc"));
  const comparisonToUtc = Number(request.nextUrl.searchParams.get("comparisonToUtc"));
  const requestedSite = request.nextUrl.searchParams.get("siteId");
  if (!Number.isFinite(fromUtc) || !Number.isFinite(toUtc) || fromUtc <= 0 || toUtc <= fromUtc) {
    return NextResponse.json({ error: "A valid reporting period is required." }, { status: 400 });
  }
  const hasComparison = request.nextUrl.searchParams.has("comparisonFromUtc") || request.nextUrl.searchParams.has("comparisonToUtc");
  if (hasComparison && (!Number.isFinite(comparisonFromUtc) || !Number.isFinite(comparisonToUtc) || comparisonFromUtc <= 0 || comparisonToUtc <= comparisonFromUtc)) {
    return NextResponse.json({ error: "A valid comparison period is required." }, { status: 400 });
  }

  const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" };
  try {
    const sitesResponse = await fetch(`${API_BASE}/sites`, { headers, cache: "no-store" });
    const sitesPayload = await readResponse(sitesResponse);
    if (sitesResponse.status === 401 || sitesResponse.status === 403) return expiredSessionResponse();
    if (!sitesResponse.ok) {
      return NextResponse.json({ error: sitesResponse.status === 401 ? "Your session has expired. Please sign in again." : "We couldn’t load your sites." }, { status: sitesResponse.status });
    }

    const sites: Site[] = Array.isArray(sitesPayload)
      ? sitesPayload
      : typeof sitesPayload === "object" && sitesPayload !== null && "sites" in sitesPayload && Array.isArray(sitesPayload.sites)
        ? sitesPayload.sites
        : [];
    const selectedSite = sites.find((site) => site.siteId === requestedSite) ?? sites[0];
    if (!selectedSite) return NextResponse.json({ sites: [], selectedSiteId: null, metrics: {}, errors: {} });

    const body = JSON.stringify({ siteId: selectedSite.siteId, fromUtc, toUtc });
    const comparisonBody = hasComparison ? JSON.stringify({ siteId: selectedSite.siteId, fromUtc: comparisonFromUtc, toUtc: comparisonToUtc }) : null;
    const endpoints = {
      footfall: "/analytics/footfall",
      dwell: "/analytics/dwell",
      occupancy: "/analytics/occupancy",
      demographics: "/analytics/demographics",
    } as const;
    const comparisonEndpoints = { footfall: "/analytics/footfall", dwell: "/analytics/dwell", occupancy: "/analytics/occupancy" } as const;
    const [results, comparisonResults] = await Promise.all([
      Promise.all(Object.entries(endpoints).map(async ([key, path]) => [key, await fetchMetric(path, headers, body)] as const)),
      comparisonBody
        ? Promise.all(Object.entries(comparisonEndpoints).map(async ([key, path]) => [key, await fetchMetric(path, headers, comparisonBody)] as const))
        : Promise.resolve([]),
    ]);
    if (results.some(([, result]) => "unauthorized" in result) || comparisonResults.some(([, result]) => "unauthorized" in result)) {
      return expiredSessionResponse();
    }

    const metrics: Record<string, unknown> = {};
    const errors: Record<string, string> = {};
    for (const [key, result] of results) {
      if ("data" in result) metrics[key] = result.data;
      else errors[key] = result.error;
    }
    const comparisons: Record<string, unknown> = {};
    const comparisonErrors: Record<string, string> = {};
    for (const [key, result] of comparisonResults) {
      if ("data" in result) comparisons[key] = result.data;
      else comparisonErrors[key] = result.error;
    }
    return NextResponse.json({ sites, selectedSiteId: selectedSite.siteId, metrics, errors, comparisons, comparisonErrors });
  } catch {
    return NextResponse.json({ error: "We couldn’t reach the dashboard service." }, { status: 502 });
  }
}
