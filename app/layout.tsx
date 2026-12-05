import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/shell/Providers";
import { AppHeader } from "@/components/shell/AppHeader";
import { MobileNav } from "@/components/shell/MobileNav";
import { MiniPlayer } from "@/components/shell/MiniPlayer";
import { OfflineIndicator } from "@/components/shell/OfflineIndicator";
import { getMode, getSimulation } from "@/lib/config/env";
import { SimulationBridge } from "@/components/simulation/SimulationBridge";

export const metadata: Metadata = {
  title: { default: "CR4TES — Weekly Digs", template: "%s · CR4TES" },
  description: "Weekly crates of new vinyl releases recommended by UK independent record shops. Browse the crate, inspect the sleeve, play it on the deck, save it to your collection.",
  manifest: "/manifest.webmanifest",
  applicationName: "CR4TES",
  appleWebApp: { capable: true, title: "CR4TES", statusBarStyle: "black-translucent" },
  icons: { icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }, { url: "/icons/icon-192.png", sizes: "192x192" }], apple: "/icons/apple-touch-icon.png" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#111213",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const mode = getMode();
  const sim = getSimulation();
  return (
    <html lang="en-GB">
      <body className="min-h-dvh">
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <Providers>
          <SimulationBridge enabled={sim.enabled} account={sim.account} />
          <AppHeader mode={mode} />
          <OfflineIndicator />
          <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1440px] px-4 pb-28 pt-4 outline-none md:px-6 md:pb-12">
            {children}
          </main>
          <MiniPlayer />
          <MobileNav />
        </Providers>
      </body>
    </html>
  );
}
