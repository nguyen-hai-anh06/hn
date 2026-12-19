"use client";

import { Dices, History, LogIn, LogOut, Moon, ShieldCheck, Star, Sun, WifiOff } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { useEffect, useState } from "react";
import { HnLogoMark } from "@/components/brand/HnLogoMark";
import { useAuth } from "@/contexts/AuthContext";

interface AppHeaderProps {
  onRandom: () => void;
  isLoadingRandom?: boolean;
  onResetHome?: () => void;
  onOpenVault?: (tab: "history" | "favorites") => void;
  historyCount?: number;
  favoritesCount?: number;
}

export function AppHeader({
  onRandom,
  isLoadingRandom = false,
  onResetHome,
  onOpenVault,
  historyCount = 0,
  favoritesCount = 0,
}: AppHeaderProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const { user, isAuthenticated, isAdmin, openAuthModal, logout } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    setMounted(true);
    const updateOnline = () => setIsOffline(typeof navigator !== "undefined" && !navigator.onLine);
    updateOnline();
    window.addEventListener("online", updateOnline);
    window.addEventListener("offline", updateOnline);
    return () => {
      window.removeEventListener("online", updateOnline);
      window.removeEventListener("offline", updateOnline);
    };
  }, []);

  const isDark = mounted && resolvedTheme === "dark";

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-default)] bg-[var(--bg-canvas)]/95">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
        <Link
          href="/"
          onClick={onResetHome}
          className="group flex min-h-[44px] items-center gap-2.5 rounded-xl pr-2 transition-opacity hover:opacity-90"
        >
          <HnLogoMark size={34} />
          <div className="flex items-baseline gap-2.5">
            <span className="text-xl font-bold tracking-tight text-[var(--text-primary)]">hn</span>
            <span className="hidden h-4 w-px bg-[var(--border-strong)] sm:inline-block" />
            <span className="hidden text-sm font-medium text-[var(--text-secondary)] sm:inline">
              Dịch tên ra muôn loài
            </span>
          </div>
        </Link>

        <nav className="flex items-center gap-1.5 sm:gap-2" aria-label="Công cụ chính">
          <button
            type="button"
            onClick={onRandom}
            disabled={isLoadingRandom}
            aria-label="Khám phá ngẫu nhiên một loài vật"
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-60 sm:px-4"
          >
            <Dices
              className={`h-4 w-4 text-[var(--accent-primary)] ${
                isLoadingRandom ? "animate-spin" : ""
              }`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Ngẫu nhiên</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenVault?.("history")}
            aria-label="Lịch sử tra cứu"
            title="Mở lịch sử tra cứu"
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-transparent px-2.5 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] sm:px-3"
          >
            <History className="h-4 w-4" aria-hidden="true" />
            <span className="hidden md:inline">
              Lịch sử{historyCount > 0 ? ` (${historyCount})` : ""}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenVault?.("favorites")}
            aria-label="Loài vật đã lưu"
            title="Mở danh sách đã lưu"
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-transparent px-2.5 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] sm:px-3"
          >
            <Star className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
            <span className="hidden md:inline">
              Đã lưu{favoritesCount > 0 ? ` (${favoritesCount})` : ""}
            </span>
          </button>

          {mounted && isOffline && (
            <span
              role="status"
              title="Đang ở chế độ ngoại tuyến"
              className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 text-xs font-medium text-[var(--text-secondary)]"
            >
              <WifiOff className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
              <span className="hidden lg:inline">Ngoại tuyến</span>
            </span>
          )}

          {mounted && !isAuthenticated && (
            <button
              type="button"
              onClick={openAuthModal}
              aria-label="Đăng nhập để đồng bộ"
              title="Đăng nhập đồng bộ đám mây"
              className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-transparent px-2.5 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] sm:px-3"
            >
              <LogIn className="h-4 w-4 text-[var(--accent-secondary)]" aria-hidden="true" />
              <span className="hidden lg:inline">Đăng nhập</span>
            </button>
          )}

          {mounted && isAuthenticated && user && (
            <div className="flex items-center gap-1">
              {isAdmin && (
                <Link
                  href="/admin"
                  aria-label="Mở trang quản trị Admin CMS"
                  title="Quản trị nội dung & báo lỗi"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-[var(--accent-secondary)]/30 bg-[var(--accent-secondary-soft)]/50 px-2.5 text-xs font-semibold text-[var(--badge-endemic-text)] transition-colors hover:bg-[var(--accent-secondary-soft)] sm:px-3"
                >
                  <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="hidden lg:inline">CMS</span>
                </Link>
              )}
              <button
                type="button"
                onClick={logout}
                aria-label={`Đăng xuất tài khoản ${user.display_name}`}
                title={`Đang đăng nhập: ${user.email} (Bấm để đăng xuất)`}
                className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] sm:px-3"
              >
                <span className="hidden max-w-[90px] truncate lg:inline">{user.display_name}</span>
                <LogOut className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setTheme(isDark ? "light" : "dark")}
            aria-label={
              isDark
                ? "Sơn Mài — chuyển sang chế độ Giấy Dó (Sáng)"
                : "Giấy Dó — chuyển sang chế độ Sơn Mài Đêm (Tối)"
            }
            className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] sm:px-3.5"
          >
            {isDark ? (
              <Sun className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 text-[var(--accent-secondary)]" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{isDark ? "Sơn Mài" : "Giấy Dó"}</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
