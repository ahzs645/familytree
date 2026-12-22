/** Mouse wheel and trackpad over a view. Touch screens have neither; pinch and drag do the work. */
import type { RefObject } from 'react';

export interface WheelMove {
  /** Scrolling, in points. */
  dx: number;
  dy: number;
  /** Factor to zoom by, 1 when only scrolling. */
  zoom: number;
  /** Pointer position inside the view. */
  x: number;
  y: number;
}

export function useWheel(_view: RefObject<unknown>, _onMove: (move: WheelMove) => void) {}
