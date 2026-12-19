"use client";

import { CheckCircle2, Loader2, Mail, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import {
  ApiClientError,
  loginWithGoogleToken,
  requestMagicLink,
  verifyMagicLink,
} from "@/lib/api-client";
import type { MagicLinkResponse } from "@/types/animal";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

export function AuthModal({ isOpen, onClose }: AuthModalProps) {
  const { completeAuth } = useAuth();
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [magicResult, setMagicResult] = useState<MagicLinkResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() || "";

  useEffect(() => {
    if (!isOpen) {
      setMagicResult(null);
      setErrorMessage(null);
      return;
    }

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !googleClientId || !googleBtnRef.current) return;

    const mountGoogleButton = () => {
      const gis = window.google?.accounts?.id;
      if (!gis || !googleBtnRef.current) return;
      googleBtnRef.current.innerHTML = "";
      gis.initialize({
        client_id: googleClientId,
        callback: async ({ credential }) => {
          if (!credential) return;
          setIsSubmitting(true);
          setErrorMessage(null);
          try {
            const authResp = await loginWithGoogleToken(credential);
            completeAuth(authResp);
            onClose();
          } catch (err) {
            setErrorMessage(
              err instanceof ApiClientError
                ? err.message
                : "Không thể đăng nhập bằng Google lúc này."
            );
          } finally {
            setIsSubmitting(false);
          }
        },
      });
      gis.renderButton(googleBtnRef.current, {
        theme: "outline",
        size: "large",
        shape: "pill",
        width: 320,
      });
    };

    if (window.google?.accounts?.id) {
      mountGoogleButton();
      return;
    }

    const scriptId = "hn-gis-client";
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = scriptId;
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.onload = mountGoogleButton;
      document.head.appendChild(script);
    } else {
      script.addEventListener("load", mountGoogleButton, { once: true });
    }
  }, [isOpen, googleClientId, completeAuth, onClose]);

  if (!isOpen) return null;

  const handleMagicSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim();
    if (!cleaned) return;
    setIsSubmitting(true);
    setErrorMessage(null);
    setMagicResult(null);

    try {
      const nextPath =
        typeof window !== "undefined"
          ? `${window.location.pathname}${window.location.search}`
          : "/";
      const resp = await requestMagicLink(cleaned, nextPath);
      setMagicResult(resp);
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError
          ? err.message
          : "Không thể gửi liên kết đăng nhập. Vui lòng thử lại."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInstantDevLogin = async (token: string) => {
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const authResp = await verifyMagicLink(token);
      completeAuth(authResp);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : "Liên kết không hợp lệ hoặc đã hết hạn."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="hn-fade-in w-full max-w-md rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="auth-modal-title"
              className="font-serif text-xl font-bold text-[var(--text-primary)]"
            >
              Đồng bộ kho loài vật
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              Tùy chọn đăng nhập để sao lưu Lịch sử &amp; Yêu thích đa thiết bị. Khách vẫn tra cứu
              trọn vẹn không cần tài khoản.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại đăng nhập"
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleMagicSubmit(e)} className="mt-5 space-y-3">
          <div>
            <label
              htmlFor="auth-email-input"
              className="block text-xs font-semibold text-[var(--text-secondary)]"
            >
              Địa chỉ Email (Magic Link không cần mật khẩu)
            </label>
            <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 focus-within:border-[var(--accent-primary)]">
              <Mail className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <input
                id="auth-email-input"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ten-cua-ban@example.com"
                className="min-h-[44px] w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || !email.trim()}
            className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary-solid)] px-4 text-sm font-semibold text-[#FAF6EE] shadow-xs transition-colors hover:bg-[var(--accent-primary-solid-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Gửi liên kết đăng nhập</span>
          </button>
        </form>

        {googleClientId && (
          <div className="mt-4">
            <div className="relative flex items-center py-2">
              <div className="flex-grow border-t border-[var(--border-default)]" />
              <span className="mx-3 shrink text-[11px] font-medium text-[var(--text-muted)] uppercase">
                Hoặc
              </span>
              <div className="flex-grow border-t border-[var(--border-default)]" />
            </div>
            <div ref={googleBtnRef} className="mt-2 flex justify-center" />
          </div>
        )}

        {errorMessage && (
          <p
            role="alert"
            className="mt-3 rounded-xl bg-[var(--accent-primary-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-primary-text)]"
          >
            {errorMessage}
          </p>
        )}

        {magicResult && (
          <div
            role="status"
            className="mt-4 space-y-2.5 rounded-xl border border-[var(--accent-secondary)]/30 bg-[var(--accent-secondary-soft)]/50 p-3.5 text-xs text-[var(--text-primary)]"
          >
            <div className="flex items-start gap-2 font-semibold text-[var(--badge-endemic-text)]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{magicResult.message_vi}</span>
            </div>
            {magicResult.dev_magic_token && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleInstantDevLogin(magicResult.dev_magic_token!)}
                className="inline-flex min-h-[40px] w-full cursor-pointer items-center justify-center rounded-lg border border-[var(--accent-secondary)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--accent-secondary-text)] transition-colors hover:bg-[var(--bg-hover)]"
              >
                Đăng nhập ngay (Liên kết thử nghiệm)
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
