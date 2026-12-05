'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';

type FlipBannerCardProps = {
  name: string;
  bannerUrl?: string | null;
  href?: string;
  onClick?: () => void;
  className?: string;
  children: React.ReactNode;
};

export function FlipBannerCard({
  name,
  bannerUrl,
  href,
  onClick,
  className = 'h-72',
  children,
}: FlipBannerCardProps) {
  const card = (
    <div className={`group block w-full [perspective:1200px] ${className}`}>
      <div className="relative h-full w-full transition-transform duration-500 ease-out [transform-style:preserve-3d] group-hover:[transform:rotateY(180deg)] group-focus-visible:[transform:rotateY(180deg)] motion-reduce:[transform:none] [@media(hover:none)]:[transform:none]">
        <div className="absolute inset-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#10192b] [backface-visibility:hidden] motion-reduce:hidden [@media(hover:none)]:hidden">
          {bannerUrl ? (
            <Image
              src={bannerUrl}
              alt=""
              fill
              unoptimized
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
              className="object-cover"
            />
          ) : (
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(16,185,129,0.28),transparent_55%),linear-gradient(160deg,#122033,#0b1220)]" />
          )}
        </div>
        <div className="absolute inset-0 flex flex-col overflow-hidden rounded-2xl border border-emerald-400/30 bg-[#0c1424] p-5 [transform:rotateY(180deg)] [backface-visibility:hidden] motion-reduce:[transform:none] [@media(hover:none)]:[transform:none]">
          {children}
        </div>
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        aria-label={name}
        className="block rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
      >
        {card}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={name}
      className="block w-full rounded-2xl text-left outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
    >
      {card}
    </button>
  );
}
