import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_DEMO = process.env.NEXT_PUBLIC_DEMO === "1";
/** Link checkers and previews in mail and chat applications keep no cookie: a session redirect would send them in circles. */
const ROBOT = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|slack|telegram|skype/i;

/** Sends visitors without a session to the login page. The project presentation is public. The API checks the token itself on every call.
 * The online demo opens a session at once instead, so a shared link leads straight to the page. */
export function proxy(request: NextRequest) {
  if (request.cookies.has("beautyops_session")) return NextResponse.next();
  // They get the page without its data: the API still refuses every call without a session.
  if (PUBLIC_DEMO && (request.method !== "GET" || ROBOT.test(request.headers.get("user-agent") ?? ""))) return NextResponse.next();
  const url = new URL(PUBLIC_DEMO ? "/api/auth/demo" : "/login", request.url);
  if (request.nextUrl.pathname !== "/") url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!api|login|presentation|photos|_next|icon.svg).*)"] };
