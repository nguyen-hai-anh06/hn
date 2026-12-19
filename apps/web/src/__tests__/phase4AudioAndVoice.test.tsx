import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { AudioControlsBar } from "@/components/result/AudioControlsBar";
import { AutocompleteDropdown } from "@/components/workspace/AutocompleteDropdown";
import { useAnimalSuggest } from "@/hooks/useAnimalSuggest";
import { useHybridSpeech } from "@/hooks/useHybridSpeech";

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe("Phase 4 — AudioControlsBar, useHybridSpeech & Autocomplete", () => {
  it("plays TTS and animal call exclusively without overlapping and hides call button when empty", () => {
    const speakMock = vi.fn();
    const cancelMock = vi.fn();
    const playMock = vi.fn().mockResolvedValue(undefined);
    const pauseMock = vi.fn();

    class FakeUtterance {
      text: string;
      lang = "";
      rate = 1;
      voice: SpeechSynthesisVoice | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }

    class FakeAudio {
      url: string;
      duration = 5;
      currentTime = 0;
      ontimeupdate: (() => void) | null = null;
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(url: string) {
        this.url = url;
      }
      play = playMock;
      pause = pauseMock;
    }

    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    vi.stubGlobal("Audio", FakeAudio);
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        speak: speakMock,
        cancel: cancelMock,
        getVoices: () => [
          { lang: "vi-VN", name: "Vietnamese" } as SpeechSynthesisVoice,
          { lang: "en-US", name: "English" } as SpeechSynthesisVoice,
        ],
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });

    const { rerender } = render(
      <AudioControlsBar
        slug="sao-la"
        canonicalNameVi="Sao la"
        englishName="Saola"
        shortDescriptionVi="Sao la sống tại dãy Trường Sơn."
        audioClips={[]}
      />
    );

    expect(screen.queryByRole("button", { name: /tiếng kêu/i })).not.toBeInTheDocument();

    rerender(
      <AudioControlsBar
        slug="seu-dau-do"
        canonicalNameVi="Sếu đầu đỏ"
        englishName="Sarus crane"
        shortDescriptionVi="Sếu đầu đỏ có bộ lông xám thanh mảnh."
        audioClips={[
          {
            url: "https://xeno-canto.org/103/download",
            caption_vi: "Tiếng kêu Sếu đầu đỏ",
            author: "Field Recordist",
            license: "CC BY-SA 4.0",
            source_name: "xenocanto",
            source_page_url: null,
          },
        ]}
      />
    );

    const callsBtn = screen.getByRole("button", { name: /tiếng kêu/i });
    expect(callsBtn).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Đọc mô tả/i }));
    expect(speakMock).toHaveBeenCalledTimes(1);

    // Bấm Tiếng kêu phải hủy TTS đang phát trước khi chạy Audio.play()
    fireEvent.click(callsBtn);
    expect(cancelMock).toHaveBeenCalled();
    expect(playMock).toHaveBeenCalledTimes(1);

    // Bấm Nghe tên (VI) phải tạm dừng tiếng kêu trước khi đọc
    fireEvent.click(screen.getByRole("button", { name: /Nghe tên .* Tiếng Việt/i }));
    expect(pauseMock).toHaveBeenCalled();
    expect(speakMock).toHaveBeenCalledTimes(2);
  });

  it("handles Web Speech primary and automatic fallback to MediaRecorder on network error", async () => {
    const onFinal = vi.fn();

    class FakeSpeechRecognition {
      static lastInstance: FakeSpeechRecognition | null = null;
      lang = "";
      interimResults = false;
      continuous = false;
      maxAlternatives = 1;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      start = vi.fn();
      stop = vi.fn();
      abort = vi.fn();
      constructor() {
        FakeSpeechRecognition.lastInstance = this;
      }
    }

    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      value: FakeSpeechRecognition,
    });

    const stopTrack = vi.fn();
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrack }],
        }),
      },
    });

    class FakeMediaRecorder {
      static isTypeSupported = () => true;
      state = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start = vi.fn(() => {
        this.state = "recording";
      });
      stop = vi.fn(() => {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob([new Uint8Array(128)], { type: "audio/webm" }) });
        void this.onstop?.();
      });
    }
    vi.stubGlobal("MediaRecorder", FakeMediaRecorder);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            text: "cá lóc",
            detected_lang: "vi",
            confidence: 0.96,
            provider: "gemini",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    const { result } = renderHook(
      () =>
        useHybridSpeech({
          sourceLang: "vi",
          onFinalTranscript: onFinal,
        }),
      { wrapper: createWrapper() }
    );

    // 1. Nhánh Web Speech primary
    act(() => {
      result.current.toggleListening();
    });
    const rec = FakeSpeechRecognition.lastInstance;
    expect(result.current.status).toBe("listening_web");
    expect(rec?.lang).toBe("vi-VN");

    act(() => {
      rec?.onresult?.({
        resultIndex: 0,
        results: { length: 1, 0: { isFinal: false, length: 1, 0: { transcript: "con sao" } } },
      });
    });
    expect(result.current.interimText).toBe("con sao");

    // Web Speech gặp lỗi network -> tự động chuyển fallback MediaRecorder
    await act(async () => {
      rec?.onerror?.({ error: "network" });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.status).toBe("recording_fallback");

    // Dừng ghi âm -> upload /api/v1/stt/transcribe -> gọi onFinalTranscript("cá lóc", "voice_api")
    await act(async () => {
      result.current.stopListening();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(onFinal).toHaveBeenCalledWith("cá lóc", "voice_api");
    expect(stopTrack).toHaveBeenCalled();

    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  it("debounces suggest (150ms) and highlights accent-insensitive dialect match", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          query: "ca qu",
          items: [
            {
              slug: "ca-loc",
              canonical_name_vi: "Cá lóc",
              matched_alias: "Cá quả (Bắc)",
              english_name: "Striped snakehead",
              entity_type: "extant_animal",
              thumbnail_url: null,
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(({ q }) => useAnimalSuggest(q), {
      initialProps: { q: "c" },
      wrapper: createWrapper(),
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(fetchMock).toHaveBeenCalledTimes(0);

    rerender({ q: "ca qu" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(160);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.isOpen).toBe(true);
    expect(result.current.suggestions[0]?.canonical_name_vi).toBe("Cá lóc");

    const onSelect = vi.fn();
    render(
      <AutocompleteDropdown
        items={result.current.suggestions}
        query="ca qu"
        isOpen={result.current.isOpen}
        activeIndex={0}
        onSelect={onSelect}
      />
    );
    expect(screen.getByText(/Cá lóc/i)).toBeInTheDocument();
    expect(screen.getByText(/Khớp:/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("option"));
    expect(onSelect).toHaveBeenCalledWith(result.current.suggestions[0]);

    vi.useRealTimers();
  });
});
