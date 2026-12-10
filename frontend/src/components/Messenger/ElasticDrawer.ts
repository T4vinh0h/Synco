/**
 * ElasticDrawer - Desktop-adapted drawer with elastic animation
 * Converted from vanilla JS to TypeScript
 */

import type {
  DrawerOptions,
  DrawerParts,
  Pose,
  Shape,
  Motion,
  DragState,
} from './Messenger.types';

export class ElasticDrawer extends EventTarget {
  static defaults: Readonly<DrawerOptions> = Object.freeze({
    width: 390,
    height: 716,
    closedX: 25,
    openX: 365,
    switchDistance: 90,
    flingVelocity: 500,
    tapSlop: 5,
    stepRate: 120,
    angleK: 1.2,
    arcScale: 358 / 300,
    autoPull: { distance: 150, steps: 10 },
    release: { speed: 12, snapSpeed: 7 },
    wiggle: { max: 26, step: 6, decay: 1 },
    closedWiggleLimit: 15,
    nudge: { amplitude: 28, frequency: 1.6, decay: 0.35, duration: 1 },
    edgeMargin: 24,
    minCurveRatio: 0.5,
    revealStart: 20,
    revealDistance: 90,
  });

  #options: DrawerOptions;
  #root: HTMLElement;
  #path: SVGPathElement;
  #content: HTMLElement;
  #handle: HTMLElement;
  #covered: HTMLElement | undefined;
  #isOpen = false;
  #pose: Pose;
  #motion: Motion | null = null;
  #prevShape!: Shape;
  #currShape!: Shape;
  #anchorY: number;
  #frame = 0;
  #lastTime = 0;
  #accumulator = 0;
  #drag: DragState | null = null;
  #reducedMotion: MediaQueryList;

