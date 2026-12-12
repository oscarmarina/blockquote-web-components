import {afterEach, chai, describe, expect, it, vi} from 'vitest';
import {fixture, fixtureCleanup} from '@open-wc/testing-helpers';
import {chaiA11yAxe} from 'chai-a11y-axe';
import {html, LitElement, type PropertyValues} from 'lit';
import {createActor, setup, types, type ActorRefFrom} from 'xstate';
import {BlockquoteControllerXstateSelector} from '../src/index.js';
import '../demo/xstate-cart-header.js';
import '../demo/xstate-cart-panel.js';

chai.use(chaiA11yAxe);

const cartMachine = setup({
  schemas: {
    context: types<{items: string[]; note: string}>(),
    events: {
      add: types<{item: string}>(),
      note: types<{note: string}>(),
      // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- XState's way to declare an event without payload
      fail: types<void>(),
    },
    emitted: {
      added: types<{item: string}>(),
      noted: types<{note: string}>(),
    },
    rejections: {
      // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- XState's way to declare an event without payload
      'item.empty': types<void>(),
    },
  },
}).createMachine({
  context: {items: [], note: ''},
  on: {
    add: ({context, event, reject}, enq) => {
      if (!event.item) {
        return reject([{type: 'item.empty'}]);
      }
      enq.emit({type: 'added', item: event.item});
      return {context: {...context, items: [...context.items, event.item]}};
    },
    note: ({context, event}, enq) => {
      enq.emit({type: 'noted', note: event.note});
      return {context: {...context, note: event.note}};
    },
    fail: () => {
      throw new Error('boom');
    },
  },
});

type CartActor = ActorRefFrom<typeof cartMachine>;

const createCart = () => createActor(cartMachine).start();

const mount = async <T extends LitElement>(el: T): Promise<T> => {
  document.body.append(el);
  await el.updateComplete;
  return el;
};

/** A host that only records the controller: connection is driven by calling its hooks. */
const stubHost = () => ({
  addController: vi.fn(),
  removeController: vi.fn(),
  requestUpdate: vi.fn(),
  updateComplete: Promise.resolve(true),
});

/** Collects errors XState reports as unhandled (thrown from a `setTimeout`). */
const captureUnhandled = () => {
  const errors: unknown[] = [];
  const listener = (event: ErrorEvent) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    errors.push(event.error);
  };
  window.addEventListener('error', listener, {capture: true});
  return {
    errors,
    dispose: () => window.removeEventListener('error', listener, {capture: true}),
  };
};

let cart = createCart();

/** Shows how many items a shared cart has. */
class CartBadge extends LitElement {
  count = new BlockquoteControllerXstateSelector(this, {
    actor: cart,
    selector: (snapshot) => snapshot.context.items.length,
  });

  renders = 0;

  override render() {
    this.renders += 1;
    return html`
      ${this.count.value}
    `;
  }
}
customElements.define('test-cart-badge', CartBadge);

/** Shows the note of the cart it receives as a property. */
class CartNote extends LitElement {
  static override properties = {actor: {attribute: false}};

  actor?: CartActor;

  note = new BlockquoteControllerXstateSelector(this, {
    actor: () => this.actor,
    selector: (snapshot) => snapshot.context.note,
  });

  renders = 0;

  /** `note.value` as `willUpdate` sees it. */
  seenInWillUpdate: (string | undefined)[] = [];

  override willUpdate(changed: PropertyValues<this>) {
    if (changed.has('actor')) {
      this.seenInWillUpdate.push(this.note.value);
    }
  }

  override render() {
    this.renders += 1;
    return html`
      ${this.note.value ?? 'no cart'}
    `;
  }
}
customElements.define('test-cart-note', CartNote);

