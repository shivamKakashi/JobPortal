import { Button } from './button';

/** "Load more" under a cursor-paged list (Figma: LoadMore). Hidden when there are no more pages. */
export function LoadMore({ hasMore, loading, onClick, label = 'Load more' }: { hasMore: boolean; loading: boolean; onClick: () => void; label?: string }) {
  if (!hasMore) return null;
  return (
    <div className="flex justify-center py-4">
      <Button variant="outline" loading={loading} onClick={onClick}>
        {label}
      </Button>
    </div>
  );
}
