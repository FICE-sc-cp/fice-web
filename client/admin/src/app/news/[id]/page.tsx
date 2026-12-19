'use client';

import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type NewsInput } from '@/lib/api';
import { PageHeader } from '@/components/PageHeader';
import { NewsForm, type NewsFormValues } from '@/components/forms/NewsForm';
import { Spinner } from '@/components/ui/Spinner';
import { hapticNotify } from '@/lib/telegram';

/** ISO string -> "YYYY-MM-DDTHH:mm" in local time for <input type="datetime-local">. */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

export default function EditNewsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['news', id],
    queryFn: () => api.newsById(id),
  });

  const archived = !!data?.archivedAt;

  const mutation = useMutation({
    mutationFn: (input: Partial<NewsInput>) =>
      api.updateNews(id, archived ? { ...input, archived: false } : input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['news'] });
      hapticNotify('success');
      router.push('/news');
    },
  });

  function handleSubmit(v: NewsFormValues) {
    mutation.mutate({
      title: v.title,
      details: v.details?.trim() ? v.details : '',
      image: v.image ?? null,
      category: v.category ? v.category : null,
      eventDate: v.isEvent && v.eventDate ? new Date(v.eventDate).toISOString() : null,
      eventLocation:
        v.isEvent && v.eventLocation?.trim() ? v.eventLocation.trim() : null,
      registrationLink: v.registrationLink?.trim() || null,
      buttonText: !v.isEvent && v.buttonText?.trim() ? v.buttonText.trim() : null,
      publishDate: v.publishDate ? new Date(v.publishDate).toISOString() : undefined,
      isDraft: !!v.isDraft,
    });
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-6">
      <PageHeader title={archived ? 'Відновити новину' : 'Редагувати новину'} />
      {archived && (
        <p className="-mt-2 mb-4 text-sm text-muted">
          Зміни, що треба, і натисни «Відновити». Дата публікації лишиться стара;
          щоб новина стала першою, постав сьогоднішню.
        </p>
      )}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : (
        <NewsForm
          submitLabel={archived ? 'Відновити' : 'Зберегти'}
          submitting={mutation.isPending}
          onSubmit={handleSubmit}
          error={mutation.error}
          defaultValues={
            data
              ? {
                  title: data.title,
                  details: data.details ?? '',
                  image: data.image,
                  category: data.category ?? '',
                  isEvent: !!data.eventDate,
                  eventDate: data.eventDate ? toLocalInput(data.eventDate) : '',
                  eventLocation: data.eventLocation ?? '',
                  registrationLink: data.registrationLink ?? '',
                  buttonText: data.buttonText ?? '',
                  publishDate: toLocalInput(data.publishDate),
                  isDraft: data.isDraft,
                }
              : undefined
          }
        />
      )}
    </main>
  );
}
