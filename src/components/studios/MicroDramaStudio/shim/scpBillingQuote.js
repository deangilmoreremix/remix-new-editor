// Stands in for aid-studio's scpBillingQuote: the adapter says what a button would run.
export const resolveScpFormImageBillingRequest = (ctx, kind, index) => ctx.imageRequest(kind, index);
export const resolveScpFormGenerateBillingRequest = () => null; // no pending "looks" in our projects
