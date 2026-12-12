import {describe, it, expectTypeOf} from 'vitest';
import {setup, types} from 'xstate';
import type {ReactiveControllerHost} from 'lit';
import {
  BlockquoteControllerXstate,
  type ControllerCheck,
  type EmittedEventMap,
} from '../src/index.js';

declare const host: ReactiveControllerHost;

const requiredInputMachine = setup({
  schemas: {
    input: types<{userId: string}>(),
    context: types<{userId: string}>(),
  },
}).createMachine({
  context: ({input}) => ({userId: input.userId}),
});

const optionalInputMachine = setup({
  schemas: {
    input: types<{userId: string} | undefined>(),
    context: types<{userId: string}>(),
  },
}).createMachine({
  context: ({input}) => ({userId: input?.userId ?? ''}),
});

const noInputMachine = setup({
  schemas: {
    context: types<{count: number}>(),
  },
}).createMachine({
  context: {count: 0},
});

describe('BlockquoteControllerXstate options types', () => {
  it('requires input when the machine input does not accept undefined', () => {
    // @ts-expect-error `options.input` is required
    new BlockquoteControllerXstate(host, {machine: requiredInputMachine});
    // @ts-expect-error `options` without `input`
    new BlockquoteControllerXstate(host, {machine: requiredInputMachine, options: {}});
    new BlockquoteControllerXstate(host, {
      machine: requiredInputMachine,
      // @ts-expect-error `undefined` is not the input (xstate@6.0.0-beta.8)
      options: {input: undefined},
    });

    const controller = new BlockquoteControllerXstate(host, {
      machine: requiredInputMachine,
      options: {input: {userId: '123'}},
    });
    expectTypeOf(controller.snapshot.context.userId).toEqualTypeOf<string>();

    // The actor is created again on reconnect, so `input` stays required
    controller.options = {input: {userId: '456'}};
    // @ts-expect-error `input` is required
    controller.options = undefined;
    // @ts-expect-error `input` is required
    controller.options = {};
    // @ts-expect-error `undefined` is not the input (xstate@6.0.0-beta.8)
    controller.options = {input: undefined};
  });

  it('allows omitting options when the machine input is optional', () => {
    new BlockquoteControllerXstate(host, {machine: optionalInputMachine});
    new BlockquoteControllerXstate(host, {
      machine: optionalInputMachine,
      options: {input: {userId: '123'}},
    });
    new BlockquoteControllerXstate(host, {
      machine: optionalInputMachine,
      options: {input: undefined},
    });

    const controller = new BlockquoteControllerXstate(host, {machine: optionalInputMachine});
    controller.options = undefined;
    controller.options = {input: undefined};
  });

  it('names the snapshot listener onSnapshot (formerly callback)', () => {
    new BlockquoteControllerXstate(host, {machine: noInputMachine, onSnapshot: () => undefined});
    // @ts-expect-error renamed to `onSnapshot`
    new BlockquoteControllerXstate(host, {machine: noInputMachine, callback: () => undefined});
  });

  it('allows omitting options when the machine declares no input', () => {
    const controller = new BlockquoteControllerXstate(host, {machine: noInputMachine});
    expectTypeOf(controller.snapshot.context.count).toEqualTypeOf<number>();
    controller.options = undefined;
  });
});

const eventsMachine = setup({
  schemas: {
    events: {
      // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- XState's way to declare an event without payload
      INC: types<void>(),
      RENAME: types<{label: string}>(),
    },
  },
}).createMachine({});

describe('BlockquoteControllerXstate trigger and can types', () => {
  const {trigger, can} = new BlockquoteControllerXstate(host, {machine: eventsMachine});

  it('types trigger from schemas.events', () => {
    expectTypeOf(trigger.INC).toEqualTypeOf<() => void>();
    expectTypeOf(trigger.RENAME).parameter(0).toEqualTypeOf<{label: string}>();
    // @ts-expect-error `RENAME` requires a payload
    trigger.RENAME();
    // @ts-expect-error `label` must be a string
    trigger.RENAME({label: 1});
    // @ts-expect-error unknown event
    trigger.NOPE();
  });

  it('types can like trigger, returning boolean', () => {
    expectTypeOf(can.INC).toEqualTypeOf<() => boolean>();
    expectTypeOf(can.RENAME).returns.toEqualTypeOf<boolean>();
    // @ts-expect-error `RENAME` requires a payload
    can.RENAME();
    // @ts-expect-error `INC` has no payload
    can.INC({label: 'x'});
    // @ts-expect-error unknown event
    can.NOPE();
  });
});

