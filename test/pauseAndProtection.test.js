import test from 'node:test';
import assert from 'node:assert/strict';

import InvincibilityState from '../src/game/InvincibilityState.js';
import PauseController from '../src/game/PauseController.js';

test('pause menu freezes both physics and bomb timers, then restores them', () => {
  const calls = [];
  const scene = {
    isPaused: false,
    time: { paused: false },
    physics: {
      pause() { calls.push('pause'); },
      resume() { calls.push('resume'); },
    },
  };
  const controller = new PauseController(scene);

  assert.equal(controller.openMenu(), true);
  assert.equal(scene.isPaused, true);
  assert.equal(scene.time.paused, true);
  assert.deepEqual(calls, ['pause']);
  assert.equal(controller.openMenu(), false);

  assert.equal(controller.closeMenu(), true);
  assert.equal(scene.isPaused, false);
  assert.equal(scene.time.paused, false);
  assert.deepEqual(calls, ['pause', 'resume']);
});

test('shield expiration cannot cancel active respawn protection', () => {
  const protection = new InvincibilityState();

  protection.set('shield', true);
  protection.set('respawn', true);
  assert.equal(protection.active, true);

  protection.set('shield', false);
  assert.equal(protection.active, true);

  protection.set('respawn', false);
  assert.equal(protection.active, false);
});
