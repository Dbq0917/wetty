import { MAX_FLOW_CONTROL_COMMIT } from '../../protocol/socket-events.js';

/**
 * Flow control client side.
 *
 * Every received character is counted as actually consumed. Once the
 * accumulated consumption reaches `ackBytes` (default 2^18) the full
 * outstanding amount is acknowledged, so a block far larger than `ackBytes`
 * cannot leave an ever-growing unacknowledged backlog.
 *
 * Acknowledgements are split into messages of at most
 * MAX_FLOW_CONTROL_COMMIT, which is the ceiling the server accepts in a single
 * event. The returned values always sum to the bytes settled in this round:
 * the client never over-commits and never leaves consumption unacknowledged.
 */
export class FlowControlClient {
  public counter = 0;
  public ackBytes = 262144;

  constructor(ackBytes?: number) {
    if (ackBytes) {
      this.ackBytes = ackBytes;
    }
  }

  /**
   * Record `length` bytes as actually consumed and return the acknowledgement
   * sizes that can be emitted now. Each returned value is at most
   * MAX_FLOW_CONTROL_COMMIT and their sum never exceeds the consumed total;
   * any sub-`ackBytes` remainder stays buffered until more data arrives.
   */
  public consume(length: number): number[] {
    this.counter += length;
    if (this.counter < this.ackBytes) {
      return [];
    }
    const commits: number[] = [];
    let remaining = this.counter;
    while (remaining >= MAX_FLOW_CONTROL_COMMIT) {
      commits.push(MAX_FLOW_CONTROL_COMMIT);
      remaining -= MAX_FLOW_CONTROL_COMMIT;
    }
    if (remaining > 0) {
      commits.push(remaining);
    }
    this.counter = 0;
    return commits;
  }
}
