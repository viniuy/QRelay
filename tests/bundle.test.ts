import { describe, expect, it } from 'vitest';

import { BUNDLE_MIME, bundleNames, bundleTitle, decodeBundle, encodeBundle } from '../src/core/codec/bundle';
import { presetById } from '../src/core/transfer/presets';
import { ReceiverSession } from '../src/core/transfer/receiverSession';
import { SenderSession } from '../src/core/transfer/senderSession';

const utf8 = new TextEncoder();

describe('bundle', () => {
  const entries = [
    { name: 'Billing statement.pdf', mime: 'application/pdf', bytes: utf8.encode('%PDF-1.7 one') },
    { name: 'Resibo ₱.jpg', mime: 'image/jpeg', bytes: new Uint8Array([0xff, 0xd8, 1, 2, 3]) },
    { name: 'empty-ish.txt', mime: 'text/plain', bytes: new Uint8Array([7]) },
  ];

  it('round-trips names, types and bytes in order', () => {
    expect(decodeBundle(encodeBundle(entries))).toEqual(entries);
  });

  it('rejects truncated or padded input', () => {
    const b = encodeBundle(entries);
    expect(() => decodeBundle(b.subarray(0, b.length - 1))).toThrow();
    const padded = new Uint8Array(b.length + 1);
    padded.set(b);
    expect(() => decodeBundle(padded)).toThrow();
    expect(() => decodeBundle(utf8.encode('%PDF'))).toThrow();
  });

  it('title fits the key frame and keeps extensions', () => {
    const long = 'x'.repeat(300) + '.pdf';
    const title = bundleTitle([long, 'b.docx', 'c.png']);
    expect(utf8.encode(title).length).toBeLessThanOrEqual(255);
    const names = bundleNames(title);
    expect(names).toHaveLength(3);
    expect(names[0].endsWith('….pdf')).toBe(true);
    expect(names[1]).toBe('b.docx');
  });

  it('travels through a full sender → receiver session', async () => {
    const bundle = encodeBundle(entries);
    const sender = SenderSession.createSync({ bytes: bundle, mime: BUNDLE_MIME, name: bundleTitle(entries.map((e) => e.name)) }, presetById('balanced'));
    const receiver = new ReceiverSession();
    expect(receiver.feed(sender.keyText)).toBe('keyLocked');
    expect(receiver.key?.mime).toBe(BUNDLE_MIME);
    let seed = 0;
    while (!receiver.isComplete && seed < 500) receiver.feed(sender.frameText(seed++));
    expect(decodeBundle(receiver.finishSync())).toEqual(entries);
  });
});
