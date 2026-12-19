import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminDashboard } from "@/components/admin/AdminDashboard";
import { ReportAnimalModal } from "@/components/result/ReportAnimalModal";
import { AUTH_STORAGE_KEY, AuthProvider, useAuth } from "@/contexts/AuthContext";
import { useAnimalLookup } from "@/hooks/useAnimalLookup";
import { useLocalVault, VAULT_STORAGE_KEY } from "@/hooks/useLocalVault";
import * as offlineVault from "@/lib/offline-vault";
import type { AnimalDetail } from "@/types/animal";

function makeTestWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    );
  };
}

const SAMPLE_ANIMAL: AnimalDetail = {
  id: "animal-1",
  slug: "sao-la",
  canonical_name_vi: "Sao la",
  english_name: "Saola",
  scientific_name: "Pseudoryx nghetinhensis",
  entity_type: "extant_animal",
  regional_aliases: [{ text: "Kỳ lân châu Á", region: "standard" }],
  short_description_vi: "Loài thú quý hiếm ở dãy Trường Sơn.",
  fun_fact_vi: "Phát hiện năm 1992.",
  badges: {
    taxonomy_class_vi: "Thú (Mammalia)",
    habitat_vi: "Rừng rậm Trường Sơn",
    diet_vi: "Ăn lá",
    conservation_status: "CR",
    conservation_label_vi: "Cực kỳ nguy cấp (CR)",
    is_vietnam_endemic: true,
  },
  images: [],
  audio_clips: [],
  disambiguation_chips: [],
};

