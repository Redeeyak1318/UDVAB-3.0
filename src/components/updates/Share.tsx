"use client";

import { useState } from "react";
import { Copy, Share2 } from "lucide-react";

export function Share({ title, slug, detail = false }: { title: string; slug: string; detail?: boolean }) {
  const [message, setMessage] = useState("");
  async function send(copy: boolean) {
    const url = new URL("/updates/" + slug, window.location.origin).href;
    setMessage("");
    if (!copy && navigator.share) {
      try {
        await navigator.share({ title, url });
        setMessage("Shared");
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Link copied");
    } catch {
      setMessage("Copy manually: " + url);
    }
  }
  return <div className="news-share">
    <button onClick={() => send(false)} aria-label={"Share " + title}><Share2 size={17} aria-hidden />Share</button>
    {detail && <button onClick={() => send(true)}><Copy size={17} aria-hidden />Copy Link</button>}
    <span role="status">{message}</span>
  </div>;
}
