import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Bootstrap from './bootstrap';

export default function Page() {
  // Share the same workshop shell with the offline preview.
  const source = readFileSync(join(process.cwd(), 'public/index.html'), 'utf8');
  const shell = source.split('<body>')[1].split('</body>')[0];
  return <Bootstrap shell={shell} />;
}
