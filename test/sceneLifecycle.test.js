import test from 'node:test';
import assert from 'node:assert/strict';

import SceneEventBindings from '../src/game/SceneEventBindings.js';

class FakeEmitter {
  constructor() {
    this.listeners = new Map();
  }

  on(event, handler, context = null) {
    const listeners = this.listeners.get(event) || [];
    listeners.push({ handler, context, once: false });
    this.listeners.set(event, listeners);
  }

  once(event, handler, context = null) {
    const listeners = this.listeners.get(event) || [];
    listeners.push({ handler, context, once: true });
    this.listeners.set(event, listeners);
  }

  off(event, handler, context = null) {
    const listeners = this.listeners.get(event) || [];
    this.listeners.set(event, listeners.filter(listener =>
      listener.handler !== handler || listener.context !== context
    ));
  }

  emit(event, ...args) {
    const listeners = [...(this.listeners.get(event) || [])];
    for (const listener of listeners) {
      listener.handler.apply(listener.context, args);
      if (listener.once) this.off(event, listener.handler, listener.context);
    }
  }

  count(event) {
    return (this.listeners.get(event) || []).length;
  }
}

test('twenty scene restarts leave exactly one listener per gameplay event', () => {
  const emitter = new FakeEmitter();
  const calls = { bomb: 0, death: 0, score: 0 };
  const context = {
    onBomb() { calls.bomb++; },
    onDeath() { calls.death++; },
    onScore() { calls.score++; },
  };

  for (let restart = 0; restart < 20; restart++) {
    const bindings = new SceneEventBindings(emitter, context);
    bindings.bind([
      { event: 'place-bomb', handler: context.onBomb },
      { event: 'player-died', handler: context.onDeath },
      { event: 'enemy-killed', handler: context.onScore },
    ], 'shutdown');

    assert.equal(emitter.count('place-bomb'), 1);
    assert.equal(emitter.count('player-died'), 1);
    assert.equal(emitter.count('enemy-killed'), 1);
    emitter.emit('shutdown');
  }

  const activeBindings = new SceneEventBindings(emitter, context);
  activeBindings.bind([
    { event: 'place-bomb', handler: context.onBomb },
    { event: 'player-died', handler: context.onDeath },
    { event: 'enemy-killed', handler: context.onScore },
  ], 'shutdown');

  emitter.emit('place-bomb');
  emitter.emit('player-died');
  emitter.emit('enemy-killed');
  assert.deepEqual(calls, { bomb: 1, death: 1, score: 1 });
});
