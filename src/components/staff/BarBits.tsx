import { bar } from '@/lib/door/bar';
import { MENU_ITEM } from './StaffShell';
import { useFullscreen } from './appMode';

export function FullscreenItem() {
  const fs = useFullscreen();
  if (fs.full || !fs.can) return null;
  return <button type="button" className={MENU_ITEM} onClick={fs.enter}>Pantalla completa</button>;
}
export function ReviewBanner({ count }: { count: number }) {
  const items = bar.reviewItems();
  return (
    <div role="status" className="flex items-start justify-between gap-3 rounded-[var(--radius-ctl)] bg-warn/15 px-3 py-2.5 text-sm font-semibold text-warn-ink">
      <span>
        {count === 1 ? 'Quedó algo sin resolver' : `Quedaron ${count} cosas sin resolver`}: anotalo y avisale a un dueño.
        {items.slice(-2).map((i) => <span key={i.ref} className="mt-1 block font-normal">{i.message}</span>)}
      </span>
      <button type="button" className="min-h-11 shrink-0 cursor-pointer px-2 underline underline-offset-4" onClick={() => bar.clearReview()}>Entendido</button>
    </div>
  );
}
