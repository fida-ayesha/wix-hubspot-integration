import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Wix ↔ HubSpot Integration',
  description: 'Bidirectional contact sync and form capture between Wix and HubSpot',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
