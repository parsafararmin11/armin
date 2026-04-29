export const config = {
  runtime: "edge",
};

const UPSTREAM_BASE = (process.env.UPSTREAM_HOST || "").replace(/\/$/, "");

const HOP_BY_HOP_HEADERS = new Set([
  "host",
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "forwarded",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-forwarded-port",
]);

export default async function relayHandler(request) {
  if (!UPSTREAM_BASE) {
    return new Response(
      "Misconfigured: UPSTREAM_HOST is not set",
      { status: 500 }
    );
  }

  try {
    const slashIndex = request.url.indexOf("/", 8);

    const destinationUrl =
      slashIndex === -1
        ? `${UPSTREAM_BASE}/`
        : `${UPSTREAM_BASE}${request.url.slice(slashIndex)}`;

    const outgoingHeaders = new Headers();
    let forwardedIp = null;

    for (const [headerKey, headerValue] of request.headers) {
      if (
        HOP_BY_HOP_HEADERS.has(headerKey) ||
        headerKey.startsWith("x-vercel-")
      ) {
        continue;
      }

      if (headerKey === "x-real-ip") {
        forwardedIp = headerValue;
        continue;
      }

      if (headerKey === "x-forwarded-for") {
        if (!forwardedIp) forwardedIp = headerValue;
        continue;
      }

      outgoingHeaders.set(headerKey, headerValue);
    }

    if (forwardedIp) {
      outgoingHeaders.set("x-forwarded-for", forwardedIp);
    }

    const httpMethod = request.method;
    const shouldIncludeBody =
      httpMethod !== "GET" && httpMethod !== "HEAD";

    const upstreamResponse = await fetch(destinationUrl, {
      method: httpMethod,
      headers: outgoingHeaders,
      body: shouldIncludeBody ? request.body : undefined,
      duplex: "half",
      redirect: "manual",
    });

    return upstreamResponse;
  } catch (error) {
    console.error("relay error:", error);

    return new Response(
      "Bad Gateway: Tunnel Failed",
      { status: 502 }
    );
  }
}
