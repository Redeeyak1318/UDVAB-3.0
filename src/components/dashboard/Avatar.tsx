"use client";

import Image from "next/image";
import { useState } from "react";

export function Avatar({ name, picture, size = 36 }: { name: string; picture: string | null; size?: number }) {
  const [broken, setBroken] = useState<string | null>(null);
  const initials = name.split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  return <span className="desk-avatar" style={{ width: size, height: size }} aria-hidden>
    {picture && broken !== picture ? <Image src={picture} alt="" width={size} height={size} unoptimized
      referrerPolicy="no-referrer" onError={() => setBroken(picture)} /> : initials}
  </span>;
}
