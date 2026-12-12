import {createActor} from 'xstate';
import {restoreActor} from 'xstate/persist';
import type {RestoreActorOptions} from 'xstate/persist';
import type {
  Actor,
  ActorOptions,
  AnyMachineSnapshot,
  AnyStateMachine,
  EmittedFrom,
  EventFrom,
  EventObject,
  RequiredActorOptionsFor,
  RejectionFrom,
  RequiredActorOptionsKeys,
  Snapshot,
  SnapshotFrom,
  Subscription,
  TransitionCheck,
} from 'xstate';
import type {ReactiveController, ReactiveControllerHost} from 'lit';

/**
 * `createActor` options for `TMachine`: required (`{input}`) when the machine's input does not
 * accept `undefined`, as in `createActor`.
 */
type ControllerActorOptions<TMachine extends AnyStateMachine> = [
  RequiredActorOptionsKeys<TMachine>,
] extends [never]
  ? {options?: ActorOptions<TMachine>}
  : {options: ActorOptions<TMachine> & RequiredActorOptionsFor<TMachine>};

/**
 * Keys JavaScript reads on its own (`await`, `JSON.stringify`, `Object.prototype` methods): the
 * proxies never treat them as events, so an event with one of these names is sent with `send`.
 */
type NotEventKey = keyof typeof Object.prototype | 'then' | 'toJSON';

/**
 * `controller.trigger`: one typed sender per event type, from `schemas.events`. Same signatures
 * as XState's `actor.trigger`, but a stable proxy owned by the controller: it always sends to
 * the current actor, so it can be kept or destructured.
 */
export type ControllerTrigger<TMachine extends AnyStateMachine> = Omit<
  Actor<TMachine>['trigger'],
  NotEventKey
>;

/**
 * `controller.can`: the `trigger` keys and payloads, returning `snapshot.can(...)` for the
 * current actor. A stable proxy owned by the controller, like `trigger`.
 */
export type ControllerCan<TMachine extends AnyStateMachine> = {
  [K in keyof ControllerTrigger<TMachine>]: (
    ...args: Parameters<ControllerTrigger<TMachine>[K]>
  ) => boolean;
};

/**
 * `controller.check`: the `trigger` keys and payloads, returning `snapshot.check(...)` for the
 * current actor: `'accepted'`, `'unhandled'`, or `'rejected'` / `'partial'` with the reasons
 * typed from `schemas.rejections`. A stable proxy owned by the controller, like `trigger`.
 */
export type ControllerCheck<TMachine extends AnyStateMachine> = {
  [K in keyof ControllerTrigger<TMachine>]: (
    ...args: Parameters<ControllerTrigger<TMachine>[K]>
  ) => TransitionCheck<RejectionFrom<TMachine>>;
};

/**
 * A stable object whose keys are event types: `proxy.X(payload)` calls
 * `fn({ ...payload, type: 'X' })`. Nothing is stored: `fn` decides which actor answers.
 * Symbols (`Symbol.toPrimitive`, ...) are not events. Neither are the keys JavaScript reads on
 * its own (`NotEventKey`): a `then` function would make the proxy a thenable that never settles
 * when awaited, and `JSON.stringify`, string or number conversion and the `Object.prototype`
 * methods (`toString`, `valueOf`, `hasOwnProperty`, ...) would send an event. Those keys answer
 * as on a plain object (`then` and `toJSON` are `undefined`).
 */
const createEventProxy = <T extends object>(fn: (event: EventObject) => unknown): T =>
  new Proxy({} as T, {
    get: (target, key) =>
      typeof key === 'string' && key !== 'then' && key !== 'toJSON' && !(key in target)
        ? (payload?: object) => fn({...payload, type: key})
        : Reflect.get(target, key),
  });

/**
 * The DOM events dispatched on the host with `dispatchEmitted`, from `schemas.emitted`: each
 * emitted type becomes a `CustomEvent` whose `detail` is the rest of the emitted event. Merge it
 * into `HTMLElementEventMap` to type `addEventListener`:
 *
 * ```ts
 * declare global {
 *   interface HTMLElementEventMap extends EmittedEventMap<typeof counterMachine> {}
 * }
 * ```
 */
export type EmittedEventMap<TMachine extends AnyStateMachine> = {
  [E in EmittedFrom<TMachine> as E['type']]: CustomEvent<Omit<E, 'type'>>;
};

/** How `dispatchEmitted` creates the DOM events: `true` is `{ composed: true }`. */
export type DispatchEmittedOptions = Pick<EventInit, 'bubbles' | 'composed'>;

