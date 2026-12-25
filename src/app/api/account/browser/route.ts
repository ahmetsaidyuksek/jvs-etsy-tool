import { changeBrowserAccount } from "@/lib/auth/browser-accounts";

export async function POST(request: Request) {
  const revision = request.headers.get("x-jvs-browser");
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  // Next may normalize a loopback URL to localhost. Compare the browser's
  // origin with the actual request Host, including its port.
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const expected = url.protocol + "//" + host;
  if (!revision || !/^[a-f0-9]{64}$/.test(revision) ||
      (site && site !== "same-origin") || (origin ? origin !== expected : site !== "same-origin")) {
    return new Response(null, { status: 403 });
  }
  const action = request.headers.get("x-jvs-command") ?? "";
  const ref = request.headers.get("x-jvs-choice") ?? "";
  try {
    const destination = await changeBrowserAccount(revision, action, ref);
    if (!destination) return new Response(null, { status: 409 });
    return Response.json({ destination }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return new Response(null, { status: 503 });
  }
}
