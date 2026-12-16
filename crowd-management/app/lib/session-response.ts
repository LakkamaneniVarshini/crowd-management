import { NextResponse } from "next/server";

/** Return a sign-in response and remove the locally cached upstream credentials. */
export function expiredSessionResponse() {
  const response = NextResponse.json(
    { error: "Your session has expired. Please sign in again." },
    { status: 401 },
  );
  response.cookies.set("cm_session", "", { httpOnly: true, expires: new Date(0), path: "/", sameSite: "lax" });
  response.cookies.set("cm_user", "", { expires: new Date(0), path: "/", sameSite: "lax" });
  return response;
}