export type UseMachineOptions<TMachine extends AnyStateMachine> = {
  machine: TMachine;
  /** Called with every new snapshot emitted by the actor. */
  onSnapshot?: (snapshot: SnapshotFrom<TMachine>) => void;
  /**
   * Called when the actor errors. The `'error'` snapshot is also sent to `onSnapshot`.
   * If omitted, XState reports the error as unhandled, unless another subscriber of the
   * actor handles it.
   */
  onError?: (error: unknown) => void;
  /**
   * What the new actor starts from when the host is connected again (a stopped actor cannot
   * restart, so a new one is always created):
   * - `'restart'` (default): the initial state.
   * - `'restore'`: the state the actor had when the host was disconnected, from its persisted
   *   snapshot (context, state value, children and pending timers, which keep their deadlines),
   *   with `restoreActor` from `xstate/persist`.
   *   An actor that had finished (`'done'` or `'error'`) restarts.
   */
  reconnect?: 'restart' | 'restore';
  /**
   * Dispatch each event the machine emits (`enq.emit`) as a DOM `CustomEvent` on the host (which
   * must be an `EventTarget`, such as a `LitElement`): the emitted `type` is the event name and
   * the rest of the emitted event is its `detail`. `true` uses `{ composed: true }`: the event does
   * not bubble, so listen on the element itself (or in the capture phase).
   */
  dispatchEmitted?: boolean | DispatchEmittedOptions;
} & ControllerActorOptions<TMachine>;

export type BlockquoteControllerXstateOptions<TMachine extends AnyStateMachine> =
  UseMachineOptions<TMachine>;

