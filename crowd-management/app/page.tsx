"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

function CrowdMark() {
  return (
    <svg viewBox="0 0 42 42" aria-hidden="true" className="brand-mark">
      <path d="M21 3.5 36.2 12v18L21 38.5 5.8 30V12L21 3.5Z" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M13 25.5v-4.1a2.4 2.4 0 0 1 4.8 0v4.1m2.8 0v-8.4a2.4 2.4 0 0 1 4.8 0v8.4m2.8 0v-2.7a2.4 2.4 0 0 1 4.8 0v2.7" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2.4" />
    </svg>
  );
}

function EyeIcon({ visible }: { visible: boolean }) {
  return visible ? (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 10.7a2 2 0 0 0 2.7 2.7"/><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5 0 8.5 4.5 9.5 7-.4 1-1.2 2.3-2.4 3.5M6.2 6.3C4.2 7.7 3 9.5 2.5 12c.7 1.8 3.8 7 9.5 7 1 0 2-.2 2.8-.5"/></svg>
  ) : (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z"/><circle cx="12" cy="12" r="3"/></svg>
  );
}

export default function Home() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password, remember }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || "We couldn’t sign you in. Check your details and try again.");
        return;
      }
      router.push("/overview");
    } catch {
      setError("We couldn’t reach the sign-in service. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-visual" aria-label="Crowd insights overview">
        <div className="visual-grid" />
        <div className="visual-topline"><a className="brand" href="#home"><CrowdMark /><span>kloudspot</span></a><span className="top-badge"><i /> LIVE INTELLIGENCE</span></div>
        <div className="visual-copy"><p className="eyebrow"><span /> SMARTER SPACES START HERE</p><h1>See the flow.<br/><em>Shape the</em> experience.</h1><p className="visual-description">One clear view of every space, every moment, every movement.</p></div>
        <div className="insight-card" aria-hidden="true">
          <div className="insight-heading"><div><span className="card-kicker">LIVE OCCUPANCY</span><strong>Visitor flow</strong></div><span className="live-pill"><i /> Live</span></div>
          <div className="chart-summary"><strong>1,284</strong><span>people in venue <b>↗ 8.2%</b></span></div>
          <svg className="flow-chart" viewBox="0 0 500 125" preserveAspectRatio="none"><defs><linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#43e0bd" stopOpacity=".24"/><stop offset="1" stopColor="#43e0bd" stopOpacity="0"/></linearGradient></defs><path d="M0 100 C28 94 37 80 62 88S95 65 119 76 147 65 171 70 202 34 229 48 257 60 282 47 305 58 330 43 359 53 381 32 411 44 433 21 460 34 480 18 500 12 V125 H0Z" fill="url(#chartFill)"/><path d="M0 100 C28 94 37 80 62 88S95 65 119 76 147 65 171 70 202 34 229 48 257 60 282 47 305 58 330 43 359 53 381 32 411 44 433 21 460 34 480 18 500 12" fill="none" stroke="#43e0bd" strokeWidth="3" vectorEffect="non-scaling-stroke"/></svg>
          <div className="chart-axis"><span>9:00 AM</span><span>11:00 AM</span><span>1:00 PM</span><span>3:00 PM</span><span>NOW</span></div>
        </div>
        <div className="visual-foot"><span>BUILT FOR PEOPLE. DESIGNED FOR PLACES.</span><span>01 — 03</span></div>
      </section>

      <section className="login-panel" id="home">
        <div className="mobile-brand"><a className="brand" href="#home"><CrowdMark /><span>kloudspot</span></a></div>
        <div className="login-inner">
          <div className="login-heading"><div className="welcome-icon"><CrowdMark /></div><p className="eyebrow">WELCOME BACK</p><h2>Good to see you.</h2><p className="login-subtitle">Sign in to your workspace to continue.</p></div>
          <form className="login-form" onSubmit={handleSubmit}>
            <label htmlFor="email">Work email</label>
            <div className="input-wrap"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></svg><input id="email" name="email" type="email" autoComplete="username" placeholder="you@company.com" value={email} onChange={(event) => setEmail(event.target.value)} required /></div>
            <div className="password-label"><label htmlFor="password">Password</label><a href="mailto:support@kloudspot.com?subject=Password%20reset">Forgot password?</a></div>
            <div className="input-wrap"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/></svg><input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(event) => setPassword(event.target.value)} required /><button className="password-toggle" type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}><EyeIcon visible={showPassword}/></button></div>
            <label className="remember-row"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)}/><span className="custom-check"/>Keep me signed in</label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="submit-button" type="submit" disabled={submitting}>{submitting ? <><span className="spinner"/>Signing in…</> : <>Sign in <span aria-hidden="true">→</span></>}</button>
          </form>
          <div className="secure-note"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z"/><path d="m9 12 2 2 4-4"/></svg><span>Your workspace is protected with secure encryption.</span></div>
        </div>
        <footer className="login-footer"><span>© 2026 Kloudspot. All rights reserved.</span><a href="mailto:support@kloudspot.com">Need help?</a></footer>
      </section>
    </main>
  );
}
