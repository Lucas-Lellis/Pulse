import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pulse — Voz, Chat, Tela e Launcher de Jogos",
    short_name: "Pulse",
    description:
      "Plataforma PWA para servidores, chat, voz, compartilhamento de tela e lançamento direto de jogos.",
    start_url: "/",
    display: "standalone",
    background_color: "#090B0E",
    theme_color: "#090B0E",
    lang: "pt-BR",
    icons: [
      { src: "/icon-192.png?v=1", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png?v=1", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icon-maskable-512.png?v=1",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
