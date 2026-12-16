"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import DashboardHeader from "../dashboard-header";
import { useLiveEvents } from "../use-live-events";

type Site = { siteId: string; name?: string; city?: string; timezone?: string };
type Entry = {
  personId?: string;
  personName?: string;
  gender?: string;
  zoneId?: string;
  zoneName?: string;
  severity?: string;
  entryUtc?: number;
  entryLocal?: string;
  exitUtc?: number | null;
  exitLocal?: string | null;
  dwellMinutes?: number | null;
};
type EntriesResponse = { records?: Entry[]; totalRecords?: number; totalPages?: number; pageNumber?: number; pageSize?: number; error?: string };

const PAGE_SIZE_OPTIONS = [10, 25, 50];
const PERIOD_OPTIONS = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "Last 7 days" },
  { id: "month", label: "Last 30 days" },
] as const;

function Icon({ name }: { name: "overview" | "entries" | "calendar" | "pin" | "chevron" | "refresh" }) {
  const paths = {
    overview: <><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="11" width="7" height="10" rx="1.5"/><rect x="3" y="14" width="8" height="7" rx="1.5"/></>,
    entries: <><path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
    pin: <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
    chevron: <path d="m7 10 5 5 5-5"/>,
    refresh: <><path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M5.7 9a7 7 0 0 1 11.6-2L20 12M4 12l2.7 5a7 7 0 0 0 11.6-2"/></>,
  };
  return <svg className="dash-icon" viewBox="0 0 24 24" aria-hidden="true">{paths[name]}</svg>;
}

function startOfDay(date: Date, timeZone?: string) {
  if (!timeZone) return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const utcMidnight = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day));
  const offsetParts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(utcMidnight));
  const offset = Object.fromEntries(offsetParts.map((part) => [part.type, part.value]));
  const localAtUtcMidnight = Date.UTC(Number(offset.year), Number(offset.month) - 1, Number(offset.day), Number(offset.hour), Number(offset.minute), Number(offset.second));
  return utcMidnight - (localAtUtcMidnight - utcMidnight);
}

function getBounds(period: string, timeZone?: string) {
  const now = Date.now();
  const today = startOfDay(new Date(now), timeZone);
  if (period === "yesterday") return { fromUtc: startOfDay(new Date(today - 1000), timeZone), toUtc: today };
  if (period === "week") return { fromUtc: now - 7 * 86400000, toUtc: now };
  if (period === "month") return { fromUtc: now - 30 * 86400000, toUtc: now };
  return { fromUtc: today, toUtc: now };
}

