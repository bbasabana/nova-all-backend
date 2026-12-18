import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nova · Administration",
  description: "Le compte Nova : sauvegarde chiffrée et synchronisation de Nova Argent et Nova Tâches.",
  robots: { index: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
