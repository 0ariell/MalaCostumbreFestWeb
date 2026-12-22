import { describe, expect, it } from 'vitest';
import { rewardSteps } from './GoalRewards';
import { milestonesFor } from './Ranking';

const goal = (minCount: number, reward = 0) => ({ id: `g${minCount}`, minCount, reward, promoterId: null, active: true, rewardTicketTypeId: reward ? null : 't1' });

describe('premios de entrada por escalones', () => {
  const goals = [goal(6), goal(2), goal(4)];
  it('muestra los canjeables, solo el próximo y cuenta los canjeados', () => {
    const s = rewardSteps(goals, ['g2'], 5);
    expect(s.ready.map((g) => g.minCount)).toEqual([4]);
    expect(s.next?.minCount).toBe(6);
    expect(s.claimed).toBe(1);
  });
  it('sin ventas: nada para canjear', () => expect(rewardSteps(goals, [], 0)).toMatchObject({ ready: [], claimed: 0, next: { minCount: 2 } }));
  it('todo canjeado: sin próximo', () => expect(rewardSteps(goals, ['g2', 'g4', 'g6'], 9)).toEqual({ ready: [], next: null, claimed: 3 }));
  it('el recorrido en plata no mezcla los premios de entrada', () => {
    expect(milestonesFor([goal(2), goal(25, 25000)], { promoterId: 'p', nextGoal: null, nextReward: null })).toEqual([{ count: 25, reward: 25000 }]);
  });
});
