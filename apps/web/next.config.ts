import type { NextConfig } from "next";

const r2RemotePatterns: { protocol: "https"; hostname: string }[] = [
  { protocol: "https", hostname: "*.r2.dev" },
];

const r2Base = process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL;
if (r2Base) {
  try {
    const r2Host = new URL(r2Base).hostname;
    if (r2Host) {
      r2RemotePatterns.push({ protocol: "https", hostname: r2Host });
    }
  } catch {
    // ignore malformed R2 URL
  }
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  htmlLimitedBots: /.*/,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "upload.wikimedia.org" },
      { protocol: "https", hostname: "thumb.wikimedia.org" },
      { protocol: "https", hostname: "inaturalist-open-data.s3.amazonaws.com" },
      { protocol: "https", hostname: "static.inaturalist.org" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "images.pexels.com" },
      ...r2RemotePatterns,
    ],
  },
};

export default nextConfig;
