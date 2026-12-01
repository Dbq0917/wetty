import type { TerminalDimensions } from '../../protocol/socket-events.js';

/**
 * Upper bound on the terminal size a client may request. Well above any real
 * display, but low enough that a hostile value cannot be used to make node-pty
 * allocate an absurd buffer.
 */
const maxDimension = 9999;

export type Dimensions = TerminalDimensions;

const isPositiveDimension = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= maxDimension;

/**
 * Validate a client supplied terminal size.
 *
 * The payload arrives straight off the socket, so it may be missing, of the
 * wrong type, or hold values node-pty rejects. Returns undefined for anything
 * unusable so the caller can drop the event instead of throwing.
 */
export function parseDimensions(payload: unknown): Dimensions | undefined {
  if (typeof payload !== 'object' || payload === null) return undefined;
  const { cols, rows } = payload as Partial<Dimensions>;
  if (!isPositiveDimension(cols) || !isPositiveDimension(rows)) {
    return undefined;
  }
  return { cols, rows };
}

/** Minimal socket surface the pending resize tracker relies on. */
interface ResizeEventSocket {
  on(event: 'resize', listener: (payload: unknown) => void): unknown;
  off(event: 'resize', listener: (payload: unknown) => void): unknown;
}

/**
 * Keeps the most recent client size for a PTY that does not exist yet.
 *
 * The browser measures its terminal as soon as it mounts, which can be before
 * the login command finishes and the PTY is spawned. The listener is attached
 * when the socket session starts, so that first measurement is remembered
 * instead of being dropped. Socket.IO delivers events on one connection in
 * order, so keeping the latest valid payload means a late event never
 * overwrites a newer one.
 */
export interface PendingResize {
  /** Handle one raw socket resize event, ignoring unusable payloads. */
  record(payload: unknown): Dimensions | undefined;
  /** Most recent validated size, or undefined when nothing arrived yet. */
  peek(): Dimensions | undefined;
  /** Return and clear the remembered size so the PTY can start with it. */
  consume(): Dimensions | undefined;
  /** Stop listening to the socket for further resize events. */
  dispose(): void;
}

/**
 * Start remembering resize events before the PTY exists.
 *
 * @param socket - socket carrying the client resize events
 * @param onInvalid - called with payloads that fail validation, for logging
 */
export function createPendingResize(
  socket: ResizeEventSocket,
  onInvalid: (payload: unknown) => void = () => undefined,
): PendingResize {
  let latest: Dimensions | undefined;
  let attached = true;

  function onResize(payload: unknown): Dimensions | undefined {
    if (!attached) return undefined;
    const dimensions = parseDimensions(payload);
    if (dimensions === undefined) {
      onInvalid(payload);
      return undefined;
    }
    latest = dimensions;
    return dimensions;
  }

  socket.on('resize', onResize);

  return {
    record: onResize,
    peek() {
      return latest;
    },
    consume() {
      const current = latest;
      latest = undefined;
      return current;
    },
    dispose(): void {
      if (!attached) return;
      attached = false;
      socket.off('resize', onResize);
    },
  };
}
