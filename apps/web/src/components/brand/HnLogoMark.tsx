import React from "react";

interface HnLogoMarkProps {
  className?: string;
  size?: number;
}

/**
 * Biểu trưng dấu triện Đỏ Son kết hợp chữ "hn" và 3 vạch sóng âm thanh mảnh.
 */
export function HnLogoMark({ className = "", size = 36 }: HnLogoMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="10" fill="var(--accent-primary)" />
      <rect
        x="2.25"
        y="2.25"
        width="31.5"
        height="31.5"
        rx="8"
        stroke="#FAF6EE"
        strokeOpacity="0.35"
        strokeWidth="1"
      />
      {/* Chữ h và n tối giản */}
      <path
        d="M8.5 11.5V24.5M8.5 18.2C8.5 16.3 10 15 11.8 15C13.6 15 14.8 16.2 14.8 18.2V24.5"
        stroke="#FAF6EE"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M18.6 24.5V15.3M18.6 18.2C18.6 16.3 20.1 15 21.9 15C23.7 15 25 16.2 25 18.2V24.5"
        stroke="#FAF6EE"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* 3 vạch sóng âm thanh mảnh góc trên phải */}
      <path
        d="M27.8 9.2V12.2M30.2 7.8V13.6M25.4 10.2V11.2"
        stroke="#FAF6EE"
        strokeOpacity="0.9"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  );
}
