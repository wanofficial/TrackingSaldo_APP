import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { Suspense } from "react";
import { AppGate } from "@/components/auth/AppGate";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { Providers } from "./providers";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta-sans",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "TrackingSaldo",
    template: "%s · TrackingSaldo",
  },
  description: "Kelola proyek, pemasukan, pengeluaran, dan laporan keuangan dalam satu tempat.",
};

// AuthProvider intentionally holds children until /auth/me resolves, so these
// authenticated routes can briefly block on the session check. Opting out keeps
// Next 16's instant-navigation validator from treating the dropped segment as a bug.
export const instant = false;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={jakarta.variable}>
      <body className="min-h-full antialiased">
        <Suspense fallback={<div className="min-h-screen bg-app-bg" />}>
          <Providers>
            <AuthProvider>
              <AppGate>{children}</AppGate>
            </AuthProvider>
          </Providers>
        </Suspense>
      </body>
    </html>
  );
}
