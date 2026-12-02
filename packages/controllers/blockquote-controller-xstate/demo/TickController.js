/**
 * @typedef {object} TickControllerOptions
 * @property {number} interval Milliseconds between updates.
 * @property {() => boolean} while Ticks while it returns `true`; checked after each host update.
 */

/**
 * Requests a host update every `interval` ms while `while()` is `true`, for UI that depends on
 * the current time (a countdown). Stops when the condition turns `false` and on disconnect.
 *
 * Only ticks while the host is connected: Lit still runs an update requested during
 * `disconnectedCallback`, and `hostUpdated` must not start an interval that would keep a removed
 * element alive.
 * @implements {import('lit').ReactiveController}
 */
export class TickController {
  /** @type {ReturnType<typeof setInterval> | undefined} */
  #id;

  #connected = false;

  /**
   * @param {import('lit').ReactiveControllerHost} host
   * @param {TickControllerOptions} options
   */
  constructor(host, options) {
    this.options = options;
    (this.host = host).addController(this);
  }

  get running() {
    return this.#id !== undefined;
  }

  hostConnected() {
    this.#connected = true;
  }

  hostUpdated() {
    if (this.#connected && this.options.while()) {
      this.#id ??= setInterval(() => this.host.requestUpdate(), this.options.interval);
    } else {
      this.#stop();
    }
  }

  hostDisconnected() {
    this.#connected = false;
    this.#stop();
  }

  #stop() {
    clearInterval(this.#id);
    this.#id = undefined;
  }
}