describe('BlockquoteControllerXstateSelector', () => {
  afterEach(() => {
    fixtureCleanup();
    document.body.replaceChildren();
  });

  describe('an actor given directly', () => {
    afterEach(() => {
      cart = createCart();
    });

    it('re-renders only when the selected value changes', async () => {
      const el = await mount(new CartBadge());
      const renders = el.renders;
      expect(el.shadowRoot?.textContent?.trim()).toBe('0');

      cart.send({type: 'note', note: 'not rendered'});
      await el.updateComplete;
      expect(el.renders).toBe(renders);

      cart.send({type: 'add', item: 'a'});
      await el.updateComplete;
      expect(el.renders).toBe(renders + 1);
      expect(el.shadowRoot?.textContent?.trim()).toBe('1');
    });

    it('does not stop the actor when the host is disconnected', async () => {
      const el = await mount(new CartBadge());

      el.remove();

      expect(cart.getSnapshot().status).toBe('active');
    });

    it('shows a change made while disconnected when connected again', async () => {
      const el = await mount(new CartBadge());
      el.remove();
      const renders = el.renders;

      cart.send({type: 'add', item: 'a'});
      expect(el.renders).toBe(renders);

      await mount(el);
      expect(el.renders).toBe(renders + 1);
      expect(el.shadowRoot?.textContent?.trim()).toBe('1');
    });

    it('does not re-render on reconnection when nothing changed', async () => {
      const el = await mount(new CartBadge());
      const renders = el.renders;

      el.remove();
      await mount(el);

      expect(el.renders).toBe(renders);
    });

    it('stops listening when the host is disconnected', () => {
      const host = stubHost();
      const controller = new BlockquoteControllerXstateSelector(host, {
        actor: cart,
        selector: (snapshot) => snapshot.context.items.length,
      });
      controller.hostConnected();
      controller.hostDisconnected();
      // An update that runs after the disconnection does not subscribe again
      controller.hostUpdate();
      host.requestUpdate.mockClear();

      cart.send({type: 'add', item: 'a'});

      expect(host.requestUpdate).not.toHaveBeenCalled();
      expect(controller.value).toBe(1);
    });

    it('compares with equalityFn', () => {
      const host = stubHost();
      const controller = new BlockquoteControllerXstateSelector(host, {
        actor: cart,
        // A new array on each call: `Object.is` would see a change on every snapshot
        selector: (snapshot) => snapshot.context.items.map((item) => item.toUpperCase()),
        equalityFn: (a, b) => a.length === b.length && a.every((item, i) => item === b[i]),
      });
      controller.hostConnected();
      host.requestUpdate.mockClear();

      cart.send({type: 'note', note: 'x'});
      expect(host.requestUpdate).not.toHaveBeenCalled();

      cart.send({type: 'add', item: 'a'});
      expect(host.requestUpdate).toHaveBeenCalledTimes(1);
      expect(controller.value).toEqual(['A']);
    });
  });

  describe('an actor from a function', () => {
    it('is undefined while there is no actor', async () => {
      const el = await mount(new CartNote());

      expect(el.note.actor).toBeUndefined();
      expect(el.note.value).toBeUndefined();
      expect(el.shadowRoot?.textContent?.trim()).toBe('no cart');
    });

    it('follows the actor the function returns, in the same update', async () => {
      const first = createCart();
      const second = createCart();
      first.send({type: 'note', note: 'first'});
      second.send({type: 'note', note: 'second'});
      const el = await mount(new CartNote());
      const renders = el.renders;

      el.actor = first;
      await el.updateComplete;
      expect(el.shadowRoot?.textContent?.trim()).toBe('first');
      // Subscribing to the new actor does not request a second update
      expect(el.renders).toBe(renders + 1);

      el.actor = second;
      await el.updateComplete;
      expect(el.shadowRoot?.textContent?.trim()).toBe('second');

      // The previous actor is no longer observed
      const before = el.renders;
      first.send({type: 'note', note: 'ignored'});
      await el.updateComplete;
      expect(el.renders).toBe(before);

      second.send({type: 'note', note: 'updated'});
      await el.updateComplete;
      expect(el.shadowRoot?.textContent?.trim()).toBe('updated');
    });

    it('is up to date in willUpdate, before the controller follows the new actor', async () => {
      const first = createCart();
      first.send({type: 'note', note: 'first'});
      const el = await mount(new CartNote());

      el.actor = first;
      await el.updateComplete;

      expect(el.seenInWillUpdate).toEqual(['first']);
    });

    it('subscribes to an actor set while disconnected when connected', async () => {
      const el = new CartNote();
      const actor = createCart();
      actor.send({type: 'note', note: 'set before'});
      el.actor = actor;

      await mount(el);
      expect(el.shadowRoot?.textContent?.trim()).toBe('set before');

      actor.send({type: 'note', note: 'observed'});
      await el.updateComplete;
      expect(el.shadowRoot?.textContent?.trim()).toBe('observed');
    });
  });

  describe('emitted events: on', () => {
    it('handles emitted events by type or with *, until unsubscribed', () => {
      const actor = createCart();
      const controller = new BlockquoteControllerXstateSelector(stubHost(), {
        actor,
        selector: (snapshot) => snapshot.context.items.length,
      });
      // Before the host connects: the handlers are kept by the controller
      const added: string[] = [];
      const all: string[] = [];
      const subscription = controller.on('added', (event) => added.push(event.item));
      controller.on('*', (event) => all.push(event.type));
      controller.hostConnected();

      actor.send({type: 'add', item: 'a'});
      actor.send({type: 'note', note: 'n'});
      subscription.unsubscribe();
      actor.send({type: 'add', item: 'b'});

      expect(added).toEqual(['a']);
      expect(all).toEqual(['added', 'noted', 'added']);
    });

    it('receives nothing while the host is disconnected, and again once connected', async () => {
      const el = await mount(new CartBadge());
      const added: string[] = [];
      el.count.on('added', (event) => added.push(event.item));

      el.remove();
      cart.send({type: 'add', item: 'while away'});
      await mount(el);
      cart.send({type: 'add', item: 'back'});

      expect(added).toEqual(['back']);
      cart = createCart();
    });

    it('follows the actor the function returns', async () => {
      const first = createCart();
      const second = createCart();
      const el = await mount(new CartNote());
      const notes: string[] = [];
      el.note.on('noted', (event) => notes.push(event.note));

      el.actor = first;
      await el.updateComplete;
      first.send({type: 'note', note: 'first'});
      el.actor = second;
      await el.updateComplete;
      first.send({type: 'note', note: 'ignored'});
      second.send({type: 'note', note: 'second'});

      expect(notes).toEqual(['first', 'second']);
    });

    it('one failing handler does not keep the others from the event', () => {
      vi.useFakeTimers();
      const actor = createCart();
      const controller = new BlockquoteControllerXstateSelector(stubHost(), {
        actor,
        selector: (snapshot) => snapshot.context.items.length,
      });
      const received: string[] = [];
      controller.on('added', () => {
        throw new Error('handler');
      });
      controller.on('added', (event) => received.push(event.item));
      controller.hostConnected();

      actor.send({type: 'add', item: 'x'});

      expect(received).toEqual(['x']);
      expect(() => vi.runAllTimers()).toThrow('handler');
      vi.useRealTimers();
    });

    it('handles xstate.rejection without delivering it to *, and follows reconnections and new actors', () => {
      const first = createCart();
      const second = createCart();
      let current = first;
      const host = stubHost();
      const controller = new BlockquoteControllerXstateSelector(host, {
        actor: () => current,
        selector: (snapshot) => snapshot.context.items.length,
      });
      const reasons: string[] = [];
      const wildcard: string[] = [];
      const sub = controller.on('xstate.rejection', ({rejections}) => {
        reasons.push(rejections[0].reasons[0].type);
      });
      controller.on('*', (event) => wildcard.push(event.type));
      controller.hostConnected();

      first.send({type: 'add', item: ''});
      expect(reasons).toEqual(['item.empty']);
      expect(wildcard).toEqual([]);

      // Nothing received while disconnected
      controller.hostDisconnected();
      first.send({type: 'add', item: ''});
      expect(reasons).toEqual(['item.empty']);

      // Reconnects and follows a new actor returned by the function
      controller.hostConnected();
      current = second;
      controller.hostUpdate();
      first.send({type: 'add', item: ''});
      second.send({type: 'add', item: ''});
      expect(reasons).toEqual(['item.empty', 'item.empty']);

      sub.unsubscribe();
      second.send({type: 'add', item: ''});
      expect(reasons).toHaveLength(2);
    });
  });

  describe('an actor that finishes', () => {
    it('sees the stopped snapshot', () => {
      const actor = createCart();
      const host = stubHost();
      const controller = new BlockquoteControllerXstateSelector(host, {
        actor,
        selector: (snapshot) => snapshot.status,
      });
      controller.hostConnected();
      host.requestUpdate.mockClear();

      actor.stop();

      expect(controller.value).toBe('stopped');
      expect(host.requestUpdate).toHaveBeenCalledTimes(1);
    });

    it('sees the error snapshot, and the error is still reported as unhandled', async () => {
      const unhandled = captureUnhandled();
      const actor = createCart();
      const host = stubHost();
      const controller = new BlockquoteControllerXstateSelector(host, {
        actor,
        selector: (snapshot) => snapshot.status,
      });
      controller.hostConnected();
      host.requestUpdate.mockClear();

      actor.send({type: 'fail'});
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
      unhandled.dispose();

      expect(controller.value).toBe('error');
      expect(host.requestUpdate).toHaveBeenCalledTimes(1);
      expect(unhandled.errors).toEqual([expect.objectContaining({message: 'boom'})]);
    });
  });

  describe('Demo: xstate-cart-header and xstate-cart-panel', () => {
    it('re-renders panel on giftWrap toggle without re-rendering header, opens/closes panel, and is accessible', async () => {
      const container = await fixture<HTMLDivElement>(html`
        <div>
          <xstate-cart-header></xstate-cart-header>
          <xstate-cart-panel></xstate-cart-panel>
        </div>
      `);
      const header = container.querySelector<LitElement & {renders: number}>('xstate-cart-header');
      const panel = container.querySelector<LitElement & {renders: number}>('xstate-cart-panel');
      if (!header || !panel) {
        throw new Error('Expected demo cart components');
      }
      await header.updateComplete;
      await panel.updateComplete;
      await expect(container).accessible();

      const initialHeaderRenders = header.renders;
      const initialPanelRenders = panel.renders;
      expect(header.shadowRoot?.querySelector('[data-header="count"]')?.textContent).toBe(
        'Cart (1)'
      );

      // Toggling `giftWrap` updates `cartActor` and re-renders `<xstate-cart-panel>`,
      // while `<xstate-cart-header>` performs 0 re-renders
      panel.shadowRoot?.querySelector<HTMLButtonElement>('[data-panel="gift"]')?.click();
      await panel.updateComplete;
      await header.updateComplete;
      expect(panel.renders).toBe(initialPanelRenders + 1);
      expect(header.renders).toBe(initialHeaderRenders);
      expect(
        panel.shadowRoot?.querySelector<HTMLButtonElement>('[data-panel="gift"]')?.textContent
      ).toContain('Gift wrap: Yes');

      // Adding an item updates `count` and `items` on both components
      header.shadowRoot?.querySelector<HTMLButtonElement>('[data-header="add"]')?.click();
      await header.updateComplete;
      await panel.updateComplete;
      expect(header.renders).toBe(initialHeaderRenders + 1);
      expect(header.shadowRoot?.querySelector('[data-header="count"]')?.textContent).toBe(
        'Cart (2)'
      );
      expect(panel.shadowRoot?.querySelectorAll('[data-panel="items"] li')).toHaveLength(2);

      // Clearing items shows the empty state inside the open panel
      panel.shadowRoot?.querySelector<HTMLButtonElement>('[data-panel="clear"]')?.click();
      await header.updateComplete;
      await panel.updateComplete;
      expect(header.shadowRoot?.querySelector('[data-header="count"]')?.textContent).toBe(
        'Cart (0)'
      );
      expect(panel.shadowRoot?.querySelector('[data-panel="empty"]')).not.toBeNull();

      // Closing the cart hides the drawer contents and shows the closed state
      header.shadowRoot?.querySelector<HTMLButtonElement>('[data-header="toggle"]')?.click();
      await header.updateComplete;
      await panel.updateComplete;
      expect(panel.shadowRoot?.querySelector('[data-panel="closed"]')).not.toBeNull();
      await expect(container).accessible();

      // Re-open and restore default state
      header.shadowRoot?.querySelector<HTMLButtonElement>('[data-header="toggle"]')?.click();
      panel.shadowRoot?.querySelector<HTMLButtonElement>('[data-panel="gift"]')?.click();
      await header.updateComplete;
      await panel.updateComplete;
      expect(panel.shadowRoot?.querySelector('[data-panel="closed"]')).toBeNull();
    });
  });
});
