import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "@/lib/suppress-deprecations";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { AnnouncementBanner } from "@/components/AnnouncementBanner";
import { Providers } from "@/components/Providers";
import { Toaster } from "sonner";
import { PageTransition } from "@/components/animations/PageTransition";
import { CursorSpotlight } from "@/components/animations/CursorSpotlight";
import { ExtensionAttrGuard } from "@/components/ExtensionAttrGuard";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "CampusCoder - Student Coding Community",
    template: "%s | CampusCoder",
  },
  description: "A student coding community for workshops, coding practice, placement preparation, and peer learning.",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [
      { url: "/apple-icon.svg" },
    ],
  },
  openGraph: {
    title: "CampusCoder - Student Coding Community",
    description: "A student coding community for workshops, coding practice, placement preparation, and peer learning.",
    type: "website",
    siteName: "CampusCoder",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#080b11" },
    { media: "(prefers-color-scheme: light)", color: "#0f172a" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body
        className="min-h-full flex flex-col bg-slate-950 text-slate-100 selection:bg-emerald-500/30 selection:text-emerald-300 relative"
        suppressHydrationWarning
      >
        <ExtensionAttrGuard />
        <CursorSpotlight />
        <Providers>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-full focus:bg-emerald-500 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#042016]"
          >
            Skip to content
          </a>
          <AnnouncementBanner />
          <Navbar />
          <main id="main-content" className="flex-1 flex flex-col overflow-x-hidden relative z-10">
            <PageTransition>
              {children}
            </PageTransition>
          </main>
          <Footer />
        </Providers>
        <Toaster
          theme="dark"
          position="bottom-right"
          richColors
          closeButton
          toastOptions={{
            style: {
              border: '1px solid rgba(30, 41, 59, 0.6)',
              background: 'rgba(17, 24, 39, 0.95)',
              backdropFilter: 'blur(12px)',
            },
          }}
        />
      </body>
    </html>
  );
}
