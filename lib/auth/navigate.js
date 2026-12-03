/**
 * Client-side "go to the next page" after sign-in or setup. Route Handlers
 * (e.g. /api/sso/authorize, which redirects to StudyArena) need a full page
 * load; everything else uses the app router.
 */
export function goTo(router, href) {
  if (href.startsWith("/api/")) {
    window.location.assign(href);
    return;
  }
  router.push(href);
  router.refresh();
}
