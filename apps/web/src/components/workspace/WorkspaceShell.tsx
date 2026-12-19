"use client";

import dynamic from "next/dynamic";
import { ArrowRightLeft } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppHeader } from "@/components/layout/AppHeader";
import { ResultPanel } from "@/components/result/ResultPanel";
import type { VaultTab } from "@/components/vault/VaultDrawer";
import { VoiceMicButton } from "@/components/voice/VoiceMicButton";
import { InputPanel } from "@/components/workspace/InputPanel";
import { VietnamFeaturedChips } from "@/components/workspace/VietnamFeaturedChips";
import { useAnimalLookup } from "@/hooks/useAnimalLookup";
import { useAnimalSuggest } from "@/hooks/useAnimalSuggest";
import { useGlobalShortcuts } from "@/hooks/useGlobalShortcuts";
import { useHybridSpeech } from "@/hooks/useHybridSpeech";
import { useLocalVault } from "@/hooks/useLocalVault";
import type { InputMethod, LookupResponse, SuggestItem } from "@/types/animal";

const VaultDrawer = dynamic(
  () => import("@/components/vault/VaultDrawer").then((mod) => mod.VaultDrawer),
  { ssr: false }
);
const ShareModal = dynamic(
  () => import("@/components/share/ShareModal").then((mod) => mod.ShareModal),
  { ssr: false }
);
const ReportAnimalModal = dynamic(
  () => import("@/components/result/ReportAnimalModal").then((mod) => mod.ReportAnimalModal),
  { ssr: false }
);

interface WorkspaceShellProps {
  initialResult?: LookupResponse | null;
}

