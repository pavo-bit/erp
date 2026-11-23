import type { Metadata } from "next";
import { Inter, Outfit } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";
import "@/lib/toast";

const inter=Inter({subsets:["latin"],variable:"--font-inter"});
const outfit=Outfit({subsets:["latin"],variable:"--font-outfit"});
export const metadata:Metadata={
  title:"SSVM ERP — Platform Administration",
  description:"SSVM ERP platform console for tenant governance, analytics, security and infrastructure operations.",
};
export default function RootLayout({children}:{children:React.ReactNode}){
  return <html lang="en" className={inter.variable+" "+outfit.variable}><body className="antialiased"><AuthProvider>{children}</AuthProvider></body></html>;
}
