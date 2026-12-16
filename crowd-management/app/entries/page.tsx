import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import CrowdEntries from "./crowd-entries";

export const metadata: Metadata = { title: "Crowd entries | Kloudspot" };

export default function EntriesPage() {
  return <Suspense fallback={<div className="dashboard-loading" role="status">Loading visitor entries…</div>}><AuthenticatedEntries /></Suspense>;
}

async function AuthenticatedEntries() {
  const session = (await cookies()).get("cm_session");
  if (!session) redirect("/");
  return <CrowdEntries />;
}
