/** The one error type the landing page data layer throws. `extra` (optional) is merged into the JSON error body. */
export class HttpError extends Error {
  constructor(status, code, message, extra) {
    super(message || code);
    this.status = status;
    this.code = code;
    if (extra && typeof extra === 'object') this.extra = extra;
  }
}
