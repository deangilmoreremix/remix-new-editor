// The services a person can sell for one audit. They start from what the audit recommended (each recommendation already names the service that covers it),
// and everything is editable afterwards: name, description, deliverables, one-off or monthly, price. Prices start empty; none is ever suggested.
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'service';
// Work that is naturally a regular retainer rather than a one-off job. Only a starting point: the person changes it with one dropdown.
const MONTHLY = /(short-form|series|review generation|content refresh|social media|monthly)/i;

const recsOf = (report) => {
  const s = (report && report.recommendations && report.recommendations.sections) || {};
  return Object.values(s).flatMap((x) => (x && x.items) || []);
};

/** Suggested services from the audit's own recommendations, in priority order. Each carries the evidence-backed actions that it covers as proposed deliverables. */
export function suggestedServices(report) {
  const rec = report && report.recommendations;
  if (!rec || !Array.isArray(rec.services)) return [];
  const all = recsOf(report);
  const used = new Set();
  return rec.services.slice(0, 12).map((s) => {
    let id = slug(s.service); let n = 2; while (used.has(id)) id = `${slug(s.service)}-${n++}`; used.add(id);
    const mine = all.filter((r) => r.service === s.service || (s.recommendationIds || []).includes(r.id));
    return {
      id, name: String(s.service).slice(0, 80), description: String(s.pitch || '').slice(0, 400),
      deliverables: mine.slice(0, 4).map((r) => String(r.action || r.title).slice(0, 160)),
      billing: MONTHLY.test(s.service) ? 'monthly' : 'one-time', price: null, included: s.priority !== 'low', custom: false, priority: s.priority || 'medium',
      basis: mine.slice(0, 3).map((r) => String(r.title).slice(0, 120)),
    };
  });
}

/** Good, Better and Best, from the top of the list: Good covers the first two services, Better the first four, Best all of them. Names and contents can be changed. */
export function suggestedPackages(services) {
  const ids = services.filter((s) => s.included !== false).map((s) => s.id);
  const take = (n) => ids.slice(0, n);
  const pk = (id, name, summary, serviceIds) => ({ id, name, summary, serviceIds, extras: [], price: null });
  return [
    pk('good', 'Good', 'The most important fixes, done once.', take(2)),
    pk('better', 'Better', 'The important fixes plus the next ones that help visitors become enquiries.', take(4)),
    pk('best', 'Best', 'Everything the audit recommends.', ids),
  ];
}

/** The timeline starts as the three stages of the 90-day plan; each row can be reworded. */
export function suggestedTimeline(report) {
  const p = report && report.recommendations && report.recommendations.plan90;
  const row = (when, list) => ({ when, what: (list || []).slice(0, 4).map((t) => t.task).join('; ').slice(0, 300) || 'Review and re-audit.' });
  return p ? [row('Days 1 to 30', p.days1to30), row('Days 31 to 60', p.days31to60), row('Days 61 to 90', p.days61to90)] : [];
}
