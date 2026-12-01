import 'mocha';
import { expect } from 'chai';
import { createPendingResize, parseDimensions } from './resize';

type ResizeListener = (payload: unknown) => void;

function createResizeSocketHarness() {
  const listeners = new Set<ResizeListener>();
  return {
    trigger(payload: unknown): void {
      for (const listener of [...listeners]) listener(payload);
    },
    listenerCount(): number {
      return listeners.size;
    },
    socket: {
      on(_event: 'resize', listener: ResizeListener) {
        listeners.add(listener);
        return this;
      },
      off(_event: 'resize', listener: ResizeListener) {
        listeners.delete(listener);
        return this;
      },
    },
  };
}

describe('Client supplied terminal dimensions should be validated before resizing the PTY', () => {
  it('should accept a well formed payload', () => {
    expect(parseDimensions({ cols: 80, rows: 30 })).to.deep.equal({
      cols: 80,
      rows: 30,
    });
  });

  it('should ignore extra properties', () => {
    expect(parseDimensions({ cols: 120, rows: 40, extra: 'ignored' })).to.deep.equal({ cols: 120, rows: 40 });
  });

  it('should reject payloads that are not objects', () => {
    expect(parseDimensions(undefined)).to.equal(undefined);
    expect(parseDimensions(null)).to.equal(undefined);
    expect(parseDimensions('80x30')).to.equal(undefined);
    expect(parseDimensions(42)).to.equal(undefined);
  });

  it('should reject missing dimensions', () => {
    expect(parseDimensions({})).to.equal(undefined);
    expect(parseDimensions({ cols: 80 })).to.equal(undefined);
    expect(parseDimensions({ rows: 30 })).to.equal(undefined);
  });

  it('should reject dimensions node-pty would refuse', () => {
    expect(parseDimensions({ cols: 0, rows: 30 })).to.equal(undefined);
    expect(parseDimensions({ cols: 80, rows: 0 })).to.equal(undefined);
    expect(parseDimensions({ cols: -1, rows: 30 })).to.equal(undefined);
    expect(parseDimensions({ cols: 80, rows: -1 })).to.equal(undefined);
  });

  it('should reject non integer and non finite dimensions', () => {
    expect(parseDimensions({ cols: Number.NaN, rows: 30 })).to.equal(undefined);
    expect(parseDimensions({ cols: 80, rows: Number.POSITIVE_INFINITY })).to.equal(undefined);
    expect(parseDimensions({ cols: 80.5, rows: 30 })).to.equal(undefined);
    expect(parseDimensions({ cols: '80', rows: '30' })).to.equal(undefined);
  });

  it('should reject dimensions above the allowed maximum', () => {
    expect(parseDimensions({ cols: 10000, rows: 30 })).to.equal(undefined);
    expect(parseDimensions({ cols: 80, rows: 10000 })).to.equal(undefined);
    expect(parseDimensions({ cols: 9999, rows: 9999 })).to.deep.equal({
      cols: 9999,
      rows: 9999,
    });
  });
});

describe('Pending resize dimensions arriving before the PTY is spawned', () => {
  it('remembers the first size sent before the PTY exists', () => {
    const harness = createResizeSocketHarness();
    const pending = createPendingResize(harness.socket);

    harness.trigger({ cols: 132, rows: 50 });

    expect(pending.peek()).to.deep.equal({ cols: 132, rows: 50 });
    expect(pending.consume()).to.deep.equal({ cols: 132, rows: 50 });
    expect(pending.peek()).to.equal(undefined);
    pending.dispose();
    expect(harness.listenerCount()).to.equal(0);
  });

  it('keeps only the last valid size while the PTY is still starting', () => {
    const harness = createResizeSocketHarness();
    const invalidPayloads: unknown[] = [];
    const pending = createPendingResize(harness.socket, (payload) => {
      invalidPayloads.push(payload);
    });

    harness.trigger({ cols: 80, rows: 24 });
    harness.trigger({ cols: 0, rows: 24 });
    harness.trigger('wide');
    harness.trigger({ cols: 160, rows: 48 });

    expect(pending.peek()).to.deep.equal({ cols: 160, rows: 48 });
    expect(invalidPayloads).to.deep.equal([{ cols: 0, rows: 24 }, 'wide']);
    pending.dispose();
  });

  it('ignores late events after disposal', () => {
    const harness = createResizeSocketHarness();
    const pending = createPendingResize(harness.socket);

    harness.trigger({ cols: 100, rows: 40 });
    pending.dispose();

    expect(pending.record({ cols: 120, rows: 44 })).to.equal(undefined);
    expect(pending.peek()).to.deep.equal({ cols: 100, rows: 40 });
    pending.dispose();
  });
});
