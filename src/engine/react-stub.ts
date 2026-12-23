// WinStride's engine.ts also exports React hooks for its own dashboard. This site has no React
// and never calls those hooks, so "react" resolves to this file instead (see vite.config.ts).
const absent = (): never => {
  throw new Error('React is not part of this site');
};

export const useState = <T>(_initial: T): [T, (value: T) => void] => absent();
export const useEffect = (_effect: () => void | (() => void), _deps?: unknown[]): void => absent();
export const useMemo = <T>(_make: () => T, _deps?: unknown[]): T => absent();
export const useCallback = <T>(callback: T, _deps?: unknown[]): T => absent();
export const useRef = <T>(_initial: T): { current: T } => absent();
