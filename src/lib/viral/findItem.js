/** Feed ids are numbers from one source and text from others ("seedance-1402"), and come back from the page as text. */
export const findItem = (list, id) => (id == null ? undefined : list.find((p) => String(p.imglumeId) === String(id)));
