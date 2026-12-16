import { NextRequest, NextResponse } from "next/server";

const LOGIN_URL = "https://hiring-dev.internal.kloudspot.com/api/auth/login";

function findToken(payload: unknown, depth = 0): string | undefined {
  if (typeof payload === "string") {
    const token = payload.trim();
    return token.split(".").length === 3 ? token : undefined;
  }
  if (depth > 2 || typeof payload !== "object" || payload === null) return undefined;
  const object = payload as Record<string, unknown>;
  for (const key of ["token", "accessToken", "access_token", "jwt"]) {
    if (typeof object[key] === "string" && object[key]) return object[key] as string;
  }
  for (const key of ["data", "result", "auth"]) {
    const token = findToken(object[key], depth + 1);
    if (token) return token;
  }
  return undefined;
}

export async function POST(request: NextRequest) {
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter a valid email and password." }, { status: 400 });
  }

  if (typeof input !== "object" || input === null || !("email" in input) || !("password" in input)) {
    return NextResponse.json({ error: "Enter a valid email and password." }, { status: 400 });
  }
  const { email, password, remember } = input as { email: unknown; password: unknown; remember?: unknown };
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return NextResponse.json({ error: "Enter a valid email and password." }, { status: 400 });
  }

  try {
    const upstream = await fetch(LOGIN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ email: email.trim(), password }),
      cache: "no-store",
    });

    let payload: unknown;
    const responseText = await upstream.text();
    try {
      payload = JSON.parse(responseText);
    } catch {
      payload = responseText.trim();
    }

    if (!upstream.ok) {
      const message = typeof payload === "object" && payload !== null && "errorMessage" in payload && typeof payload.errorMessage === "string"
        ? payload.errorMessage
        : upstream.status === 401
          ? "The email or password you entered is incorrect."
          : "Sign-in is temporarily unavailable. Please try again.";
      return NextResponse.json({ error: message }, { status: upstream.status });
    }

    const token = findToken(payload);

    if (!token) {
      return NextResponse.json({ error: "The sign-in service returned an unexpected response." }, { status: 502 });
    }

    const response = NextResponse.json({ ok: true });
    response.cookies.set("cm_session", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      ...(remember === true ? { maxAge: 60 * 60 * 24 * 14 } : {}),
    });
    response.cookies.set("cm_user", encodeURIComponent(email.trim()), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      ...(remember === true ? { maxAge: 60 * 60 * 24 * 14 } : {}),
    });
    return response;
  } catch {
    return NextResponse.json({ error: "We couldn’t reach the sign-in service. Please try again." }, { status: 502 });
  }
}
