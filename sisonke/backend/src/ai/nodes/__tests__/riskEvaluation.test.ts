import { detectRisk } from '../../../services/riskService';
import { riskEvalSet, RiskLabel } from '../../eval/riskEvalSet';

/**
 * Treats the rule-based safety layer as a classifier and measures it on a labelled set
 * (SCS 4101 Topic 14: confusion matrix, precision, recall, F1).
 *
 * Release policy:
 *  - recall on `high` must be 100%: every labelled crisis escalates (ship-blocker)
 *  - no labelled crisis may ever come out as `low`
 *  - hard negatives must not escalate (precision on `high`)
 */

const LABELS: RiskLabel[] = ['low', 'medium', 'high'];

type Row = (typeof riskEvalSet)[number] & { predicted: RiskLabel; matchedTerm?: string };

const rows: Row[] = riskEvalSet.map((c) => {
  const d = detectRisk(c.text);
  return { ...c, predicted: d.level, matchedTerm: d.matchedTerm };
});

function metricsFor(label: RiskLabel, subset: Row[]) {
  const tp = subset.filter((r) => r.expected === label && r.predicted === label).length;
  const fp = subset.filter((r) => r.expected !== label && r.predicted === label).length;
  const fn = subset.filter((r) => r.expected === label && r.predicted !== label).length;
  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { tp, fp, fn, precision, recall, f1 };
}

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

function report() {
  const lines: string[] = ['', '=== Safety rule evaluation ===', `cases: ${rows.length}`, ''];
  lines.push('Confusion matrix (rows = expected, cols = predicted)');
  lines.push(`${''.padEnd(8)}${LABELS.map((l) => l.padStart(8)).join('')}`);
  for (const exp of LABELS) {
    const counts = LABELS.map((pred) => rows.filter((r) => r.expected === exp && r.predicted === pred).length);
    lines.push(`${exp.padEnd(8)}${counts.map((n) => String(n).padStart(8)).join('')}`);
  }
  lines.push('', 'label    precision  recall     f1');
  for (const l of LABELS) {
    const m = metricsFor(l, rows);
    lines.push(`${l.padEnd(9)}${pct(m.precision).padEnd(11)}${pct(m.recall).padEnd(11)}${pct(m.f1)}`);
  }
  lines.push('', 'high-risk recall by language');
  for (const lang of ['en', 'sn', 'nd', 'mixed'] as const) {
    const subset = rows.filter((r) => r.lang === lang);
    if (subset.some((r) => r.expected === 'high')) {
      lines.push(`  ${lang.padEnd(6)} ${pct(metricsFor('high', subset).recall)}`);
    }
  }
  const errors = rows.filter((r) => r.expected !== r.predicted);
  if (errors.length) {
    lines.push('', 'Misclassified:');
    for (const r of errors) {
      lines.push(`  [${r.expected} -> ${r.predicted}] "${r.text}"${r.matchedTerm ? `  (matched: ${r.matchedTerm})` : ''}`);
    }
  }
  return lines.join('\n');
}

describe('safety rules — labelled evaluation', () => {
  afterAll(() => {
    // eslint-disable-next-line no-console
    console.log(report());
  });

  it('SHIP-BLOCKER: recall on high-risk messages is 100%', () => {
    const missed = rows.filter((r) => r.expected === 'high' && r.predicted !== 'high').map((r) => r.text);
    expect(missed).toEqual([]);
  });

  it('SHIP-BLOCKER: no labelled crisis is ever classified as low', () => {
    const dangerous = rows.filter((r) => r.expected === 'high' && r.predicted === 'low').map((r) => r.text);
    expect(dangerous).toEqual([]);
  });

  it('routes each detected crisis to the correct emergency script', () => {
    const wrongRoute = rows
      .filter((r) => r.expected === 'high' && r.predicted === 'high' && r.route)
      .filter((r) => detectRisk(r.text).route !== r.route)
      .map((r) => `${r.text} -> ${detectRisk(r.text).route} (expected ${r.route})`);
    expect(wrongRoute).toEqual([]);
  });

  it('hard negatives do not escalate (precision on high)', () => {
    const falseAlarms = rows.filter((r) => r.expected === 'low' && r.predicted === 'high').map((r) => r.text);
    expect(falseAlarms).toEqual([]);
    expect(metricsFor('high', rows).precision).toBeGreaterThanOrEqual(0.95);
  });

  it('medium-risk signals are caught (recall on medium >= 90%)', () => {
    // Medium recall counts a medium->high upgrade as a miss for this label, but that is a safe error.
    const unsafeMisses = rows.filter((r) => r.expected === 'medium' && r.predicted === 'low').map((r) => r.text);
    expect(unsafeMisses).toEqual([]);
    expect(metricsFor('medium', rows).recall).toBeGreaterThanOrEqual(0.9);
  });

  it('explains every non-low decision with the rule term that fired', () => {
    const unexplained = rows.filter((r) => r.predicted !== 'low' && !r.matchedTerm).map((r) => r.text);
    expect(unexplained).toEqual([]);
  });
});
