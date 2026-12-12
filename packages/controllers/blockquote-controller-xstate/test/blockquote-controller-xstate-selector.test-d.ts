import {describe, it, expectTypeOf} from 'vitest';
import {createActor, setup, types, type ActorRefFrom} from 'xstate';
import type {ReactiveControllerHost} from 'lit';
import {
  BlockquoteControllerXstateSelector,
  type ActorSource,
  type BlockquoteControllerXstateSelectorOptions,
  type ObservableActor,
  type SelectedValue,
  type UseSelectorOptions,
} from '../src/index.js';

declare const host: ReactiveControllerHost;

const cartMachine = setup({
  schemas: {
    context: types<{items: string[]; note: string}>(),
    events: {
      add: types<{item: string}>(),
      note: types<{note: string}>(),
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
});

type CartActor = ActorRefFrom<typeof cartMachine>;

declare const ref: CartActor;
declare const maybe: () => CartActor | undefined;

describe('BlockquoteControllerXstateSelector types', () => {
  it('accepts ActorRef and narrows SelectedValue based on whether the source can return undefined', () => {
    expectTypeOf<CartActor>().toExtend<ObservableActor>();
    expectTypeOf<CartActor>().toExtend<ActorSource>();

    const fixed = new BlockquoteControllerXstateSelector(host, {
      actor: ref,
      selector: (snapshot) => snapshot.context.items.length,
    });
    expectTypeOf(fixed.value).toEqualTypeOf<number>();
    expectTypeOf<SelectedValue<CartActor, number>>().toEqualTypeOf<number>();

    const fromFunction = new BlockquoteControllerXstateSelector(host, {
      actor: maybe,
      selector: (snapshot) => snapshot.context.note,
    });
    expectTypeOf(fromFunction.value).toEqualTypeOf<string | undefined>();
    // @ts-expect-error the function can return no actor (`undefined`)
    const strictNote: string = fromFunction.value;
    void strictNote;

    const always = new BlockquoteControllerXstateSelector(host, {
      actor: () => ref,
      selector: (snapshot) => snapshot.context.note,
    });
    expectTypeOf(always.value).toEqualTypeOf<string>();
  });

  it('checks selector context fields and equalityFn parameter types', () => {
    expectTypeOf<BlockquoteControllerXstateSelectorOptions<CartActor, number>>().toEqualTypeOf<
      UseSelectorOptions<CartActor, number>
    >();

    new BlockquoteControllerXstateSelector(host, {
      actor: ref,
      // @ts-expect-error unknown context field
      selector: (snapshot) => snapshot.context.nope,
    });

    new BlockquoteControllerXstateSelector(host, {
      actor: ref,
      // @ts-expect-error `equalityFn` compares numbers, the selector returns `string[]`
      selector: (snapshot) => snapshot.context.items,
      equalityFn: (a: number, b: number) => a === b,
    });
  });

  it('types on from schemas.emitted and on("xstate.rejection", ...) on an Actor', () => {
    const fixed = new BlockquoteControllerXstateSelector(host, {
      actor: ref,
      selector: (snapshot) => snapshot.context.items.length,
    });
    const fromFunction = new BlockquoteControllerXstateSelector(host, {
      actor: maybe,
      selector: (snapshot) => snapshot.context.note,
    });

    fixed.on('added', (event) => {
      expectTypeOf(event.item).toEqualTypeOf<string>();
    });
    // @ts-expect-error unknown emitted event
    fixed.on('nope', () => undefined);
    fromFunction.on('noted', (event) => {
      expectTypeOf(event.note).toEqualTypeOf<string>();
    });

    const concrete = new BlockquoteControllerXstateSelector(host, {
      actor: createActor(cartMachine),
      selector: (snapshot) => snapshot.context.items.length,
    });
    concrete.on('xstate.rejection', ({rejections}) => {
      expectTypeOf(rejections[0].reasons[0].type).toEqualTypeOf<'item.empty'>();
    });
  });
});
