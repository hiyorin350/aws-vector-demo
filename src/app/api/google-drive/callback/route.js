import { NextResponse } from "next/server";
import { exchangeGoogleDriveCode } from "@/lib/google-drive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function redirectToHome(request, status, message = "") {
  const url = new URL("/", request.url);
  url.searchParams.set("googleDrive", status);
  if (message) {
    url.searchParams.set("message", message);
  }
  return url;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const code = String(searchParams.get("code") || "").trim();
  const state = String(searchParams.get("state") || "").trim();
  const error = String(searchParams.get("error") || "").trim();
  const expectedState = request.cookies.get("google_drive_oauth_state")?.value || "";

  const cleanupRedirect = (url) => {
    const response = NextResponse.redirect(url);
    response.cookies.set("google_drive_oauth_state", "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return response;
  };

  if (error) {
    return cleanupRedirect(
      redirectToHome(request, "error", `Google returned an error: ${error}`)
    );
  }

  if (!code || !state || !expectedState || state !== expectedState) {
    return cleanupRedirect(
      redirectToHome(request, "error", "Google Drive OAuth state did not match.")
    );
  }

  try {
    await exchangeGoogleDriveCode({
      requestUrl: request.url,
      code,
    });

    return cleanupRedirect(redirectToHome(request, "connected"));
  } catch (caughtError) {
    return cleanupRedirect(
      redirectToHome(request, "error", caughtError.message)
    );
  }
}
