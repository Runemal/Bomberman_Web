export default class InvincibilityState {
  constructor() {
    this.sources = new Set();
  }

  set(source, active) {
    if (active) this.sources.add(source);
    else this.sources.delete(source);
    return this.active;
  }

  get active() {
    return this.sources.size > 0;
  }

  clear() {
    this.sources.clear();
  }
}
