import type { Metadata } from "next";
import { IBM_Plex_Mono, Inter } from "next/font/google";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import "@xyflow/react/style.css";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-inter",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-mono",
  display: "swap",
});

const rawAppUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
const metadataBase = (() => {
  try {
    return new URL(rawAppUrl || "http://localhost:3000");
  } catch {
    return new URL("http://localhost:3000");
  }
})();

export const metadata: Metadata = {
  metadataBase,
  title: { default: "0break — Find your stack's breaking point", template: "%s · 0break" },
  description: "Stress-test your architecture against real free-tier quotas before you build.",
  icons: { icon: "/0break-icon.svg" },
  openGraph: {
    title: "0break — Find where your stack breaks",
    description: "Stress-test your architecture against real free-tier quotas before you build.",
    images: [{ url: "/og/default.png", width: 1200, height: 630, alt: "0break Architecture Simulator" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "0break — Find where your stack breaks",
    description: "Stress-test your architecture against real free-tier quotas before you build.",
    images: ["/og/default.png"],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${ibmPlexMono.variable}`}>
      <body>
        <header className="site-header">
          <div className="site-header-inner">
            <Link href="/" className="wordmark" aria-label="0break home"><span>0</span>break<span className="wordmark-period">.</span></Link>
            <nav aria-label="Main navigation">
              <Link href="/#presets" className="nav-link">Presets</Link>
              <Link href="/arena" className="nav-link">Arena</Link>
              <Link href="/radar" className="nav-link">Radar</Link>
              <Link href="/manual" className="button button-outline">Manual mode <ArrowUpRight size={14} aria-hidden="true" /></Link>
            </nav>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
