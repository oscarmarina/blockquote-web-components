import {html, LitElement} from 'lit';
import {BlockquoteControllerXstateSelector} from '../src/index.js';
import {cartActor} from './cartMachine.js';
import {styles} from './styles/xstate-cart-styles.css.js';

export class XstateCartPanel extends LitElement {
  static styles = [styles];

  items = new BlockquoteControllerXstateSelector(this, {
    actor: cartActor,
    selector: (s) => s.context.items,
  });

  isOpen = new BlockquoteControllerXstateSelector(this, {
    actor: cartActor,
    selector: (s) => s.matches('open'),
  });

  giftWrap = new BlockquoteControllerXstateSelector(this, {
    actor: cartActor,
    selector: (s) => s.context.giftWrap,
  });

  renders = 0;

  render() {
    this.renders += 1;
    const items = this.items.value;
    return html`
      <div class="card">
        <div class="card-meta">
          <span class="tag">&lt;xstate-cart-panel&gt;</span>
          <span class="pill" data-panel="renders">Panel renders: ${this.renders}</span>
        </div>
        <div class="card-body">
          ${
            this.isOpen.value
              ? html`
                  ${
                    items.length > 0
                      ? html`
                          <ul class="items" data-panel="items">
                            ${items.map(
                              (item) => html`
                                <li>${item}</li>
                              `
                            )}
                          </ul>
                        `
                      : html`
                          <p class="muted" data-panel="empty">Your cart is empty.</p>
                        `
                  }
                  <div class="actions">
                    <button
                      data-panel="clear"
                      ?disabled=${items.length === 0}
                      @click=${() => cartActor.trigger.CLEAR()}>
                      Clear items
                    </button>
                  </div>
                  <div class="option-box">
                    <button
                      class="secondary"
                      data-panel="gift"
                      aria-pressed=${this.giftWrap.value}
                      @click=${() => cartActor.trigger.TOGGLE_GIFT()}>
                      Gift wrap: ${this.giftWrap.value ? 'Yes' : 'No'}
                    </button>
                    <p class="hint">
                      Updates
                      <code>cartActor</code>
                      —
                      <strong>Panel renders</strong>
                      increments, while
                      <strong>Header renders</strong>
                      stays unchanged because neither
                      <code>count</code>
                      nor
                      <code>isOpen</code>
                      changed.
                    </p>
                  </div>
                `
              : html`
                  <p class="closed-msg" data-panel="closed">
                    Cart is closed. Click
                    <strong>Open cart</strong>
                    above to inspect items.
                  </p>
                `
          }
        </div>
      </div>
    `;
  }
}

window.customElements.define('xstate-cart-panel', XstateCartPanel);
