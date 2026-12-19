import type {AnyActorRef, EventObject, SnapshotFrom, Subscription} from 'xstate';
import type {ReactiveController, ReactiveControllerHost} from 'lit';

/**
 * What `BlockquoteControllerXstateSelector` needs from an actor: `getSnapshot`, `subscribe` and
 * `on`. Any `ActorRef` (the type XState recommends for consumers, such as
 * `ActorRefFrom<typeof machine>`) or `Actor` fits.
 */
export type ObservableActor = Pick<AnyActorRef, 'getSnapshot' | 'subscribe' | 'on'>;

/**
 * The actor to observe: the actor itself, or a function that returns the current one, for an
 * actor that arrives later or changes (a property, a `@lit/context` value). The function may
 * return `undefined` while there is none.
 */
export type ActorSource = ObservableActor | (() => ObservableActor | undefined);

/** The actor a source gives, without `undefined`. */
type ActorOf<TSource extends ActorSource> = TSource extends () => infer TActor
  ? Exclude<TActor, undefined>
  : TSource;

/** `TSelected`, or `TSelected | undefined` when the source is a function that can return none. */
export type SelectedValue<
  TSource extends ActorSource,
  TSelected,
> = TSource extends () => infer TActor
  ? undefined extends TActor
    ? TSelected | undefined
    : TSelected
  : TSelected;

export interface UseSelectorOptions<TSource extends ActorSource, TSelected> {
  /**
   * The actor to observe, or a function `() => actor` when it arrives later or can change
   * (such as a Lit `@property` or a `@lit/context` value).
   */
  actor: TSource;
  /** Extracts the slice of `snapshot` this controller exposes as `value`. */
  selector: (snapshot: SnapshotFrom<ActorOf<TSource>>) => TSelected;
  /**
   * Returns `true` when `previous` and `next` are equal (skipping `requestUpdate()`), or `false`
   * when the host should re-render. Note: opposite boolean direction from Lit's `hasChanged`.
   *
   * Defaults to `Object.is`, which covers 99% of cases out of the box (primitives and unchanged
   * object/array references). Only needed when `selector` allocates a new array or object on each
   * call (e.g. `.filter()`).
   */
  equalityFn?: (previous: TSelected, next: TSelected) => boolean;
}

export type BlockquoteControllerXstateSelectorOptions<
  TSource extends ActorSource,
  TSelected,
> = UseSelectorOptions<TSource, TSelected>;

/** No value selected yet: the first comparison always requests an update. */
const NONE: unique symbol = Symbol('none');

