//src\middleware.ts
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import createIntlMiddleware from "next-intl/middleware";
import { NextResponse } from "next/server";

import { defaultLocale, LOCALE_COOKIE_NAME, locales } from "@/lib/locale";
import { applyReferralAttributionCookie } from "@/features/referrals/lib/apply-referral-attribution-cookie";
import { shouldNoIndexPath } from "@/features/app/metadata/should-no-index-path";

function applyNoIndexHeader(response: NextResponse, pathname: string) {
  if (shouldNoIndexPath(pathname)) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
}

const isPublicRoute = createRouteMatcher([
  "/",
  "/:locale",
  "/:locale/sign-in(.*)",
  "/:locale/sign-up(.*)",
  "/:locale/r/:code",
  "/:locale/under-construction",
  "/:locale/styleguide(.*)",
  "/:locale/pricing",
  "/:locale/faq",
  "/:locale/contact",
  "/:locale/security",
  "/:locale/status",
  "/:locale/legal(.*)",
  "/:locale/wycena(.*)",
  "/:locale/estimate-request(.*)",
  "/api/health",
  "/api/public/voice-intake",
  "/api/public/estimate-requests",
  "/api/public/request-attachments/upload",
  "/api/public/request-attachments/(.*)",
  "/api/v1/public/(.*)",
  // Stripe webhooks authenticate via signature, not Clerk session.
  "/api/webhooks/stripe",
]);

export default clerkMiddleware(async (auth, request) => {
  const { pathname } = request.nextUrl;

  // API routes are not locale-prefixed; skip next-intl to avoid /pl/api/* redirects.
  if (pathname.startsWith("/api")) {
    // Client API (tRPC) enforces auth in its own layer via requireApiUser(),
    // returning a clean 401 JSON instead of a middleware redirect/404. Clerk
    // still parses the cookie/Bearer token here, so the handler can resolve
    // the caller.
    if (pathname.startsWith("/api/trpc")) {
      return;
    }
    // Integration Platform Public API authenticates via workspace API keys.
    if (pathname.startsWith("/api/v1/public")) {
      return;
    }
    if (!isPublicRoute(request)) {
      await auth.protect();
    }
    return;
  }

  // Use redirectToSignIn for pages - auth.protect() can return 404 for RSC flight
  // requests during client navigations to /dashboard/[workspaceSlug] (Next.js 16).
  if (!isPublicRoute(request)) {
    const { userId, redirectToSignIn } = await auth();
    if (!userId) {
      return redirectToSignIn({ returnBackUrl: request.url });
    }
  }

  const intlMiddleware = createIntlMiddleware({
    locales: [...locales],
    defaultLocale,
    localePrefix: "always",
    localeDetection: request.cookies.has(LOCALE_COOKIE_NAME),
  });

  const intlResponse = intlMiddleware(request);

  // If intlMiddleware issues a redirect (e.g. / → /pl/), honour it without modification.
  if (intlResponse.status >= 300 && intlResponse.status < 400) {
    applyReferralAttributionCookie(request, intlResponse);
    return intlResponse;
  }

  // For non-redirect responses, inject the current pathname into the request headers
  // so that Server Components (layouts) can read it via headers('x-pathname').
  // This allows the outer (dashboard) layout to extract the workspace slug from the URL
  // without Next.js passing it as a dynamic param.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", request.nextUrl.pathname);
  const response = NextResponse.next({ request: { headers: requestHeaders } });

  // Forward any cookies the intlMiddleware set (e.g. the locale preference cookie).
  intlResponse.cookies.getAll().forEach(({ name, value, ...options }) => {
    response.cookies.set(name, value, options);
  });

  applyReferralAttributionCookie(request, response);
  applyNoIndexHeader(response, pathname);

  return response;
});

export const config = {
  matcher: [
    // sitemap.xml and robots.txt are app metadata routes at the root: without the exclusion,
    // next-intl redirects them to /pl/... and Clerk then sends crawlers to sign-in.
    "/((?!_next|sitemap\\.xml|robots\\.txt|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};

