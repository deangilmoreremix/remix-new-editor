// Tailwind class tokens for the shared 3-zone studio "workbench" shell used by
// Template Studio and Cinema Template Studio (see components/studio/studioWorkbench.js).
// Kept separate from cinematicTheme.js so it does not depend on that file.
export const WORKBENCH_THEME = {
  header: 'flex shrink-0 items-center gap-3 border-b border-white/10 bg-black/40 px-4 py-2.5 backdrop-blur-xl sm:px-6',
  zone: 'min-w-0 px-4 py-4 sm:px-5 xl:h-full xl:overflow-y-auto xl:border-r xl:border-white/10',
  zoneLast: 'min-w-0 px-4 py-4 sm:px-5 xl:h-full xl:overflow-y-auto',
  tab: 'relative whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium text-white/60 transition hover:bg-white/[0.06] hover:text-white',
  tabActive: 'relative whitespace-nowrap rounded-lg bg-primary px-3 py-1.5 text-[13px] font-semibold text-black',
  segment: 'inline-flex shrink-0 rounded-full border border-white/10 bg-white/[0.04] p-0.5',
  segmentBtn: 'rounded-full px-3 py-1 text-xs font-medium text-white/60 transition hover:text-white',
  segmentBtnActive: 'rounded-full bg-primary px-3 py-1 text-xs font-semibold text-black',
  segmentGroup: 'flex flex-wrap gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1',
  segmentGroupBtn: 'min-h-9 flex-1 rounded-lg px-3 py-1.5 text-sm font-medium text-white/65 transition hover:bg-white/[0.06] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary',
  segmentGroupBtnActive: 'min-h-9 flex-1 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary',
  actionBar: 'sticky bottom-0 z-20 flex shrink-0 flex-wrap items-center gap-3 border-t border-white/10 bg-black/70 px-4 py-3 backdrop-blur-xl sm:px-6',
  generate: 'flex h-11 min-w-[180px] flex-1 items-center justify-center rounded-xl bg-primary px-6 text-sm font-semibold text-black shadow-[0_0_28px_rgba(217,255,0,0.18)] transition hover:bg-primary-hover disabled:opacity-60 sm:flex-none',
  dot: 'absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary',
};
