import React from "react";

/**
 * Minh họa nét mảnh mang cảm hứng vòng tròn Trống Đồng & chim Lạc/Hạc cho Empty State.
 */
export function EmptyStateIllustration({ className = "" }: { className?: string }) {
  return (
    <svg
      width="168"
      height="136"
      viewBox="0 0 168 136"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Vòng tròn đồng tâm lấy cảm hứng mặt trống đồng */}
      <circle
        cx="84"
        cy="68"
        r="54"
        stroke="var(--border-strong)"
        strokeOpacity="0.45"
        strokeWidth="1.25"
        strokeDasharray="4 4"
      />
      <circle
        cx="84"
        cy="68"
        r="41"
        stroke="var(--border-strong)"
        strokeOpacity="0.35"
        strokeWidth="1.25"
      />
      <circle
        cx="84"
        cy="68"
        r="27"
        stroke="var(--accent-gold)"
        strokeOpacity="0.4"
        strokeWidth="1.1"
      />
      {/* Vân mây cách điệu */}
      <path
        d="M28 95C36 95 40 89 48 89C55 89 58 95 66 95"
        stroke="var(--border-strong)"
        strokeOpacity="0.55"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      <path
        d="M106 43C113 43 117 38 124 38C130 38 133 43 140 43"
        stroke="var(--border-strong)"
        strokeOpacity="0.55"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
      {/* Dáng chim Hạc / chim Lạc nét đơn tối giản */}
      <path
        d="M54 70C63 68 71 63 77 56C81 51 86 45 92 44C97 43 102 45 108 42L115 39L105 47C102 52 96 57 90 61C97 64 106 65 114 63C104 71 91 74 79 72C72 78 65 84 58 88C64 81 67 76 68 72C62 72 57 71 54 70Z"
        stroke="var(--accent-primary)"
        strokeOpacity="0.72"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="96.5" cy="46.5" r="1.3" fill="var(--accent-primary)" fillOpacity="0.8" />
    </svg>
  );
}
