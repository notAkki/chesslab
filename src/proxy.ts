import { NextResponse, type NextRequest } from "next/server";
import { linkInPath } from "@/lib/review/sharedLink";

/** Opens a Chess.com or Lichess URL pasted after the workspace address. */
export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const link = linkInPath(pathname + search);
  if (!link) return NextResponse.next();
  return NextResponse.redirect(new URL(`/?game=${encodeURIComponent(link)}`, req.url), 307);
}

export const config = {
  matcher: ["/(https?:.*)", "/((?:www\\.|m\\.)?(?:chess\\.com|lichess\\.org)(?:/.*)?)"],
};
