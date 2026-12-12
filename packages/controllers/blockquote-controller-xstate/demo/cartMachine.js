import {createActor, setup, types} from 'xstate';

const cartSetup = setup({
  schemas: {
    context: /** @type {import('xstate').TypeSchema<{items: string[]; giftWrap: boolean}>} */ (
      types()
    ),
    events: {
      ADD: /** @type {import('xstate').TypeSchema<void>} */ (types()),
      CLEAR: /** @type {import('xstate').TypeSchema<void>} */ (types()),
      TOGGLE_GIFT: /** @type {import('xstate').TypeSchema<void>} */ (types()),
      TOGGLE: /** @type {import('xstate').TypeSchema<void>} */ (types()),
    },
  },
});

export const cartMachine = cartSetup.createMachine({
  context: {items: ['Notebook'], giftWrap: false},
  initial: 'open',
  states: {
    open: {
      on: {
        TOGGLE: {target: 'closed'},
      },
    },
    closed: {
      on: {
        TOGGLE: {target: 'open'},
      },
    },
  },
  on: {
    ADD: ({context}) => ({
      context: {...context, items: [...context.items, `Item ${context.items.length + 1}`]},
    }),
    CLEAR: ({context}) => ({
      context: {...context, items: []},
    }),
    TOGGLE_GIFT: ({context}) => ({
      context: {...context, giftWrap: !context.giftWrap},
    }),
  },
});

export const cartActor = createActor(cartMachine).start();
