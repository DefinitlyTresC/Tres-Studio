// Era-1 links: /project.html?id=<slug>  →  /project/<slug>   (no id → /)
// Cloudflare Pages' _redirects cannot match query strings, so this small
// function does it. On Netlify the same rules live in netlify.toml.
export function onRequest({ request }) {
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const to = id ? "/project/" + encodeURIComponent(id) : "/";
  return Response.redirect(new URL(to, url.origin).toString(), 301);
}