/**
 * # BlockquoteControllerXstate
 *
 * ![Lit](https://img.shields.io/badge/lit-3.0.0-blue.svg)
 *
 * ### Connect XState machines with Lit
 *
 * This package provides two Lit Reactive Controllers depending on **who owns the actor**:
 *
 * - **`BlockquoteControllerXstate`** — the component **owns** the state machine: creates the
 *   actor, starts it when the element connects, re-renders on every new snapshot, and stops it
 *   when the element disconnects (restarting or restoring state on reconnect).
 * - [**`BlockquoteControllerXstateSelector`**](#blockquotecontrollerxstateselector) — the
 *   component **observes** an existing actor owned elsewhere (a module export, `@lit/context`, or
 *   a child actor passed as a `@property`), never starting or stopping it, and re-rendering only
 *   when the selected slice changes.
 *
 * - [xstate v6](https://stately.ai/docs/installation)
 * - [xstate v6 - examples](https://stately.ai/docs/examples)
 *
 * <hr>
 *
 * ### Demo
 *
 * [![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/oscarmarina/blockquote-web-components/tree/main/packages/controllers/blockquote-controller-xstate)
 *
 * [![Open in Stately.ai](https://img.shields.io/badge/Open%20in%20Stately.ai-black.svg)](https://stately.ai/registry/editor/154a7a42-9338-4cc0-8c0c-131c859d8349)
 *
 * ### Usage
 *
 * ***counterMachine.ts***
 *
 * ```ts
 * import {setup, types} from 'xstate';
 *
 * const counterSetup = setup({
 *   // v6: `schemas` (Standard Schema). `types<T>()` is type-only, no runtime validation.
 *   // Zod, Valibot, ArkType... can be used instead to validate at runtime.
 *   schemas: {
 *     context: types<{counter: number}>(),
 *     events: {
 *       INC: types<void>(),
 *       DEC: types<void>(),
 *       TOGGLE: types<void>(),
 *     },
 *     // The element's public events, dispatched on the host with `dispatchEmitted`
 *     emitted: {
 *       counterchange: types<{counter: number}>(),
 *     },
 *   },
 *   guards: {
 *     canIncrement: ({context}) => context.counter < 10,
 *     canDecrement: ({context}) => context.counter > 0,
 *   },
 *   delays: {
 *     backoff: ({context}) => context.counter * 1000,
 *   },
 *});
 *
 * export const counterMachine = counterSetup.createMachine({
 *   context: {counter: 0},
 *   initial: 'enabled',
 *   states: {
 *     enabled: {
 *       on: {
 *         // Transition functions (typed from `schemas`): return the next `context`, or
 *         // `undefined` to ignore the event. The guard comes first: a function that calls
 *         // `enq` handles the event even when it returns nothing.
 *         INC: ({context, guards}, enq) => {
 *           if (!guards.canIncrement({context})) {
 *             return undefined;
 *           }
 *           const counter = context.counter + 1;
 *           enq.emit({type: 'counterchange', counter});
 *           return {context: {counter}};
 *         },
 *         DEC: ({context, guards}, enq) => {
 *           if (!guards.canDecrement({context})) {
 *             return undefined;
 *           }
 *           const counter = context.counter - 1;
 *           enq.emit({type: 'counterchange', counter});
 *           return {context: {counter}};
 *         },
 *         // v6 types do not accept the string shorthand (`TOGGLE: 'disabled'`)
 *         TOGGLE: {target: 'disabled'},
 *       },
 *     },
 *     disabled: {
 *       after: {
 *         backoff: {target: 'enabled'},
 *       },
 *       on: {
 *         TOGGLE: {target: 'enabled'},
 *       },
 *     },
 *   },
 *});
 * ```
 *
 * **`new BlockquoteControllerXstate(this, {machine, options, onSnapshot, onError, reconnect, dispatchEmitted})`**
 *
 * - `this`: the host component (a Lit `ReactiveControllerHost`, usually the `LitElement` itself).
 * - `machine` (required): the XState machine.
 * - `options`: `createActor` options (`input`, `inspect`, ...). Optional, unless the machine requires
 *   input: then `{input}` must be provided, as when calling `createActor`.
 * - `onSnapshot` (optional): called with every new snapshot: the first one on each connection
 *   and the last one (`snapshot.status === 'stopped'`) when the host is disconnected.
 * - `onError` (optional): called when the actor errors (the `'error'` snapshot is also sent to
 *   `onSnapshot`). If omitted, XState reports the error as unhandled, unless another subscriber
 *   of the actor handles it.
 * - `reconnect` (optional): `'restart'` (default) or `'restore'`, what the new actor starts from
 *   when the host is connected again.
 * - `dispatchEmitted` (optional): dispatch the events the machine emits as DOM events on the
 *   host. `true` uses `{ composed: true }`.
 *
 * ***Machine with required input***
 *
 * ```ts
 * const userMachine = setup({
 *   schemas: {
 *     input: types<{userId: string}>(),
 *     context: types<{userId: string}>(),
 *   },
 *}).createMachine({
 *   context: ({input}) => ({userId: input.userId}),
 *});
 *
 * new BlockquoteControllerXstate(this, {machine: userMachine}); // type error: `input` is required
 * new BlockquoteControllerXstate(this, {machine: userMachine, options: {input: {userId: '123'}}});
 * ```
 *
 * Machines whose input accepts `undefined` (or that declare no input) can omit `options`.
 *
 * The actor is created in the constructor, so `snapshot`, `actor`, `send`, `trigger`, `can` and
 * `check` are available before the host is connected (see *Machines whose input comes from a
 * property*, below, for a controller created later). It is started on `hostConnected` and stopped on
 * `hostDisconnected`; a new actor is created if the host is connected again. With
 * `reconnect: 'restore'` it resumes the state the previous actor had (pending timers keep their
 * deadlines); by default (`'restart'`) it starts from the initial state.
 *
 * ***xstate-counter.js***
 *
 * ```javascript
 * import {html, LitElement} from 'lit';
 * import {BlockquoteControllerXstate} from '@blockquote-web-components/blockquote-controller-xstate';
 * import {counterMachine} from './counterMachine.js';
 * import {styles} from './styles/xstate-counter-styles.css.js';
 *
 * export class XstateCounter extends LitElement {
 *   static styles = [styles];
 *
 *   constructor() {
 *     super();
 *     // The controller re-renders the host on every snapshot. The machine emits the element's
 *     // public events, and `dispatchEmitted` dispatches them on it: `counterchange` with
 *     // `detail: {counter}`, `{composed: true}` (listen on the element, or capture).
 *     this.counterController = new BlockquoteControllerXstate(this, {
 *       machine: counterMachine,
 *       // Moving the element in the DOM keeps its state
 *       reconnect: 'restore',
 *       dispatchEmitted: true,
 *       options: {
 *         inspect: this._inspectEvents,
 *       },
 *     });
 *   }
 *
 *   // xstate v6 inspection events: '@xstate.actor' | '@xstate.transition'
 *   _inspectEvents = (inspEvent) => {
 *     console.info('inspect event', inspEvent);
 *   };
 *
 *   get #disabled() {
 *     return this.counterController.snapshot.matches('disabled');
 *   }
 *
 *   render() {
 *     // `can.X()`: `false` when the event would be ignored (guards, `disabled` state) or the
 *     // actor has finished. `trigger` and `can` always target the current actor.
 *     const {can, trigger, snapshot} = this.counterController;
 *     return html`
 *       <slot></slot>
 *       <div data-disabled="${this.#disabled}">
 *         <span>
 *           <button
 *             ?disabled="${!can.INC()}"
 *             data-counter="increment"
 *             \@click=${() => trigger.INC()}>
 *             Increment
 *           </button>
 *           <button
 *             ?disabled="${!can.DEC()}"
 *             data-counter="decrement"
 *             \@click=${() => trigger.DEC()}>
 *             Decrement
 *           </button>
 *         </span>
 *         <p>${snapshot.context.counter}</p>
 *       </div>
 *       <div>
 *         <button \@click=${() => trigger.TOGGLE()}>
 *           ${this.#disabled ? 'Enabled counter' : 'Disabled counter'}
 *         </button>
 *       </div>
 *     `;
 *   }
 *}
 * ```
 *
 * ***Sending and inspecting events: `trigger`, `can` and `check`***
 *
 * All three are generated from `schemas.events` with the same method names and payloads
 * (`INC()`, `RENAME({label})`), and all three are **stable proxies**: you can destructure or
 * store them safely because they always target the controller's *current* actor, even after the
 * element disconnects and reconnects (which creates a new actor).
 *
 * | Helper | What it does | Runs transitions or effects? |
 * | --- | --- | --- |
 * | `trigger.X(payload)` | Sends `{type: 'X', ...payload}` to the current actor | Yes |
 * | `can.X(payload)` | Returns `true` if a transition would accept the event right now (`snapshot.can`) | No |
 * | `check.X(payload)` | Explains *why* an event would or wouldn't be taken (`snapshot.check`) | No |
 *
 * **Asking *before* sending: `can` and `check`**
 *
 * `can.INC()` returns `false` when no transition handles the event in the current state, when a
 * transition function ignores it (`return undefined`) or refuses it (`return reject([...])`), or
 * when the actor is no longer active (`'stopped'`, `'done'`, `'error'`). Use it to drive disabled
 * states in templates; the machine itself remains responsible for refusing invalid events.
 *
 * When the UI also needs to explain *why* a control is disabled, declare typed rejection reasons
 * in `schemas.rejections` (xstate `6.0.0-beta.6`), refuse the transition with `reject([...])`,
 * and inspect it with `check`:
 *
 * ```ts
 * schemas: {
 *   rejections: {'counter.max': types<{limit: number}>()},
 * },
 * // ...
 * INC: ({context, guards, reject}) =>
 *   guards.canIncrement({context})
 *     ? {context: {counter: context.counter + 1}}
 *     : reject([{type: 'counter.max', limit: 10}]),
 * ```
 *
 * ```ts
 * const result = controller.check.INC();
 * // {status: 'accepted'}                      -> transition would run (`can` is `true`)
 * // {status: 'unhandled'}                     -> nothing handles it, or actor finished
 * // {status: 'rejected' | 'partial', rejections: [{source, reasons}]}
 * //   ('partial' means one parallel region rejected while another accepted)
 * if (result.status === 'rejected') {
 *   const [reason] = result.rejections[0].reasons; // {type: 'counter.max'; limit: number}
 * }
 * ```
 *
 * **Reacting *after* sending: `onUnhandledEvent` and `onRejection` / `'xstate.rejection'`**
 *
 * - **Unhandled events** (`status: 'unhandled'`): ignored by XState with a development warning.
 *   Pass `onUnhandledEvent` in `options` to handle them yourself and replace the warning
 *   (xstate `6.0.0-beta.8`):
 *   ```ts
 *   new BlockquoteControllerXstate(this, {
 *     machine: counterMachine,
 *     options: {onUnhandledEvent: (event, snapshot) => console.info('ignored', event.type)},
 *   });
 *   ```
 * - **Rejected events** (`reject([...])`): pass `onRejection` in `options` or subscribe with
 *   `controller.on('xstate.rejection', ...)` (xstate `6.0.0-beta.12`). Both receive the rejected
 *   event and the same typed `{source, reasons}` groups as `check`. Neither `'*'` listeners nor
 *   `dispatchEmitted` receive `'xstate.rejection'`:
 *   ```ts
 *   controller.on('xstate.rejection', ({event, rejections}) => {
 *     console.info(event.type, rejections[0].reasons);
 *   });
 *   ```
 *
 * **UI rules (`reject`) vs bug assertions (`invariants` / `ensures`)**
 *
 * Neither `can` nor `check` evaluates machine `invariants` or transition `ensures` (xstate
 * `6.0.0-beta.9`, experimental). Those are assertions against programming bugs: an event that
 * violates one still reports `'accepted'`, and sending it puts the actor into `'error'` with a
 * `ContractViolationError` (`onError` receives it, and reconnecting creates a fresh actor).
 * Express rules meant for the UI with `reject([...])`, which `can` and `check` do see.
 *
 * **Reserved JavaScript property names**
 *
 * Event names that collide with properties JavaScript inspects automatically (`then`, `toJSON`,
 * and `Object.prototype` keys such as `toString` or `valueOf`) are omitted from `trigger`, `can`
 * and `check` so that `await`, `JSON.stringify` or string coercion never sends an event by
 * accident. Send events with those names using `controller.send({type: '...'})`.
 *
 * ***Disconnect and reconnect: `'restart'` vs `'restore'`***
 *
 * Lit elements disconnect and reconnect more often than it seems: moving a node in the DOM,
 * reordering a `repeat(...)` list, or reparenting an element all trigger `disconnectedCallback`
 * followed by `connectedCallback`.
 *
 * The controller stops its actor on disconnect. Because XState actors cannot restart once stopped,
 * the controller always creates a **new actor** on reconnect. `reconnect` chooses where that new
 * actor begins:
 *
 * | `reconnect` | When the element reconnects, the new actor starts from |
 * | --- | --- |
 * | `'restart'` *(default)* | The machine's initial state |
 * | `'restore'` | The snapshot persisted right before disconnecting (`restoreActor` from `xstate/persist`) |
 *
 * With `'restore'`, the controller calls `actor.getPersistedSnapshot()` before stopping and passes
 * it to `restoreActor(machine, snapshot, options)`:
 *
 * - **Preserves**: `context`, current state value, spawned children, and **pending timer
 *   deadlines** (a timer that expired while disconnected fires right away).
 * - **Re-runs invoked work in flight**: an active `createAsyncLogic` request is aborted on
 *   disconnect (`AbortSignal`) and started again by the restored actor on reconnect.
 * - **Reuses `options`** (`inspect`, `onUnhandledEvent`, `onRejection`, ...), except `input`
 *   (since `context` is restored from the snapshot rather than initialized from `input`).
 * - **Restarts cleanly when appropriate**: if the actor had already finished (`'done'` or
 *   `'error'`), or if `controller.machine` was reassigned while disconnected, it starts fresh from
 *   the initial state. `onSnapshot` receives the `'stopped'` snapshot on disconnect and the
 *   restored snapshot on reconnect.
 *
 * ***Emitted events: `on` and `dispatchEmitted`***
 *
 * Machines emit one-off notifications with `enq.emit(...)` (e.g. *"counter changed"*, *"form
 * submitted"*). Declaring them in `schemas.emitted` keeps the element's public events typed and
 * testable inside the machine without needing a DOM.
 *
 * **Dispatching DOM `CustomEvent`s (`dispatchEmitted`)**
 *
 * Set `dispatchEmitted: true` (or pass `{bubbles, composed}`) to re-dispatch every emitted event
 * on the host element as a `CustomEvent`:
 *
 * - The emitted `type` becomes the DOM event name; the remaining properties become `event.detail`.
 * - `true` defaults to `{composed: true}` (crosses Shadow DOM boundaries, **does not bubble** —
 *   listen directly on the element, use `{capture: true}` on an ancestor, or pass
 *   `dispatchEmitted: {bubbles: true, composed: true}` if you want bubbling).
 * - Merge `EmittedEventMap<typeof machine>` into `HTMLElementEventMap` to type
 *   `addEventListener`:
 *
 * ```ts
 * declare global {
 *   interface HTMLElementEventMap extends EmittedEventMap<typeof counterMachine> {}
 * }
 *
 * el.addEventListener('counterchange', (ev) => ev.detail.counter); // `number`
 * ```
 *
 * **Listening in code (`controller.on`)**
 *
 * Use `controller.on(type, handler)` (or `'*'` for all emitted events, or `'xstate.rejection'`
 * for refused transitions). It matches `actor.on` and returns `{unsubscribe}`, with one key
 * advantage: XState clears `actor.on` listeners when an actor stops, whereas `controller.on`
 * listeners are owned by the controller and **keep working across reconnections**.
 *
 * **Delivery timing and guarantees**
 *
 * Listeners (both `dispatchEmitted` and `controller.on`) run **synchronously** inside the
 * `trigger` / `send` call that caused the transition:
 *
 * - **Snapshot is updated, DOM is not yet**: `controller.snapshot` already holds the new state,
 *   while Lit's re-render is still pending (`await el.updateComplete` if you need to read the
 *   updated DOM).
 * - **No spurious events on DOM moves**: disconnecting does not run `exit` actions, and restoring
 *   with `reconnect: 'restore'` does not re-run `entry` actions, so moving an element in the DOM
 *   emits nothing. `can.X()` and `check.X()` never emit either.
 * - **Re-entrant `trigger` calls are queued**: calling `controller.trigger.Y()` inside a listener
 *   queues `Y` until the current transition finishes, delivering emitted events in order.
 * - **Error isolation**: if a listener throws, the error is reported asynchronously as uncaught;
 *   remaining listeners still run and the actor stays active.
 *
 * ***`controller.trigger` vs `controller.actor.trigger`***
 *
 * **For templates and UI event handlers, always use `controller.trigger`.**
 *
 * `controller.actor.trigger` only matters in one specific case: **async work started in the
 * component (outside the machine) when `reconnect: 'restart'` is used**.
 *
 * | | Targets | If the element disconnects & reconnects meanwhile |
 * | --- | --- | --- |
 * | `controller.trigger` | Whichever actor is current when called | Sends to the **new** actor |
 * | `controller.actor.trigger` | The specific actor instance that existed when read | Targets the **stopped** actor — the event is safely dropped (dev warning) |
 *
 * - With **`reconnect: 'restore'`**, the new actor continues the same session, so a late response
 *   is still welcome — use `controller.trigger`.
 * - With **`reconnect: 'restart'`**, the new actor started a clean session, so a late response
 *   from the previous session would corrupt it. Capture `const session = controller.actor.trigger`
 *   *before* `await`:
 *
 * ```ts
 * // `reconnect: 'restart'`
 * async #onInput(ev: InputEvent) {
 *   const query = (ev.target as HTMLInputElement).value;
 *   this.search.trigger.typed({query});
 *
 *   // Capture the trigger bound to THIS actor session before awaiting
 *   const session = this.search.actor.trigger;
 *   const items = await fetchSuggestions(query);
 *
 *   // Safely dropped if the element disconnected and restarted while fetching
 *   session.results({items});
 * }
 * ```
 *
 * Moving the async request *into* the machine (via `invoke` + `createAsyncLogic`) eliminates this
 * decision altogether — stopping the actor automatically aborts its `AbortSignal`.
 *
 * ***Machines whose `input` comes from a Lit property***
 *
 * `new BlockquoteControllerXstate(...)` creates its initial actor immediately inside its
 * constructor. If you instantiate the controller in a class field, it runs **before** Lit applies
 * HTML attributes or initial properties (`<user-card user-id="42">`), so `this.userId` would
 * still hold its default `''`.
 *
 * Instead, create the controller lazily on the first `willUpdate`. `willUpdate` runs right before
 * the first render with all initial properties already applied, and because the element is already
 * connected, the actor starts immediately with no extra render:
 *
 * ```ts
 * import {html, LitElement, type PropertyValues} from 'lit';
 * import {property} from 'lit/decorators.js';
 * import {setup, types} from 'xstate';
 *
 * const userMachine = setup({
 *   schemas: {
 *     input: types<{userId: string}>(),
 *     context: types<{userId: string}>(),
 *     events: {'user.changed': types<{userId: string}>()},
 *   },
 * }).createMachine({
 *   context: ({input}) => ({userId: input.userId}),
 *   on: {
 *     'user.changed': ({event}) => ({context: {userId: event.userId}}),
 *   },
 * });
 *
 * class UserCard extends LitElement {
 *   \@property({attribute: 'user-id'}) userId = '';
 *
 *   controller?: BlockquoteControllerXstate<typeof userMachine>;
 *
 *   override willUpdate(changed: PropertyValues<this>) {
 *     const options = {input: {userId: this.userId}};
 *     if (!this.controller) {
 *       // 1. First update: create & start the actor with initial properties ready
 *       this.controller = new BlockquoteControllerXstate(this, {machine: userMachine, options});
 *     } else if (changed.has('userId')) {
 *       // 2. Later updates: `input` only runs at actor creation, so notify the running
 *       //    actor via an event and keep `options` updated for future `'restart'` reconnects
 *       this.controller.trigger['user.changed']({userId: this.userId});
 *       this.controller.options = options;
 *     }
 *   }
 *
 *   override render() {
 *     return html`${this.controller?.snapshot.context.userId}`;
 *   }
 * }
 * ```
 *
 * Why `willUpdate` with `if / else if` works best:
 *
 * - **Keep the `else`**: on the first update `changed.has('userId')` is also `true` when `userId`
 *   came from an attribute, and the newly created actor already received it via `input`.
 * - **Single render**: sending `'user.changed'` inside `willUpdate` updates the snapshot *before*
 *   `render()` runs, costing zero extra renders.
 * - **Why not `firstUpdated`?** `firstUpdated` runs *after* the first render, forcing an empty
 *   render followed immediately by a second render.
 * <hr>
 */
