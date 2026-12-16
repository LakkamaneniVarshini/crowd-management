"use client";

import { useEffect, useState } from "react";
import LogoutMenu from "./logout-menu";
import type { LiveAlert } from "./use-live-events";

function severityClass(severity: string) {
  const normalized = severity.toLowerCase();
  if (normalized.includes("high") || normalized.includes("critical")) return "severity-high";
  if (normalized.includes("medium") || normalized.includes("warning")) return "severity-medium";
  return "severity-low";
}

function Icon({ name }: { name: "bell" | "pin" }) {
  return <svg className="dash-icon" viewBox="0 0 24 24" aria-hidden="true">{name === "bell" ? <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></> : <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>}</svg>;
}

export default function DashboardHeader({ title, connected, alerts }: { title: string; connected: boolean; alerts: LiveAlert[] }) {
  const [alertsOpen, setAlertsOpen] = useState(false);

  useEffect(() => {
    if (!alertsOpen) return;
    const previousBodyOverflow = document.body.style.overflow;
    const previousRootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setAlertsOpen(false); };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousRootOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [alertsOpen]);

  return <>
    <header className="dash-topbar">
      <div className="breadcrumb"><span>Workspace</span><b>/</b><strong>{title}</strong></div>
      <div className="topbar-right">
        <span className={`connection-status ${connected ? "online" : ""}`}><i/>{connected ? "Live updates on" : "Live updates offline"}</span>
        <div className="alert-menu-wrap"><button className="notification-button" aria-label={`${alerts.length} recent alerts`} aria-expanded={alertsOpen} aria-controls="alerts-drawer" onClick={() => setAlertsOpen(true)}><Icon name="bell"/>{alerts.length > 0 && <span className="notification-count">{alerts.length}</span>}</button></div>
        <span className="topbar-divider"/><LogoutMenu key={title}/>
      </div>
    </header>
    {alertsOpen && <div className="alerts-overlay" onClick={() => setAlertsOpen(false)}><section id="alerts-drawer" className="alerts-drawer" role="dialog" aria-modal="true" aria-labelledby="alerts-title" onClick={(event) => event.stopPropagation()}>
      <header className="alerts-drawer-header"><h2 id="alerts-title">Alerts</h2><button type="button" aria-label="Close alerts" onClick={() => setAlertsOpen(false)}>×</button></header>
      <div className="alerts-drawer-list">{alerts.length ? alerts.map((alert, index) => <article className={`alerts-drawer-card ${index === 0 ? "latest" : ""}`} key={alert.id}>
        <div className="alerts-card-date">{new Intl.DateTimeFormat("en", { month: "long", day: "2-digit", year: "numeric" }).format(alert.time)} <time>{new Intl.DateTimeFormat("en", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(alert.time)}</time></div>
        <strong className="alerts-card-title">{alert.person} {alert.action}</strong>
        <div className="alerts-card-footer"><span className="alerts-card-zone"><Icon name="pin"/>{alert.zone}</span><span className={`alerts-card-severity ${severityClass(alert.severity)}`}>{alert.severity}</span></div>
      </article>) : <div className="alerts-drawer-empty">{connected ? "No alerts yet. New zone activity will appear here." : "Alerts will appear here when the live venue stream connects."}</div>}</div>
    </section></div>}
  </>;
}
