import {html, LitElement} from 'lit';
import {BlockquoteControllerXstateSelector} from '../src/index.js';
import {cartActor} from './cartMachine.js';
import {styles} from './styles/xstate-cart-styles.css.js';

export class XstateCartHeader extends LitElement {
  static styles = [styles];

  // Same idea as two Lit reactive properties: each selector tracks one primitive value,
  // compared with `Object.is` — no wrapper `{count, isOpen}` object and no `equalityFn` needed.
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

  renders = 0;

  render() {
    this.renders += 1;
    return html`
      <div class="card">
        <div class="card-meta">
          <span class="tag">&lt;xstate-cart-header&gt;</span>
          <span class="pill" data-header="renders">Header renders: ${this.renders}</span>
        </div>
        <div class="card-body bar">
          <strong data-header="count">Cart (${this.count.value})</strong>
          <div class="actions">
            <button data-header="add" @click=${() => cartActor.trigger.ADD()}>Add item</button>
            <button
              class="secondary"
              data-header="toggle"
              aria-expanded=${this.isOpen.value}
              @click=${() => cartActor.trigger.TOGGLE()}>
              ${this.isOpen.value ? 'Close cart' : 'Open cart'}
            </button>
          </div>
        </div>
      </div>
    `;
  }
}

window.customElements.define('xstate-cart-header', XstateCartHeader);
