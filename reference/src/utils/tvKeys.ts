export type RemoteDirection = "UP" | "DOWN" | "LEFT" | "RIGHT";

export interface KeyLike {
  key?: string;
  keyCode?: number;
  which?: number;
}

export const DIRECTION_GLYPHS: Record<string, string> = {
  UP: "▲",
  DOWN: "▼",
  LEFT: "◄",
  RIGHT: "►",
};

export function getDirectionGlyph(direction: string): string {
  return DIRECTION_GLYPHS[direction.toUpperCase()] || direction;
}

const UP = new Set<string | number>(["ArrowUp", "Up", 38, 19]);
const DOWN = new Set<string | number>(["ArrowDown", "Down", 40, 20]);
const LEFT = new Set<string | number>(["ArrowLeft", "Left", 37, 21]);
const RIGHT = new Set<string | number>(["ArrowRight", "Right", 39, 22]);
const ENTER = new Set<string | number>(["Enter", 13]);
const BACK = new Set<string | number>(["Escape", "Back", "GoBack", 27, 4]);
const SPACE = new Set<string | number>([" ", "Space", "Spacebar", 32]);

const matches = (set: Set<string | number>, e: KeyLike) =>
  (e.key !== undefined && set.has(e.key)) ||
  (e.keyCode !== undefined && set.has(e.keyCode)) ||
  (e.which !== undefined && set.has(e.which));

export const isEnterKey = (e: KeyLike): boolean => matches(ENTER, e);
export const isBackKey = (e: KeyLike): boolean => matches(BACK, e);
export const isArrowUp = (e: KeyLike): boolean => matches(UP, e);
export const isArrowDown = (e: KeyLike): boolean => matches(DOWN, e);
export const isArrowLeft = (e: KeyLike): boolean => matches(LEFT, e);
export const isArrowRight = (e: KeyLike): boolean => matches(RIGHT, e);
export const isSpaceKey = (e: KeyLike): boolean => matches(SPACE, e);

export const getDirectionKey = (e: KeyLike): RemoteDirection | null => {
  if (isArrowUp(e)) return "UP";
  if (isArrowDown(e)) return "DOWN";
  if (isArrowLeft(e)) return "LEFT";
  if (isArrowRight(e)) return "RIGHT";
  return null;
};

export const isDpadKey = (e: KeyLike): boolean => getDirectionKey(e) !== null;
export const isNavKey = (e: KeyLike): boolean => isDpadKey(e) || isEnterKey(e) || isSpaceKey(e);
