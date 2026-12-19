import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { EmptyStateIllustration } from "@/components/brand/EmptyStateIllustration";
import { HnLogoMark } from "@/components/brand/HnLogoMark";

export default function AnimalNotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-[var(--border-default)] bg-[var(--bg-canvas)]/90">
        <div className="mx-auto flex h-16 max-w-6xl items-center px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <HnLogoMark size={34} />
            <span className="text-xl font-bold tracking-tight text-[var(--text-primary)]">hn</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto flex flex-1 flex-col items-center justify-center px-4 py-12 text-center">
        <EmptyStateIllustration />
        <h1 className="mt-4 font-serif text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
          Không tìm thấy loài vật này
        </h1>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
          Đường dẫn có thể đã thay đổi hoặc loài vật chưa được lưu trong hệ thống. Bạn hãy quay lại
          trang tra cứu để tìm loài mới nhé!
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--accent-primary-solid)] px-6 text-sm font-semibold text-[#FAF6EE] transition-colors hover:bg-[var(--accent-primary-solid-hover)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Về trang tra cứu chính</span>
        </Link>
      </main>
    </div>
  );
}
