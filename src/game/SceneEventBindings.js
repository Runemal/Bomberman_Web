/** Keeps user-land Scene event subscriptions idempotent across restarts. */
export default class SceneEventBindings {
  constructor(emitter, context) {
    this.emitter = emitter;
    this.context = context;
    this.bindings = [];
    this.shutdownEvent = null;
    this._onShutdown = () => this.unbind();
  }

  bind(bindings, shutdownEvent) {
    this.unbind();
    this.bindings = [...bindings];
    this.shutdownEvent = shutdownEvent;

    for (const { event, handler } of this.bindings) {
      this.emitter.on(event, handler, this.context);
    }
    this.emitter.once(shutdownEvent, this._onShutdown);
  }

  unbind() {
    for (const { event, handler } of this.bindings) {
      this.emitter.off(event, handler, this.context);
    }
    if (this.shutdownEvent) {
      this.emitter.off(this.shutdownEvent, this._onShutdown);
    }
    this.bindings = [];
    this.shutdownEvent = null;
  }
}
