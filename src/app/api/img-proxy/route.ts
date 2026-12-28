import { NextRequest, NextResponse } from "next/server";

const ALLOWED_HOSTS = [
  "drive.google.com",
  "lh3.googleusercontent.com",
  "storage.googleapis.com",
];

function isAllowed(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return ALLOWED_HOSTS.some((h) => hostname === h || hostname.endsWith("." + h));
  } catch {
    return false;
  }
}

const UPSTREAM_INIT: RequestInit = {
  headers: { "User-Agent": "Mozilla/5.0 (compatible; BoranaB2B/1.0)" },
  redirect: "follow",
};

/** True for a lossless WebP (what Drive makes from a PNG) with no transparency. */
function isOpaqueLosslessWebp(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 25) return false;
  const b = new Uint8Array(buffer, 0, 25);
  const tag = String.fromCharCode(...b.subarray(8, 16));
  return tag === "WEBPVP8L" && (b[24] & 0x10) === 0;
}

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("url");
  if (!raw) return new NextResponse("Missing url", { status: 400 });

  let url: string;
  try {
    url = decodeURIComponent(raw);
  } catch {
    return new NextResponse("Invalid url", { status: 400 });
  }

  if (!isAllowed(url)) {
    return new NextResponse("Host not allowed", { status: 403 });
  }

  // Ask Drive for WebP: same dimensions, noticeably smaller than its JPEG/PNG.
  url = url.replace(
    /^(https:\/\/drive\.google\.com\/thumbnail\?.*\bsz=w\d+)$/,
    "$1-rw",
  );

  try {
    const upstream = await fetch(url, UPSTREAM_INIT);

    if (!upstream.ok) {
      return new NextResponse("Upstream error", { status: 502 });
    }

    let contentType = upstream.headers.get("content-type") ?? "image/jpeg";
    let buffer = await upstream.arrayBuffer();

    // PNG uploads come back lossless and ~10x heavier than needed; a
    // high-quality JPEG looks the same. Keep the original if this fails.
    if (url.endsWith("-rw") && isOpaqueLosslessWebp(buffer)) {
      const jpeg = await fetch(url.replace(/-rw$/, "-rj-l90"), UPSTREAM_INIT).catch(() => null);
      if (jpeg?.ok && jpeg.headers.get("content-type") === "image/jpeg") {
        const smaller = await jpeg.arrayBuffer().catch(() => null);
        if (smaller && smaller.byteLength < buffer.byteLength) {
          buffer = smaller;
          contentType = "image/jpeg";
        }
      }
    }

    return new NextResponse(buffer, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control":
          // s-maxage lets the CDN keep a copy; without it every new visitor
          // waited for Google Drive.
          "public, max-age=86400, s-maxage=2592000, stale-while-revalidate=604800",
      },
    });
  } catch {
    return new NextResponse("Proxy error", { status: 502 });
  }
}