function formatLocalDateTime(local: string | null | undefined, utc: number | null | undefined, timeZone?: string) {
  const localMatch = typeof local === "string" && local.match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
  if (localMatch) {
    const date = new Date(Date.UTC(Number(localMatch[3]), Number(localMatch[2]) - 1, Number(localMatch[1]), Number(localMatch[4]), Number(localMatch[5])));
    return new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(date);
  }
  if (utc == null || !Number.isFinite(utc)) return "—";
  return new Intl.DateTimeFormat("en", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", ...(timeZone ? { timeZone } : {}) }).format(new Date(utc));
}

function formatDwell(minutes: number | null | undefined) {
  if (minutes == null || !Number.isFinite(minutes)) return "—";
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = Math.round(minutes % 60);
  return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";
}

function severityClass(severity: string) {
  const normalized = severity.toLowerCase();
  if (normalized.includes("high") || normalized.includes("critical")) return "severity-high";
  if (normalized.includes("medium") || normalized.includes("warning")) return "severity-medium";
  return "severity-low";
}

function normalizedSites(value: unknown): Site[] {
  if (Array.isArray(value)) return value as Site[];
  if (typeof value === "object" && value !== null && "sites" in value && Array.isArray(value.sites)) return value.sites as Site[];
  return [];
}

export default function CrowdEntries() {
  const [sites, setSites] = useState<Site[]>([]);
  const [siteId, setSiteId] = useState("");
  const [period, setPeriod] = useState("today");
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [records, setRecords] = useState<Entry[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loadingSites, setLoadingSites] = useState(true);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState("");
  const [recordsError, setRecordsError] = useState("");

  const selectedSite = sites.find((site) => site.siteId === siteId);
  const { connected, alerts } = useLiveEvents(siteId);

  useEffect(() => {
    const controller = new AbortController();
    async function loadSites() {
      setLoadingSites(true);
      try {
        const response = await fetch("/api/crowd-entries", { cache: "no-store", signal: controller.signal });
        if (response.status === 401) {
          window.location.replace("/");
          return;
        }
        const result: unknown = await response.json();
        if (!response.ok) throw new Error(typeof result === "object" && result !== null && "error" in result ? String(result.error) : "Unable to load venues.");
        const available = normalizedSites(result);
        setSites(available);
        setSiteId((current) => current || available[0]?.siteId || "");
        if (!available.length) {
          setPageError("No venues are available for this account.");
          setLoading(false);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setPageError(error instanceof Error ? error.message : "Unable to load venues.");
        setLoading(false);
      } finally {
        if (!controller.signal.aborted) setLoadingSites(false);
      }
    }
    void loadSites();
    return () => controller.abort();
  }, []);

  const loadRecords = useCallback(async (signal?: AbortSignal) => {
    if (!siteId) return;
    const { fromUtc, toUtc } = getBounds(period, selectedSite?.timezone);
    try {
      const response = await fetch("/api/crowd-entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteId, fromUtc, toUtc, pageSize, pageNumber }),
        cache: "no-store",
        signal,
      });
      if (response.status === 401) {
        window.location.replace("/");
        return;
      }
      const result = await response.json() as EntriesResponse;
      if (!response.ok) throw new Error(result.error || "Unable to load visitor entries.");
      setRecordsError("");
      const list = Array.isArray(result.records) ? result.records : [];
      setRecords(list);
      setTotalRecords(result.totalRecords ?? list.length);
      setTotalPages(result.totalPages ?? Math.ceil((result.totalRecords ?? list.length) / pageSize));
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setRecords([]);
      setTotalRecords(0);
      setTotalPages(0);
      setRecordsError(error instanceof Error ? error.message : "Unable to load visitor entries.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [siteId, period, selectedSite?.timezone, pageNumber, pageSize]);

  useEffect(() => {
    const controller = new AbortController();
    // This loader waits for the network response before updating state; the effect owns the request lifecycle.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadRecords(controller.signal);
    return () => controller.abort();
  }, [loadRecords]);

  const hasMissingGender = useMemo(() => records.some((record) => !record.gender), [records]);
  const firstRecord = totalRecords ? (pageNumber - 1) * pageSize + 1 : 0;
  const lastRecord = Math.min(pageNumber * pageSize, totalRecords);

  function changeSite(value: string) {
    setLoading(true);
    setRecordsError("");
    setSiteId(value);
    setPageNumber(1);
  }

  function changePeriod(value: string) {
    setLoading(true);
    setRecordsError("");
    setPeriod(value);
    setPageNumber(1);
  }

  function changePageSize(value: number) {
    setLoading(true);
    setRecordsError("");
    setPageSize(value);
    setPageNumber(1);
  }

  function changePage(value: number) {
    setLoading(true);
    setRecordsError("");
    setPageNumber(value);
  }

  function refreshRecords() {
    setLoading(true);
    setRecordsError("");
    void loadRecords();
  }

  return <div className="dashboard-shell entries-shell">
    <aside className="dash-sidebar">
      <a className="dash-brand" href="/overview" aria-label="Kloudspot Crowd Management"><span className="dash-brand-mark">K</span><span>kloudspot<small>SPACE INTELLIGENCE</small></span></a>
      <div className="sidebar-section-label">WORKSPACE</div>
      <nav className="dash-nav" aria-label="Main navigation">
        <a className="dash-nav-item" href="/overview" aria-label="Overview" title="Overview"><Icon name="overview"/>Overview</a>
        <a className="dash-nav-item active" href="/entries" aria-label="Crowd entries" title="Crowd entries" aria-current="page"><Icon name="entries"/>Crowd entries</a>
      </nav>
      <div className="sidebar-spacer"/>
    </aside>

    <main className="dashboard-main">
      <DashboardHeader title="Crowd entries" connected={connected} alerts={alerts}/>
      <div className="dashboard-content entries-content">
        <section className="dash-heading-row entries-heading">
          <div><div className="dash-overline">VENUE RECORDS</div><h1>Crowd entries</h1><p>Review visitor arrivals, exits, and time spent in your venue.</p></div>
          <div className="dashboard-controls entries-controls">
            <label className="select-control site-select"><Icon name="pin"/><span className="visually-hidden">Select venue</span><select value={siteId} onChange={(event) => changeSite(event.target.value)} disabled={loadingSites || !sites.length}><option value="">{loadingSites ? "Loading venues…" : "Select venue"}</option>{sites.map((site) => <option key={site.siteId} value={site.siteId}>{site.name ?? site.siteId}{site.city ? ` · ${site.city}` : ""}</option>)}</select><Icon name="chevron"/></label>
            <label className="select-control range-select"><Icon name="calendar"/><span className="visually-hidden">Select time period</span><select value={period} onChange={(event) => changePeriod(event.target.value)}>{PERIOD_OPTIONS.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}</select><Icon name="chevron"/></label>
            <button className="refresh-button" onClick={refreshRecords} disabled={loading || !siteId} aria-label="Refresh visitor entries"><Icon name="refresh"/></button>
          </div>
        </section>

        {pageError && <div className="dashboard-error" role="alert">{pageError}</div>}
        {recordsError && <div className="dashboard-error" role="alert">{recordsError}<button onClick={refreshRecords}>Try again</button></div>}

        <section className="entries-card" aria-label="Visitor entry and exit records">
          <div className="entries-card-heading"><div><span className="panel-overline">VISIT LOG</span><h2>Entry &amp; exit records</h2><p>{selectedSite?.name ?? "Select a venue"}{selectedSite?.city ? ` · ${selectedSite.city}` : ""}</p></div><div className="entries-card-meta"><span className="entries-live-dot"/>{loading ? "Updating records" : `${totalRecords.toLocaleString()} records`}</div></div>
          {hasMissingGender && <div className="entries-schema-note">Gender is shown when included in the entry response.</div>}
          <div className="entries-table-scroll">
            <table className="entries-table">
              <thead><tr><th scope="col">Visitor</th><th scope="col">Gender</th><th scope="col">Severity</th><th scope="col">Entry time</th><th scope="col">Exit time</th><th scope="col">Dwell time</th></tr></thead>
              <tbody>
                {loading && records.length === 0 && <tr><td colSpan={6}><div className="entries-empty">Loading visitor records…</div></td></tr>}
                {!loading && !recordsError && records.length === 0 && <tr><td colSpan={6}><div className="entries-empty"><strong>No entries for this period</strong><span>Try another date range or choose a different venue.</span></div></td></tr>}
                {records.map((record, index) => {
                  const name = record.personName?.trim() || "Unknown visitor";
                  const gender = record.gender?.trim();
                  const severity = record.severity?.trim();
                  const inVenue = record.exitUtc == null && !record.exitLocal;
                  return <tr key={`${record.personId ?? name}-${record.entryUtc ?? index}-${index}`}>
                    <td><div className="visitor-cell"><span className="visitor-avatar" aria-hidden="true">{initials(name)}</span><span className="visitor-name-wrap"><strong>{name}</strong><small>{record.zoneName ?? record.zoneId ?? "Venue visitor"}</small></span></div></td>
                    <td><span className={gender ? "gender-value" : "gender-unavailable"} title={!gender ? "Gender is not included in this API record" : undefined}>{gender || "—"}</span></td>
                    <td>{severity ? <span className={`entry-severity ${severityClass(severity)}`}>{severity}</span> : <span className="gender-unavailable">—</span>}</td>
                    <td><span className="entry-time">{formatLocalDateTime(record.entryLocal, record.entryUtc, selectedSite?.timezone)}</span></td>
                    <td>{inVenue ? <span className="inside-badge"><i/>Still inside</span> : <span className="entry-time">{formatLocalDateTime(record.exitLocal, record.exitUtc, selectedSite?.timezone)}</span>}</td>
                    <td><span className="dwell-value">{inVenue && record.dwellMinutes == null ? "In progress" : formatDwell(record.dwellMinutes)}</span></td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
          <div className="entries-pagination"><div className="pagination-summary">Showing <strong>{firstRecord}–{lastRecord}</strong> of <strong>{totalRecords.toLocaleString()}</strong> visitors</div><div className="pagination-actions"><label className="page-size-select"><span>Rows</span><select value={pageSize} onChange={(event) => changePageSize(Number(event.target.value))} aria-label="Rows per page">{PAGE_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size}</option>)}</select></label><span className="page-count">Page <strong>{totalPages ? pageNumber : 0}</strong> of <strong>{totalPages}</strong></span><button className="page-button" onClick={() => changePage(Math.max(1, pageNumber - 1))} disabled={loading || pageNumber <= 1} aria-label="Previous page">‹</button><button className="page-button" onClick={() => changePage(Math.min(totalPages, pageNumber + 1))} disabled={loading || pageNumber >= totalPages} aria-label="Next page">›</button></div></div>
        </section>

        <footer className="dashboard-footer"><span>© 2026 Kloudspot · Crowd Management</span><span>{selectedSite?.timezone ?? "Times shown in venue local time"}</span></footer>
      </div>
    </main>
  </div>;
}
