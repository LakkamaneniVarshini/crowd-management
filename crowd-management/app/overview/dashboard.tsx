"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import DashboardHeader from "../dashboard-header";
import { socketData, useLiveEvents } from "../use-live-events";

type Site = { siteId: string; name?: string; city?: string; timezone?: string };
type MetricResponse = { sites?: Site[]; selectedSiteId?: string | null; metrics?: Record<string, unknown>; errors?: Record<string, string>; comparisons?: Record<string, unknown>; comparisonErrors?: Record<string, string>; error?: string };
type ChartPoint = { label: string; value: number; male?: number; female?: number };

const ranges = [
  { id: "today", label: "Today" },
  { id: "week", label: "Last 7 days" },
  { id: "month", label: "Last 30 days" },
] as const;

function startOfLocalDay(date: Date, timeZone?: string) {
  if (!timeZone) return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const utcMidnight = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day));
  const offsetParts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(utcMidnight));
  const offsetValues = Object.fromEntries(offsetParts.map((part) => [part.type, part.value]));
  const localAtUtcMidnight = Date.UTC(Number(offsetValues.year), Number(offsetValues.month) - 1, Number(offsetValues.day), Number(offsetValues.hour), Number(offsetValues.minute), Number(offsetValues.second));
  return utcMidnight - (localAtUtcMidnight - utcMidnight);
}

function rangeBounds(range: string, timeZone?: string) {
  const now = Date.now();
  const days = range === "week" ? 7 : range === "month" ? 30 : 1;
  return { fromUtc: range === "today" ? startOfLocalDay(new Date(), timeZone) : now - days * 86400000, toUtc: now };
}

function previousRangeBounds(range: string, current: { fromUtc: number; toUtc: number }, timeZone?: string) {
  if (range === "today") {
    const fromUtc = startOfLocalDay(new Date(current.fromUtc - 1), timeZone);
    return { fromUtc, toUtc: fromUtc + (current.toUtc - current.fromUtc) };
  }
  const duration = current.toUtc - current.fromUtc;
  return { fromUtc: current.fromUtc - duration, toUtc: current.fromUtc };
}

function comparisonText(current: number | null, previous: number | null, period: string) {
  if (current === null || previous === null) return null;
  if (previous === 0) {
    if (current === 0) return { direction: "flat", text: `No change vs ${period}` };
    return { direction: current > 0 ? "up" : "down", text: `${current > 0 ? "+" : ""}${current.toLocaleString()} vs ${period}` };
  }
  const change = ((current - previous) / previous) * 100;
  if (!Number.isFinite(change)) return null;
  const direction = change > 0 ? "up" : change < 0 ? "down" : "flat";
  const indicator = change > 0 ? "↑" : change < 0 ? "↓" : "–";
  return { direction, text: `${indicator} ${Math.abs(change).toFixed(1)}% vs ${period}` };
}

function recordsFrom(value: unknown, depth = 0): Record<string, unknown>[] {
  if (depth > 4 || value == null) return [];
  if (Array.isArray(value)) return value.flatMap((item): Record<string, unknown>[] => {
    if (typeof item === "object" && item !== null) return [item as Record<string, unknown>];
    if (typeof item === "number") return [{ value: item }];
    return [];
  });
  if (typeof value !== "object") return [];
  const object = value as Record<string, unknown>;
  for (const key of ["data", "results", "series", "seriesData", "points", "buckets", "hours", "items", "history", "occupancy", "occupancyData", "demographics", "demographicsData", "timeline"]) {
    if (Array.isArray(object[key])) return recordsFrom(object[key], depth + 1);
    if (typeof object[key] === "object" && object[key] !== null) {
      const nested = recordsFrom(object[key], depth + 1);
      if (nested.length) return nested;
    }
  }
  return [object];
}

function numberAt(object: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = object[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  }
  return null;
}

