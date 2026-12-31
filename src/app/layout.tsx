import type { Metadata, Viewport } from "next";
import { Barlow, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { PulseProviders } from "@/components/pulse-providers";

const barlow = Barlow({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-barlow",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Pulse — Voz, Chat, Tela e Launcher de Jogos",
  description:
    "Plataforma PWA para servidores, chat em tempo real, chamadas de voz, compartilhamento de tela e lançamento direto de jogos.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon.svg?v=1", type: "image/svg+xml" },
      { url: "/icon-192.png?v=1", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png?v=1", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png?v=1", sizes: "180x180" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Pulse",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#090B0E" },
    { media: "(prefers-color-scheme: light)", color: "#FFFFFF" },
  ],
};

const THEME_SCRIPT = `
(function(){
  try {
    var saved = localStorage.getItem('pulse_theme');
    var theme = saved === 'light' || saved === 'dark' ? saved : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
})();
`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="pt-BR"
      data-theme="dark"
      suppressHydrationWarning
      className={`${barlow.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <link rel="preconnect" href="https://ghost-hub-three.vercel.app" />
        <link rel="prefetch" href="https://ghost-hub-three.vercel.app" />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="font-sans antialiased">
        <PulseProviders>{children}</PulseProviders>
      </body>
    </html>
  );
}
