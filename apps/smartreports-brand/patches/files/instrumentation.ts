// SmartVideo patch: public-only fetch
// Runs once when the server starts (Next.js loads src/instrumentation.ts by itself). See ./lib/public-only-fetch.ts.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { installPublicOnlyFetch } = await import("./lib/public-only-fetch");
    installPublicOnlyFetch();
  }
}
