import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import Dashboard from "./dashboard";

export default function OverviewPage() {
  return <Suspense fallback={<div className="dashboard-loading" role="status">Loading your venue overview…</div>}><AuthenticatedDashboard /></Suspense>;
}

async function AuthenticatedDashboard() {
  const session = (await cookies()).get("cm_session");
  if (!session) redirect("/");
  return <Dashboard />;
}