export function WorkspaceShell({ initialResult = null }: WorkspaceShellProps) {
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const lastRecordedResultRef = useRef<LookupResponse | null>(null);
  const hadInitialResultRef = useRef<boolean>(Boolean(initialResult?.animal));

  const [isVaultOpen, setIsVaultOpen] = useState(false);
  const [vaultTab, setVaultTab] = useState<VaultTab>("history");
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [suggestEnabled, setSuggestEnabled] = useState(false);

  const {
    query,
    setQuery,
    sourceLang,
    setSourceLang,
    result,
    isOfflineResult,
    isLoading,
    isSlowLoading,
    errorMessage,
    submitLookup,
    loadBySlug,
    triggerRandom,
    clearAll,
    retryLast,
  } = useAnimalLookup(initialResult);

  const {
    history,
    favorites,
    isHydrated,
    isFavorite,
    addHistory,
    toggleFavorite,
    removeHistoryItem,
    removeFavoriteItem,
    clearHistory,
  } = useLocalVault();

  const suggest = useAnimalSuggest(query, suggestEnabled);
  const { closeSuggest } = suggest;

  // Tự động lưu Lịch sử cục bộ khi có kết quả loài vật hợp lệ & đồng bộ URL nhẹ nhàng không trigger unmount router
  useEffect(() => {
    if (!result || result === lastRecordedResultRef.current) return;
    lastRecordedResultRef.current = result;

    if (result.animal && result.result_type !== "non_animal") {
      const animalToSave = result.animal;
      const isInitialSsrResult = hadInitialResultRef.current && result === initialResult;
      if (isInitialSsrResult) {
        const timer = window.setTimeout(() => addHistory(animalToSave), 120);
        return () => window.clearTimeout(timer);
      }
      addHistory(animalToSave);
      if (typeof window !== "undefined") {
        const targetPath = `/animal/${animalToSave.slug}`;
        if (window.location.pathname !== targetPath && typeof History !== "undefined") {
          History.prototype.replaceState.call(window.history, window.history.state, "", targetPath);
        }
      }
    }
  }, [addHistory, initialResult, result]);

  const handleClearAll = useCallback(() => {
    setSuggestEnabled(false);
    closeSuggest();
    clearAll();
    if (
      typeof window !== "undefined" &&
      window.location.pathname !== "/" &&
      typeof History !== "undefined"
    ) {
      History.prototype.replaceState.call(window.history, window.history.state, "", "/");
    }
  }, [clearAll, closeSuggest]);

  const handleSelectProgrammatic = useCallback(
    (name: string, method: InputMethod) => {
      setSuggestEnabled(false);
      closeSuggest();
      void submitLookup(name, method);
    },
    [closeSuggest, submitLookup]
  );

  const handleSelectSuggestion = useCallback(
    (item: SuggestItem) => {
      setSuggestEnabled(false);
      closeSuggest();
      void submitLookup(item.canonical_name_vi, "chip");
    },
    [closeSuggest, submitLookup]
  );

  const speech = useHybridSpeech({
    sourceLang,
    onFinalTranscript: handleSelectProgrammatic,
  });

  useGlobalShortcuts({
    onFocusSearch: useCallback(() => {
      inputRef.current?.focus();
    }, []),
    onEscape: useCallback(() => {
      closeSuggest();
      setIsVaultOpen(false);
      setIsShareOpen(false);
      setIsReportOpen(false);
    }, [closeSuggest]),
  });

  const activeAnimal = result?.animal ?? null;

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        onRandom={() => {
          setSuggestEnabled(false);
          closeSuggest();
          void triggerRandom();
        }}
        isLoadingRandom={isLoading}
        onResetHome={handleClearAll}
        onOpenVault={(tab) => {
          setVaultTab(tab);
          setIsVaultOpen(true);
        }}
        historyCount={history.length}
        favoritesCount={favorites.length}
      />

      <main
        data-hydrated={isHydrated ? "true" : "false"}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-7"
      >
        {/* Không gian 2 khung kiểu Google Dịch tỷ lệ 42:58 trên Desktop */}
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[42fr_58fr] lg:gap-5">
          {/* Cột Trái: Khung nhập + Autocomplete + Voice + Gợi ý Động vật Việt Nam */}
          <div className="flex flex-col">
            <InputPanel
              query={query}
              onQueryChange={(next) => {
                setSuggestEnabled(next.trim().length >= 2);
                setQuery(next);
              }}
              sourceLang={sourceLang}
              onSourceLangChange={setSourceLang}
              onSubmit={() => {
                setSuggestEnabled(false);
                closeSuggest();
                void submitLookup();
              }}
              onClear={handleClearAll}
              isLoading={isLoading}
              textareaRef={inputRef}
              interimVoiceText={speech.interimText}
              isListeningWeb={speech.status === "listening_web"}
              voiceError={speech.voiceError}
              onClearVoiceError={speech.clearVoiceError}
              suggestions={suggest.suggestions}
              isSuggestOpen={suggest.isOpen}
              activeSuggestIndex={suggest.activeIndex}
              onActiveSuggestIndexChange={suggest.setActiveIndex}
              onSelectSuggestion={handleSelectSuggestion}
              onCloseSuggest={closeSuggest}
              voiceSlot={
                <VoiceMicButton
                  status={speech.status}
                  elapsedSeconds={speech.elapsedSeconds}
                  maxSeconds={speech.maxSeconds}
                  enhancedDialectMode={speech.enhancedDialectMode}
                  supportsWebSpeech={speech.supportsWebSpeech}
                  onToggleListening={speech.toggleListening}
                  onToggleEnhancedMode={() =>
                    speech.setEnhancedDialectMode(!speech.enhancedDialectMode)
                  }
                />
              }
            />

            <VietnamFeaturedChips onSelect={handleSelectProgrammatic} activeQuery={query} />
          </div>

          {/* Cột Phải: Kết quả Hình ảnh, Mô tả & Âm thanh */}
          <div className="relative">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-2.5 -left-[22px] hidden h-6 w-6 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)] shadow-xs lg:inline-flex"
            >
              <ArrowRightLeft className="h-3 w-3" />
            </span>

            <ResultPanel
              result={result}
              isLoading={isLoading}
              isSlowLoading={isSlowLoading}
              errorMessage={errorMessage}
              onRandom={() => {
                setSuggestEnabled(false);
                closeSuggest();
                void triggerRandom();
              }}
              onRetry={() => void retryLast()}
              onSelectSuggestion={handleSelectProgrammatic}
              isFavorite={isFavorite(activeAnimal?.slug)}
              isOfflineResult={isOfflineResult}
              onToggleFavorite={activeAnimal ? () => toggleFavorite(activeAnimal) : undefined}
              onOpenShare={activeAnimal ? () => setIsShareOpen(true) : undefined}
              onOpenReport={activeAnimal ? () => setIsReportOpen(true) : undefined}
            />
          </div>
        </div>
      </main>

      {isVaultOpen && (
        <VaultDrawer
          isOpen={isVaultOpen}
          activeTab={vaultTab}
          onTabChange={setVaultTab}
          history={history}
          favorites={favorites}
          onClose={() => setIsVaultOpen(false)}
          onSelectAnimal={(slug) => {
            setSuggestEnabled(false);
            closeSuggest();
            void loadBySlug(slug);
          }}
          onRemoveHistory={removeHistoryItem}
          onRemoveFavorite={removeFavoriteItem}
          onClearHistory={clearHistory}
        />
      )}

      {isShareOpen && (
        <ShareModal
          isOpen={isShareOpen}
          animal={activeAnimal}
          onClose={() => setIsShareOpen(false)}
        />
      )}

      {isReportOpen && (
        <ReportAnimalModal
          isOpen={isReportOpen}
          animalSlug={activeAnimal?.slug ?? null}
          animalName={activeAnimal?.canonical_name_vi ?? null}
          onClose={() => setIsReportOpen(false)}
        />
      )}
    </div>
  );
}
