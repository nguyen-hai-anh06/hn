import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { WorkspaceShell } from "@/components/workspace/WorkspaceShell";
import { fetchAnimalBySlugServer } from "@/lib/server-api";
import type { LookupResponse } from "@/types/animal";

interface AnimalPageProps {
  params: Promise<{ slug: string }>;
}

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "http://localhost:3000";

export async function generateMetadata({ params }: AnimalPageProps): Promise<Metadata> {
  const { slug } = await params;
  const animal = await fetchAnimalBySlugServer(slug);

  if (!animal) {
    return {
      title: "Không tìm thấy loài vật — hn",
      description: "Loài vật bạn tìm chưa có trong hệ thống hn — Gọi tên, thấy muôn loài.",
    };
  }

  const titleName = animal.english_name
    ? `${animal.canonical_name_vi} (${animal.english_name})`
    : animal.canonical_name_vi;
  const title = `${titleName} — hn`;
  const description =
    animal.short_description_vi ||
    `Xem hình ảnh thực tế và thông tin ngắn gọn về ${animal.canonical_name_vi} trên hn.`;
  const primaryImg = animal.images[0]?.url;
  const canonicalUrl = `${SITE_URL}/animal/${animal.slug}`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      type: "article",
      locale: "vi_VN",
      siteName: "hn — Gọi tên, thấy muôn loài",
      images: primaryImg
        ? [
            {
              url: primaryImg,
              alt: `Hình ảnh của ${animal.canonical_name_vi}`,
            },
          ]
        : [],
    },
    twitter: {
      card: primaryImg ? "summary_large_image" : "summary",
      title,
      description,
      images: primaryImg ? [primaryImg] : [],
    },
  };
}

export default async function AnimalDetailPage({ params }: AnimalPageProps) {
  const { slug } = await params;
  const animal = await fetchAnimalBySlugServer(slug);

  if (!animal) {
    notFound();
  }

  const initialResult: LookupResponse = {
    result_type: animal.entity_type,
    query: animal.canonical_name_vi,
    detected_lang: "vi",
    cache_hit: true,
    animal,
  };

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: animal.canonical_name_vi,
    alternativeHeadline: animal.english_name || undefined,
    description: animal.short_description_vi || undefined,
    image: animal.images[0]?.url || undefined,
    mainEntityOfPage: `${SITE_URL}/animal/${animal.slug}`,
    about: animal.scientific_name
      ? {
          "@type": "Thing",
          name: animal.canonical_name_vi,
          alternateName: animal.scientific_name,
        }
      : undefined,
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <WorkspaceShell initialResult={initialResult} />
    </>
  );
}
