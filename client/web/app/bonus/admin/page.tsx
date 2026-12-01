import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Container } from '@/components/ui/Container';
import { FrogScene } from '@/components/ui/ThemedFrogs';
import { NOINDEX } from '@/lib/seo';
import { BonusAdmin } from './BonusAdmin';

export const metadata: Metadata = {
  title: { absolute: 'Додаткові бали — президія' },
  robots: NOINDEX,
  referrer: 'no-referrer',
};

export default function BonusAdminPage() {
  return (
    <main className="min-h-screen pb-24">
      <Container className="max-w-[90rem] pt-6 sm:pt-8">
        <div className="flex items-end justify-between gap-4">
          <div>
            <Link href="/" aria-label="На головну" className="inline-block">
              <Image src="/logo_white.png" alt="Студрада ФІОТ" width={160} height={55} priority className="h-8 w-auto sm:h-9" />
            </Link>
            <h1 className="mt-8 text-4xl font-black leading-none tracking-tight sm:text-5xl">
              Додаткові <span className="text-brand-green">бали</span>
            </h1>
          </div>
          <FrogScene scene="scholar" className="h-20 w-auto shrink-0 sm:h-24" />
        </div>
        <div className="mt-8">
          <BonusAdmin />
        </div>
      </Container>
    </main>
  );
}