/**
 * # BlockquoteControllerXstateSelector
 *
 * ![Lit](https://img.shields.io/badge/lit-3.0.0-blue.svg)
 *
 * ### Observing an actor you do not own
 *
 * `BlockquoteControllerXstate` owns its actor and stops it when the component leaves the DOM.
 * That would be wrong for a **shared actor** (such as an app-wide shopping cart) or a **child
 * actor** spawned by a parent machine: unmounting a badge or a row must not stop the actor.
 *
 * `BlockquoteControllerXstateSelector` only **observes**:
 * - It never starts or stops the actor.
 * - It subscribes while the host is connected and unsubscribes when disconnected.
 * - It exposes the selected slice as `controller.value` and requests a host update **only** when
 *   that selected value changes.
 *
 * <hr>
 *
 * ### Usage: same mental model as Lit reactive properties
 *
 * In Lit, instead of grouping unrelated values into a single `{count, isOpen}` object property
 * that changes reference on every update, you declare separate `@property()` fields (`count`,
 * `isOpen`) so Lit compares each primitive in O(1) by reference/value (`notEqual`).
 *
 * `BlockquoteControllerXstateSelector` follows that exact same idea — declare one selector per
 * piece of state the component renders:
 *
 * ***cartMachine.js***
 *
 * ```js
 * import {createActor, setup, types} from 'xstate';
 *
 * export const cartMachine = setup({
 *   schemas: {
 *     context: types(),
 *     events: {
 *       ADD: types(),
 *       CLEAR: types(),
 *       TOGGLE_GIFT: types(),
 *       TOGGLE: types(),
 *     },
 *   },
 * }).createMachine({
 *   context: {items: ['Notebook'], giftWrap: false},
 *   initial: 'open',
 *   states: {
 *     open: {on: {TOGGLE: {target: 'closed'}}},
 *     closed: {on: {TOGGLE: {target: 'open'}}},
 *   },
 *   on: {
 *     ADD: ({context}) => ({
 *       context: {...context, items: [...context.items, `Item ${context.items.length + 1}`]},
 *     }),
 *     CLEAR: ({context}) => ({context: {...context, items: []}}),
 *     TOGGLE_GIFT: ({context}) => ({context: {...context, giftWrap: !context.giftWrap}}),
 *   },
 * });
 *
 * export const cartActor = createActor(cartMachine).start();
 * ```
 *
 * ***xstate-cart-header.js***
 *
 * ```js
 * import {html, LitElement} from 'lit';
 * import {BlockquoteControllerXstateSelector} from '@blockquote-web-components/blockquote-controller-xstate';
 * import {cartActor} from './cartMachine.js';
 *
 * export class XstateCartHeader extends LitElement {
 *   // Like two Lit reactive properties: each one selects a primitive (`number`, `boolean`)
 *   count = new BlockquoteControllerXstateSelector(this, {
 *     actor: cartActor,
 *     selector: (s) => s.context.items.length,
 *   });
 *
 *   // Lets the header effortlessly mirror the cart panel's open/closed state (button label,
 *   // `aria-expanded`) without DOM events or coupling — while ignoring unrelated cart changes.
 *   isOpen = new BlockquoteControllerXstateSelector(this, {
 *     actor: cartActor,
 *     selector: (s) => s.matches('open'),
 *   });
 *
 *   render() {
 *     // Toggling `giftWrap` in `<xstate-cart-panel>` re-renders the panel,
 *     // yet causes 0 re-renders here because neither `items.length` nor `matches('open')` changed.
 *     return html`
 *       <strong>Cart (${this.count.value})</strong>
 *       <button \@click=${() => cartActor.trigger.TOGGLE()}>
 *         ${this.isOpen.value ? 'Close cart' : 'Open cart'}
 *       </button>
 *     `;
 *   }
 * }
 * ```
 *
 * **`new BlockquoteControllerXstateSelector(this, {actor, selector, equalityFn})`**
 *
 * - `this`: the host component (a Lit `ReactiveControllerHost`, usually the `LitElement` itself).
 * - `actor` (required): the `ActorRef` / `Actor` to observe, or a function `() => actor` when it
 *   arrives later or can change (such as a Lit `@property` or a `@lit/context` value).
 * - `selector` (required): `(snapshot) => selected` — extracts the slice exposed as
 *   `controller.value`.
 * - `equalityFn` (optional): `(prev, next) => boolean` — defaults to `Object.is`. Returns `true`
 *   when both values are equal (skipping `requestUpdate()`). Unnecessary in 99% of cases.
 *
 * ***`selector` vs `equalityFn` (and why `equalityFn` is unnecessary 99% of the time)***
 *
 * `selector` and `equalityFn` have two distinct jobs:
 *
 * | Option | Role | Runs when |
 * | --- | --- | --- |
 * | `selector(snapshot)` | **What to read**: extracts the piece of `snapshot` exposed as `controller.value` | On every snapshot (and when `.value` is read) |
 * | `equalityFn(prev, next)` | **Did it stay the same?**: returns `true` to skip `requestUpdate()`, `false` to re-render (`Object.is` by default) | After `selector`, comparing previous vs new selected value |
 *
 * **Why you do not need `equalityFn` in 99% of cases:**
 *
 * By default, `equalityFn` is `Object.is` — the same O(1) comparison Lit uses for `@property()`:
 * - **Primitives (`number`, `string`, `boolean`, `undefined`)**: `s => s.context.items.length`,
 *   `s => s.matches('open')`, `s => s.status` — `2 === 2` and `true === true`, so `Object.is`
 *   works automatically.
 * - **Multiple values from the same actor**: create two `BlockquoteControllerXstateSelector`
 *   fields (`count` and `isOpen`, as above) instead of returning `{count, isOpen}` from one
 *   selector. Each field holds a primitive, allocates nothing, and needs no `equalityFn`.
 * - **Existing arrays or objects straight from `context`**: `s => s.context.items` (without
 *   `.filter` or `.map`) keeps the exact same reference until `items` actually changes in the
 *   machine, so `Object.is` works automatically too.
 *
 * **The 1% case where `equalityFn` *is* needed:**
 *
 * Only when `selector` builds a **brand-new array or object** on every call — such as
 * `.filter(...)` or `.map(...)`. Because `['a'] !== ['a']` in JavaScript (two different array
 * instances in memory), `Object.is` would re-render on every snapshot unless you compare the
 * items with `equalityFn`:
 *
 * ```ts
 * addedItems = new BlockquoteControllerXstateSelector(this, {
 *   actor: cartActor,
 *   // `.filter(...)` allocates a new array on every snapshot
 *   selector: (s) => s.context.items.filter((item) => item.startsWith('Item ')),
 *   // `true` = equal, do NOT re-render (note: opposite boolean direction from Lit's `hasChanged`)
 *   equalityFn: (prev, next) =>
 *     prev.length === next.length && prev.every((item, i) => item === next[i]),
 * });
 * ```
 *
 * ***Passing the actor: direct reference vs function (`@property` and `@lit/context`)***
 *
 * - **Module-level / already-created actor**: pass it directly (`actor: cartActor`).
 * - **Lit `@property` or `@lit/context`**: pass a **function** (`actor: () => this.actor`).
 *
 * In both `@property` and `@lit/context`, `this.actor` is still `undefined` in the element's
 * constructor and may be replaced with a different actor later. The controller evaluates the
 * function on connect and before every update (`hostUpdate`), automatically switching
 * subscriptions when the actor arrives or changes. While it returns `undefined`, `value` is also
 * `undefined`:
 *
 * ```ts
 * class EditorPane extends LitElement {
 *   \@property({attribute: false}) actor?: ActorRefFrom<typeof editorMachine>;
 *
 *   docTitle = new BlockquoteControllerXstateSelector(this, {
 *     actor: () => this.actor,
 *     selector: (s) => s.context.title,
 *   });
 *
 *   override render() {
 *     return html`${this.docTitle.value ?? 'No document'}`;
 *   }
 * }
 * ```
 *
 * ***Lifecycle and emitted events (`on`)***
 *
 * - **Accepts any `ActorRef`**: works with `ActorRefFrom<typeof machine>` as well as `Actor`; it
 *   only uses `getSnapshot`, `subscribe` and `on`.
 * - **Always fresh on read and reconnect**: `value` reads from the current actor's snapshot, so
 *   it is up to date in `render`, in `willUpdate`, and when reconnecting after changes occurred
 *   while detached.
 * - **Tracks completion and errors**: unlike XState's `actor.select()` (which only runs on
 *   `next`), this controller also re-evaluates on `complete` and `error`, so `s => s.status` sees
 *   `'stopped'`, `'done'` and `'error'`. Subscriptions use `passive: true`, leaving unhandled
 *   error reporting to the actor's owner.
 * - **Emitted events (`controller.on`)**: listens to `enq.emit(...)` events, `'*'`, or
 *   `'xstate.rejection'` (on an `Actor`). Handlers survive reconnections, follow new actors
 *   returned by `() => this.actor`, and only fire while the host is connected. There is no
 *   `dispatchEmitted` because multiple observers watching the same actor would dispatch duplicate
 *   DOM events.
 * - **Read-only**: send events through the actor itself (`actor.send(...)` or `actor.trigger`).
 * <hr>
 */