function labelAt(object: Record<string, unknown>, index: number, timeZone?: string, range = "today") {
  for (const key of ["utc", "timestamp", "time", "hour", "date", "bucket", "fromUtc", "label", "timeLabel", "local"]) {
    const value = object[key];
    if (typeof value === "number") {
      const date = new Date(value < 1e12 ? value * 1000 : value);
      if (!Number.isNaN(date.getTime())) return new Intl.DateTimeFormat("en", { ...(range === "today" ? { hour: "numeric" as const } : { month: "short" as const, day: "numeric" as const }), ...(timeZone ? { timeZone } : {}) }).format(date);
    }
    if (typeof value === "string") {
      const localMatch = value.match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
      if (localMatch) {
        const localDate = new Date(Date.UTC(Number(localMatch[3]), Number(localMatch[2]) - 1, Number(localMatch[1]), Number(localMatch[4]), Number(localMatch[5])));
        return new Intl.DateTimeFormat("en", { ...(range === "today" ? { hour: "numeric" as const } : { month: "short" as const, day: "numeric" as const }), timeZone: "UTC" }).format(localDate);
      }
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) return new Intl.DateTimeFormat("en", { ...(range === "today" ? { hour: "numeric" as const } : { month: "short" as const, day: "numeric" as const }), ...(timeZone ? { timeZone } : {}) }).format(date);
      return value;
    }
  }
  return `Point ${index + 1}`;
}

function occupancyPoints(value: unknown, timeZone?: string, range = "today"): ChartPoint[] {
  return recordsFrom(value).map((item, index) => ({
    label: labelAt(item, index, timeZone, range),
    value: numberAt(item, ["occupancy", "averageOccupancy", "avgOccupancy", "avg", "count", "people", "value", "total"]) ?? 0,
  }));
}

function demographicPoints(value: unknown, timeZone?: string, range = "today"): ChartPoint[] {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const object = value as Record<string, unknown>;
    const maleSeries = object.male ?? object.maleData ?? object.maleCounts;
    const femaleSeries = object.female ?? object.femaleData ?? object.femaleCounts;
    if (Array.isArray(maleSeries) || Array.isArray(femaleSeries)) {
      const maleRows = Array.isArray(maleSeries) ? maleSeries : [];
      const femaleRows = Array.isArray(femaleSeries) ? femaleSeries : [];
      return Array.from({ length: Math.max(maleRows.length, femaleRows.length) }, (_, index) => {
        const maleRow = typeof maleRows[index] === "object" && maleRows[index] !== null ? maleRows[index] as Record<string, unknown> : {};
        const femaleRow = typeof femaleRows[index] === "object" && femaleRows[index] !== null ? femaleRows[index] as Record<string, unknown> : {};
        const male = numberAt(maleRow, ["count", "value", "total"]) ?? (typeof maleRows[index] === "number" ? maleRows[index] as number : 0);
        const female = numberAt(femaleRow, ["count", "value", "total"]) ?? (typeof femaleRows[index] === "number" ? femaleRows[index] as number : 0);
        return { label: labelAt(maleRow, index, timeZone, range), value: male + female, male, female };
      });
    }
  }
  return recordsFrom(value).map((item, index) => {
    const gender = String(item.gender ?? item.type ?? "").toLowerCase();
    const count = numberAt(item, ["count", "value", "total", "visitors"]) ?? 0;
    const male = numberAt(item, ["male", "men", "maleCount"]) ?? (gender === "male" ? count : 0);
    const female = numberAt(item, ["female", "women", "femaleCount"]) ?? (gender === "female" ? count : 0);
    return { label: labelAt(item, index, timeZone, range), value: male + female, male, female };
  });
}

function scalarAt(value: unknown, keys: string[]): number | null {
  if (typeof value !== "object" || value === null) return null;
  const object = value as Record<string, unknown>;
  const direct = numberAt(object, keys);
  if (direct !== null) return direct;
  for (const key of ["data", "result", "metrics", "occupancy", "value"]) {
    if (object[key] && typeof object[key] === "object") {
      const nested = numberAt(object[key] as Record<string, unknown>, keys);
      if (nested !== null) return nested;
    }
  }
  return null;
}

function formatDwell(minutes: number | null) {
  if (minutes === null) return "—";
  if (minutes < 60) return `${minutes.toFixed(1)} min`;
  const hours = Math.floor(minutes / 60);
  const mins = Math.round(minutes % 60);
  return mins ? `${hours}h ${mins}m` : `${hours}h`;
}

