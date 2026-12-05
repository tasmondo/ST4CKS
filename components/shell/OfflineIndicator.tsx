"use client";
import { useEffect, useState } from "react";

export function OfflineIndicator() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const u = () => setOnline(navigator.onLine);
    u();
    window.addEventListener("online", u);
    window.addEventListener("offline", u);
    return () => {
      window.removeEventListener("online", u);
      window.removeEventListener("offline", u);
    };
  }, []);
  if (online) return null;
  return (
    <div role="status" className="bg-[#3a2a1f] px-4 py-2 text-center text-sm text-sleeve" data-testid="offline-indicator">
      You&rsquo;re offline. Cached crates and your saved collection remain available; new crates and playback of uncached audio need a connection.
    </div>
  );
}
