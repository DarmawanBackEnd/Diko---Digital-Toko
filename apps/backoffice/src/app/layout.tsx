import type { Metadata } from 'next';
import './globals.css';
import { AuthGate } from '../components/AuthGate';

export const metadata: Metadata = {
  title: 'Diko Backoffice — Digital Toko POS',
  description: 'Sistem manajemen backoffice offline-first untuk Diko (Digital Toko)',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Nunito+Sans:wght@300;400;500;600;700&family=Rubik:wght@300;400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <AuthGate>{children}</AuthGate>
      </body>
    </html>
  );
}