function Chart({ points, color, fill, empty, secondaryPoints, secondaryColor, highlightLatest = false, ariaLabel = "Analytics over the selected period" }: { points: ChartPoint[]; color: string; fill: string; empty: string; secondaryPoints?: ChartPoint[]; secondaryColor?: string; highlightLatest?: boolean; ariaLabel?: string }) {
  const height = 190;
  const width = 620;
  const values = [...points.map((point) => point.value), ...(secondaryPoints ?? []).map((point) => point.value)];
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const span = Math.max(1, max - min);
  const coords = points.map((point, index) => ({
    x: points.length < 2 ? width / 2 : 12 + (index / (points.length - 1)) * (width - 24),
    y: height - 15 - ((point.value - min) / span) * (height - 32),
  }));
  const path = coords.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`).join(" ");
  const area = coords.length ? `${path} L ${coords[coords.length - 1].x} ${height - 15} L ${coords[0].x} ${height - 15} Z` : "";
  const secondaryCoords = (secondaryPoints ?? []).map((point, index) => ({
    x: points.length < 2 ? width / 2 : 12 + (index / (points.length - 1)) * (width - 24),
    y: height - 15 - ((point.value - min) / span) * (height - 32),
  }));
  const secondaryPath = secondaryCoords.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`).join(" ");
  const labelIndexes = points.length <= 5 ? points.map((_, index) => index) : [0, Math.floor((points.length - 1) / 3), Math.floor((points.length - 1) * 2 / 3), points.length - 1];
  if (!points.length) return <div className="chart-empty">{empty}</div>;
  return <>
    <div className="chart-plot">
      <div className="chart-y-axis"><span>{max.toLocaleString()}</span><span>{Math.round(max / 2).toLocaleString()}</span><span>0</span></div><div className="chart-gridlines"><span/><span/><span/><span/></div>
        <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={ariaLabel}>
        <defs><linearGradient id={`fill-${color.replace("#", "")}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={fill} stopOpacity=".24"/><stop offset="1" stopColor={fill} stopOpacity="0"/></linearGradient></defs>
        <path d={area} fill={`url(#fill-${color.replace("#", "")})`}/><path d={path} fill="none" stroke={color} strokeWidth="3" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round"/>{secondaryPath && <path d={secondaryPath} fill="none" stroke={secondaryColor ?? "#df7caa"} strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round"/>}{highlightLatest && coords.length > 0 && <><line x1={coords[coords.length - 1].x} x2={coords[coords.length - 1].x} y1="8" y2={height - 15} stroke="#df8879" strokeWidth="1" strokeDasharray="3 4" vectorEffect="non-scaling-stroke"/><circle cx={coords[coords.length - 1].x} cy={coords[coords.length - 1].y} r="5" fill="#fff" stroke="#df8879" strokeWidth="2" vectorEffect="non-scaling-stroke"/></>}
        {coords.length < 20 && coords.map((point, index) => <circle key={`${point.x}-${index}`} cx={point.x} cy={point.y} r="3.5" fill="white" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke"/>)}
      </svg>
    </div>
    <div className="chart-labels">{labelIndexes.map((index) => <span key={index}>{points[index].label}</span>)}</div>
  </>;
}

function Icon({ name }: { name: "overview" | "entries" | "calendar" | "chevron" | "refresh" | "arrow" | "pin" | "alert" | "crowd" | "bell" }) {
  const paths: Record<string, ReactNode> = {
    overview: <><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="11" width="7" height="10" rx="1.5"/><rect x="3" y="14" width="8" height="7" rx="1.5"/></>,
    entries: <><path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
    chevron: <path d="m7 10 5 5 5-5"/>,
    refresh: <><path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M5.7 9a7 7 0 0 1 11.6-2L20 12M4 12l2.7 5a7 7 0 0 0 11.6-2"/></>,
    arrow: <path d="M5 12h14m-6-6 6 6-6 6"/>,
    pin: <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
    alert: <><path d="M12 3 2.8 19h18.4L12 3Z"/><path d="M12 9v4m0 3h.01"/></>,
    crowd: <><circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5.5a3 3 0 0 1 0 5.8M18 14a5 5 0 0 1 3 4.6V20"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
  };
  return <svg className="dash-icon" viewBox="0 0 24 24" aria-hidden="true">{paths[name]}</svg>;
}

function severityClass(severity: string) {
  const normalized = severity.toLowerCase();
  if (normalized.includes("high") || normalized.includes("critical")) return "severity-high";
  if (normalized.includes("medium") || normalized.includes("warning")) return "severity-medium";
  return "severity-low";
}

function DemographicsRing({ hasData, maleRatio, malePercent, femalePercent }: { hasData: boolean; maleRatio: number; malePercent: number; femalePercent: number }) {
  const circumference = 2 * Math.PI * 96;
  const gap = 15;
  const usable = circumference - gap * 2;
  const maleLength = usable * maleRatio;
  const femaleLength = usable - maleLength;
  return <div className="demographics-ring-wrap">
    <svg className="demographics-ring" viewBox="0 0 240 240" role="img" aria-label={`Total crowd: 100 percent. ${malePercent} percent males and ${femalePercent} percent females.`}>
      {hasData ? <><circle cx="120" cy="120" r="96" fill="none" stroke="#b4dedc" strokeWidth="34" strokeLinecap="round" strokeDasharray={`${femaleLength} ${circumference - femaleLength}`} transform="rotate(-90 120 120)"/><circle cx="120" cy="120" r="96" fill="none" stroke="#7fb5b4" strokeWidth="34" strokeLinecap="round" strokeDasharray={`${maleLength} ${circumference - maleLength}`} strokeDashoffset={-(femaleLength + gap)} transform="rotate(-90 120 120)"/></> : <circle cx="120" cy="120" r="96" fill="none" stroke="#e5eeea" strokeWidth="34"/>}
      <text x="120" y="111" textAnchor="middle" className="ring-caption">Total Crowd</text>
      <text x="120" y="139" textAnchor="middle" className="ring-value">{hasData ? "100%" : "—"}</text>
    </svg>
    <div className="demographics-gender-list">
      <div className="gender-legend-row"><svg viewBox="0 0 24 42" aria-hidden="true"><circle cx="12" cy="5" r="4" fill="#7fb5b4"/><path d="M7 11h10l2 15h-3v14h-4V28h-1v12H7V26H4l2-12c0-2 0-3 1-3Z" fill="#7fb5b4"/></svg><span><strong>{malePercent}%</strong> Males</span></div>
      <div className="gender-legend-row"><svg viewBox="0 0 24 42" aria-hidden="true"><circle cx="12" cy="5" r="4" fill="#a9d9d7"/><path d="M7 11h10l4 15h-4l-1 14H8L7 26H3l4-15Z" fill="#a9d9d7"/><path d="M9 13h6" stroke="#91c8c6" strokeWidth="1.5"/></svg><span><strong>{femalePercent}%</strong> Females</span></div>
    </div>
  </div>;
}

export default function Dashboard() {
  const [range, setRange] = useState("today");
  const [sites, setSites] = useState<Site[]>([]);
  const [siteId, setSiteId] = useState("");
  const [metrics, setMetrics] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [comparisons, setComparisons] = useState<Record<string, unknown>>({});
  const [comparisonErrors, setComparisonErrors] = useState<Record<string, string>>({});
  const [pageError, setPageError] = useState("");
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [liveOccupancy, setLiveOccupancy] = useState<number | null>(null);
  const [liveScope, setLiveScope] = useState("");
  const [dismissedAlertId, setDismissedAlertId] = useState("");
  const selectedSite = sites.find((site) => site.siteId === siteId);

  const applyLiveOccupancy = useCallback((event: unknown) => {
    const data = socketData(event);
    const value = typeof event === "number" ? event : scalarAt(data, ["occupancy", "count", "currentOccupancy", "people", "value"]);
    if (value === null) return;
    setLiveOccupancy(value);
    setLiveScope(data ? String(data.zoneName ?? data.zone ?? data.floorName ?? data.floor ?? "") : "");
  }, []);
  const { connected, alerts } = useLiveEvents(siteId, applyLiveOccupancy);
  const activeAlert = alerts[0]?.id !== dismissedAlertId ? alerts[0] ?? null : null;

  const loadDashboard = useCallback(async (signal?: AbortSignal) => {
    const bounds = rangeBounds(range, selectedSite?.timezone);
    const previous = previousRangeBounds(range, bounds, selectedSite?.timezone);
    const query = new URLSearchParams({ fromUtc: String(bounds.fromUtc), toUtc: String(bounds.toUtc), comparisonFromUtc: String(previous.fromUtc), comparisonToUtc: String(previous.toUtc) });
    if (siteId) query.set("siteId", siteId);
    try {
      const response = await fetch(`/api/dashboard?${query}`, { cache: "no-store", signal });
      if (response.status === 401) {
        window.location.replace("/");
        return;
      }
      const result = await response.json() as MetricResponse;
      if (!response.ok) throw new Error(result.error || "Unable to load dashboard data.");
      setSites(result.sites ?? []);
      setSiteId((current) => result.selectedSiteId ?? current);
      setMetrics(result.metrics ?? {});
      setErrors(result.errors ?? {});
      setComparisons(result.comparisons ?? {});
      setComparisonErrors(result.comparisonErrors ?? {});
      setUpdatedAt(new Date());
      if (!result.sites?.length) setPageError("No sites are available for this account.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setPageError(error instanceof Error ? error.message : "Unable to load dashboard data.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [range, siteId, selectedSite?.timezone]);

  useEffect(() => {
    const controller = new AbortController();
    // This loader waits for the network response before updating state; the effect owns the request lifecycle.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadDashboard(controller.signal);
    return () => controller.abort();
  }, [loadDashboard]);

  useEffect(() => {
    if (!activeAlert) return;
    const timeout = window.setTimeout(() => setDismissedAlertId(activeAlert.id), 8000);
    return () => window.clearTimeout(timeout);
  }, [activeAlert]);

  function changeSite(value: string) {
    setLoading(true);
    setPageError("");
    setLiveOccupancy(null);
    setLiveScope("");
    setSiteId(value);
  }

  function changeRange(value: string) {
    setLoading(true);
    setPageError("");
    setRange(value);
  }

  function refreshDashboard() {
    setLoading(true);
    setPageError("");
    void loadDashboard();
  }


  const occupancy = useMemo(() => occupancyPoints(metrics.occupancy, selectedSite?.timezone, range), [metrics.occupancy, selectedSite?.timezone, range]);
  const demographics = useMemo(() => demographicPoints(metrics.demographics, selectedSite?.timezone, range), [metrics.demographics, selectedSite?.timezone, range]);
  const occupancyValue = liveOccupancy ?? occupancy.at(-1)?.value ?? null;
  const previousOccupancy = occupancyPoints(comparisons.occupancy, selectedSite?.timezone, range).at(-1)?.value ?? null;
  const footfall = scalarAt(metrics.footfall, ["footfall", "count", "totalEntries"]);
  const previousFootfall = scalarAt(comparisons.footfall, ["footfall", "count", "totalEntries"]);
  const dwell = scalarAt(metrics.dwell, ["avgDwellMinutes", "averageDwellMinutes", "dwellMinutes"]);
  const previousDwell = scalarAt(comparisons.dwell, ["avgDwellMinutes", "averageDwellMinutes", "dwellMinutes"]);
  const maleTotal = demographics.reduce((sum, point) => sum + (point.male ?? 0), 0);
  const femaleTotal = demographics.reduce((sum, point) => sum + (point.female ?? 0), 0);
  const demographicTotal = maleTotal + femaleTotal;
  const periodName = ranges.find((item) => item.id === range)?.label ?? "Today";
  const comparisonPeriod = range === "today" ? "same time yesterday" : range === "week" ? "previous 7 days" : "previous 30 days";
  const occupancyComparison = comparisonText(occupancyValue, previousOccupancy, comparisonPeriod);
  const footfallComparison = comparisonText(footfall, previousFootfall, comparisonPeriod);
  const dwellComparison = comparisonText(dwell, previousDwell, comparisonPeriod);

  return <div className="dashboard-shell">
    <aside className="dash-sidebar">
      <a className="dash-brand" href="/overview" aria-label="Kloudspot Crowd Management"><span className="dash-brand-mark">K</span><span>kloudspot<small>SPACE INTELLIGENCE</small></span></a>
      <div className="sidebar-section-label">WORKSPACE</div>
      <nav className="dash-nav" aria-label="Main navigation">
        <a className="dash-nav-item active" href="/overview" aria-label="Overview" title="Overview" aria-current="page"><Icon name="overview"/>Overview</a>
        <a className="dash-nav-item" href="/entries" aria-label="Crowd entries" title="Crowd entries"><Icon name="entries"/>Crowd entries</a>
      </nav>
      <div className="sidebar-spacer"/>
    </aside>

    <main className="dashboard-main">
      {activeAlert && <div className={`live-alert-toast ${severityClass(activeAlert.severity)}`} role={severityClass(activeAlert.severity) === "severity-high" ? "alert" : "status"} aria-live={severityClass(activeAlert.severity) === "severity-high" ? "assertive" : "polite"}><span className="live-alert-icon"><Icon name="alert"/></span><span className="live-alert-copy"><strong>{activeAlert.person} · {activeAlert.action}</strong><small>{activeAlert.zone} · {activeAlert.site}</small></span><span className={`live-alert-severity ${severityClass(activeAlert.severity)}`}>{activeAlert.severity}</span><button type="button" aria-label="Dismiss live alert" onClick={() => setDismissedAlertId(activeAlert.id)}>×</button></div>}
      <DashboardHeader title="Overview" connected={connected} alerts={alerts}/>
      <div className="dashboard-content">
        <section className="dash-heading-row">
          <div><div className="dash-overline">VENUE PULSE <span className="heading-live"><i/> LIVE</span></div><h1>Overview</h1><p>A real-time view of how people move through your space.</p></div>
          <div className="dashboard-controls">
            <label className="select-control site-select"><Icon name="pin"/><span className="visually-hidden">Select venue</span><select value={siteId} onChange={(event) => changeSite(event.target.value)} disabled={!sites.length}><option value="">{loading && !sites.length ? "Loading venues…" : "Select venue"}</option>{sites.map((site) => <option key={site.siteId} value={site.siteId}>{site.name ?? site.siteId}{site.city ? ` · ${site.city}` : ""}</option>)}</select><Icon name="chevron"/></label>
            <label className="select-control range-select"><Icon name="calendar"/><span className="visually-hidden">Select time period</span><select value={range} onChange={(event) => changeRange(event.target.value)}>{ranges.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select><Icon name="chevron"/></label>
            <button className="refresh-button" onClick={refreshDashboard} disabled={loading} aria-label="Refresh dashboard"><Icon name="refresh"/></button>
          </div>
        </section>
        {pageError && <div className="dashboard-error" role="alert">{pageError} <button onClick={refreshDashboard}>Try again</button></div>}

        <section className="metric-grid" aria-label="Key metrics">
          <article className="metric-card metric-occupancy"><div className="metric-card-top"><span className="metric-label">LIVE OCCUPANCY</span><span className={`metric-symbol ${connected ? "symbol-live" : ""}`}><Icon name="crowd"/></span></div><div className="metric-value">{occupancyValue === null ? (loading ? <span className="metric-skeleton"/> : "—") : occupancyValue.toLocaleString()}</div><div className="metric-foot"><span className="live-indicator"><i className={connected ? "is-connected" : ""}/>{connected ? "Updating live" : "Latest site reading"}</span><span className="metric-context">{liveScope ? `people in ${liveScope}` : "people inside"}</span></div><div className="metric-comparison-row">{occupancyComparison ? <span className={`metric-comparison ${occupancyComparison.direction}`}>{occupancyComparison.text}</span> : <span className="metric-comparison muted">{comparisonErrors.occupancy ? "Comparison unavailable" : loading ? "Loading comparison…" : "No comparison data"}</span>}</div></article>
          <article className="metric-card"><div className="metric-card-top"><span className="metric-label">FOOTFALL</span><span className="metric-symbol"><Icon name="arrow"/></span></div><div className="metric-value">{footfall === null ? (loading ? <span className="metric-skeleton"/> : "—") : footfall.toLocaleString()}</div><div className="metric-foot"><span className="metric-context">Total entries</span><span className="metric-period">{periodName}</span></div><div className="metric-comparison-row">{footfallComparison ? <span className={`metric-comparison ${footfallComparison.direction}`}>{footfallComparison.text}</span> : <span className="metric-comparison muted">{comparisonErrors.footfall ? "Comparison unavailable" : loading ? "Loading comparison…" : "No comparison data"}</span>}</div>{errors.footfall && <span className="metric-error">Data unavailable</span>}</article>
          <article className="metric-card"><div className="metric-card-top"><span className="metric-label">AVERAGE DWELL TIME</span><span className="metric-symbol"><Icon name="calendar"/></span></div><div className="metric-value">{dwell === null ? (loading ? <span className="metric-skeleton"/> : "—") : formatDwell(dwell)}</div><div className="metric-foot"><span className="metric-context">Average visit duration</span><span className="metric-period">{periodName}</span></div><div className="metric-comparison-row">{dwellComparison ? <span className={`metric-comparison ${dwellComparison.direction}`}>{dwellComparison.text}</span> : <span className={`metric-comparison muted ${comparisonErrors.dwell ? "error" : ""}`}>{comparisonErrors.dwell ? "Comparison unavailable" : loading ? "Loading comparison…" : "No comparison data"}</span>}</div>{errors.dwell && <span className="metric-error">Data unavailable</span>}</article>
        </section>

        <section className="analytics-grid" aria-label="Occupancy analytics">
          <article className="analytics-card occupancy-card"><div className="panel-heading"><div><span className="panel-overline">MOVEMENT THROUGH THE DAY</span><h2>Overall occupancy</h2><p>{selectedSite?.name ?? "Selected venue"} · {periodName.toLowerCase()}</p></div><span className="panel-chip"><i/> Average people in venue</span></div><div className="chart-summary-row"><strong>{occupancy.length ? occupancy.at(-1)?.value.toLocaleString() : "—"}</strong><span>latest hourly average</span></div><Chart points={occupancy} color="#25a985" fill="#67cdb0" highlightLatest ariaLabel="Hourly average occupancy over the selected period" empty={errors.occupancy ? "Occupancy data is temporarily unavailable." : loading ? "Loading occupancy history…" : "No occupancy history for this period."}/>{errors.occupancy && <div className="panel-error">Unable to load occupancy history</div>}</article>
        </section>

        <section className="demographics-section" aria-label="Demographics analytics">
          <h2 className="demographics-section-title">Demographics</h2>
          <div className="demographic-grid">
          <article className="analytics-card demographics-card"><h3>Chart of Demographics</h3><DemographicsRing hasData={demographicTotal > 0} maleRatio={demographicTotal > 0 ? maleTotal / demographicTotal : 0} malePercent={demographicTotal ? Math.round(maleTotal / demographicTotal * 100) : 0} femalePercent={demographicTotal ? Math.round(femaleTotal / demographicTotal * 100) : 0}/>{errors.demographics && <div className="panel-error">Unable to load demographic data</div>}</article>

          <article className="analytics-card demographics-trend-card"><div className="panel-heading"><div><span className="panel-overline">VISITOR MIX OVER TIME</span><h2>Demographics trend</h2><p>Hourly visitors · {periodName.toLowerCase()}</p></div><span className="panel-chip"><i className="male-dot"/> Male <i className="female-dot"/> Female</span></div><Chart points={demographics.map((point) => ({ ...point, value: point.male ?? 0 }))} secondaryPoints={demographics.map((point) => ({ ...point, value: point.female ?? 0 }))} secondaryColor="#e697bd" color="#55ae99" fill="#8ed7bf" ariaLabel="Hourly male and female visitor counts over the selected period" empty={errors.demographics ? "Demographic data is temporarily unavailable." : loading ? "Loading visitor profile…" : "No demographic history for this period."}/></article>
          </div>
        </section>

        <footer className="dashboard-footer"><span>© 2026 Kloudspot · Crowd Management</span><span>{selectedSite?.city ?? selectedSite?.siteId ?? "No site selected"}{updatedAt ? ` · Refreshed ${updatedAt.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})}` : ""}</span></footer>
      </div>
    </main>
  </div>;
}
