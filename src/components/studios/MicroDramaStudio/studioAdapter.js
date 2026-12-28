// The `studio` object the step views read (project, running, save, saveItem, run, estimate), over the project store.
export function createStudioAdapter(store) {
  let queue = Promise.resolve();
  // One request at a time, in click order: an edit saved on blur lands before the action clicked next.
  const enqueue = (job) => {
    const id = store.id;
    const next = queue.then(() => (store.id === id ? job() : undefined));
    queue = next.catch(() => {});
    return next;
  };
  /** `change` gets the latest project and returns the fields to replace. */
  const save = (change) => enqueue(async () => {
    Object.assign(store.draft, change(store.draft));
    await store.save();
  });
  const actions = {
    save,
    /** Replaces one item of `scenes`, `assets` or `shots`; `data: null` removes it. */
    saveItem: (list, itemId, data) => save((p) => ({
      [list]: data ? p[list].map((x) => (x.id === itemId ? { ...x, ...data } : x)) : p[list].filter((x) => x.id !== itemId),
    })),
    run: (action, extra = {}) => enqueue(() => store.run({ action, ...extra })),
    estimate: (action, ids) => enqueue(async () => {
      if (store.dirty) await store.save();
      if (store.dirty) throw new Error('Save your changes first');
      const quote = await store.estimate(action, ids);
      if (quote.error) throw new Error(quote.error);
      return { ...quote, project: store.draft };
    }),
  };
  return () => ({ ...actions, project: store.draft, running: !!store.draft.task?.running });
}
