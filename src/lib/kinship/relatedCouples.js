/** Couples who are related by blood, or linked by milk kinship. */
import { createKinshipCalculator } from './coefficients.js';
import { createKinshipFinder } from './routes.js';

/** Enough generations for any recorded pedigree, while bounding the listing. */
const LINE_LIMITS = { maxGenerations: 24, limit: 20000 };

/**
 * `inbreeding` is the coefficient of inbreeding (F) of the couple's children:
 * the coefficient of kinship of the couple themselves. `routes` names the wife
 * relative to the husband.
 *
 * @param {import('./graph.js').KinshipGraph} graph
 */
export function findRelatedCouples(graph) {
  const calculator = createKinshipCalculator(graph.parents);
  const seen = new Set();
  const related = [];
  const milk = [];
  for (const { man, woman } of graph.couples) {
    const key = [man, woman].sort().join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    const inbreeding = calculator.kinship(man, woman);
    if (!inbreeding && !graph.hasMilk) continue;
    const routes = createKinshipFinder(graph, man).routesTo(woman, { allBlood: true });
    if (inbreeding) {
      const { entries } = calculator.contributions(man, woman, LINE_LIMITS);
      related.push({
        man,
        woman,
        inbreeding,
        commonAncestors: [...new Set(entries.map((entry) => entry.ancestorId))],
        routes: routes.filter((route) => route.kind === 'blood'),
      });
    }
    const milkRoutes = routes.filter((route) => route.kind === 'milk');
    if (milkRoutes.length) milk.push({ man, woman, routes: milkRoutes });
  }
  related.sort((a, b) => b.inbreeding - a.inbreeding);
  return { examined: seen.size, related, milk };
}
