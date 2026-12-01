import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Container } from '@/components/ui/Container';
import { PageHero } from '@/components/ui/PageHero';
import { safe } from '@/lib/api';
import { bonusApi } from '@/lib/bonus';
import { BonusForm } from './BonusForm';

export const metadata: Metadata = {
  title: { absolute: 'Додаткові бали — Студрада ФІОТ' },
  description:
    'Заявка на додаткові бали за участь у громадському житті університету чи факультету.',
};

export default async function BonusPage() {
  const { open } = await safe(bonusApi.status(), { open: true });
  return (
    <main className="min-h-screen overflow-x-clip pb-24">
      <Container className="pt-6 sm:pt-8">
        <Link href="/" aria-label="На головну" className="inline-block">
          <Image src="/logo_white.png" alt="Студрада ФІОТ" width={160} height={55} priority className="h-8 w-auto sm:h-9" />
        </Link>
      </Container>
      <PageHero
        className="mt-10 sm:mt-14"
        scene="scholar"
        title={
          <>
            Додаткові <span className="text-brand-green">бали</span>
          </>
        }
        says={
          open
            ? 'Семестр уже майже закінчився, тож Студрада подає списки на додаткові бали. Залиш заявку за участь у громадському житті університету чи факультету.'
            : 'Прийом заявок на додаткові бали зараз закрито.'
        }
      />
      {open && (
        <Container className="mt-12 max-w-2xl sm:mt-16">
          <BonusForm />
        </Container>
      )}
    </main>
  );
}
