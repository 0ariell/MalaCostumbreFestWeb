import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  BLOCK_NAMES, blockHref, blockTarget, campaignMs, cssFor, inCampaign, sectionAnchor, sectionTarget, styleFor,
  type LayoutBlock, type LayoutDevice, type LayoutStyle, type WebLayout,
} from '@/lib/domain/webLayout';
import { PillLink } from './ui';
import { Icon } from '@/components/ui/Icon';
import '@/styles/visual-page.css';

const deviceOf = (): LayoutDevice => window.matchMedia('(min-width: 1024px)').matches ? 'desktop'
  : window.matchMedia('(min-width: 640px)').matches ? 'tablet' : 'base';
const ratioOf = { square: '1 / 1', portrait: '4 / 5', wide: '16 / 9' };
const heading = (b: LayoutBlock) => b.kind === 'date' || (b.kind === 'heading' && !!b.text?.trim());
function hasContent(block: LayoutBlock) {
  if (block.kind === 'image' || block.kind === 'video') return !!block.url;
  if (block.kind === 'heading' || block.kind === 'text' || block.kind === 'notice') return !!block.text?.trim();
  if (block.kind === 'button') return !!block.text?.trim() && (block.target === 'tickets' || !!block.url);
  return true;
}

function useViewport() {
  const [device, setDevice] = useState<LayoutDevice>(deviceOf);
  useEffect(() => {
    const queries = [window.matchMedia('(min-width: 640px)'), window.matchMedia('(min-width: 1024px)')];
    const changed = () => setDevice(deviceOf());
    queries.forEach((m) => m.addEventListener('change', changed));
    changed();
    return () => queries.forEach((m) => m.removeEventListener('change', changed));
  }, []);
  return device;
}

function useCampaignClock(layout: WebLayout) {
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    const boundaries = layout.sections.flatMap(({ starts, ends }) => [starts, ends]).filter((v): v is string => !!v).map(campaignMs);
    if (!boundaries.length) return;
    let timeout = 0;
    const tick = () => {
      window.clearTimeout(timeout);
      const now = Date.now();
      setClock(now);
      const next = Math.min(...boundaries.filter((t) => t > now));
      if (Number.isFinite(next)) timeout = window.setTimeout(tick, Math.min(next - now, 2_147_000_000));
    };
    tick();
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearTimeout(timeout); document.removeEventListener('visibilitychange', tick); };
  }, [layout]);
  return clock;
}

const spacing = (value?: number) => value === undefined ? undefined : `${value}px`;
function surface(s: LayoutStyle, css: Record<string, string>, button = false): CSSProperties {
  const { width, height, minHeight, ...properties } = css;
  const visual = {
    ...properties, color: s.color ?? properties.color, backgroundColor: s.background ?? properties.backgroundColor,
    borderRadius: spacing(s.radius) ?? properties.borderRadius, padding: spacing(s.padding) ?? properties.padding,
    textAlign: s.align ?? properties.textAlign, fontSize: spacing(s.size) ?? properties.fontSize,
    fontWeight: s.weight ?? properties.fontWeight, lineHeight: s.lineHeight === undefined ? properties.lineHeight : s.lineHeight / 100,
    letterSpacing: spacing(s.tracking) ?? properties.letterSpacing,
    borderWidth: spacing(s.border) ?? properties.borderWidth, borderStyle: s.border === undefined ? properties.borderStyle : 'solid',
    borderColor: s.borderColor ?? properties.borderColor,
    opacity: s.opacity === undefined ? properties.opacity : s.opacity / 100,
    rotate: s.rotate === undefined ? properties.rotate : `${s.rotate}deg`,
    boxShadow: s.shadow ? { none: 'none', soft: '0 8px 24px rgb(0 0 0 / .22)', strong: '0 16px 40px rgb(0 0 0 / .42)' }[s.shadow] : properties.boxShadow,
    '--visual-duration': s.duration === undefined ? undefined : `${s.duration}ms`,
    '--visual-delay': s.delay === undefined ? undefined : `${s.delay}ms`,
    '--visual-easing': s.easing === 'spring' ? 'cubic-bezier(.2,1.4,.45,1)' : s.easing,
    '--visual-heading-line': s.lineHeight === undefined ? properties.lineHeight : s.lineHeight / 100,
  } as CSSProperties;
  if (button) return visual;
  return { ...visual, width: s.width === undefined ? width : `${s.width}%`, height: spacing(s.height) ?? height, minHeight: spacing(s.minHeight) ?? minHeight };
}

