'use client';

import { useEffect } from 'react';
import { createBackend } from './workshop-backend';

export default function Bootstrap({ shell }: { shell: string }) {
  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (url && key) Reflect.set(window, 'workshopBackend', createBackend(url, key));
    if (document.querySelector('script[data-workshop]')) return;
    const script = document.createElement('script');
    script.type = 'module';
    script.src = '/workshop.js';
    script.dataset.workshop = 'true';
    document.body.append(script);
  }, []);

  return <div className="workshop-root" dangerouslySetInnerHTML={{ __html: shell }} />;
}
