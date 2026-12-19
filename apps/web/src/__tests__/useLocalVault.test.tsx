import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { VaultDrawer } from "@/components/vault/VaultDrawer";
import {
  MAX_FAVORITE_ITEMS,
  MAX_HISTORY_ITEMS,
  useLocalVault,
  VAULT_STORAGE_KEY,
} from "@/hooks/useLocalVault";
import type { AnimalDetail } from "@/types/animal";

function makeSampleAnimal(slug: string, nameVi: string): AnimalDetail {
  return {
    id: `id-${slug}`,
    slug,
    canonical_name_vi: nameVi,
    english_name: `English ${slug}`,
    scientific_name: `Scientific ${slug}`,
    entity_type: "extant_animal",
    regional_aliases: [],
    short_description_vi: `Mô tả của ${nameVi}.`,
    fun_fact_vi: null,
    badges: {
      taxonomy_class_vi: "Thú",
      habitat_vi: "Rừng",
      diet_vi: "Ăn cỏ",
      conservation_status: "LC",
      conservation_label_vi: "Ít lo ngại (LC)",
      is_vietnam_endemic: false,
    },
    images: [],
    audio_clips: [],
    disambiguation_chips: [],
  };
}

describe("useLocalVault & VaultDrawer", () => {
  it("stores history (max 50, deduplicated newest-first), favorites (max 200), and syncs storage events", () => {
    window.localStorage.clear();
    const { result } = renderHook(() => useLocalVault());

    expect(result.current.isHydrated).toBe(true);

    // Nạp 55 loài vào lịch sử -> giữ tối đa 50 loài mới nhất và chống trùng
    act(() => {
      for (let i = 1; i <= 55; i += 1) {
        result.current.addHistory(makeSampleAnimal(`slug-${i}`, `Loài ${i}`));
      }
      result.current.addHistory(makeSampleAnimal("slug-10", "Loài 10"));
    });

    expect(result.current.history).toHaveLength(MAX_HISTORY_ITEMS);
    expect(result.current.history[0]?.slug).toBe("slug-10");
    expect(result.current.history.filter((x) => x.slug === "slug-10")).toHaveLength(1);

    // Kiểm tra toggleFavorite và giới hạn 200 mục
    act(() => {
      for (let i = 1; i <= 205; i += 1) {
        result.current.toggleFavorite(makeSampleAnimal(`fav-${i}`, `Yêu thích ${i}`));
      }
    });
    expect(result.current.favorites).toHaveLength(MAX_FAVORITE_ITEMS);
    expect(result.current.isFavorite("fav-205")).toBe(true);

    act(() => {
      result.current.toggleFavorite(makeSampleAnimal("fav-205", "Yêu thích 205"));
    });
    expect(result.current.isFavorite("fav-205")).toBe(false);

    // Kiểm tra đồng bộ giữa các tab qua storage event
    act(() => {
      window.localStorage.setItem(
        VAULT_STORAGE_KEY,
        JSON.stringify({
          schemaVersion: 1,
          history: [
            {
              slug: "sao-la",
              canonical_name_vi: "Sao la",
              english_name: "Saola",
              scientific_name: "Pseudoryx nghetinhensis",
              thumbnail_url: null,
              entity_type: "extant_animal",
              saved_at: Date.now(),
            },
          ],
          favorites: [],
        })
      );
      window.dispatchEvent(new StorageEvent("storage", { key: VAULT_STORAGE_KEY }));
    });

    expect(result.current.history).toHaveLength(1);
    expect(result.current.history[0]?.canonical_name_vi).toBe("Sao la");

    // Kiểm tra localStorage bị lỗi không làm sập hook
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });
    expect(() => {
      act(() => {
        result.current.addHistory(makeSampleAnimal("ca-loc", "Cá lóc"));
      });
    }).not.toThrow();

    act(() => {
      result.current.clearHistory();
    });
    expect(result.current.history).toHaveLength(0);
  });

  it("renders VaultDrawer filter (>=6 items), inline clear confirmation, and selection", () => {
    const onSelectAnimal = vi.fn();
    const onClearHistory = vi.fn();
    const onClose = vi.fn();

    const items = Array.from({ length: 6 }, (_, i) => ({
      slug: `animal-${i + 1}`,
      canonical_name_vi: i === 0 ? "Sao la" : `Loài vật ${i + 1}`,
      english_name: i === 0 ? "Saola" : `Animal ${i + 1}`,
      scientific_name: null,
      thumbnail_url: null,
      entity_type: "extant_animal" as const,
      saved_at: Date.now() - i * 60_000,
    }));

    render(
      <VaultDrawer
        isOpen={true}
        activeTab="history"
        onTabChange={vi.fn()}
        history={items}
        favorites={[]}
        onClose={onClose}
        onSelectAnimal={onSelectAnimal}
        onRemoveHistory={vi.fn()}
        onRemoveFavorite={vi.fn()}
        onClearHistory={onClearHistory}
      />
    );

    // >= 6 mục -> tự hiện ô lọc nhanh
    const filterInput = screen.getByLabelText("Lọc danh sách loài vật");
    fireEvent.change(filterInput, { target: { value: "saola" } });
    expect(screen.getByText("Sao la")).toBeInTheDocument();
    expect(screen.queryByText("Loài vật 2")).not.toBeInTheDocument();

    // Bấm chọn 1 mục -> tra lại ngay & đóng drawer
    fireEvent.click(screen.getByText("Sao la"));
    expect(onSelectAnimal).toHaveBeenCalledWith("animal-1", "Sao la");
    expect(onClose).toHaveBeenCalled();

    // Xóa toàn bộ lịch sử cần bấm 2 lần (xác nhận inline)
    fireEvent.click(screen.getByRole("button", { name: /Xóa toàn bộ lịch sử/i }));
    expect(onClearHistory).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Bấm lần nữa để xác nhận/i }));
    expect(onClearHistory).toHaveBeenCalledTimes(1);
  });
});