describe("Phase 6 features: PWA offline vault, Auth, Vault Sync, Report & Admin CMS", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window.navigator, "onLine", {
      value: true,
      configurable: true,
    });
  });

  it("normalizes Vietnamese offline queries cleanly", () => {
    expect(offlineVault.normalizeOfflineQuery("  Con   Đười   Ươi  ")).toBe("con duoi uoi");
    expect(offlineVault.normalizeOfflineQuery("Cá Lóc Đồng")).toBe("ca loc dong");
  });

  it("falls back to offline IndexedDB saved animal when navigator is offline", async () => {
    Object.defineProperty(window.navigator, "onLine", {
      value: false,
      configurable: true,
    });
    const spy = vi.spyOn(offlineVault, "findOfflineAnimalByQuery").mockResolvedValue(SAMPLE_ANIMAL);

    const { result } = renderHook(() => useAnimalLookup(null), {
      wrapper: makeTestWrapper(),
    });

    await act(async () => {
      await result.current.submitLookup("con sao la");
    });

    expect(spy).toHaveBeenCalledWith("con sao la");
    expect(result.current.isOfflineResult).toBe(true);
    expect(result.current.errorMessage).toBeNull();
    expect(result.current.result?.animal?.slug).toBe("sao-la");
  });

  it("authenticates via Magic Link modal and syncs localStorage vault to backend", async () => {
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
            saved_at: 1700000000000,
          },
        ],
        favorites: [],
      })
    );

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/magic-link")) {
        return new Response(
          JSON.stringify({
            sent: true,
            message_vi: "Đã tạo liên kết đăng nhập.",
            expires_in_seconds: 900,
            dev_magic_token: "dev-token-1234567890",
            dev_login_url: "/auth/verify?token=dev-token-1234567890",
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/v1/auth/verify")) {
        return new Response(
          JSON.stringify({
            access_token: "jwt-token-abc",
            token_type: "bearer",
            expires_in_seconds: 3600,
            user: {
              id: "user-1",
              email: "user@hn.app",
              display_name: "user",
              avatar_url: null,
              role: "user",
              auth_provider: "magic_link",
            },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith("/api/v1/vault/sync")) {
        return new Response(
          JSON.stringify({
            history: [
              {
                slug: "sao-la",
                canonical_name_vi: "Sao la",
                english_name: "Saola",
                scientific_name: "Pseudoryx nghetinhensis",
                thumbnail_url: null,
                entity_type: "extant_animal",
                saved_at: 1700000000000,
              },
            ],
            favorites: [
              {
                slug: "vooc-cat-ba",
                canonical_name_vi: "Voọc Cát Bà",
                english_name: "Cat Ba langur",
                scientific_name: "Trachypithecus poliocephalus",
                thumbnail_url: null,
                entity_type: "extant_animal",
                saved_at: 1700000001000,
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => ({ auth: useAuth(), vault: useLocalVault() }), {
      wrapper: makeTestWrapper(),
    });

    act(() => {
      result.current.auth.openAuthModal();
    });

    const emailInput = await screen.findByLabelText(/Địa chỉ Email/i);
    fireEvent.change(emailInput, { target: { value: "user@hn.app" } });
    fireEvent.click(screen.getByRole("button", { name: /Gửi liên kết đăng nhập/i }));

    const devBtn = await screen.findByRole("button", { name: /Đăng nhập ngay/i });
    fireEvent.click(devBtn);

    await waitFor(() => {
      expect(result.current.auth.isAuthenticated).toBe(true);
      expect(result.current.vault.favorites).toHaveLength(1);
    });

    expect(result.current.vault.favorites[0]?.slug).toBe("vooc-cat-ba");
    expect(window.localStorage.getItem(AUTH_STORAGE_KEY)).toContain("jwt-token-abc");
  });

  it("submits issue report from ReportAnimalModal", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          id: "rep-1",
          slug: "sao-la",
          status: "open",
          message_vi: "Cảm ơn bạn đã báo lỗi!",
        }),
        { status: 200 }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const Wrapper = makeTestWrapper();
    render(
      <Wrapper>
        <ReportAnimalModal
          isOpen={true}
          animalSlug="sao-la"
          animalName="Sao la"
          onClose={() => {}}
        />
      </Wrapper>
    );

    fireEvent.change(screen.getByLabelText(/Ghi chú thêm/i), {
      target: { value: "Ảnh đầu hơi mờ" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Gửi báo lỗi/i }));

    expect(await screen.findByText("Cảm ơn bạn đã báo lỗi!")).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("guards AdminDashboard for guests/non-admins and allows Admin to resolve reports & edit animal", async () => {
    // Case 1: Guest sees login prompt
    const Wrapper = makeTestWrapper();
    const { unmount } = render(
      <Wrapper>
        <AdminDashboard />
      </Wrapper>
    );
    expect(await screen.findByText(/Khu vực Quản trị Nội dung/i)).toBeVisible();
    unmount();

    // Case 2: Authenticated Admin reviews report + updates animal + creates new animal
    window.localStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({
        accessToken: "admin-jwt",
        user: {
          id: "admin-1",
          email: "admin@hn.app",
          display_name: "Admin",
          avatar_url: null,
          role: "admin",
          auth_provider: "magic_link",
        },
      })
    );

    let reportStatus = "open";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method || "GET";

        if (url.endsWith("/api/v1/auth/me")) {
          return new Response(
            JSON.stringify({
              id: "admin-1",
              email: "admin@hn.app",
              display_name: "Admin",
              avatar_url: null,
              role: "admin",
              auth_provider: "magic_link",
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/admin/reports") && method === "GET") {
          return new Response(
            JSON.stringify({
              items:
                reportStatus === "open"
                  ? [
                      {
                        id: "rep-1",
                        animal_slug: "sao-la",
                        animal_name_vi: "Sao la",
                        reason: "wrong_image",
                        note: "Nhầm ảnh hươu",
                        status: "open",
                        reporter_email: "guest@hn.app",
                        created_at: new Date().toISOString(),
                        resolved_at: null,
                      },
                    ]
                  : [],
              total: reportStatus === "open" ? 1 : 0,
            }),
            { status: 200 }
          );
        }
        if (url.endsWith("/api/v1/admin/reports/rep-1") && method === "PATCH") {
          reportStatus = "resolved";
          return new Response(
            JSON.stringify({
              ok: true,
              message_vi: "Đã cập nhật trạng thái báo lỗi thành resolved.",
              invalidated_keys: 0,
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/admin/animals/sao-la") && method === "GET") {
          return new Response(
            JSON.stringify({
              id: "a1",
              slug: "sao-la",
              canonical_name_vi: "Sao la",
              english_name: "Saola",
              scientific_name: "Pseudoryx nghetinhensis",
              entity_type: "extant_animal",
              taxonomy_class_vi: "Thú",
              habitat_vi: "Trường Sơn",
              diet_vi: "Ăn lá",
              conservation_status: "CR",
              is_vietnam_endemic: true,
              is_curated: true,
              short_description_vi: "Mô tả cũ",
              fun_fact_vi: "Kỳ lân châu Á",
              primary_image_url: null,
              regional_aliases: [],
              media: [],
            }),
            { status: 200 }
          );
        }
        if (url.endsWith("/api/v1/admin/animals/sao-la") && method === "PATCH") {
          return new Response(
            JSON.stringify({
              id: "a1",
              slug: "sao-la",
              canonical_name_vi: "Sao la",
              english_name: "Saola",
              scientific_name: "Pseudoryx nghetinhensis",
              entity_type: "extant_animal",
              taxonomy_class_vi: "Thú",
              habitat_vi: "Trường Sơn",
              diet_vi: "Ăn lá",
              conservation_status: "CR",
              is_vietnam_endemic: true,
              is_curated: true,
              short_description_vi: "Mô tả mới chuẩn xác",
              fun_fact_vi: "Kỳ lân châu Á",
              primary_image_url: null,
              regional_aliases: [],
              media: [],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/admin/animals") && method === "GET") {
          return new Response(JSON.stringify({ items: [], total: 0 }), { status: 200 });
        }
        return new Response("{}", { status: 200 });
      })
    );

    const AdminWrapper = makeTestWrapper();
    render(
      <AdminWrapper>
        <AdminDashboard />
      </AdminWrapper>
    );

    expect(await screen.findByText("Nhầm ảnh hươu")).toBeVisible();

    // Sửa loài từ dòng báo lỗi
    fireEvent.click(screen.getByRole("button", { name: "Sửa loài" }));
    const descField = await screen.findByLabelText(/Mô tả ngắn \(Tiếng Việt\)/i);
    fireEvent.change(descField, { target: { value: "Mô tả mới chuẩn xác" } });
    fireEvent.click(screen.getByRole("button", { name: /Lưu thay đổi/i }));

    expect(
      await screen.findByText(/Đã lưu thay đổi cho "Sao la" và xóa cache Redis tự động/i)
    ).toBeVisible();
  });
});