const rejectingMachine = setup({
  schemas: {
    events: {
      // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- XState's way to declare an event without payload
      INC: types<void>(),
      RENAME: types<{label: string}>(),
    },
    rejections: {
      'count.max': types<{max: number}>(),
    },
  },
}).createMachine({});

describe('BlockquoteControllerXstate check types', () => {
  const {check} = new BlockquoteControllerXstate(host, {machine: rejectingMachine});

  it('exports the type of check', () => {
    expectTypeOf(check).toEqualTypeOf<ControllerCheck<typeof rejectingMachine>>();
  });

  it('types check like trigger, with the rejection reasons from schemas.rejections', () => {
    // @ts-expect-error `RENAME` requires a payload
    check.RENAME();
    // @ts-expect-error unknown event
    check.NOPE();
    const result = check.INC();
    if (result.status === 'rejected') {
      const [reason] = result.rejections[0].reasons;
      expectTypeOf(reason.max).toEqualTypeOf<number>();
      // @ts-expect-error unknown rejection type
      void (reason.type === 'nope');
    }
  });

  it('types on("xstate.rejection", ...) and options.onRejection from schemas.events and schemas.rejections', () => {
    const controller = new BlockquoteControllerXstate(host, {
      machine: rejectingMachine,
      options: {
        onRejection: (_event, rejections) => {
          expectTypeOf(rejections[0].reasons[0].max).toEqualTypeOf<number>();
        },
      },
    });
    controller.on('xstate.rejection', ({event, rejections}) => {
      expectTypeOf(rejections[0].reasons[0].max).toEqualTypeOf<number>();
      if (event.type === 'RENAME') {
        expectTypeOf(event.label).toEqualTypeOf<string>();
      }
    });
  });
});

const reservedMachine = setup({
  schemas: {
    events: {
      // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- XState's way to declare an event without payload
      toJSON: types<void>(),
      // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- XState's way to declare an event without payload
      then: types<void>(),
      // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- XState's way to declare an event without payload
      GO: types<void>(),
      hasOwnProperty: types<{key: string}>(),
    },
  },
}).createMachine({});

describe('BlockquoteControllerXstate reserved event names', () => {
  const controller = new BlockquoteControllerXstate(host, {machine: reservedMachine});

  it('leaves the keys JavaScript reads on its own out of the proxies', () => {
    controller.trigger.GO();
    // @ts-expect-error not an event on the proxy: send it with `send`
    controller.trigger.toJSON();
    // @ts-expect-error not an event on the proxy: send it with `send`
    controller.can.then();
    // An `Object.prototype` method is not an event either: at runtime it is the plain method
    // @ts-expect-error not an event on the proxy: send it with `send`
    controller.trigger.hasOwnProperty({key: 'x'}); // eslint-disable-line no-prototype-builtins -- the key under test
    controller.send({type: 'toJSON'});
  });
});

const emittingMachine = setup({
  schemas: {
    emitted: {
      renamed: types<{label: string}>(),
    },
    rejections: {
      'count.max': types<{max: number}>(),
    },
  },
}).createMachine({});

describe('BlockquoteControllerXstate emitted events types', () => {
  const controller = new BlockquoteControllerXstate(host, {machine: emittingMachine});

  it('types on from schemas.emitted', () => {
    controller.on('renamed', (event) => {
      expectTypeOf(event.label).toEqualTypeOf<string>();
    });
    // @ts-expect-error unknown emitted event
    controller.on('nope', () => undefined);
  });

  it('maps emitted events to CustomEvent with the rest as detail, excluding xstate.rejection', () => {
    expectTypeOf<keyof EmittedEventMap<typeof emittingMachine>>().toEqualTypeOf<'renamed'>();
    expectTypeOf<EmittedEventMap<typeof emittingMachine>['renamed']>().toEqualTypeOf<
      CustomEvent<{label: string}>
    >();
  });
});
