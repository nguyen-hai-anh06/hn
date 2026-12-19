import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { useAnimalLookup } from "@/hooks/useAnimalLookup";
import type { LookupResponse } from "@/types/animal";

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

function makeResponse(name: string, slug: string): LookupResponse {
  return {
    result_type: "extant_animal",
    query: name,
    detected_lang: "vi",
    cache_hit: false,
    animal: {
      id: `id-${slug}`,
      slug,
      canonical_name_vi: name,
      english_name: name,
      scientific_name: "Testus animalis",
      entity_type: "extant_animal",
      regional_aliases: [],
      short_description_vi: "Mô tả ngắn kiểm thử.",
      fun_fact_vi: "Sự thật thú vị.",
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
    },
  };
}

describe("useAnimalLookup", () => {
  it("debounces rapid typing (500ms) and dispatches only the final lookup request", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(makeResponse("Sao la", "sao-la")), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useAnimalLookup(), {
      wrapper: createWrapper(),
    });

    for (const partial of ["s", "sa", "sao", "sao l", "sao la"]) {
      act(() => {
        result.current.setQuery(partial);
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(120);
      });
    }

    expect(fetchMock).toHaveBeenCalledTimes(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(450);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({
      query: "sao la",
      source_lang: "auto",
      input_method: "text",
    });
    expect(result.current.result?.animal?.canonical_name_vi).toBe("Sao la");

    vi.useRealTimers();
  });

  it("aborts an in-flight request when a newer lookup is submitted and ignores < 2 char queries", async () => {
    vi.useFakeTimers();
    const signals: AbortSignal[] = [];
    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.signal) {
        signals.push(init.signal);
      }
      if (signals.length === 1) {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      }
      return Promise.resolve(
        new Response(JSON.stringify(makeResponse("Lợn nhà", "lon-nha")), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useAnimalLookup(), {
      wrapper: createWrapper(),
    });

    act(() => {
      result.current.setQuery("a");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(fetchMock).toHaveBeenCalledTimes(0);

    await act(async () => {
      void result.current.submitLookup("con");
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(signals[0]?.aborted).toBe(false);

    await act(async () => {
      await result.current.submitLookup("con heo", "text");
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(signals[0]?.aborted).toBe(true);
    expect(result.current.result?.animal?.canonical_name_vi).toBe("Lợn nhà");

    act(() => {
      result.current.clearAll();
    });
    expect(result.current.query).toBe("");
    expect(result.current.result).toBeNull();

    vi.useRealTimers();
  });
});
