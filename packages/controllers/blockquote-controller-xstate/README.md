# BlockquoteControllerXstate

![Lit](https://img.shields.io/badge/lit-3.0.0-blue.svg)

### Connect XState machines with Lit

This package provides two Lit Reactive Controllers depending on **who owns the actor**:

- **`BlockquoteControllerXstate`** — the component **owns** the state machine: creates the
  actor, starts it when the element connects, re-renders on every new snapshot, and stops it
  when the element disconnects (restarting or restoring state on reconnect).
- [**`BlockquoteControllerXstateSelector`**](#blockquotecontrollerxstateselector) — the
  component **observes** an existing actor owned elsewhere (a module export, `@lit/context`, or
  a child actor passed as a `@property`), never starting or stopping it, and re-rendering only
  when the selected slice changes.

- [xstate v6](https://stately.ai/docs/installation)
- [xstate v6 - examples](https://stately.ai/docs/examples)

<hr>

### Demo

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/oscarmarina/blockquote-web-components/tree/main/packages/controllers/blockquote-controller-xstate)

[![Open in Stately.ai](https://img.shields.io/badge/Open%20in%20Stately.ai-black.svg)](https://stately.ai/registry/editor/154a7a42-9338-4cc0-8c0c-131c859d8349)

### Usage

***counterMachine.ts***

```ts
import {setup, types} from 'xstate';

const counterSetup = setup({
  // v6: `schemas` (Standard Schema). `types<T>()` is type-only, no runtime validation.
  // Zod, Valibot, ArkType... can be used instead to validate at runtime.
  schemas: {
    context: types<{counter: number}>(),
    events: {
      INC: types<void>(),
      DEC: types<void>(),
      TOGGLE: types<void>(),
    },
    // The element's public events, dispatched on the host with `dispatchEmitted`
    emitted: {
      counterchange: types<{counter: number}>(),
    },
  },
  guards: {
    canIncrement: ({context}) => context.counter < 10,
    canDecrement: ({context}) => context.counter > 0,
  },
  delays: {
    backoff: ({context}) => context.counter * 1000,
  },
});

export const counterMachine = counterSetup.createMachine({
  context: {counter: 0},
  initial: 'enabled',
  states: {
    enabled: {
      on: {
        // Transition functions (typed from `schemas`): return the next `context`, or
        // `undefined` to ignore the event. The guard comes first: a function that calls
        // `enq` handles the event even when it returns nothing.
        INC: ({context, guards}, enq) => {
          if (!guards.canIncrement({context})) {
            return undefined;
          }
          const counter = context.counter + 1;
          enq.emit({type: 'counterchange', counter});
          return {context: {counter}};
        },
        DEC: ({context, guards}, enq) => {
          if (!guards.canDecrement({context})) {
            return undefined;
          }
          const counter = context.counter - 1;
          enq.emit({type: 'counterchange', counter});
          return {context: {counter}};
        },
        // v6 types do not accept the string shorthand (`TOGGLE: 'disabled'`)
        TOGGLE: {target: 'disabled'},
      },
    },
    disabled: {
      after: {
        backoff: {target: 'enabled'},
      },
      on: {
        TOGGLE: {target: 'enabled'},
      },
    },
  },
});
```

**`new BlockquoteControllerXstate(this, {machine, options, onSnapshot, onError, reconnect, dispatchEmitted})`**

- `this`: the host component (a Lit `ReactiveControllerHost`, usually the `LitElement` itself).
- `machine` (required): the XState machine.
- `options`: `createActor` options (`input`, `inspect`, ...). Optional, unless the machine requires
  input: then `{input}` must be provided, as when calling `createActor`.
- `onSnapshot` (optional): called with every new snapshot: the first one on each connection
  and the last one (`snapshot.status === 'stopped'`) when the host is disconnected.
- `onError` (optional): called when the actor errors (the `'error'` snapshot is also sent to
  `onSnapshot`). If omitted, XState reports the error as unhandled, unless another subscriber
  of the actor handles it.
- `reconnect` (optional): `'restart'` (default) or `'restore'`, what the new actor starts from
  when the host is connected again.
- `dispatchEmitted` (optional): dispatch the events the machine emits as DOM events on the
  host. `true` uses `{ composed: true }`.

***Machine with required input***

```ts
const userMachine = setup({
  schemas: {
    input: types<{userId: string}>(),
    context: types<{userId: string}>(),
  },
}).createMachine({
  context: ({input}) => ({userId: input.userId}),
});

new BlockquoteControllerXstate(this, {machine: userMachine}); // type error: `input` is required
new BlockquoteControllerXstate(this, {machine: userMachine, options: {input: {userId: '123'}}});
```

Machines whose input accepts `undefined` (or that declare no input) can omit `options`.

The actor is created in the constructor, so `snapshot`, `actor`, `send`, `trigger`, `can` and
`check` are available before the host is connected (see *Machines whose input comes from a
property*, below, for a controller created later). It is started on `hostConnected` and stopped on
`hostDisconnected`; a new actor is created if the host is connected again. With
`reconnect: 'restore'` it resumes the state the previous actor had (pending timers keep their
deadlines); by default (`'restart'`) it starts from the initial state.

***xstate-counter.js***

```javascript
import {html, LitElement} from 'lit';
import {BlockquoteControllerXstate} from '@blockquote-web-components/blockquote-controller-xstate';
import {counterMachine} from './counterMachine.js';
import {styles} from './styles/xstate-counter-styles.css.js';

export class XstateCounter extends LitElement {
  static styles = [styles];

  constructor() {
    super();
    // The controller re-renders the host on every snapshot. The machine emits the element's
    // public events, and `dispatchEmitted` dispatches them on it: `counterchange` with
    // `detail: {counter}`, `{composed: true}` (listen on the element, or capture).
    this.counterController = new BlockquoteControllerXstate(this, {
      machine: counterMachine,
      // Moving the element in the DOM keeps its state
      reconnect: 'restore',
      dispatchEmitted: true,
      options: {
        inspect: this._inspectEvents,
      },
    });
  }

  // xstate v6 inspection events: '@xstate.actor' | '@xstate.transition'
  _inspectEvents = (inspEvent) => {
    console.info('inspect event', inspEvent);
  };

  get #disabled() {
    return this.counterController.snapshot.matches('disabled');
  }

  render() {
    // `can.X()`: `false` when the event would be ignored (guards, `disabled` state) or the
    // actor has finished. `trigger` and `can` always target the current actor.
    const {can, trigger, snapshot} = this.counterController;
    return html`
      <slot></slot>
      <div data-disabled="${this.#disabled}">
        <span>
          <button
            ?disabled="${!can.INC()}"
            data-counter="increment"
            \@click=${() => trigger.INC()}>
            Increment
          </button>
          <button
            ?disabled="${!can.DEC()}"
            data-counter="decrement"
            \@click=${() => trigger.DEC()}>
            Decrement
          </button>
        </span>
        <p>${snapshot.context.counter}</p>
      </div>
      <div>
        <button \@click=${() => trigger.TOGGLE()}>
          ${this.#disabled ? 'Enabled counter' : 'Disabled counter'}
        </button>
      </div>
    `;
  }
}
```

***Sending and inspecting events: `trigger`, `can` and `check`***

All three are generated from `schemas.events` with the same method names and payloads
(`INC()`, `RENAME({label})`), and all three are **stable proxies**: you can destructure or
store them safely because they always target the controller's *current* actor, even after the
element disconnects and reconnects (which creates a new actor).

| Helper | What it does | Runs transitions or effects? |
| --- | --- | --- |
| `trigger.X(payload)` | Sends `{type: 'X', ...payload}` to the current actor | Yes |
| `can.X(payload)` | Returns `true` if a transition would accept the event right now (`snapshot.can`) | No |
| `check.X(payload)` | Explains *why* an event would or wouldn't be taken (`snapshot.check`) | No |

**Asking *before* sending: `can` and `check`**

`can.INC()` returns `false` when no transition handles the event in the current state, when a
transition function ignores it (`return undefined`) or refuses it (`return reject([...])`), or
when the actor is no longer active (`'stopped'`, `'done'`, `'error'`). Use it to drive disabled
states in templates; the machine itself remains responsible for refusing invalid events.

When the UI also needs to explain *why* a control is disabled, declare typed rejection reasons
in `schemas.rejections` (xstate `6.0.0-beta.6`), refuse the transition with `reject([...])`,
and inspect it with `check`:

```ts
schemas: {
  rejections: {'counter.max': types<{limit: number}>()},
},
// ...
INC: ({context, guards, reject}) =>
  guards.canIncrement({context})
    ? {context: {counter: context.counter + 1}}
    : reject([{type: 'counter.max', limit: 10}]),
```

```ts
const result = controller.check.INC();
// {status: 'accepted'}                      -> transition would run (`can` is `true`)
// {status: 'unhandled'}                     -> nothing handles it, or actor finished
// {status: 'rejected' | 'partial', rejections: [{source, reasons}]}
//   ('partial' means one parallel region rejected while another accepted)
if (result.status === 'rejected') {
  const [reason] = result.rejections[0].reasons; // {type: 'counter.max'; limit: number}
}
```

**Reacting *after* sending: `onUnhandledEvent` and `onRejection` / `'xstate.rejection'`**

- **Unhandled events** (`status: 'unhandled'`): ignored by XState with a development warning.
  Pass `onUnhandledEvent` in `options` to handle them yourself and replace the warning
  (xstate `6.0.0-beta.8`):
  ```ts
  new BlockquoteControllerXstate(this, {
    machine: counterMachine,
    options: {onUnhandledEvent: (event, snapshot) => console.info('ignored', event.type)},
  });
  ```
- **Rejected events** (`reject([...])`): pass `onRejection` in `options` or subscribe with
  `controller.on('xstate.rejection', ...)` (xstate `6.0.0-beta.12`). Both receive the rejected
  event and the same typed `{source, reasons}` groups as `check`. Neither `'*'` listeners nor
  `dispatchEmitted` receive `'xstate.rejection'`:
  ```ts
  controller.on('xstate.rejection', ({event, rejections}) => {
    console.info(event.type, rejections[0].reasons);
  });
  ```

**UI rules (`reject`) vs bug assertions (`invariants` / `ensures`)**

Neither `can` nor `check` evaluates machine `invariants` or transition `ensures` (xstate
`6.0.0-beta.9`, experimental). Those are assertions against programming bugs: an event that
violates one still reports `'accepted'`, and sending it puts the actor into `'error'` with a
`ContractViolationError` (`onError` receives it, and reconnecting creates a fresh actor).
Express rules meant for the UI with `reject([...])`, which `can` and `check` do see.

**Reserved JavaScript property names**

Event names that collide with properties JavaScript inspects automatically (`then`, `toJSON`,
and `Object.prototype` keys such as `toString` or `valueOf`) are omitted from `trigger`, `can`
and `check` so that `await`, `JSON.stringify` or string coercion never sends an event by
accident. Send events with those names using `controller.send({type: '...'})`.

***Disconnect and reconnect: `'restart'` vs `'restore'`***

Lit elements disconnect and reconnect more often than it seems: moving a node in the DOM,
reordering a `repeat(...)` list, or reparenting an element all trigger `disconnectedCallback`
followed by `connectedCallback`.

The controller stops its actor on disconnect. Because XState actors cannot restart once stopped,
the controller always creates a **new actor** on reconnect. `reconnect` chooses where that new
actor begins:

| `reconnect` | When the element reconnects, the new actor starts from |
| --- | --- |
| `'restart'` *(default)* | The machine's initial state |
| `'restore'` | The snapshot persisted right before disconnecting (`restoreActor` from `xstate/persist`) |

With `'restore'`, the controller calls `actor.getPersistedSnapshot()` before stopping and passes
it to `restoreActor(machine, snapshot, options)`:

- **Preserves**: `context`, current state value, spawned children, and **pending timer
  deadlines** (a timer that expired while disconnected fires right away).
- **Re-runs invoked work in flight**: an active `createAsyncLogic` request is aborted on
  disconnect (`AbortSignal`) and started again by the restored actor on reconnect.
- **Reuses `options`** (`inspect`, `onUnhandledEvent`, `onRejection`, ...), except `input`
  (since `context` is restored from the snapshot rather than initialized from `input`).
- **Restarts cleanly when appropriate**: if the actor had already finished (`'done'` or
  `'error'`), or if `controller.machine` was reassigned while disconnected, it starts fresh from
  the initial state. `onSnapshot` receives the `'stopped'` snapshot on disconnect and the
  restored snapshot on reconnect.

***Emitted events: `on` and `dispatchEmitted`***

Machines emit one-off notifications with `enq.emit(...)` (e.g. *"counter changed"*, *"form
submitted"*). Declaring them in `schemas.emitted` keeps the element's public events typed and
testable inside the machine without needing a DOM.

**Dispatching DOM `CustomEvent`s (`dispatchEmitted`)**

Set `dispatchEmitted: true` (or pass `{bubbles, composed}`) to re-dispatch every emitted event
on the host element as a `CustomEvent`:

- The emitted `type` becomes the DOM event name; the remaining properties become `event.detail`.
- `true` defaults to `{composed: true}` (crosses Shadow DOM boundaries, **does not bubble** —
  listen directly on the element, use `{capture: true}` on an ancestor, or pass
  `dispatchEmitted: {bubbles: true, composed: true}` if you want bubbling).
- Merge `EmittedEventMap<typeof machine>` into `HTMLElementEventMap` to type
  `addEventListener`:

```ts
declare global {
  interface HTMLElementEventMap extends EmittedEventMap<typeof counterMachine> {}
}

el.addEventListener('counterchange', (ev) => ev.detail.counter); // `number`
```

**Listening in code (`controller.on`)**

Use `controller.on(type, handler)` (or `'*'` for all emitted events, or `'xstate.rejection'`
for refused transitions). It matches `actor.on` and returns `{unsubscribe}`, with one key
advantage: XState clears `actor.on` listeners when an actor stops, whereas `controller.on`
listeners are owned by the controller and **keep working across reconnections**.

**Delivery timing and guarantees**

Listeners (both `dispatchEmitted` and `controller.on`) run **synchronously** inside the
`trigger` / `send` call that caused the transition:

- **Snapshot is updated, DOM is not yet**: `controller.snapshot` already holds the new state,
  while Lit's re-render is still pending (`await el.updateComplete` if you need to read the
  updated DOM).
- **No spurious events on DOM moves**: disconnecting does not run `exit` actions, and restoring
  with `reconnect: 'restore'` does not re-run `entry` actions, so moving an element in the DOM
  emits nothing. `can.X()` and `check.X()` never emit either.
- **Re-entrant `trigger` calls are queued**: calling `controller.trigger.Y()` inside a listener
  queues `Y` until the current transition finishes, delivering emitted events in order.
- **Error isolation**: if a listener throws, the error is reported asynchronously as uncaught;
  remaining listeners still run and the actor stays active.

***`controller.trigger` vs `controller.actor.trigger`***

**For templates and UI event handlers, always use `controller.trigger`.**

`controller.actor.trigger` only matters in one specific case: **async work started in the
component (outside the machine) when `reconnect: 'restart'` is used**.

| | Targets | If the element disconnects & reconnects meanwhile |
| --- | --- | --- |
| `controller.trigger` | Whichever actor is current when called | Sends to the **new** actor |
| `controller.actor.trigger` | The specific actor instance that existed when read | Targets the **stopped** actor — the event is safely dropped (dev warning) |

- With **`reconnect: 'restore'`**, the new actor continues the same session, so a late response
  is still welcome — use `controller.trigger`.
- With **`reconnect: 'restart'`**, the new actor started a clean session, so a late response
  from the previous session would corrupt it. Capture `const session = controller.actor.trigger`
  *before* `await`:

```ts
// `reconnect: 'restart'`
async #onInput(ev: InputEvent) {
  const query = (ev.target as HTMLInputElement).value;
  this.search.trigger.typed({query});

  // Capture the trigger bound to THIS actor session before awaiting
  const session = this.search.actor.trigger;
  const items = await fetchSuggestions(query);

  // Safely dropped if the element disconnected and restarted while fetching
  session.results({items});
}
```

Moving the async request *into* the machine (via `invoke` + `createAsyncLogic`) eliminates this
decision altogether — stopping the actor automatically aborts its `AbortSignal`.

***Machines whose `input` comes from a Lit property***

`new BlockquoteControllerXstate(...)` creates its initial actor immediately inside its
constructor. If you instantiate the controller in a class field, it runs **before** Lit applies
HTML attributes or initial properties (`<user-card user-id="42">`), so `this.userId` would
still hold its default `''`.

Instead, create the controller lazily on the first `willUpdate`. `willUpdate` runs right before
the first render with all initial properties already applied, and because the element is already
connected, the actor starts immediately with no extra render:

```ts
import {html, LitElement, type PropertyValues} from 'lit';
import {property} from 'lit/decorators.js';
import {setup, types} from 'xstate';

const userMachine = setup({
  schemas: {
    input: types<{userId: string}>(),
    context: types<{userId: string}>(),
    events: {'user.changed': types<{userId: string}>()},
  },
}).createMachine({
  context: ({input}) => ({userId: input.userId}),
  on: {
    'user.changed': ({event}) => ({context: {userId: event.userId}}),
  },
});

class UserCard extends LitElement {
  \@property({attribute: 'user-id'}) userId = '';

  controller?: BlockquoteControllerXstate<typeof userMachine>;

  override willUpdate(changed: PropertyValues<this>) {
    const options = {input: {userId: this.userId}};
    if (!this.controller) {
      // 1. First update: create & start the actor with initial properties ready
      this.controller = new BlockquoteControllerXstate(this, {machine: userMachine, options});
    } else if (changed.has('userId')) {
      // 2. Later updates: `input` only runs at actor creation, so notify the running
      //    actor via an event and keep `options` updated for future `'restart'` reconnects
      this.controller.trigger['user.changed']({userId: this.userId});
      this.controller.options = options;
    }
  }

  override render() {
    return html`${this.controller?.snapshot.context.userId}`;
  }
}
```

Why `willUpdate` with `if / else if` works best:

- **Keep the `else`**: on the first update `changed.has('userId')` is also `true` when `userId`
  came from an attribute, and the newly created actor already received it via `input`.
- **Single render**: sending `'user.changed'` inside `willUpdate` updates the snapshot *before*
  `render()` runs, costing zero extra renders.
- **Why not `firstUpdated`?** `firstUpdated` runs *after* the first render, forcing an empty
  render followed immediately by a second render.
<hr>


### `src/BlockquoteControllerXstate.ts`:

#### class: `BlockquoteControllerXstate`

##### Fields

| Name              | Privacy | Type                                                      | Default                                                                                                                                                                                                                             | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Inherited From |
| ----------------- | ------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `machine`         |         | `TMachine`                                                | `machine`                                                                                                                                                                                                                           |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |                |
| `options`         |         | `ControllerActorOptions<TMachine>['options']`             | `options`                                                                                                                                                                                                                           | \`createActor\` options. Typed like the constructor argument, so it cannot be reassigned&#xA;without \`input\` when the machine requires it (a new actor is created on reconnect).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |                |
| `onSnapshot`      |         | `(snapshot: SnapshotFrom<TMachine>) => void \| undefined` | `onSnapshot`                                                                                                                                                                                                                        |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |                |
| `onError`         |         | `(error: unknown) => void \| undefined`                   | `onError`                                                                                                                                                                                                                           | Whether it is set decides, when the host connects, if XState reports errors as unhandled:&#xA;adding or removing it applies from the next connection.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |                |
| `reconnect`       |         | `'restart' \| 'restore'`                                  | `reconnect`                                                                                                                                                                                                                         | Read when the host is connected again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |                |
| `actorRef`        |         | `Actor<TMachine>`                                         |                                                                                                                                                                                                                                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |                |
| `subscription`    |         | `Subscription \| undefined`                               |                                                                                                                                                                                                                                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |                |
| `currentSnapshot` |         | `SnapshotFrom<TMachine> \| undefined`                     |                                                                                                                                                                                                                                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |                |
| `host`            |         | `THost`                                                   |                                                                                                                                                                                                                                     |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |                |
| `trigger`         |         | `ControllerTrigger<TMachine>`                             |                                                                                                                                                                                                                                     | Typed event senders generated from \`schemas.events\`: \`trigger.INC()\`,&#xA;\`trigger\['feedback.update']\({ value })\`, like \`send({ type, ...payload })\`.&#xA;A stable proxy: it always sends to the current actor (a new one is created each time the&#xA;host is connected again), so it can be kept or destructured.&#xA;&#xA;Not \`actor.trigger\`, which is bound to one actor. With \`reconnect: 'restart'\`, for an event&#xA;that belongs to one session, such as the response to a request, read \`actor.trigger\` before&#xA;the \`await\`: if the host was disconnected meanwhile, the response is dropped instead of&#xA;reaching the new actor. With \`'restore'\` the session continues, so use \`trigger\`. |                |
| `can`             |         | `ControllerCan<TMachine>`                                 |                                                                                                                                                                                                                                     | Typed \`snapshot.can(...)\` per event type, shaped like \`trigger\`:&#xA;\`can.INC()\`, \`can\['feedback.update']\({ value })\`.&#xA;\`false\` when the event would be ignored or the actor has finished (\`'stopped'\`, \`'done'\`&#xA;or \`'error'\`). Before the host connects, it answers for the initial state.&#xA;A stable proxy, like \`trigger\`: it always checks the current actor.                                                                                                                                                                                                                                                                                                                                   |                |
| `check`           |         | `ControllerCheck<TMachine>`                               |                                                                                                                                                                                                                                     | Typed \`snapshot.check(...)\` per event type, shaped like \`trigger\`: \`check.INC()\`.&#xA;Says why an event would not be taken, without running it:&#xA;- \`{ status: 'accepted' }\`: a transition would be taken (\`can\` is \`true\`).&#xA;- \`{ status: 'unhandled' }\`: no transition handles it, or the actor has finished.&#xA;- \`{ status: 'rejected' \| 'partial', rejections }\`: a transition returned&#xA;  \`reject(\[...])\`; each rejection has its \`source\` state and its \`reasons\`, typed from&#xA;  \`schemas.rejections\`. \`'partial'\`: other parallel regions accept the event.&#xA;A stable proxy, like \`trigger\`: it always checks the current actor.                                            |                |
| `on`              |         | `Actor<TMachine>['on']`                                   | `((type: string, handler: (event: EventObject) => void): Subscription => { const entry = {type, handler}; this.#emittedHandlers.add(entry); return { unsubscribe: () => { this.#emittedHandlers.delete(entry); }, }; }) as unknown` | Handles events the machine emits (\`enq.emit\`), like \`actor.on(type, handler)\`, with \`'\*'\` for&#xA;every emitted event and \`'xstate.rejection'\` when a transition refuses an event with&#xA;\`reject(...)\` (\`'\*'\` does not receive it, as in \`actor.on\`). Unlike \`actor.on\`, whose handlers&#xA;are removed when the actor stops, the handler keeps receiving events from the actors created&#xA;when the host is connected again.                                                                                                                                                                                                                                                                               |                |
| `actor`           |         | `Actor<TMachine>`                                         |                                                                                                                                                                                                                                     | The underlying ActorRef from XState. A new actor is created each time the host is&#xA;connected again, so do not keep a reference to it across connections.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |                |
| `snapshot`        |         | `SnapshotFrom<TMachine>`                                  |                                                                                                                                                                                                                                     | The latest snapshot of the actor's state                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |                |
| `onNext`          |         |                                                           |                                                                                                                                                                                                                                     | Internal subscriber for state changes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |                |
| `isActive`        |         | `boolean`                                                 |                                                                                                                                                                                                                                     | \`true\` while the current actor can be (or is being) run.&#xA;A snapshot is \`'active'\` both before \`start()\` and while running; after \`stop()\`&#xA;it is \`'stopped'\` (and \`'done'\` / \`'error'\` when it finishes or fails).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |                |

##### Methods

| Name               | Privacy | Description                                                                                                                                                                                                                                                                                                                   | Parameters                           | Return | Inherited From |
| ------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------ | -------------- |
| `send`             |         | Send an event to the actor service                                                                                                                                                                                                                                                                                            | `ev: EventFrom<typeof this.machine>` | `void` |                |
| `unsubscribe`      |         |                                                                                                                                                                                                                                                                                                                               |                                      | `void` |                |
| `startService`     |         | Starts the actor. A new actor is created if the previous one is no longer active&#xA;(e.g. stopped when the host was disconnected), because stopped actors cannot be restarted.&#xA;Called while connected, it does nothing if the actor is running, and starts a new one if it&#xA;has finished (\`'done'\` or \`'error'\`). |                                      | `void` |                |
| `stopService`      |         | Stops the actor. Does nothing if it was not started, or was already stopped.                                                                                                                                                                                                                                                  |                                      | `void` |                |
| `hostConnected`    |         |                                                                                                                                                                                                                                                                                                                               |                                      | `void` |                |
| `hostDisconnected` |         |                                                                                                                                                                                                                                                                                                                               |                                      | `void` |                |

<details><summary>Private API</summary>

##### Fields

| Name                     | Privacy | Type                                                                         | Default                                                               | Description                                                                                                                                                                                         | Inherited From |
| ------------------------ | ------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `#dispatchInit`          | private | `DispatchEmittedOptions \| undefined`                                        |                                                                       | \`dispatchEmitted\` resolved to an \`EventInit\`, or \`undefined\` when it is off.                                                                                                                  |                |
| `#emittedHandlers`       | private |                                                                              | `new Set<{ type: string; handler: (event: EventObject) => void; }>()` |                                                                                                                                                                                                     |                |
| `#emittedSubscription`   | private | `Subscription \| undefined`                                                  |                                                                       |                                                                                                                                                                                                     |                |
| `#rejectionSubscription` | private | `Subscription \| undefined`                                                  |                                                                       |                                                                                                                                                                                                     |                |
| `#started`               | private | `boolean`                                                                    | `false`                                                               | Whether the current actor was started. Before \`start()\`, \`stop()\` would leave a snapshot that&#xA;still reads \`'active'\` on an actor that cannot start: \`stopService\` does nothing instead. |                |
| `#disconnecting`         | private | `boolean`                                                                    | `false`                                                               | While \`hostDisconnected\` stops the actor: no update is requested for a leaving host.                                                                                                              |                |
| `#persisted`             | private | `{
    machine: TMachine;
    snapshot: Snapshot<unknown>;
  } \| undefined` |                                                                       | Persisted on disconnect with \`reconnect: 'restore'\`, with the machine it belongs to.                                                                                                              |                |
| `#onEmitted`             | private |                                                                              |                                                                       | Delivers an event emitted by the current actor to the DOM and to \`on\` handlers.                                                                                                                   |                |
| `#onRejection`           | private |                                                                              |                                                                       | \`actor.on('\*', ...)\` skips the built-in \`xstate.rejection\` event: listen for it by name and&#xA;deliver it only to \`'xstate.rejection'\` handlers (not \`'\*'\`, not \`dispatchEmitted\`).    |                |

##### Methods

| Name              | Privacy | Description                                                                                                                                                                    | Parameters                              | Return                           | Inherited From |
| ----------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- | -------------------------------- | -------------- |
| `#createActor`    | private | A fresh actor, or one restored from \`persisted\` (\`restoreActor\` from \`xstate/persist\`).                                                                                  | `persisted: Snapshot<unknown>`          | `Actor<TMachine>`                |                |
| `#takePersisted`  | private | The snapshot to restore on reconnect: only with \`reconnect: 'restore'\`, and only for the&#xA;machine it was persisted from (\`machine\` may have been reassigned meanwhile). |                                         | `Snapshot<unknown> \| undefined` |                |
| `#notifyHandlers` | private | Delivers an event to the matching \`on\` handlers; \`wildcard\` also matches \`'\*'\`.                                                                                         | `event: EventObject, wildcard: boolean` | `void`                           |                |

</details>

<hr/>

#### Exports

| Kind | Name                         | Declaration                | Module                            | Package |
| ---- | ---------------------------- | -------------------------- | --------------------------------- | ------- |
| `js` | `BlockquoteControllerXstate` | BlockquoteControllerXstate | src/BlockquoteControllerXstate.ts |         |

# BlockquoteControllerXstateSelector

![Lit](https://img.shields.io/badge/lit-3.0.0-blue.svg)

### Observing an actor you do not own

`BlockquoteControllerXstate` owns its actor and stops it when the component leaves the DOM.
That would be wrong for a **shared actor** (such as an app-wide shopping cart) or a **child
actor** spawned by a parent machine: unmounting a badge or a row must not stop the actor.

`BlockquoteControllerXstateSelector` only **observes**:
- It never starts or stops the actor.
- It subscribes while the host is connected and unsubscribes when disconnected.
- It exposes the selected slice as `controller.value` and requests a host update **only** when
  that selected value changes.

<hr>

### Usage: same mental model as Lit reactive properties

In Lit, instead of grouping unrelated values into a single `{count, isOpen}` object property
that changes reference on every update, you declare separate `@property()` fields (`count`,
`isOpen`) so Lit compares each primitive in O(1) by reference/value (`notEqual`).

`BlockquoteControllerXstateSelector` follows that exact same idea — declare one selector per
piece of state the component renders:

***cartMachine.js***

```js
import {createActor, setup, types} from 'xstate';

export const cartMachine = setup({
  schemas: {
    context: types(),
    events: {
      ADD: types(),
      CLEAR: types(),
      TOGGLE_GIFT: types(),
      TOGGLE: types(),
    },
  },
}).createMachine({
  context: {items: ['Notebook'], giftWrap: false},
  initial: 'open',
  states: {
    open: {on: {TOGGLE: {target: 'closed'}}},
    closed: {on: {TOGGLE: {target: 'open'}}},
  },
  on: {
    ADD: ({context}) => ({
      context: {...context, items: [...context.items, `Item ${context.items.length + 1}`]},
    }),
    CLEAR: ({context}) => ({context: {...context, items: []}}),
    TOGGLE_GIFT: ({context}) => ({context: {...context, giftWrap: !context.giftWrap}}),
  },
});

export const cartActor = createActor(cartMachine).start();
```

***xstate-cart-header.js***

```js
import {html, LitElement} from 'lit';
import {BlockquoteControllerXstateSelector} from '@blockquote-web-components/blockquote-controller-xstate';
import {cartActor} from './cartMachine.js';

export class XstateCartHeader extends LitElement {
  // Like two Lit reactive properties: each one selects a primitive (`number`, `boolean`)
  count = new BlockquoteControllerXstateSelector(this, {
    actor: cartActor,
    selector: (s) => s.context.items.length,
  });

  // Lets the header effortlessly mirror the cart panel's open/closed state (button label,
  // `aria-expanded`) without DOM events or coupling — while ignoring unrelated cart changes.
  isOpen = new BlockquoteControllerXstateSelector(this, {
    actor: cartActor,
    selector: (s) => s.matches('open'),
  });

  render() {
    // Toggling `giftWrap` in `<xstate-cart-panel>` re-renders the panel,
    // yet causes 0 re-renders here because neither `items.length` nor `matches('open')` changed.
    return html`
      <strong>Cart (${this.count.value})</strong>
      <button \@click=${() => cartActor.trigger.TOGGLE()}>
        ${this.isOpen.value ? 'Close cart' : 'Open cart'}
      </button>
    `;
  }
}
```

**`new BlockquoteControllerXstateSelector(this, {actor, selector, equalityFn})`**

- `this`: the host component (a Lit `ReactiveControllerHost`, usually the `LitElement` itself).
- `actor` (required): the `ActorRef` / `Actor` to observe, or a function `() => actor` when it
  arrives later or can change (such as a Lit `@property` or a `@lit/context` value).
- `selector` (required): `(snapshot) => selected` — extracts the slice exposed as
  `controller.value`.
- `equalityFn` (optional): `(prev, next) => boolean` — defaults to `Object.is`. Returns `true`
  when both values are equal (skipping `requestUpdate()`). Unnecessary in 99% of cases.

***`selector` vs `equalityFn` (and why `equalityFn` is unnecessary 99% of the time)***

`selector` and `equalityFn` have two distinct jobs:

| Option | Role | Runs when |
| --- | --- | --- |
| `selector(snapshot)` | **What to read**: extracts the piece of `snapshot` exposed as `controller.value` | On every snapshot (and when `.value` is read) |
| `equalityFn(prev, next)` | **Did it stay the same?**: returns `true` to skip `requestUpdate()`, `false` to re-render (`Object.is` by default) | After `selector`, comparing previous vs new selected value |

**Why you do not need `equalityFn` in 99% of cases:**

By default, `equalityFn` is `Object.is` — the same O(1) comparison Lit uses for `@property()`:
- **Primitives (`number`, `string`, `boolean`, `undefined`)**: `s => s.context.items.length`,
  `s => s.matches('open')`, `s => s.status` — `2 === 2` and `true === true`, so `Object.is`
  works automatically.
- **Multiple values from the same actor**: create two `BlockquoteControllerXstateSelector`
  fields (`count` and `isOpen`, as above) instead of returning `{count, isOpen}` from one
  selector. Each field holds a primitive, allocates nothing, and needs no `equalityFn`.
- **Existing arrays or objects straight from `context`**: `s => s.context.items` (without
  `.filter` or `.map`) keeps the exact same reference until `items` actually changes in the
  machine, so `Object.is` works automatically too.

**The 1% case where `equalityFn` *is* needed:**

Only when `selector` builds a **brand-new array or object** on every call — such as
`.filter(...)` or `.map(...)`. Because `['a'] !== ['a']` in JavaScript (two different array
instances in memory), `Object.is` would re-render on every snapshot unless you compare the
items with `equalityFn`:

```ts
addedItems = new BlockquoteControllerXstateSelector(this, {
  actor: cartActor,
  // `.filter(...)` allocates a new array on every snapshot
  selector: (s) => s.context.items.filter((item) => item.startsWith('Item ')),
  // `true` = equal, do NOT re-render (note: opposite boolean direction from Lit's `hasChanged`)
  equalityFn: (prev, next) =>
    prev.length === next.length && prev.every((item, i) => item === next[i]),
});
```

***Passing the actor: direct reference vs function (`@property` and `@lit/context`)***

- **Module-level / already-created actor**: pass it directly (`actor: cartActor`).
- **Lit `@property` or `@lit/context`**: pass a **function** (`actor: () => this.actor`).

In both `@property` and `@lit/context`, `this.actor` is still `undefined` in the element's
constructor and may be replaced with a different actor later. The controller evaluates the
function on connect and before every update (`hostUpdate`), automatically switching
subscriptions when the actor arrives or changes. While it returns `undefined`, `value` is also
`undefined`:

```ts
class EditorPane extends LitElement {
  \@property({attribute: false}) actor?: ActorRefFrom<typeof editorMachine>;

  docTitle = new BlockquoteControllerXstateSelector(this, {
    actor: () => this.actor,
    selector: (s) => s.context.title,
  });

  override render() {
    return html`${this.docTitle.value ?? 'No document'}`;
  }
}
```

***Lifecycle and emitted events (`on`)***

- **Accepts any `ActorRef`**: works with `ActorRefFrom<typeof machine>` as well as `Actor`; it
  only uses `getSnapshot`, `subscribe` and `on`.
- **Always fresh on read and reconnect**: `value` reads from the current actor's snapshot, so
  it is up to date in `render`, in `willUpdate`, and when reconnecting after changes occurred
  while detached.
- **Tracks completion and errors**: unlike XState's `actor.select()` (which only runs on
  `next`), this controller also re-evaluates on `complete` and `error`, so `s => s.status` sees
  `'stopped'`, `'done'` and `'error'`. Subscriptions use `passive: true`, leaving unhandled
  error reporting to the actor's owner.
- **Emitted events (`controller.on`)**: listens to `enq.emit(...)` events, `'*'`, or
  `'xstate.rejection'` (on an `Actor`). Handlers survive reconnections, follow new actors
  returned by `() => this.actor`, and only fire while the host is connected. There is no
  `dispatchEmitted` because multiple observers watching the same actor would dispatch duplicate
  DOM events.
- **Read-only**: send events through the actor itself (`actor.send(...)` or `actor.trigger`).
<hr>


### `src/BlockquoteControllerXstateSelector.ts`:

#### class: `BlockquoteControllerXstateSelector`

##### Fields

| Name    | Privacy | Type                                | Default                                                                                                                                                                                                                  | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Inherited From |
| ------- | ------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `host`  |         | `ReactiveControllerHost`            |                                                                                                                                                                                                                          |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |                |
| `on`    |         | `ActorOf<TSource>['on']`            | `((type: string, handler: (event: EventObject) => void): Subscription => { const entry = {type, handler}; this.#emittedHandlers.add(entry); return { unsubscribe: () => { this.#emittedHandlers.delete(entry); }, }; })` | Handles the events the actor emits (\`enq.emit\`), like \`actor.on(type, handler)\`, with \`'\*'\`&#xA;for every emitted event and \`'xstate.rejection'\` (on an \`Actor\`) when a transition refuses an&#xA;event with \`reject(...)\` (\`'\*'\` does not receive it, as in \`actor.on\`). The handlers are kept&#xA;by the controller: they receive the events of the current actor while the host is connected,&#xA;also after a reconnection or when the function returns a different actor. Returns a&#xA;subscription to remove the handler. |                |
| `actor` |         | `ActorOf<TSource> \| undefined`     |                                                                                                                                                                                                                          | The current actor: the one given, or the one the function returns now.                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |                |
| `value` |         | `SelectedValue<TSource, TSelected>` |                                                                                                                                                                                                                          | The selected value, computed from the current actor's snapshot when read: it is up to date&#xA;in \`render\`, in \`willUpdate\` and after a reconnection. \`undefined\` while the function&#xA;returns no actor.                                                                                                                                                                                                                                                                                                                                   |                |

##### Methods

| Name               | Privacy | Description                                                                   | Parameters | Return | Inherited From |
| ------------------ | ------- | ----------------------------------------------------------------------------- | ---------- | ------ | -------------- |
| `hostConnected`    |         |                                                                               |            | `void` |                |
| `hostUpdate`       |         | Before each update: follows a new actor (a new property or context value).    |            | `void` |                |
| `hostDisconnected` |         | Stops listening. The actor belongs to someone else: it is never stopped here. |            | `void` |                |

<details><summary>Private API</summary>

##### Fields

| Name                     | Privacy | Type                                                      | Default                                                               | Description                                                                             | Inherited From |
| ------------------------ | ------- | --------------------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | -------------- |
| `#source`                | private | `TSource`                                                 | `actor`                                                               |                                                                                         |                |
| `#selector`              | private | `(snapshot: SnapshotFrom<ActorOf<TSource>>) => TSelected` | `selector`                                                            |                                                                                         |                |
| `#equalityFn`            | private | `(previous: TSelected, next: TSelected) => boolean`       | `equalityFn`                                                          |                                                                                         |                |
| `#emittedHandlers`       | private |                                                           | `new Set<{ type: string; handler: (event: EventObject) => void; }>()` |                                                                                         |                |
| `#connected`             | private | `boolean`                                                 | `false`                                                               |                                                                                         |                |
| `#subscribed`            | private | `ObservableActor \| undefined`                            |                                                                       | The actor \`#subscription\` listens to.                                                 |                |
| `#subscription`          | private | `Subscription \| undefined`                               |                                                                       |                                                                                         |                |
| `#emittedSubscription`   | private | `Subscription \| undefined`                               |                                                                       |                                                                                         |                |
| `#rejectionSubscription` | private | `Subscription \| undefined`                               |                                                                       |                                                                                         |                |
| `#selected`              | private | `TSelected \| undefined \| typeof NONE`                   | `NONE`                                                                | The value the host was last asked to render.                                            |                |
| `#onEmitted`             | private |                                                           |                                                                       |                                                                                         |                |
| `#onRejection`           | private |                                                           |                                                                       |                                                                                         |                |
| `#compare`               | private |                                                           |                                                                       | Requests an update when the selected value is not the one the host was asked to render. |                |

##### Methods

| Name              | Privacy | Description                                                                     | Parameters                              | Return | Inherited From |
| ----------------- | ------- | ------------------------------------------------------------------------------- | --------------------------------------- | ------ | -------------- |
| `#subscribe`      | private |                                                                                 |                                         | `void` |                |
| `#unsubscribe`    | private |                                                                                 |                                         | `void` |                |
| `#notifyHandlers` | private | Delivers an event emitted by the current actor to the matching \`on\` handlers. | `event: EventObject, wildcard: boolean` | `void` |                |

</details>

<hr/>

#### Exports

| Kind | Name                                 | Declaration                        | Module                                    | Package |
| ---- | ------------------------------------ | ---------------------------------- | ----------------------------------------- | ------- |
| `js` | `BlockquoteControllerXstateSelector` | BlockquoteControllerXstateSelector | src/BlockquoteControllerXstateSelector.ts |         |

### `src/index.ts`:

#### Exports

| Kind | Name                                        | Declaration                               | Module                                  | Package |
| ---- | ------------------------------------------- | ----------------------------------------- | --------------------------------------- | ------- |
| `js` | `BlockquoteControllerXstate`                | BlockquoteControllerXstate                | ./BlockquoteControllerXstate.js         |         |
| `js` | `BlockquoteControllerXstateOptions`         | BlockquoteControllerXstateOptions         | ./BlockquoteControllerXstate.js         |         |
| `js` | `ControllerCan`                             | ControllerCan                             | ./BlockquoteControllerXstate.js         |         |
| `js` | `ControllerCheck`                           | ControllerCheck                           | ./BlockquoteControllerXstate.js         |         |
| `js` | `ControllerTrigger`                         | ControllerTrigger                         | ./BlockquoteControllerXstate.js         |         |
| `js` | `DispatchEmittedOptions`                    | DispatchEmittedOptions                    | ./BlockquoteControllerXstate.js         |         |
| `js` | `EmittedEventMap`                           | EmittedEventMap                           | ./BlockquoteControllerXstate.js         |         |
| `js` | `UseMachineOptions`                         | UseMachineOptions                         | ./BlockquoteControllerXstate.js         |         |
| `js` | `BlockquoteControllerXstateSelector`        | BlockquoteControllerXstateSelector        | ./BlockquoteControllerXstateSelector.js |         |
| `js` | `ActorSource`                               | ActorSource                               | ./BlockquoteControllerXstateSelector.js |         |
| `js` | `BlockquoteControllerXstateSelectorOptions` | BlockquoteControllerXstateSelectorOptions | ./BlockquoteControllerXstateSelector.js |         |
| `js` | `ObservableActor`                           | ObservableActor                           | ./BlockquoteControllerXstateSelector.js |         |
| `js` | `SelectedValue`                             | SelectedValue                             | ./BlockquoteControllerXstateSelector.js |         |
| `js` | `UseSelectorOptions`                        | UseSelectorOptions                        | ./BlockquoteControllerXstateSelector.js |         |