function motionAttributes(style: LayoutStyle) {
  return { 'data-visual-motion': style.motion && style.motion !== 'none' ? style.motion : undefined, 'data-visual-trigger': style.motionTrigger ?? 'load' };
}

interface Props {
  layout: WebLayout;
  inspect: boolean;
  renderNative: (block: LayoutBlock, primary: boolean) => ReactNode;
}

export default function VisualPage({ layout, inspect, renderNative }: Props) {
  const page = useRef<HTMLDivElement>(null);
  const clock = useCampaignClock(layout);
  const device = useViewport();
  const locations = new Set(layout.sections.map((s) => s.id));
  const placed = new Map<string, { block: LayoutBlock; appearance: LayoutStyle }[]>();
  for (const section of layout.sections) for (const block of section.blocks) {
    const appearance = styleFor(block.styles, device);
    const slot = appearance.position === 'free' && appearance.slot && locations.has(appearance.slot) ? appearance.slot : section.id;
    const list = placed.get(slot) ?? [];
    list.push({ block, appearance });
    placed.set(slot, list);
  }
  const sections = layout.sections.map((s) => ({
    ...s, appearance: styleFor(s.styles, device),
    items: placed.get(s.id) ?? [],
  }));
  const visible = new Set(sections.filter((s) => inCampaign(s, clock) && s.appearance.visible !== false &&
    s.items.some((i) => i.appearance.visible !== false && hasContent(i.block))).map((s) => s.id));
  const primary = sections.filter((s) => visible.has(s.id)).flatMap((s) => s.items).find((i) => i.appearance.visible !== false && heading(i.block))?.block.id;
  const eager = sections.find((s) => visible.has(s.id))?.items.find((i) => i.block.kind === 'image' && i.appearance.visible !== false)?.block.id;
  useEffect(() => {
    const id = location.hash.slice(1);
    if (!id) return;
    const frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (inspect || !page.current) return;
    const elements = page.current.querySelectorAll<HTMLElement>('[data-visual-motion]');
    if (!elements.length) return;
    const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) {
        entry.target.classList.add('visual-run');
        observer?.unobserve(entry.target);
      }
    }, { threshold: .1 }) : null;
    for (const el of elements) {
      if (el.dataset.visualTrigger === 'scroll' && observer) observer.observe(el);
      else el.classList.add('visual-run');
    }
    return () => { observer?.disconnect(); elements.forEach((el) => el.classList.remove('visual-run')); };
  }, [inspect, layout, device, clock]);

  return <div className="visual-page" ref={page} data-canvas-device={inspect ? device : undefined}>
    {sections.map((s) => {
      const shown = visible.has(s.id);
      if (!shown && !inspect) return null;
      const cols = s.appearance.columns ?? 1;
      const free = s.items.some((i) => i.appearance.position === 'free' && i.appearance.visible !== false);
      const opacity = (s.overlay ?? 40) / 100;
      const backgroundImage = s.backgroundImage ? `linear-gradient(rgb(0 0 0 / ${opacity}), rgb(0 0 0 / ${opacity})), url(${JSON.stringify(s.backgroundImage)})` : undefined;
      return <section key={s.id} id={sectionAnchor(s.id)} aria-label={s.name} data-edit={inspect ? sectionTarget(s.id) : undefined}
        data-edit-label={inspect ? s.name : undefined} className="visual-section" {...motionAttributes(s.appearance)}
        style={{ ...surface({ ...s.appearance, minHeight: undefined }, cssFor(s.styles, device)), ...(backgroundImage ? { backgroundImage } : {}) }}>
        {inspect && !shown && <p className="visual-placeholder">Esta sección está oculta, vacía o fuera de horario.</p>}
        <div className="visual-grid" data-canvas-section={inspect ? s.id : undefined} style={{
          gridTemplateColumns: cssFor(s.styles, device).gridTemplateColumns ?? `repeat(${cols}, minmax(0, 1fr))`,
          gap: spacing(s.appearance.gap) ?? cssFor(s.styles, device).gap, minHeight: spacing(s.appearance.minHeight ?? (free ? 180 : undefined)),
        }}>
          {s.items.map(({ block, appearance }) => {
            if (appearance.visible === false && !inspect) return null;
            const span = appearance.span === 'full' || block.kind === 'tickets' ? cols : appearance.span === 'two' ? Math.min(2, cols) : 1;
            const css = cssFor(block.styles, device);
            const button = block.kind === 'button';
            const free = appearance.position === 'free';
            const custom = renderCustom(block, primary === block.id, eager === block.id, visible, button ? surface(appearance, css, true) : undefined);
            const body = custom === undefined ? renderNative(block, primary === block.id) : custom;
            if (body == null && !inspect) return null;
            const editable = inspect && /^(heading|text|notice)$/.test(block.kind);
            const manipulable = inspect && block.kind !== 'tickets';
            const geometry = button ? surface({ width: appearance.width, height: appearance.height, minHeight: appearance.minHeight, duration: appearance.duration, delay: appearance.delay, easing: appearance.easing },
              { ...(css.width ? { width: css.width } : {}), ...(css.height ? { height: css.height } : {}), ...(css.minHeight ? { minHeight: css.minHeight } : {}) }) : surface(appearance, css);
            return <div key={block.id} id={block.kind === 'tickets' ? 'entradas' : undefined} className="visual-block"
              data-kind={block.kind} data-edit={inspect ? blockTarget(block.id) : undefined}
              data-edit-label={inspect ? BLOCK_NAMES[block.kind] : undefined} data-preview-hidden={appearance.visible === false || undefined}
              data-canvas-block={manipulable ? block.id : undefined} data-free={free || undefined}
              data-sized={(appearance.width !== undefined || !!css.width) || undefined} data-height={(appearance.height !== undefined || !!css.height) || undefined}
              {...motionAttributes(appearance)}
              data-custom-text-size={appearance.size !== undefined || undefined}
              data-custom-ink={appearance.color !== undefined || undefined}
              data-edit-text={editable && block.text?.trim() ? '' : undefined} data-edit-value={editable ? block.text : undefined}
              data-edit-max={editable ? (block.kind === 'heading' ? 120 : 500) : undefined}
              style={{ ...geometry, gridColumn: free ? undefined : css.gridColumn ?? `span ${span}`,
                ...(free ? { left: `${appearance.x ?? 0}%`, top: `${appearance.y ?? 0}%`, zIndex: appearance.layer ?? 1 } : {}) }}>
              {body ?? <p className="visual-placeholder">{BLOCK_NAMES[block.kind]} sin contenido</p>}
              {manipulable && <>
                <button type="button" className="visual-move" data-canvas-handle="move" title="Arrastrar a otra posición" aria-label={`Mover ${BLOCK_NAMES[block.kind]}`}><Icon name="swap" size={19} /></button>
                <button type="button" className="visual-resize" data-canvas-handle="resize" title="Arrastrar para cambiar el tamaño" aria-label={`Cambiar tamaño de ${BLOCK_NAMES[block.kind]}`}><Icon name="arrowDown" className="-rotate-45" size={19} /></button>
              </>}
            </div>;
          })}
        </div>
      </section>;
    })}
  </div>;
}

