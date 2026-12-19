import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { ResultPanel } from "@/components/result/ResultPanel";
import type { AnimalDetail, LookupResponse } from "@/types/animal";

vi.mock("next/image", () => ({
  default: ({
    alt,
    src,
    className,
    sizes,
  }: React.ImgHTMLAttributes<HTMLImageElement> & {
    fill?: boolean;
    priority?: boolean;
    unoptimized?: boolean;
  }) => {
    // eslint-disable-next-line @next/next/no-img-element
    return <img alt={alt ?? ""} src={src} className={className} sizes={sizes} />;
  },
}));

function makeAnimal(overrides: Partial<AnimalDetail> = {}): AnimalDetail {
  return {
    id: "uuid-1",
    slug: "sao-la",
    canonical_name_vi: "Sao la",
    english_name: "Saola",
    scientific_name: "Pseudoryx nghetinhensis",
    entity_type: "extant_animal",
    regional_aliases: [
      { text: "Sao la", region: "north" },
      { text: "Dê rừng", region: "central" },
    ],
    short_description_vi: "Sao la là loài thú móng guốc cực kỳ quý hiếm tại dãy Trường Sơn.",
    fun_fact_vi: "Sao la được ví là Kỳ lân châu Á.",
    badges: {
      taxonomy_class_vi: "Động vật có vú",
      habitat_vi: "Rừng Trường Sơn",
      diet_vi: "Ăn cỏ lá",
      conservation_status: "CR",
      conservation_label_vi: "Cực kỳ nguy cấp (CR)",
      is_vietnam_endemic: true,
    },
    images: [
      {
        url: "https://upload.wikimedia.org/saola-1.jpg",
        thumbnail_url: "https://upload.wikimedia.org/saola-1-thumb.jpg",
        caption_vi: "Sao la ngoài tự nhiên",
        author: "WWF",
        license: "CC BY-SA 4.0",
        source_name: "wikimedia",
        source_page_url: "https://commons.wikimedia.org/wiki/File:Saola.jpg",
      },
      {
        url: "https://upload.wikimedia.org/saola-2.jpg",
        thumbnail_url: "https://upload.wikimedia.org/saola-2-thumb.jpg",
        caption_vi: "Ảnh phụ Sao la",
        author: "IUCN",
        license: "CC BY 4.0",
        source_name: "wikimedia",
        source_page_url: "https://commons.wikimedia.org/wiki/File:Saola2.jpg",
      },
    ],
    audio_clips: [],
    disambiguation_chips: [],
    ...overrides,
  };
}

