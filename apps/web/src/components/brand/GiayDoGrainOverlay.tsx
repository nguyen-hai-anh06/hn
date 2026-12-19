import React from "react";

/**
 * Lớp vân Giấy Dó siêu nhẹ cho chế độ Sáng (dùng SVG pattern tĩnh thay cho filter feTurbulence).
 */
export function GiayDoGrainOverlay() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 opacity-[0.04] dark:hidden"
    >
      <svg className="h-full w-full" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="hn-giay-do-tile" width="64" height="64" patternUnits="userSpaceOnUse">
            <circle cx="9" cy="14" r="0.8" fill="#5E564C" />
            <circle cx="29" cy="7" r="0.6" fill="#5E564C" />
            <circle cx="51" cy="21" r="0.9" fill="#5E564C" />
            <circle cx="17" cy="43" r="0.7" fill="#5E564C" />
            <circle cx="42" cy="54" r="0.8" fill="#5E564C" />
            <circle cx="58" cy="41" r="0.6" fill="#5E564C" />
            <path d="M22 28c2.5-1 5-.4 7 0.8" stroke="#5E564C" strokeWidth="0.5" fill="none" />
            <path d="M36 16c1.8 1.2 3.4 2.2 5.2 2" stroke="#5E564C" strokeWidth="0.5" fill="none" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#hn-giay-do-tile)" />
      </svg>
    </div>
  );
}
