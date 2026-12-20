import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import '../public/workshop.css';

export const metadata: Metadata = {
  title: 'Smart Workshop',
  description: 'Vehicle repair and workshop management',
};

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