describe("ResultPanel 7 UI states + Lightbox", () => {
  const noop = vi.fn();

  it("1. renders Empty State with Vietnamese CTA", () => {
    render(
      <ResultPanel
        result={null}
        isLoading={false}
        isSlowLoading={false}
        errorMessage={null}
        onRandom={noop}
        onRetry={noop}
        onSelectSuggestion={noop}
      />
    );
    expect(screen.getByText("Muôn loài hiện ra ngay trước mắt")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Khám phá một loài ngẫu nhiên/i })).toBeEnabled();
  });

  it("2. renders Loading Skeleton and slow lookup notice", () => {
    const { container } = render(
      <ResultPanel
        result={null}
        isLoading={true}
        isSlowLoading={true}
        errorMessage={null}
        onRandom={noop}
        onRetry={noop}
        onSelectSuggestion={noop}
      />
    );
    expect(container.querySelector(".hn-skeleton")).toBeInTheDocument();
    expect(screen.getByText("Đang tìm ảnh thực tế và tóm tắt thông tin...")).toBeInTheDocument();
  });

  it("3. renders extant_animal with dialects, badges, fun fact, and Lightbox keyboard navigation", () => {
    const resp: LookupResponse = {
      result_type: "extant_animal",
      query: "sao la",
      detected_lang: "vi",
      cache_hit: true,
      animal: makeAnimal(),
    };

    render(
      <ResultPanel
        result={resp}
        isLoading={false}
        isSlowLoading={false}
        errorMessage={null}
        onRandom={noop}
        onRetry={noop}
        onSelectSuggestion={noop}
      />
    );

    expect(screen.getByRole("heading", { name: "Sao la" })).toBeInTheDocument();
    expect(screen.getByText("Pseudoryx nghetinhensis")).toBeInTheDocument();
    expect(screen.getByText("Đặc hữu Việt Nam")).toBeInTheDocument();
    expect(screen.getAllByText("Cực kỳ nguy cấp (CR)").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Miền Bắc: Sao la")).toBeInTheDocument();
    expect(screen.getByText("Có thể bạn chưa biết")).toBeInTheDocument();
    expect(screen.getByText("Tức thì")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Phóng to ảnh của Sao la" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("(1/2)")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText("(2/2)")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("4. renders extinct_animal badge", () => {
    const resp: LookupResponse = {
      result_type: "extinct_animal",
      query: "khủng long bạo chúa",
      detected_lang: "vi",
      cache_hit: false,
      animal: makeAnimal({
        canonical_name_vi: "Khủng long bạo chúa",
        slug: "khung-long-bao-chua",
        entity_type: "extinct_animal",
        badges: {
          taxonomy_class_vi: "Bò sát cổ đại",
          habitat_vi: "Bắc Mỹ kỷ Phấn Trắng",
          diet_vi: "Ăn thịt",
          conservation_status: "EX",
          conservation_label_vi: "Đã tuyệt chủng (EX)",
          is_vietnam_endemic: false,
        },
      }),
    };

    render(
      <ResultPanel
        result={resp}
        isLoading={false}
        isSlowLoading={false}
        errorMessage={null}
        onRandom={noop}
        onRetry={noop}
        onSelectSuggestion={noop}
      />
    );
    expect(screen.getByText("Đã tuyệt chủng")).toBeInTheDocument();
  });

  it("5. renders mythical_creature folklore notice", () => {
    const resp: LookupResponse = {
      result_type: "mythical_creature",
      query: "con rồng",
      detected_lang: "vi",
      cache_hit: false,
      animal: makeAnimal({
        canonical_name_vi: "Con rồng",
        slug: "con-rong",
        entity_type: "mythical_creature",
      }),
    };

    render(
      <ResultPanel
        result={resp}
        isLoading={false}
        isSlowLoading={false}
        errorMessage={null}
        onRandom={noop}
        onRetry={noop}
        onSelectSuggestion={noop}
      />
    );
    expect(screen.getByText(/Sinh vật thần thoại · Văn hóa dân gian/i)).toBeInTheDocument();
  });

  it("6. renders generic_group disambiguation chips and triggers selection", () => {
    const onSelectSuggestion = vi.fn();
    const resp: LookupResponse = {
      result_type: "generic_group",
      query: "cá",
      detected_lang: "vi",
      cache_hit: false,
      animal: makeAnimal({
        canonical_name_vi: "Cá (Nhóm loài chung)",
        slug: "ca",
        entity_type: "generic_group",
        disambiguation_chips: [
          {
            slug: "ca-loc",
            canonical_name_vi: "Cá lóc",
            english_name: "Striped snakehead",
            thumbnail_url: null,
          },
          {
            slug: "ca-he",
            canonical_name_vi: "Cá hề",
            english_name: "Clownfish",
            thumbnail_url: null,
          },
        ],
      }),
    };

    render(
      <ResultPanel
        result={resp}
        isLoading={false}
        isSlowLoading={false}
        errorMessage={null}
        onRandom={noop}
        onRetry={noop}
        onSelectSuggestion={onSelectSuggestion}
      />
    );
    expect(screen.getByText("Bạn muốn xem loài cụ thể nào?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cá lóc" }));
    expect(onSelectSuggestion).toHaveBeenCalledWith("Cá lóc", "chip");
  });

  it("7. renders non_animal gentle message and Error retry button", () => {
    const onSelectSuggestion = vi.fn();
    const onRetry = vi.fn();
    const nonAnimalResp: LookupResponse = {
      result_type: "non_animal",
      query: "cái bàn",
      detected_lang: "vi",
      cache_hit: false,
      animal: null,
      message_vi: '"cái bàn" là đồ vật, không phải loài vật.',
      suggestions: [
        {
          slug: "sao-la",
          canonical_name_vi: "Sao la",
          english_name: "Saola",
          thumbnail_url: null,
        },
      ],
    };

    const { rerender } = render(
      <ResultPanel
        result={nonAnimalResp}
        isLoading={false}
        isSlowLoading={false}
        errorMessage={null}
        onRandom={noop}
        onRetry={onRetry}
        onSelectSuggestion={onSelectSuggestion}
      />
    );

    expect(screen.getByText("Chưa phải tên một loài vật")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sao la" }));
    expect(onSelectSuggestion).toHaveBeenCalledWith("Sao la", "chip");

    rerender(
      <ResultPanel
        result={null}
        isLoading={false}
        isSlowLoading={false}
        errorMessage="Bạn tra cứu hơi nhanh, vui lòng thử lại sau."
        onRandom={noop}
        onRetry={onRetry}
        onSelectSuggestion={onSelectSuggestion}
      />
    );
    expect(screen.getByText("Bạn tra cứu hơi nhanh, vui lòng thử lại sau.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Thử lại/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
