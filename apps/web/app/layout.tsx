import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'UZEED · Members',
  description: 'Paywall + feed demo',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <div className="mx-auto max-w-6xl p-6">{children}</div>
      </body>
    </html>
  );
}
