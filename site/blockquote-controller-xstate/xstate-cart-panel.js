import{i as e,t}from"./assets/lit-DPUV0s0B.js";import{t as n}from"./assets/BlockquoteControllerXstateSelector-DTBWPzPr.js";import{cartActor as r}from"./cartMachine.js";import{styles as i}from"./styles/xstate-cart-styles.css.js";import{t as a}from"./assets/defineProperty-D36W847_.js";var o=class extends t{constructor(...e){super(...e),a(this,`items`,new n(this,{actor:r,selector:e=>e.context.items})),a(this,`isOpen`,new n(this,{actor:r,selector:e=>e.matches(`open`)})),a(this,`giftWrap`,new n(this,{actor:r,selector:e=>e.context.giftWrap})),a(this,`renders`,0)}render(){this.renders+=1;let t=this.items.value;return e`
      <div class="card">
        <div class="card-meta">
          <span class="tag">&lt;xstate-cart-panel&gt;</span>
          <span class="pill" data-panel="renders">Panel renders: ${this.renders}</span>
        </div>
        <div class="card-body">
          ${this.isOpen.value?e`
                  ${t.length>0?e`
                          <ul class="items" data-panel="items">
                            ${t.map(t=>e`
                                <li>${t}</li>
                              `)}
                          </ul>
                        `:e`
                          <p class="muted" data-panel="empty">Your cart is empty.</p>
                        `}
                  <div class="actions">
                    <button
                      data-panel="clear"
                      ?disabled=${t.length===0}
                      @click=${()=>r.trigger.CLEAR()}>
                      Clear items
                    </button>
                  </div>
                  <div class="option-box">
                    <button
                      class="secondary"
                      data-panel="gift"
                      aria-pressed=${this.giftWrap.value}
                      @click=${()=>r.trigger.TOGGLE_GIFT()}>
                      Gift wrap: ${this.giftWrap.value?`Yes`:`No`}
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
                `:e`
                  <p class="closed-msg" data-panel="closed">
                    Cart is closed. Click
                    <strong>Open cart</strong>
                    above to inspect items.
                  </p>
                `}
        </div>
      </div>
    `}};a(o,`styles`,[i]),window.customElements.define(`xstate-cart-panel`,o);export{o as XstateCartPanel};