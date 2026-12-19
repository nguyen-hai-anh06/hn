"use client";

import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { HnLogoMark } from "@/components/brand/HnLogoMark";
import { useAuth } from "@/contexts/AuthContext";
import { ApiClientError, verifyMagicLink } from "@/lib/api-client";

function VerifyMagicLinkInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { completeAuth } = useAuth();
  const startedRef = useRef(false);

  const token = searchParams.get("token") || "";
  const rawNext = searchParams.get("next") || "/";
  const safeNext = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

  const [status, setStatus] = useState<"loading" | "success" | "error">(
    token ? "loading" : "error"
  );
  const [message, setMessage] = useState<string>(
    token ? "Đang xác thực liên kết đăng nhập..." : "Liên kết đăng nhập bị thiếu mã xác thực."
  );

  useEffect(() => {
    if (!token || startedRef.current) return;
    startedRef.current = true;

    void verifyMagicLink(token)
      .then((resp) => {
        completeAuth(resp);
        setStatus("success");
        setMessage(`Xin chào ${resp.user.display_name}! Đang chuyển hướng...`);
        window.setTimeout(() => {
          router.replace(safeNext);
        }, 700);
      })
      .catch((err) => {
        setStatus("error");
        setMessage(
          err instanceof ApiClientError
            ? err.message
            : "Liên kết đăng nhập không hợp lệ hoặc đã hết hạn."
        );
      });
  }, [token, safeNext, completeAuth, router]);

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-4 text-center">
      <div className="w-full rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 shadow-sm">
        <div className="mx-auto flex justify-center">
          <HnLogoMark size={40} />
        </div>
        <h1 className="mt-4 font-serif text-xl font-bold text-[var(--text-primary)]">
          Xác thực tài khoản hn
        </h1>

        <div className="mt-4 flex flex-col items-center gap-3 text-sm text-[var(--text-secondary)]">
          {status === "loading" && (
            <Loader2 className="h-7 w-7 animate-spin text-[var(--accent-primary)]" />
          )}
          {status === "success" && (
            <CheckCircle2 className="h-8 w-8 text-[var(--badge-endemic-text)]" />
          )}
          {status === "error" && <AlertCircle className="h-8 w-8 text-[var(--accent-primary)]" />}
          <p>{message}</p>
        </div>

        <Link
          href={safeNext}
          className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-5 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
        >
          Quay về trang chủ
        </Link>
      </div>
    </div>
  );
}

export default function VerifyMagicLinkPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-[var(--text-secondary)]">
          Đang tải trang xác thực...
        </div>
      }
    >
      <VerifyMagicLinkInner />
    </Suspense>
  );
}
