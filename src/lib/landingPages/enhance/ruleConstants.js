// The names a visibility / conditional-content rule may use. A leaf module (no imports) so the page save path can read them
// without pulling in variants.js, which imports templates.js.
export const RULE_KEYS = Object.freeze(['device', 'firstname', 'lastname', 'company', 'role', 'city', 'custom1', 'custom2', 'custom3', 'personalLink', 'now']);
export const RULE_OPS = Object.freeze(['equals', 'notEquals', 'exists', 'notExists', 'in', 'contains', 'before', 'after']);
export const DEVICES = Object.freeze(['mobile', 'tablet', 'desktop']);
