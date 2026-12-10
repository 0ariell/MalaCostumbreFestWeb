import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Une clases de Tailwind sin que se pisen (la utilidad estándar de shadcn/ui, decisión 018). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
