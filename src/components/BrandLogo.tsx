"use client";

import React from "react";
import { Link } from "react-router";

interface BrandLogoProps {
  textGradientStyle?: React.CSSProperties;
  subtitle?: React.ReactNode;
  isHero?: boolean;
  title?: string;
}

export default function BrandLogo({
  textGradientStyle,
  isHero = true,
  title = "Ruben's Moments of Joy",
}: BrandLogoProps) {
  return (
    <Link
      to="/"
      className="group inline-flex items-center gap-3 select-none min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-full"
      title="Return to Ruben's Moments of Joy home"
    >
      <div
        className={`relative rounded-full overflow-hidden shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105 ${
          isHero
            ? "w-10 h-10 sm:w-11 sm:h-11 ring-1 ring-white/40 shadow-lg shadow-black/40"
            : "w-9 h-9 ring-1 ring-zinc-900/15 dark:ring-white/20"
        }`}
      >
        <img
          src="/Elie_Logo_Avatar/WebsiteIcon.jpeg"
          alt="Ruben portrait"
          width={44}
          height={44}
          decoding="async"
          className="w-full h-full object-cover"
        />
      </div>

      <span
        className={`font-display font-semibold tracking-[-0.03em] leading-none transition-colors duration-200 ${
          isHero
            ? "text-[20px] sm:text-[24px] text-white py-0.5 whitespace-nowrap"
            : "text-[19px] sm:text-[22px] text-[#111317] dark:text-[#fafaf9] group-hover:text-amber-600 dark:group-hover:text-amber-400 truncate"
        }`}
      >
        {isHero ? (
          <>
            <span className="relative inline-block sm:hidden">
              <span
                aria-hidden="true"
                className="absolute inset-0 select-none pointer-events-none"
                style={{
                  color: "rgba(10, 12, 18, 0.82)",
                  WebkitTextStroke: "2.5px rgba(10, 12, 18, 0.82)",
                  textShadow:
                    "0 2px 5px rgba(0, 0, 0, 0.85), 0 4px 16px rgba(0, 0, 0, 0.72)",
                }}
              >
                Ruben
              </span>
              <span
                className="relative z-10"
                style={textGradientStyle || undefined}
              >
                Ruben
              </span>
            </span>
            <span className="relative hidden sm:inline-block">
              <span
                aria-hidden="true"
                className="absolute inset-0 select-none pointer-events-none"
                style={{
                  color: "rgba(10, 12, 18, 0.82)",
                  WebkitTextStroke: "2.5px rgba(10, 12, 18, 0.82)",
                  textShadow:
                    "0 2px 5px rgba(0, 0, 0, 0.85), 0 4px 16px rgba(0, 0, 0, 0.72)",
                }}
              >
                {title}
              </span>
              <span
                className="relative z-10"
                style={textGradientStyle || undefined}
              >
                {title}
              </span>
            </span>
          </>
        ) : (
          <>
            <span className="sm:hidden">Ruben</span>
            <span className="hidden sm:inline">{title}</span>
          </>
        )}
      </span>
    </Link>
  );
}