export class BlockquoteControllerXstate<
  TMachine extends AnyStateMachine,
  THost extends ReactiveControllerHost = ReactiveControllerHost,
> implements ReactiveController {
  machine: TMachine;
  /**
   * `createActor` options. Typed like the constructor argument, so it cannot be reassigned
   * without `input` when the machine requires it (a new actor is created on reconnect).
   */
  options: ControllerActorOptions<TMachine>['options'];
  onSnapshot?: (snapshot: SnapshotFrom<TMachine>) => void;
  /**
   * Whether it is set decides, when the host connects, if XState reports errors as unhandled:
   * adding or removing it applies from the next connection.
   */
  onError?: (error: unknown) => void;
  /** Read when the host is connected again. */
  reconnect: 'restart' | 'restore';
  actorRef: Actor<TMachine>;
  subscription?: Subscription;
  currentSnapshot: SnapshotFrom<TMachine> | undefined;
  readonly host: THost;
  /**
   * Typed event senders generated from `schemas.events`: `trigger.INC()`,
   * `trigger['feedback.update']({ value })`, like `send({ type, ...payload })`.
   * A stable proxy: it always sends to the current actor (a new one is created each time the
   * host is connected again), so it can be kept or destructured.
   *
   * Not `actor.trigger`, which is bound to one actor. With `reconnect: 'restart'`, for an event
   * that belongs to one session, such as the response to a request, read `actor.trigger` before
   * the `await`: if the host was disconnected meanwhile, the response is dropped instead of
   * reaching the new actor. With `'restore'` the session continues, so use `trigger`.
   */
  readonly trigger: ControllerTrigger<TMachine>;
  /**
   * Typed `snapshot.can(...)` per event type, shaped like `trigger`:
   * `can.INC()`, `can['feedback.update']({ value })`.
   * `false` when the event would be ignored or the actor has finished (`'stopped'`, `'done'`
   * or `'error'`). Before the host connects, it answers for the initial state.
   * A stable proxy, like `trigger`: it always checks the current actor.
   */
  readonly can: ControllerCan<TMachine>;
  /**
   * Typed `snapshot.check(...)` per event type, shaped like `trigger`: `check.INC()`.
   * Says why an event would not be taken, without running it:
   * - `{ status: 'accepted' }`: a transition would be taken (`can` is `true`).
   * - `{ status: 'unhandled' }`: no transition handles it, or the actor has finished.
   * - `{ status: 'rejected' | 'partial', rejections }`: a transition returned
   *   `reject([...])`; each rejection has its `source` state and its `reasons`, typed from
   *   `schemas.rejections`. `'partial'`: other parallel regions accept the event.
   * A stable proxy, like `trigger`: it always checks the current actor.
   */
  readonly check: ControllerCheck<TMachine>;
  /**
   * Handles events the machine emits (`enq.emit`), like `actor.on(type, handler)`, with `'*'` for
   * every emitted event and `'xstate.rejection'` when a transition refuses an event with
   * `reject(...)` (`'*'` does not receive it, as in `actor.on`). Unlike `actor.on`, whose handlers
   * are removed when the actor stops, the handler keeps receiving events from the actors created
   * when the host is connected again.
   */
  readonly on: Actor<TMachine>['on'];
  /** `dispatchEmitted` resolved to an `EventInit`, or `undefined` when it is off. */
  readonly #dispatchInit?: DispatchEmittedOptions;
  readonly #emittedHandlers = new Set<{
    type: string;
    handler: (event: EventObject) => void;
  }>();
  #emittedSubscription?: Subscription;
  #rejectionSubscription?: Subscription;
  /**
   * Whether the current actor was started. Before `start()`, `stop()` would leave a snapshot that
   * still reads `'active'` on an actor that cannot start: `stopService` does nothing instead.
   */
  #started = false;
  /** While `hostDisconnected` stops the actor: no update is requested for a leaving host. */
  #disconnecting = false;

  /**
   * @param {THost} host - The host object.
   * @param {UseMachineOptions<TMachine>} arg - The arguments for the constructor.
   */
  constructor(
    host: THost,
    {
      machine,
      options,
      onSnapshot,
      onError,
      reconnect = 'restart',
      dispatchEmitted = false,
    }: UseMachineOptions<TMachine>
  ) {
    if (dispatchEmitted && !(host instanceof EventTarget)) {
      throw new TypeError('`dispatchEmitted` requires a host that is an `EventTarget`.');
    }
    this.#dispatchInit = dispatchEmitted === true ? {composed: true} : dispatchEmitted || undefined;
    this.machine = machine;
    this.options = options;
    this.onSnapshot = onSnapshot;
    this.onError = onError;
    this.reconnect = reconnect;
    // The actor is created (not started) eagerly so `actor`, `snapshot`, `send` and
    // `trigger` are available before the host is connected.
    this.actorRef = this.#createActor();
    this.currentSnapshot = this.snapshot;
    // They read `this.actorRef` on each call, never at creation: they follow the current actor
    this.trigger = createEventProxy((event) => this.actorRef.send(event as EventFrom<TMachine>));
    this.can = createEventProxy((event) =>
      // `SnapshotFrom<TMachine>` does not resolve to a machine snapshot while generic.
      // XState already answers `false` once the actor has finished.
      (this.snapshot as AnyMachineSnapshot).can(event)
    );
    // XState answers `'unhandled'` once the actor has finished
    this.check = createEventProxy((event) => (this.snapshot as AnyMachineSnapshot).check(event));
    // Typed by `Actor<TMachine>['on']`; `EmittedFrom<TMachine>` does not resolve while generic
    this.on = ((type: string, handler: (event: EventObject) => void): Subscription => {
      const entry = {type, handler};
      this.#emittedHandlers.add(entry);
      return {
        unsubscribe: () => {
          this.#emittedHandlers.delete(entry);
        },
      };
    }) as unknown as Actor<TMachine>['on'];

    (this.host = host).addController(this);
  }

  /** Persisted on disconnect with `reconnect: 'restore'`, with the machine it belongs to. */
  #persisted?: {
    machine: TMachine;
    snapshot: Snapshot<unknown>;
  };

  /** A fresh actor, or one restored from `persisted` (`restoreActor` from `xstate/persist`). */
  #createActor(persisted?: Snapshot<unknown>): Actor<TMachine> {
    if (persisted) {
      // A restored actor resumes: `input` only initializes a fresh one
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- `input` is left out of `options`
      const {input: _input, ...options} = this.options ?? {};
      return (
        restoreActor as (
          logic: TMachine,
          snapshot: Snapshot<unknown>,
          options?: RestoreActorOptions<TMachine>
        ) => Actor<TMachine>
      )(this.machine, persisted, options);
    }
    // `TMachine` is generic here, so TypeScript cannot resolve `createActor`'s conditional
    // options (required `input`). The check is enforced where `options` is set instead: the
    // constructor argument (`UseMachineOptions`) and the `options` property share that condition.
    return (createActor as (logic: TMachine, options?: ActorOptions<TMachine>) => Actor<TMachine>)(
      this.machine,
      this.options
    );
  }

  /**
   * The snapshot to restore on reconnect: only with `reconnect: 'restore'`, and only for the
   * machine it was persisted from (`machine` may have been reassigned meanwhile).
   */
  #takePersisted(): Snapshot<unknown> | undefined {
    const persisted = this.#persisted;
    this.#persisted = undefined;
    return this.reconnect === 'restore' && persisted?.machine === this.machine
      ? persisted.snapshot
      : undefined;
  }

  /**
   * The underlying ActorRef from XState. A new actor is created each time the host is
   * connected again, so do not keep a reference to it across connections.
   */
  get actor(): Actor<TMachine> {
    return this.actorRef;
  }

  /**
   * The latest snapshot of the actor's state
   */
  get snapshot(): SnapshotFrom<TMachine> {
    return this.actorRef.getSnapshot();
  }

  /**
   * Send an event to the actor service
   * @param {import('xstate').EventFrom<typeof this.machine>} ev
   */
  send(ev: EventFrom<TMachine>): void {
    this.actorRef.send(ev);
  }

  unsubscribe(): void {
    this.subscription?.unsubscribe();
    this.subscription = undefined;
  }

  /**
   * Internal subscriber for state changes
   * @param {import('xstate').SnapshotFrom<typeof this.machine>} snapshot
   */
  onNext = (snapshot: SnapshotFrom<TMachine>): void => {
    if (this.currentSnapshot !== snapshot) {
      this.currentSnapshot = snapshot;
      this.onSnapshot?.(snapshot);
      // Lit would still run it after the disconnection: a render of a host that has left
      if (!this.#disconnecting) {
        this.host.requestUpdate();
      }
    }
  };

  /** Delivers an event to the matching `on` handlers; `wildcard` also matches `'*'`. */
  #notifyHandlers(event: EventObject, wildcard: boolean): void {
    for (const {type, handler} of this.#emittedHandlers) {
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
  }

  /** Delivers an event emitted by the current actor to the DOM and to `on` handlers. */
  #onEmitted = (event: EventObject): void => {
    if (this.#dispatchInit) {
      const {type, ...detail} = event;
      (this.host as unknown as EventTarget).dispatchEvent(
        new CustomEvent(type, {...this.#dispatchInit, detail})
      );
    }
    this.#notifyHandlers(event, true);
  };

  /**
   * `actor.on('*', ...)` skips the built-in `xstate.rejection` event: listen for it by name and
   * deliver it only to `'xstate.rejection'` handlers (not `'*'`, not `dispatchEmitted`).
   */
  #onRejection = (event: EventObject): void => {
    this.#notifyHandlers(event, false);
  };

  /**
   * `true` while the current actor can be (or is being) run.
   * A snapshot is `'active'` both before `start()` and while running; after `stop()`
   * it is `'stopped'` (and `'done'` / `'error'` when it finishes or fails).
   */
  get isActive(): boolean {
    const snapshot: Snapshot<unknown> = this.actorRef.getSnapshot();
    return snapshot.status === 'active';
  }

  /**
   * Starts the actor. A new actor is created if the previous one is no longer active
   * (e.g. stopped when the host was disconnected), because stopped actors cannot be restarted.
   * Called while connected, it does nothing if the actor is running, and starts a new one if it
   * has finished (`'done'` or `'error'`).
   */
  startService(): void {
    if (this.subscription) {
      if (this.isActive) {
        return;
      }
      this.stopService();
    }

    if (!this.isActive) {
      this.actorRef = this.#createActor(this.#takePersisted());
    }

    const actorRef = this.actorRef;

    // Before `start()`: the initial state's entry may emit
    this.#emittedSubscription = actorRef.on('*', this.#onEmitted);
    this.#rejectionSubscription = actorRef.on('xstate.rejection', this.#onRejection);
    // New session: always notify the first snapshot.
    this.currentSnapshot = undefined;
    this.subscription = actorRef.subscribe({
      next: this.onNext,
      // XState does not emit the `'error'` snapshot through `next`: forward it, so `onSnapshot`
      // receives it and the host re-renders.
      error: (error: unknown) => {
        this.onNext(actorRef.getSnapshot());
        this.onError?.(error);
      },
      // `stop()` (and final states) complete the observers without emitting a last snapshot
      complete: () => this.onNext(actorRef.getSnapshot()),
      // Without `onError` the controller only tracks the actor's lifecycle: XState still
      // reports the error as unhandled, unless another subscriber handles it.
      passive: !this.onError,
    });
    // Before `start()`: the initial state's entry runs inside it, and an emitted event or
    // `onSnapshot` may disconnect the host (removing the element), which calls `stopService`
    this.#started = true;
    actorRef.start();
    // Unless that happened: the stopped snapshot has already been notified
    if (this.subscription) {
      this.onNext(actorRef.getSnapshot());
    }
  }

  /** Stops the actor. Does nothing if it was not started, or was already stopped. */
  stopService(): void {
    if (!this.#started) {
      return;
    }
    this.#started = false;
    // Persisted before `stop()`: a stopped snapshot keeps no pending timers.
    // A finished actor (`'done'`, `'error'`) is not persisted, so it restarts.
    this.#persisted =
      this.reconnect === 'restore' && this.isActive
        ? {
            machine: this.machine,
            snapshot: this.actorRef.getPersistedSnapshot(),
          }
        : undefined;
    this.actorRef.stop();
    this.unsubscribe();
    this.#emittedSubscription?.unsubscribe();
    this.#emittedSubscription = undefined;
    this.#rejectionSubscription?.unsubscribe();
    this.#rejectionSubscription = undefined;
  }

  hostConnected(): void {
    this.startService();
  }

  hostDisconnected(): void {
    this.#disconnecting = true;
    try {
      this.stopService();
    } finally {
      this.#disconnecting = false;
    }
  }
}
