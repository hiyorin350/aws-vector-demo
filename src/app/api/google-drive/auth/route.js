import { NextResponse } from "next/server";
import {
  createGoogleDriveAuthUrl,
  createGoogleDriveOauthState,
} from "@/lib/google-drive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const state = createGoogleDriveOauthState();
    const authUrl = createGoogleDriveAuthUrl({
      requestUrl: request.url,
      state,
    });

    const response = NextResponse.redirect(authUrl);
    response.cookies.set("google_drive_oauth_state", state, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 10,
    });
    return response;
  } catch (error) {
    const url = new URL("/", request.url);
    url.searchParams.set("googleDrive", "error");
    url.searchParams.set("message", error.message);
    return NextResponse.redirect(url);
  }
}
