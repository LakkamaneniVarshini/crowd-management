import { cookies } from "next/headers";
import { NextResponse } from "next/server";

function readClaims(token: string): Record<string, unknown> | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function firstString(source: Record<string, unknown> | null, keys: string[]) {
  if (!source) return null;
  for (const key of keys) if (typeof source[key] === "string" && source[key]) return source[key] as string;
  return null;
}

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get("cm_session")?.value;
  if (!token) return NextResponse.json({ error: "Your session has expired. Please sign in again." }, { status: 401 });

  const claims = readClaims(token);
  const emailCookie = cookieStore.get("cm_user")?.value;
  let savedEmail: string | null = null;
  try { savedEmail = emailCookie ? decodeURIComponent(emailCookie) : null; } catch { savedEmail = null; }
  const email = firstString(claims, ["email", "upn"]) ?? savedEmail;
  const name = firstString(claims, ["name", "fullName", "displayName", "preferred_username", "username", "userName"]);
  const subject = firstString(claims, ["sub"]);

  return NextResponse.json({ displayName: name ?? email ?? subject ?? "Signed in user", email });
}
