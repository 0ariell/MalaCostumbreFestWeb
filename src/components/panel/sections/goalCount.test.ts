import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { goalCount } from './Ranking';
import { GoalsProgress } from './Publicas';

describe('avance de objetivos', () => {
  it('usa las ingresadas para la barra, los hitos y cuanto falta', () => {
    const row = { promoterId: 'p1', name: 'Juana', entries: 12, checkedIn: 3, vipUnits: 0, me: false, nextGoal: 10, nextReward: 20000 };
    expect(goalCount('pagadas', row)).toBe(12);
    expect(goalCount('ingresadas', row)).toBe(3);
    const html = renderToStaticMarkup(GoalsProgress({ board: { basis: 'ingresadas', mode: 'mayor', rows: [row] }, goals: null }));
    expect(html).toContain('aria-valuenow="3"');
    expect(html).toContain('Le faltan 7');
    expect(html).not.toContain('aria-valuenow="12"');
  });
});
