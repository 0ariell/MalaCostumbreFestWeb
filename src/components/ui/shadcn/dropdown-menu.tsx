/**
 * Menú desplegable de shadcn/ui (decisión 018), adaptado a la casa: colores y radios del sistema (DESIGN.md), sin
 * lucide (los íconos son los de `Icon`) y solo las piezas que se usan. Radix se ocupa de lo difícil: foco, flechas,
 * letra inicial, Escape, tocar afuera, devolver el foco al botón y abrir hacia arriba si abajo no entra.
 */
import * as React from 'react';
import { DropdownMenu as DropdownMenuPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

function DropdownMenu(props: React.ComponentProps<typeof DropdownMenuPrimitive.Root>) {
  return <DropdownMenuPrimitive.Root data-slot="dropdown-menu" {...props} />;
}

function DropdownMenuTrigger(props: React.ComponentProps<typeof DropdownMenuPrimitive.Trigger>) {
  return <DropdownMenuPrimitive.Trigger data-slot="dropdown-menu-trigger" {...props} />;
}

function DropdownMenuContent({ className, sideOffset = 6, collisionPadding = 12, ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Content>) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        data-slot="dropdown-menu-content"
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          'mc-dropdown z-50 max-h-(--radix-dropdown-menu-content-available-height) w-[min(19rem,calc(100vw-2rem))] overflow-y-auto',
          'origin-(--radix-dropdown-menu-content-transform-origin) rounded-[18px] border border-line-strong bg-surface p-1.5 text-ink',
          'shadow-[0_20px_50px_rgb(0_0_0/.4)]',
          className,
        )}
        {...props}
      />
    </DropdownMenuPrimitive.Portal>
  );
}

function DropdownMenuGroup(props: React.ComponentProps<typeof DropdownMenuPrimitive.Group>) {
  return <DropdownMenuPrimitive.Group data-slot="dropdown-menu-group" {...props} />;
}

function DropdownMenuItem({ className, variant = 'default', ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Item> & { variant?: 'default' | 'danger' }) {
  return (
    <DropdownMenuPrimitive.Item
      data-slot="dropdown-menu-item"
      data-variant={variant}
      className={cn(
        'flex min-h-12 w-full cursor-pointer items-start gap-3 rounded-[12px] px-3 py-2.5 text-left text-[15px] outline-none select-none',
        'data-highlighted:bg-surface-2 data-disabled:cursor-not-allowed data-disabled:opacity-55',
        // Apagada pero legible (el motivo va en la segunda línea): aria-disabled, no `disabled`, para que siga en el recorrido.
        'aria-disabled:cursor-not-allowed aria-disabled:text-muted aria-disabled:[&_svg]:text-faint',
        '[&_svg]:mt-0.5 [&_svg]:shrink-0 [&_svg]:text-chrome',
        'data-[variant=danger]:text-bad-ink data-[variant=danger]:[&_svg]:text-bad-ink',
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuLabel({ className, ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Label>) {
  return <DropdownMenuPrimitive.Label data-slot="dropdown-menu-label" className={cn('px-3 py-2 text-[13px] font-semibold text-muted', className)} {...props} />;
}

function DropdownMenuSeparator({ className, ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return <DropdownMenuPrimitive.Separator data-slot="dropdown-menu-separator" className={cn('-mx-1.5 my-1.5 h-px bg-line', className)} {...props} />;
}

export { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator };
