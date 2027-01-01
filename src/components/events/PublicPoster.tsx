"use client";

import Image from "next/image";
import { useState } from "react";
import { IndustrialStripes } from "@/components/ui";
import type { PublicEvent } from "@/types/event";

export function PublicPoster({ event, loading = "lazy" }: { event: PublicEvent; loading?: "lazy" | "eager" }) {
  const [failed, setFailed] = useState<string | null>(null);
  const src = event.posterUrl;
  if (!src || failed === src) return <div className="grid h-full place-content-center gap-2 bg-ink text-center text-paper">
    <span className="text-4xl"><IndustrialStripes /></span>
    <span className="technical">UDVAB 3.0</span>
  </div>;
  return <Image unoptimized fill loading={loading} src={src} alt={event.posterAlt || event.title + " event poster"}
    style={{ objectFit: "contain" }} onError={() => setFailed(src)} />;
}