  constructor({
    root,
    path,
    content,
    handle,
    covered,
    ...options
  }: DrawerParts & Partial<DrawerOptions>) {
    super();
    this.#options = { ...ElasticDrawer.defaults, ...options };
    this.#root = root;
    this.#path = path;
    this.#content = content;
    this.#handle = handle;
    this.#covered = covered;

    this.#pose = {
      x: this.#options.closedX as number,
      curve: 0,
      angle: 1,
    };
    this.#anchorY = (this.#options.height as number) / 2;
    this.#reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    handle.addEventListener('pointerdown', (event) => this.#onPointerDown(event));
    this.#syncState();
    this.#drawPose();
  }

  get isOpen(): boolean {
    return this.#isOpen;
  }

  open(options?: { fromClientY?: number }): void {
    if (!this.#isOpen) this.#toggleTo(true, options);
  }

  close(options?: { fromClientY?: number }): void {
    if (this.#isOpen) this.#toggleTo(false, options);
  }

  toggle(options?: { fromClientY?: number }): void {
    this.#toggleTo(!this.#isOpen, options);
  }

  nudge(): void {
    if (this.#drag || this.#motion || this.#reducedMotion.matches) return;
    const { height, nudge, stepRate } = this.#options;
    this.#anchorY = (height as number) / 2;
    this.#motion = {
      type: 'nudge',
      step: 0,
      steps: Math.round((nudge?.duration as number) * (stepRate as number)),
      outward: this.#isOpen ? 0 : 1,
    };
    this.#run();
  }

  #toggleTo(open: boolean, { fromClientY }: { fromClientY?: number } = {}): void {
    if (this.#drag || this.#isTravelling() || open === this.#isOpen) return;
    const { closedX, openX, autoPull, angleK } = this.#options;
    if (fromClientY !== undefined) this.#anchorY = this.#toLocalY(fromClientY);

    this.#setOpen(open);
    this.#pose = {
      x: open ? (closedX as number) : (openX as number),
      curve: 0,
      angle: open ? 1 : 0,
    };
    this.#motion = {
      type: 'pull',
      step: 0,
      steps: autoPull?.steps,
      target: (autoPull?.distance as number) / (angleK as number),
      fromOpen: !open,
    };
    this.#run();
  }

  #setOpen(open: boolean): void {
    if (open === this.#isOpen) return;
    this.#isOpen = open;
    this.#syncState();
    this.dispatchEvent(new Event(open ? 'open' : 'close'));
  }

  #syncState(): void {
    const { openX, closedX, width } = this.#options;
    this.#content.inert = !this.#isOpen;
    if (this.#covered) this.#covered.inert = this.#isOpen;
    this.#root.classList.toggle('is-drawer-open', this.#isOpen);
    Object.assign(this.#handle.style, {
      left: `${this.#isOpen ? openX : 0}px`,
      width: `${this.#isOpen ? (width as number) - (openX as number) : closedX}px`,
    });
  }

  #setMoving(moving: boolean): void {
    this.#root.classList.toggle('is-drawer-moving', moving);
  }

  #toLocalY(clientY: number): number {
    const rect = this.#root.getBoundingClientRect();
    const { height, edgeMargin } = this.#options;
    const y =
      (clientY - rect.top) * ((height as number) / (rect.height || (height as number)));
    return Math.min(
      Math.max(y, edgeMargin as number),
      (height as number) - (edgeMargin as number)
    );
  }

  #shapeOf(pose: Pose): Shape {
    const { arcScale, closedX, closedWiggleLimit } = this.#options;
    let bulge =
      Math.abs(pose.curve) * (arcScale as number) * (pose.angle ? 1 : -1);
    const isSettling =
      this.#motion?.type === 'wiggle' || this.#motion?.type === 'nudge';
    if (isSettling && pose.x === closedX) {
      bulge = Math.min(bulge, closedWiggleLimit as number);
    }
    return { x: pose.x, bulge };
  }

  #pathFor(x: number, bulge: number): string {
    const { height, minCurveRatio } = this.#options;
    const K = 0.5523;
    const span = Math.min(
      Math.abs(bulge) * (minCurveRatio as number),
      (height as number) / 2
    );
    const peakY = Math.min(
      Math.max(this.#anchorY, span),
      (height as number) - span
    );
    const peakX = x + bulge;
    const cornerX = x + bulge * K;
    const n = (value: number) => Math.round(value * 100) / 100;

    return `M-2 -2H${n(x)}V0` +
      `C${n(cornerX)} 0 ${n(peakX)} ${n(peakY * (1 - K))} ${n(peakX)} ${n(peakY)}` +
      `C${n(peakX)} ${n(peakY + ((height as number) - peakY) * K)} ${n(cornerX)} ${height} ${n(x)} ${height}` +
      `V${(height as number) + 2}H-2Z`;
  }

  #draw(x: number, bulge: number): void {
    const { closedX, revealStart, revealDistance } = this.#options;
    const d = this.#pathFor(x, bulge);
    this.#path.setAttribute('d', d);
    this.#content.style.clipPath = `path('${d}')`;
    const reach = Math.max(x, x + bulge);
    const reveal = Math.min(
      Math.max((reach - (closedX as number) - (revealStart as number)) / (revealDistance as number), 0),
      1
    ).toFixed(3);
    this.#content.style.opacity = reveal;
    this.#path.ownerSVGElement?.style.setProperty('--reveal', reveal);
  }

  #drawPose(): void {
    this.#currShape = this.#prevShape = this.#shapeOf(this.#pose);
    this.#draw(this.#currShape.x, this.#currShape.bulge);
  }

  #isTravelling(): boolean {
    return (
      this.#motion !== null &&
      this.#motion.type !== 'wiggle' &&
      this.#motion.type !== 'nudge'
    );
  }

  #beginSlide({ fromOpen, partial }: { fromOpen: boolean; partial: boolean }): void {
    const { release } = this.#options;
    this.#motion = partial
      ? {
          type: 'slide',
          fromOpen,
          partial,
          speed: release?.speed,
          sign: fromOpen ? -1 : 1,
          angle: fromOpen ? 0 : 1,
        }
      : {
          type: 'slide',
          fromOpen,
          partial,
          speed: release?.snapSpeed,
          sign: fromOpen ? 1 : -1,
          angle: fromOpen ? 0 : 1,
        };
  }

  #beginWiggle(x: number): void {
    const { openX, wiggle } = this.#options;
    this.#motion = {
      type: 'wiggle',
      x,
      angle: x === openX ? 1 : 0,
      position: 0,
      direction: 1,
      max: wiggle?.max,
      stepSize: wiggle?.step,
      decay: wiggle?.decay,
      reachedMax: false,
      reachedZero: false,
    };
  }

  #step(): void {
    const m = this.#motion;
    if (!m) return;

    const { closedX, openX } = this.#options;
    const TWO_PI = Math.PI * 2;

    if (m.type === 'nudge') {
      const { amplitude, frequency, decay } = this.#options.nudge || {};
      m.step = (m.step || 0) + 1;
      const t = (m.step || 0) / (this.#options.stepRate as number);
      const value =
        (amplitude as number) *
        Math.sin(TWO_PI * (frequency as number) * t) *
        Math.exp(-t / (decay as number));
      const x = this.#isOpen ? (openX as number) : (closedX as number);
      if ((m.step || 0) >= (m.steps || 0)) {
        this.#pose = { x, curve: 0, angle: m.outward as number };
        this.#motion = null;
        return;
      }
      this.#pose = {
        x,
        curve: Math.abs(value),
        angle: value >= 0 ? (m.outward as number) : 1 - (m.outward as number),
      };
      return;
    }

    if (m.type === 'pull') {
      m.step = (m.step || 0) + 1;
      const t = (m.step || 0) / (m.steps || 1);
      this.#pose = {
        ...this.#pose,
        curve: (m.target as number) * (1 - Math.pow(1 - t, 3)),
      };
      if ((m.step || 0) >= (m.steps || 0)) {
        this.#beginSlide({ fromOpen: m.fromOpen as boolean, partial: true });
      }
      return;
    }

    if (m.type === 'slide') {
      const x = Math.min(
        Math.max(
          this.#pose.x + (m.speed as number) * (m.sign as number),
          closedX as number
        ),
        openX as number
      );
      const curve = Math.max(this.#pose.curve - (m.speed as number), 0);
      this.#pose = { x, curve, angle: m.angle as number };
      const isMoving =
        (m.partial && !m.fromOpen && (x < (openX as number) || curve > 0)) ||
        (m.partial && m.fromOpen && x > (closedX as number)) ||
        (!m.partial && curve > 0);
      if (!isMoving) {
        this.#beginWiggle(x >= (openX as number) ? (openX as number) : (closedX as number));
      }
      return;
    }

    if (m.type === 'wiggle') {
      m.position = (m.position || 0) + (m.stepSize as number) * (m.direction as number);
      if ((m.position || 0) >= (m.max as number)) {
        m.direction = -1;
        m.reachedMax = true;
      }
      if ((m.position || 0) <= 0) {
        m.direction = 1;
        m.reachedZero = true;
      }
      if (m.reachedMax && m.reachedZero) {
        m.reachedMax = false;
        m.reachedZero = false;
        m.angle = m.angle ? 0 : 1;
        m.max = (m.max || 0) - (m.stepSize as number);
        m.stepSize = (m.stepSize || 0) - (m.decay as number);
        if ((m.max || 0) <= 0 || (m.stepSize || 0) <= 0) {
          this.#pose = { x: m.x as number, curve: 0, angle: m.angle as number };
          this.#motion = null;
          return;
        }
      }
      this.#pose = {
        x: m.x as number,
        curve: m.position || 0,
        angle: m.angle as number,
      };
    }
  }

  #run(): void {
    if (this.#reducedMotion.matches) {
      this.#jumpToRest();
      return;
    }
    if (this.#motion?.type !== 'nudge') this.#setMoving(true);
    this.#prevShape = this.#currShape = this.#shapeOf(this.#pose);
    this.#accumulator = 0;
    this.#lastTime = performance.now();
    cancelAnimationFrame(this.#frame);
    this.#frame = requestAnimationFrame(this.#tick);
  }

  #tick = (now: number): void => {
    const stepMs = 1000 / (this.#options.stepRate as number);
    this.#accumulator += Math.min(now - this.#lastTime, 250);
    this.#lastTime = now;

    while (this.#motion && this.#accumulator >= stepMs) {
      this.#prevShape = this.#currShape;
      this.#step();
      this.#currShape = this.#shapeOf(this.#pose);
      this.#accumulator -= stepMs;
    }

    if (!this.#motion) {
      this.#finish();
      return;
    }

    const t = this.#accumulator / stepMs;
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    this.#draw(
      lerp(this.#prevShape.x, this.#currShape.x, t),
      lerp(this.#prevShape.bulge, this.#currShape.bulge, t)
    );
    this.#frame = requestAnimationFrame(this.#tick);
  };

  #stop(): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    this.#motion = null;
  }

  #finish(): void {
    this.#frame = 0;
    const { openX, closedX } = this.#options;
    this.#pose = {
      x: this.#isOpen ? (openX as number) : (closedX as number),
      curve: 0,
      angle: 1,
    };
    this.#drawPose();
    this.#setMoving(false);
    this.dispatchEvent(new Event('settle'));
  }

  #jumpToRest(): void {
    this.#stop();
    this.#finish();
  }

  #onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || this.#drag || this.#isTravelling()) return;
    event.preventDefault();
    this.#stop();
    this.#setMoving(true);

    const { openX, closedX } = this.#options;
    const fromOpen = this.#isOpen;
    this.#pose = {
      x: fromOpen ? (openX as number) : (closedX as number),
      curve: 0,
      angle: fromOpen ? 0 : 1,
    };
    this.#drag = {
      startX: event.clientX,
      startY: event.clientY,
      fromOpen,
      started: false,
      partial: false,
      samples: [{ x: event.clientX, t: event.timeStamp }],
    };

    const controller = new AbortController();
    const { signal } = controller;
    this.#handle.setPointerCapture(event.pointerId);
    this.#handle.addEventListener('pointermove', (e) => this.#onPointerMove(e), { signal });
    const finish = (e: Event) => {
      controller.abort();
      this.#onPointerUp(e as PointerEvent);
    };
    this.#handle.addEventListener('pointerup', finish, { signal });
    this.#handle.addEventListener('pointercancel', finish, { signal });
  }

  #onPointerMove(event: PointerEvent): void {
    const drag = this.#drag;
    if (!drag) return;

    const { tapSlop, openX, closedX, switchDistance, angleK } = this.#options;
    const dx = event.clientX - drag.startX;

    if (!drag.started) {
      if (Math.hypot(dx, event.clientY - drag.startY) < (tapSlop as number)) return;
      drag.started = true;
    }

    drag.samples.push({ x: event.clientX, t: event.timeStamp });
    if (drag.samples.length > 6) drag.samples.shift();

    const pull = Math.min(
      Math.max(dx * (drag.fromOpen ? -1 : 1), 0),
      (openX as number) - (closedX as number)
    );
    drag.partial = pull >= (switchDistance as number);
    this.#pose = {
      ...this.#pose,
      curve: Math.floor(pull / (angleK as number)),
    };
    this.#anchorY = this.#toLocalY(event.clientY);
    this.#drawPose();
  }

  #onPointerUp(event: PointerEvent): void {
    const drag = this.#drag;
    if (!drag) return;

    this.#drag = null;

    if (!drag.started) {
      if (event.type === 'pointerup') {
        this.#toggleTo(!this.#isOpen, { fromClientY: event.clientY });
      } else {
        this.#jumpToRest();
      }
      return;
    }

    const { flingVelocity } = this.#options;
    const towards =
      this.#velocity(drag.samples) * (drag.fromOpen ? -1 : 1);
    const partial =
      towards > (flingVelocity as number) ||
      (drag.partial && towards > -(flingVelocity as number));
    if (partial) this.#setOpen(!drag.fromOpen);
    this.#beginSlide({ fromOpen: drag.fromOpen, partial });
    this.#run();
  }

  #velocity(samples: Array<{ x: number; t: number }>): number {
    const first = samples[0];
    const last = samples[samples.length - 1];
    const dt = (last.t - first.t) / 1000;
    return dt > 0 ? (last.x - first.x) / dt : 0;
  }
}
