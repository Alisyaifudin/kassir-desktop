export type FocusRect = { x: number; y: number; width: number; height: number };

export type SankeyFocus = {
  x: number;
  y: number;
  rect: FocusRect;
  label: string;
  amount: number;
  color: string;
};
