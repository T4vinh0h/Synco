/**
 * Type definitions for the Messenger component
 */

export interface ChatMessage {
  id: number;
  author: string;
  text: string;
  at: Date;
  status?: 'sent' | 'delivered' | 'read';
}

export interface Chat {
  id: string;
  name: string;
  initials: string;
  color: string;
  online?: boolean;
  pinned?: boolean;
  group?: boolean;
  members?: string[];
  muted?: boolean;
  unread?: number;
  lastSeen?: string;
  messages: ChatMessage[];
  replies: Reply[];
  replyIndex: number;
}

export interface Reply {
  author: string;
  text: string;
}

// Types for mock data
export type MockMessage = [string, string, Date];
export type MockReply = [string, string] | string;

export interface MockChat {
  id: string;
  name: string;
  initials: string;
  color: string;
  online?: boolean;
  pinned?: boolean;
  group?: boolean;
  members?: string[];
  muted?: boolean;
  unread?: number;
  lastSeen?: string;
  messages: MockMessage[];
  replies: MockReply[];
}

export interface Call {
  chatId: string;
  direction: 'incoming' | 'outgoing' | 'missed';
  video: boolean;
  at: Date;
  minutes?: number;
}

export interface MessengerState {
  activeId: string;
  filter: 'all' | 'unread' | 'groups';
  query: string;
  tab: 'chats' | 'calls' | 'settings';
  missedCalls: number;
  settings: {
    receipts: boolean;
    previews: boolean;
    online: boolean;
  };
  wallpaper: 'default' | 'blue' | 'sage' | 'lavender' | 'sand';
  theme: 'light' | 'dark';
}

export interface DrawerOptions {
  width?: number;
  height?: number;
  closedX?: number;
  openX?: number;
  switchDistance?: number;
  flingVelocity?: number;
  tapSlop?: number;
  stepRate?: number;
  angleK?: number;
  arcScale?: number;
  autoPull?: { distance: number; steps: number };
  release?: { speed: number; snapSpeed: number };
  wiggle?: { max: number; step: number; decay: number };
  closedWiggleLimit?: number;
  nudge?: { amplitude: number; frequency: number; decay: number; duration: number };
  edgeMargin?: number;
  minCurveRatio?: number;
  revealStart?: number;
  revealDistance?: number;
}

export interface DrawerParts {
  root: HTMLElement;
  path: SVGPathElement;
  content: HTMLElement;
  handle: HTMLElement;
  covered?: HTMLElement;
}

export interface Pose {
  x: number;
  curve: number;
  angle: number;
}

export interface Shape {
  x: number;
  bulge: number;
}

export type MotionType = 'pull' | 'slide' | 'wiggle' | 'nudge';

export interface Motion {
  type: MotionType;
  step?: number;
  steps?: number;
  target?: number;
  fromOpen?: boolean;
  partial?: boolean;
  speed?: number;
  sign?: number;
  angle?: number;
  x?: number;
  position?: number;
  direction?: number;
  max?: number;
  stepSize?: number;
  decay?: number;
  reachedMax?: boolean;
  reachedZero?: boolean;
  outward?: number;
}

export interface DragState {
  startX: number;
  startY: number;
  fromOpen: boolean;
  started: boolean;
  partial: boolean;
  samples: Array<{ x: number; t: number }>;
}

export interface VelocitySample {
  x: number;
  t: number;
}
