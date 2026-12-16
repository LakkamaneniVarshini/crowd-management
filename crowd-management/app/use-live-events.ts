"use client";

import { useEffect, useRef, useState } from "react";

export type LiveAlert = {
  id: string;
  person: string;
  action: string;
  zone: string;
  site: string;
  severity: string;
  time: number;
};

export function socketData(event: unknown): Record<string, unknown> | null {
  if (typeof event !== "object" || event === null) return null;
  const root = event as Record<string, unknown>;
  for (const key of ["data", "payload", "detail", "alert"]) {
    const nested = root[key];
    if (typeof nested === "object" && nested !== null && !Array.isArray(nested)) {
      return { ...root, ...(nested as Record<string, unknown>) };
    }
  }
  return root;
}

function parseMessage(event: MessageEvent<string>): unknown {
  try { return JSON.parse(event.data) as unknown; } catch { return null; }
}

function eventTimestamp(data: Record<string, unknown>) {
  const value = data.ts ?? data.timestamp ?? data.eventTime ?? data.createdAt ?? data.entryUtc;
  if (typeof value === "number" && Number.isFinite(value)) return value < 1e12 ? value * 1000 : value;
  if (typeof value === "string") {
    const parsed = /^\d+$/.test(value) ? Number(value) : Date.parse(value);
    if (Number.isFinite(parsed)) return parsed < 1e12 ? parsed * 1000 : parsed;
  }
  return Date.now();
}

export function useLiveEvents(siteId: string, onOccupancy?: (event: unknown) => void) {
  const [connected, setConnected] = useState(false);
  const [alertState, setAlertState] = useState<{ siteId: string; alerts: LiveAlert[] }>({ siteId: "", alerts: [] });
  const siteIdRef = useRef(siteId);
  const onOccupancyRef = useRef(onOccupancy);

  useEffect(() => {
    siteIdRef.current = siteId;
    onOccupancyRef.current = onOccupancy;
  }, [siteId, onOccupancy]);

  useEffect(() => {
    const stream = new EventSource("/api/live-events");
    stream.addEventListener("status", (message: MessageEvent<string>) => {
      const status = parseMessage(message);
      if (typeof status === "object" && status !== null && "connected" in status) setConnected(Boolean(status.connected));
    });
    stream.addEventListener("error", () => setConnected(false));
    stream.addEventListener("live_occupancy", (message: MessageEvent<string>) => {
      const event = parseMessage(message);
      const data = socketData(event);
      if (data?.siteId && siteIdRef.current && String(data.siteId) !== siteIdRef.current) return;
      onOccupancyRef.current?.(event);
    });
    stream.addEventListener("alert", (message: MessageEvent<string>) => {
      const event = parseMessage(message);
      const data = socketData(event);
      if (!data || (data.siteId && siteIdRef.current && String(data.siteId) !== siteIdRef.current)) return;
      const rawAction = String(data.action ?? data.actionType ?? data.direction ?? data.type ?? "movement").trim();
      const normalizedAction = rawAction.toLowerCase();
      const action = ["entry", "entered", "enter", "in", "inbound"].includes(normalizedAction)
        ? "Entered"
        : ["exit", "exited", "leave", "left", "out", "outbound"].includes(normalizedAction)
          ? "Exited"
          : rawAction || "Movement";
      const alert: LiveAlert = {
        id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        person: String(data.personName ?? data.visitorName ?? data.name ?? "Visitor"),
        action,
        zone: String(data.zoneName ?? data.zone ?? data.zoneId ?? "Zone activity"),
        site: String(data.siteName ?? data.site ?? data.siteId ?? "Current site"),
        severity: String(data.severity ?? "info"),
        time: eventTimestamp(data),
      };
      setAlertState((current) => {
        const currentSiteId = siteIdRef.current;
        const previous = current.siteId === currentSiteId ? current.alerts : [];
        return { siteId: currentSiteId, alerts: [alert, ...previous].slice(0, 6) };
      });
    });
    return () => stream.close();
  }, []);

  return { connected, alerts: alertState.siteId === siteId ? alertState.alerts : [] };
}
