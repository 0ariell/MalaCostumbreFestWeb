import { test, expect } from '@playwright/test';
import { install } from './mock';

for (const width of [390, 1440]) {
  test(`la portada entra una sola vez, sin parpadeos (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await install(page, { latency: 20 });
    await page.addInitScript(() => {
      const frames: { t: number; heading?: number; logo?: number }[] = [];
      (window as any).__motionFrames = frames;
      const tick = () => {
        const visible = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
          .find((el) => el.getBoundingClientRect().width > 0);
        const heading = visible('main h1');
        const logo = visible('[data-reveal-kind="logo"]');
        if (heading || logo) frames.push({ t: performance.now(),
          heading: heading ? Number(getComputedStyle(heading).opacity) : undefined,
          logo: logo ? Number(getComputedStyle(logo).opacity) : undefined });
        if (!(window as any).__motionDone && (!frames.length || performance.now() < frames[0].t + 1200)) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.goto('/');
    await expect(page.getByText('Cargando la fecha…')).toBeVisible();
    await expect(page.locator('main h1:visible')).toBeVisible();
    await page.waitForTimeout(800);
    const frames = await page.evaluate(() => {
      (window as any).__motionDone = true;
      return (window as any).__motionFrames as { t: number; heading?: number; logo?: number }[];
    });
    expect(frames[0].t, 'los datos listos conservan dos segundos de presentación').toBeGreaterThanOrEqual(1950);
    for (const key of ['heading', 'logo'] as const) {
      const values = frames.map((frame) => frame[key]).filter((value): value is number => value !== undefined);
      expect(values.length).toBeGreaterThan(3);
      const backwards = values.some((value, index) => index > 0 && value + .025 < values[index - 1]);
      expect(backwards, `${key}: ${values.map((n) => n.toFixed(2)).join(', ')}`).toBe(false);
      expect(values.at(-1)).toBe(1);
    }
  });
}