export class BlockquoteControllerXstateSelector<
  TSource extends ActorSource,
  TSelected,
> implements ReactiveController {
  readonly host: ReactiveControllerHost;
  readonly #source: TSource;
  readonly #selector: (snapshot: SnapshotFrom<ActorOf<TSource>>) => TSelected;
  readonly #equalityFn: (previous: TSelected, next: TSelected) => boolean;
  /**
   * Handles the events the actor emits (`enq.emit`), like `actor.on(type, handler)`, with `'*'`
   * for every emitted event and `'xstate.rejection'` (on an `Actor`) when a transition refuses an
   * event with `reject(...)` (`'*'` does not receive it, as in `actor.on`). The handlers are kept
   * by the controller: they receive the events of the subscribed actor while the host is
   * connected, also after a reconnection or when a host update switches to a different actor.
   * Returns a subscription to remove the handler.
   */
  readonly on: ActorOf<TSource>['on'];
  readonly #emittedHandlers = new Set<{
    type: string;
    handler: (event: EventObject) => void;
  }>();
  #connected = false;
  /** The actor `#subscription` listens to. */
  #subscribed?: ObservableActor;
  #subscription?: Subscription;
  #emittedSubscription?: Subscription;
  #rejectionSubscription?: Subscription;
  /** The value the host was last asked to render. */
  #selected: TSelected | undefined | typeof NONE = NONE;

  constructor(
    host: ReactiveControllerHost,
    {actor, selector, equalityFn = Object.is}: UseSelectorOptions<TSource, TSelected>
  ) {
    this.#source = actor;
    this.#selector = selector;
    this.#equalityFn = equalityFn;
    // Typed by the actor's `on`; its emitted events do not resolve while generic
    this.on = ((type: string, handler: (event: EventObject) => void): Subscription => {
      const entry = {type, handler};
      this.#emittedHandlers.add(entry);
      return {
        unsubscribe: () => {
          this.#emittedHandlers.delete(entry);
        },
      };
    }) as ActorOf<TSource>['on'];
    (this.host = host).addController(this);
  }

  /** The current actor: the one given, or the one the function returns now. */
  get actor(): ActorOf<TSource> | undefined {
    const source = this.#source;
    return (typeof source === 'function' ? source() : source) as ActorOf<TSource> | undefined;
  }

  /**
   * The selected value, computed from the current actor's snapshot when read: it is up to date
   * in `render`, in `willUpdate` and after a reconnection. `undefined` while the function
   * returns no actor.
   */
  get value(): SelectedValue<TSource, TSelected> {
    const actor = this.actor;
    return (actor ? this.#selector(actor.getSnapshot()) : undefined) as SelectedValue<
      TSource,
      TSelected
    >;
  }

  hostConnected(): void {
    this.#connected = true;
    this.#subscribe();
  }

  /** Before each update: follows a new actor (a new property or context value). */
  hostUpdate(): void {
    if (!this.#connected) {
      return;
    }
    if (this.actor !== this.#subscribed) {
      this.#subscribe();
    } else {
      // The host is about to render: compare later snapshots with what it reads now, which may
      // depend on host properties that changed without a new snapshot
      this.#selected = this.value as TSelected | undefined;
    }
  }

  /** Stops listening. The actor belongs to someone else: it is never stopped here. */
  hostDisconnected(): void {
    this.#connected = false;
    this.#unsubscribe();
  }

  #subscribe(): void {
    this.#unsubscribe();
    const actor = (this.#subscribed = this.actor);
    // `actor.select()` would only evaluate the selector on `next`, but neither `stop()` nor a
    // terminal error emits there: compare on `error` and `complete` too, so a selector that
    // reads `status` sees `'stopped'`, `'done'` or `'error'`.
    this.#subscription = actor?.subscribe({
      next: this.#compare,
      error: this.#compare,
      complete: this.#compare,
      // The actor's errors are its owner's: they are still reported as unhandled
      passive: true,
    });
    this.#emittedSubscription = actor?.on('*', this.#onEmitted);
    // `'*'` skips the built-in `xstate.rejection` event: listen for it by name
    this.#rejectionSubscription = actor?.on('xstate.rejection', this.#onRejection);
    // The value may have changed while disconnected, or the actor is a different one
    this.#compare();
  }

  #unsubscribe(): void {
    this.#subscription?.unsubscribe();
    this.#subscription = undefined;
    this.#emittedSubscription?.unsubscribe();
    this.#emittedSubscription = undefined;
    this.#rejectionSubscription?.unsubscribe();
    this.#rejectionSubscription = undefined;
    this.#subscribed = undefined;
  }

  /** Delivers an event emitted by the current actor to the matching `on` handlers. */
  #notifyHandlers(event: EventObject, wildcard: boolean): void {
    for (const {type, handler} of this.#emittedHandlers) {
      // A handler may disconnect the host or change the source; an old actor's event is dropped
      if (!this.#connected || this.actor !== this.#subscribed) {
        break;
      }
      if ((wildcard && type === '*') || type === event.type) {
        // One failing handler does not keep the others from receiving the event
        try {
          handler(event);
        } catch (error) {
          setTimeout(() => {
            throw error;
          });
        }
      }
    }
    // Also with no handler, or when the last one changed the source
    if (this.#connected && this.actor !== this.#subscribed) {
      this.#subscribe();
    }
  }

  #onEmitted = (event: EventObject): void => {
    this.#notifyHandlers(event, true);
  };

  #onRejection = (event: EventObject): void => {
    this.#notifyHandlers(event, false);
  };

  /** Requests an update when the selected value is not the one the host was asked to render. */
  #compare = (): void => {
    const previous = this.#selected;
    const next = this.value as TSelected | undefined;
    // `undefined` (no actor) is compared as it is: `equalityFn` only receives selected values
    const same =
      previous !== NONE &&
      (previous === undefined || next === undefined
        ? previous === next
        : this.#equalityFn(previous, next));
    if (!same) {
      this.#selected = next;
      this.host.requestUpdate();
    }
  };
}
