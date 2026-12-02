// Ember Circuit — keyboard, mouse and touch input. The game reads one
// object per frame: throttle/brake/steer/handbrake plus edge-triggered
// actions (confirm, pause, restart, mute, back). Menus use the same object:
// the renderer's buttons report clicks through `consumeClick()`.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set(); // edge-triggered, cleared each frame
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseDown = false;
    this.clicked = null; // {x, y} in canvas CSS pixels, consumed by the UI
    this.touchSteer = 0; // -1..1 while a touch drag steers
    this.touchThrottle = false;
    this.touchBrake = false;
    this.canvas = canvas;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault();
      }
      if (!e.repeat) this.pressed.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
      this.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchSteer = 0;
      this.touchThrottle = false;
      this.touchBrake = false;
    });

    canvas.addEventListener('pointerdown', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouseX = e.clientX - r.left;
      this.mouseY = e.clientY - r.top;
      this.mouseDown = true;
      this.clicked = { x: this.mouseX, y: this.mouseY };
      // Touch steering: drag left/right of centre steers, upper half throttles.
      if (e.pointerType === 'touch') {
        this.touchSteer = (this.mouseX / r.width) * 2 - 1;
        this.touchThrottle = this.mouseY < r.height * 0.55;
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouseX = e.clientX - r.left;
      this.mouseY = e.clientY - r.top;
      if (this.mouseDown && e.pointerType === 'touch') {
        this.touchSteer = (this.mouseX / r.width) * 2 - 1;
        this.touchThrottle = this.mouseY < r.height * 0.55;
      }
    });
    const release = () => {
      this.mouseDown = false;
      this.touchSteer = 0;
      this.touchThrottle = false;
      this.touchBrake = false;
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  down(key) {
    return this.keys.has(key);
  }

  /** True once for the frame the key went down. */
  hit(key) {
    return this.pressed.has(key);
  }

  /** True if any of the keys went down this frame. */
  anyHit(keys) {
    return keys.some((k) => this.pressed.has(k));
  }

  /** Driving input for this frame: keyboard first, touch fallback. */
  drive() {
    let steer = 0;
    if (this.down('ArrowLeft') || this.down('a')) steer -= 1;
    if (this.down('ArrowRight') || this.down('d')) steer += 1;
    if (steer === 0 && this.touchSteer !== 0) steer = Math.max(-1, Math.min(1, this.touchSteer * 1.6));
    const throttle = this.down('ArrowUp') || this.down('w') || this.touchThrottle ? 1 : 0;
    const brake = this.down('ArrowDown') || this.down('s') || this.touchBrake ? 1 : 0;
    return {
      throttle,
      brake,
      steer,
      handbrake: this.down(' ') || this.down('Shift'),
    };
  }

  /** A click in canvas CSS pixels, or null; each click is delivered once. */
  consumeClick() {
    const c = this.clicked;
    this.clicked = null;
    return c;
  }

  /** End of frame: forget edge-triggered presses. */
  endFrame() {
    this.pressed.clear();
  }
}
