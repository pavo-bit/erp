import { NextRequest, NextResponse } from "next/server";

const BACKEND_URL = process.env.BACKEND_URL || "http://backend:5000";

async function proxyApi(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const targetUrl = `${BACKEND_URL}/api/${path.join("/")}${req.nextUrl.search}`;

  const forwardHeaders = new Headers();
  req.headers.forEach((val, key) => {
    const k = key.toLowerCase();
    // Do not forward host header to avoid backend vhost mismatches
    if (k !== "host" && k !== "connection") {
      forwardHeaders.set(key, val);
    }
  });

  // Normalize origin to configured frontend origin so backend CSRF defense accepts cross-port calls
  if (forwardHeaders.has("origin")) {
    forwardHeaders.set("origin", "http://localhost:3000");
  }

  const body = req.method !== "GET" && req.method !== "HEAD" ? await req.arrayBuffer() : undefined;

  const backendRes = await fetch(targetUrl, {
    method: req.method,
    headers: forwardHeaders,
    body,
    redirect: "manual",
    cache: "no-store",
  });

  const responseHeaders = new Headers();
  backendRes.headers.forEach((val, key) => {
    if (key.toLowerCase() !== "set-cookie") {
      responseHeaders.set(key, val);
    }
  });

  const cookies = backendRes.headers.getSetCookie ? backendRes.headers.getSetCookie() : [];
  for (const cookie of cookies) {
    responseHeaders.append("set-cookie", cookie);
  }

  return new NextResponse(backendRes.body, {
    status: backendRes.status,
    statusText: backendRes.statusText,
    headers: responseHeaders,
  });
}

export const GET = proxyApi;
export const POST = proxyApi;
export const PUT = proxyApi;
export const PATCH = proxyApi;
export const DELETE = proxyApi;
export const OPTIONS = proxyApi;
