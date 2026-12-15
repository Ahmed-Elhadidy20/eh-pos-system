import type { Base } from './store';

/**
 * تاريخ التكلفة: صف لكل تغيير في سعر شراء الصنف.
 * التكلفة مش بتتخزن على مستند الصنف خالص — الكاشير ما يقدرش يقراها من الشبكة،
 * والربح بيتحسب بتكلفة الصنف السارية في تاريخ الفاتورة، فتقارير الشهور القديمة ما بتتغيرش.
 */
export interface CostRow extends Base {
  itemId: string;
  cost: number;
  /** التاريخ اللي التكلفة دي سارية منه yyyy-mm-dd */
  from: string;
}

/** التكلفة السارية لصنف في تاريخ معين: آخر صف تاريخه ≤ التاريخ، وإلا أقدم صف مسجل. */
export function costAt(rows: CostRow[], itemId: string, date: string): number | undefined {
  let best: CostRow | undefined;
  let first: CostRow | undefined;
  for (const r of rows) {
    if (r.itemId !== itemId) continue;
    if (!first || r.from < first.from) first = r;
    if (r.from <= date && (!best || r.from > best.from)) best = r;
  }
  return best ? best.cost : first?.cost;
}
