import type { Metadata } from "next";
import { Inter, Outfit } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";
import "@/lib/toast";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit" });

export const metadata: Metadata = {
  title: "SSVM ERP — Super Admin",
  description: "ERP Super Administration Panel — Manage all schools, subscriptions, and global settings",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${inter.variable} ${outfit.variable}`}>
      <body className="antialiased bg-[#0a0a0c] text-white">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