function renderCustom(block: LayoutBlock, primary: boolean, eager: boolean, visible: ReadonlySet<string>, buttonStyle?: CSSProperties): ReactNode {
  const copy = block.text?.trim();
  switch (block.kind) {
    case 'heading': {
      const H = primary ? 'h1' : 'h2';
      return copy ? <H className="flyer visual-heading">{copy}</H> : null;
    }
    case 'text': return copy ? <p className="visual-copy">{copy}</p> : null;
    case 'notice': return copy ? <p className="visual-notice">{copy}</p> : null;
    case 'divider': return <hr className="visual-divider" />;
    case 'image':
    case 'video': {
      if (!block.url) return null;
      const style = { aspectRatio: block.ratio && block.ratio !== 'auto' ? ratioOf[block.ratio] : undefined, objectFit: block.fit ?? 'contain' };
      return block.kind === 'image'
        ? <img className="visual-media" src={block.url} alt={block.alt || ''} loading={eager ? 'eager' : 'lazy'} decoding="async" style={style} />
        : <video className="visual-media" src={block.url} aria-label={block.alt || 'Video de la fecha'} controls playsInline preload="none" poster={block.poster} style={style} />;
    }
    case 'button': {
      const href = blockHref(block, visible);
      return copy && href ? <PillLink href={href} style={buttonStyle} data-visual-tone={block.tone} tone={block.tone === 'paper' ? 'solid' : block.tone}>{copy}</PillLink> : null;
    }
    default: return undefined;
  }
}
