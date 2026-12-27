import type { Metadata } from 'next';
import './globals.css';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { HelpHost } from '@/components/help/HelpHost';
import { WorkingNotice } from '@/components/shared/Working';
import '@/lib/errorLogger'; // Inicializa listeners globales

export const metadata: Metadata = {
  title: 'RPG Live',
  description: 'Rol multijugador en tiempo real',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <ErrorBoundary>
          {children}
          <HelpHost />
          <WorkingNotice />
        </ErrorBoundary>
      </body>
    </html>
  );
}
