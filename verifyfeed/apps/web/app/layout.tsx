import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './globals.css';
import { Providers } from '../components/Providers';
import { SiteFooter, SiteHeader } from '../components/Site';

export const metadata: Metadata = {
  title: { default: 'VerifyFeed · Verify what you see', template: '%s · VerifyFeed' },
  description: 'A browser extension that checks images, video, audio and text for signs of AI generation, manipulation and misleading information, with transparent evidence and human fact-checking.',
  icons: { icon: '/favicon.svg' },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-svh">
        <Providers>
          <SiteHeader />
          <main>{children}</main>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
