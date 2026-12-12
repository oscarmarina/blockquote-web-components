import{i as e,t}from"./assets/lit-DPUV0s0B.js";import{t as n}from"./assets/BlockquoteControllerXstateSelector-DTBWPzPr.js";import{cartActor as r}from"./cartMachine.js";import{styles as i}from"./styles/xstate-cart-styles.css.js";import{t as a}from"./assets/defineProperty-D36W847_.js";var o=class extends t{constructor(...e){super(...e),a(this,`count`,new n(this,{actor:r,selector:e=>e.context.items.length})),a(this,`isOpen`,new n(this,{actor:r,selector:e=>e.matches(`open`)})),a(this,`renders`,0)}render(){return this.renders+=1,e`
      <div class="card">
        <div class="card-meta">
          <span class="tag">&lt;xstate-cart-header&gt;</span>
          <span class="pill" data-header="renders">Header renders: ${this.renders}</span>
        </div>
        <div class="card-body bar">
          <strong data-header="count">Cart (${this.count.value})</strong>
          <div class="actions">
            <button data-header="add" @click=${()=>r.trigger.ADD()}>Add item</button>
            <button
              class="secondary"
              data-header="toggle"
              aria-expanded=${this.isOpen.value}
              @click=${()=>r.trigger.TOGGLE()}>
              ${this.isOpen.value?`Close cart`:`Open cart`}
            </button>
          </div>
        </div>
      </div>
    `}};a(o,`styles`,[i]),window.customElements.define(`xstate-cart-header`,o);export{o as XstateCartHeader};