import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import "@xyflow/react/style.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "0break — Find your stack's breaking point", template: "%s · 0break" },
  description: "Stress-test your architecture against real free-tier quotas before you build.",
  icons: { icon: "/0break-icon.svg" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <div className="site-header-inner">
            <Link href="/" className="wordmark" aria-label="0break home"><span>0</span>break<span className="wordmark-period">.</span></Link>
            <nav aria-label="Main navigation">
              <Link href="/#presets" className="nav-link">Presets</Link>
              <Link href="/manual" className="button button-outline">Manual mode <ArrowUpRight size={14} aria-hidden="true" /></Link>
            </nav>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
