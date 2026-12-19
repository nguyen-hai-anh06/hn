import { NextRequest, NextResponse } from "next/server";
import { isAllowedMediaUrl } from "@/lib/media-proxy";

const MAX_BYTES = 12 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const UPSTREAM_USER_AGENT = "hn-animal-encyclopedia/1.0 (https://hn.app; contact@hn.app)";

async function fetchAllowlistedImage(targetUrl: string): Promise<Response | null> {
  let currentUrl = targetUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isAllowedMediaUrl(currentUrl)) {
      return null;
    }

    const resp = await fetch(currentUrl, {
      method: "GET",
      redirect: "manual",
      headers: {
        "User-Agent": UPSTREAM_USER_AGENT,
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
      },
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(10000),
    });

    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get("location");
      if (!location) return null;
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    return resp;
  }

  return null;
}

export async function GET(request: NextRequest) {
  const target = request.nextUrl.searchParams.get("url")?.trim() ?? "";
  if (!target || !isAllowedMediaUrl(target)) {
    return NextResponse.json({ error: "Invalid media URL" }, { status: 400 });
  }

  try {
    const upstream = await fetchAllowlistedImage(target);
    if (!upstream || !upstream.ok) {
      return NextResponse.json(
        { error: "Upstream media unavailable" },
        { status: upstream?.status && upstream.status >= 400 ? upstream.status : 502 }
      );
    }

    const contentType = upstream.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
    if (!contentType || !contentType.startsWith("image/")) {
      return NextResponse.json({ error: "Unsupported media type" }, { status: 415 });
    }

    const contentLength = Number(upstream.headers.get("content-length") ?? "0");
    if (contentLength > MAX_BYTES) {
      return NextResponse.json({ error: "Media file too large" }, { status: 413 });
    }

    const buffer = await upstream.arrayBuffer();
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) {
      return NextResponse.json({ error: "Invalid media size" }, { status: 413 });
    }

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Failed to fetch media" }, { status: 502 });
  }
}
