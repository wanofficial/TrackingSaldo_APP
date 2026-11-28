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
