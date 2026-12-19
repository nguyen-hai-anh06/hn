import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "hn — Gọi tên, thấy muôn loài",
    short_name: "hn",
    description:
      "Từ điển sinh vật học trực quan phong cách Đương đại Việt Nam — gọi tên bằng chữ hoặc giọng nói để khám phá hình ảnh và tri thức tự nhiên.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#FAF6EE",
    theme_color: "#C83E2B",
    lang: "vi",
    categories: ["education", "reference", "books"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
