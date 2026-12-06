// Era-1 links: /category.html?cat=lab → /lab; any other cat, or none → /work.
// Cloudflare Pages' _redirects cannot match query strings, so this small
// function does it. On Netlify the same rules live in netlify.toml.
export function onRequest({ request }) {
  const url = new URL(request.url);
  const to = url.searchParams.get("cat") === "lab" ? "/lab" : "/work";
  return Response.redirect(new URL(to, url.origin).toString(), 301);
}
