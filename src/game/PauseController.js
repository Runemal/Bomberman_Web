export default class PauseController {
  constructor(scene) {
    this.scene = scene;
    this.menuOpen = false;
  }

  reset() {
    this.menuOpen = false;
    this.scene.isPaused = false;
    this.scene.time.paused = false;
  }

  openMenu() {
    if (this.menuOpen) return false;
    this.menuOpen = true;
    this.scene.isPaused = true;
    this.scene.time.paused = true;
    this.scene.physics.pause();
    return true;
  }

  closeMenu() {
    if (!this.menuOpen) return false;
    this.menuOpen = false;
    this.scene.isPaused = false;
    this.scene.time.paused = false;
    this.scene.physics.resume();
    return true;
  }

  beginTransition() {
    this.menuOpen = false;
    this.scene.isPaused = true;
    this.scene.physics.pause();
  }

  prepareSceneExit() {
    this.menuOpen = false;
    this.scene.time.paused = false;
  }
}
