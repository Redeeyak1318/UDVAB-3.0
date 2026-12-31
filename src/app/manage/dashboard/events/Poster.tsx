"use client";

import Image from "next/image";
import { ImageIcon } from "lucide-react";
import { useState } from "react";

export function Poster({ src, alt }: { src: string | null; alt: string }) {
  const [broken, setBroken] = useState("");
  return <div className="ops-poster">{src && src !== broken ?
    <Image src={src} alt={alt} width={800} height={450} unoptimized onError={() => setBroken(src)} /> :
    <span className="technical"><ImageIcon size={22} aria-hidden />{src ? "Unavailable" : "No poster"}</span>}
  </div>;
}
