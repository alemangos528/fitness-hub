import type { Metadata, Viewport } from "next";
import AuthGate from "@/components/AuthGate";
import Nav from "@/components/Nav";
import { MotionProvider } from "@/components/motion";
// DM Sans (variable, with optical sizes) for all text; DM Mono for small labels and chart axes.
// Digits come from Plus Jakarta Sans via a unicode-range face in globals.css, because DM Sans
// has no tabular figures and every number in the app needs them.
import "@fontsource-variable/dm-sans/opsz.css";
import "@fontsource/dm-mono/400.css";
import "@fontsource/dm-mono/500.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Fitness Hub",
  description: "Recovery, sleep, training, nutrition and body composition in one place.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Fitness Hub", statusBarStyle: "black-translucent" },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icon-192.png", sizes: "192x192" }],
    apple: "/apple-touch-icon.png",
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F3F5F7" },
    { media: "(prefers-color-scheme: dark)", color: "#0B0D10" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <MotionProvider>
          <AuthGate>
            <div className="app">
              <Nav />
              {children}
            </div>
          </AuthGate>
        </MotionProvider>
      </body>
    </html>
  );
}
