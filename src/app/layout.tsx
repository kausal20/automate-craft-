import type { Metadata } from "next";
import { DM_Mono, DM_Sans, Figtree, Inter, JetBrains_Mono } from "next/font/google";
import "@xyflow/react/dist/style.css";
import "./globals.css";
import Footer from "@/components/Footer";
import AppChrome from "@/components/AppChrome";
import { SupabaseProvider } from "@/components/providers/SupabaseProvider";
import { CreditsProvider } from "@/components/providers/CreditsProvider";
import { RuntimeDebugProbe } from "@/components/RuntimeDebugProbe";
import { SplashScreen } from "@/components/SplashScreen";

const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const dmSans = DM_Sans({
  variable: "--font-chat-sans",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

const dmMono = DM_Mono({
  variable: "--font-chat-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "AutomateCraft — AI Agents That Call, Chat, and Book for You",
    template: "%s | AutomateCraft",
  },
  description:
    "Describe the job in one prompt. AutomateCraft builds a chat, voice, or calling agent to do it — alone, or as part of your AI team. No code required.",
  manifest: "/manifest.json",
  metadataBase: new URL("https://automatecraft.ai"),
  openGraph: {
    type: "website",
    siteName: "AutomateCraft",
    title: "AutomateCraft — AI Agents That Call Your Leads and Answer Your Customers",
    description:
      "Tell us the job — calling leads, answering customers, booking meetings. We build the agent, you test it, then it starts work.",
  },
  twitter: {
    card: "summary_large_image",
    title: "AutomateCraft — AI Agents That Call Your Leads and Answer Your Customers",
    description:
      "One prompt builds your chat, voice, or calling agent. Use agents one by one, or together as an AI team.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const showRuntimeDebugProbe =
    process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_ENABLE_RUNTIME_DEBUG === "true";

  return (
    <html
      lang="en"
      className={`${figtree.variable} ${inter.variable} ${jetbrainsMono.variable} ${dmSans.variable} ${dmMono.variable} h-full antialiased`}
    >
      <body className="min-h-full font-sans">
        <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[999999] focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg">
          Skip to content
        </a>
        <SupabaseProvider>
          <CreditsProvider>
            {showRuntimeDebugProbe ? <RuntimeDebugProbe /> : null}
            <SplashScreen />
            <AppChrome navbar={null} footer={<Footer />}>
              {children}
            </AppChrome>
          </CreditsProvider>
        </SupabaseProvider>
      </body>
    </html>
  );
}
