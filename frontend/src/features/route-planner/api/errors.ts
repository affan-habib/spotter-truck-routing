/** An error whose message is safe and useful to show to the driver. */
export class PlanError extends Error {
  /**
   * Whether sending the same trip again can succeed, as after a network failure or a busy
   * service. It is false when the trip itself has to change, such as an unknown place.
   */
  readonly retryable: boolean;
  /** The HTTP status of the answer, or null when there was no usable answer. */
  readonly status: number | null;

  constructor(message: string, { retryable = true, status = null }: { retryable?: boolean; status?: number | null } = {}) {
    super(message);
    this.name = "PlanError";
    this.retryable = retryable;
    this.status = status;
  }
}
