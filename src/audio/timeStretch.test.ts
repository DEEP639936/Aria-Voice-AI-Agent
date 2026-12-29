import assert from 'node:assert/strict';
import test from 'node:test';
import { clampSpeechSpeed, StreamingTimeStretcher } from './timeStretch';

function makeSine(sampleRate: number, freqHz: number, durationSec: number): Float32Array {
  const len = Math.round(sampleRate * durationSec);
  const data = new Float32Array(len);
  for (let i = 0; i < len; i += 1) {
    data[i] = 0.5 * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return data;
}

function estimateZeroCrossFreq(samples: Float32Array, sampleRate: number): number {
  // Measure interior region to avoid start/end fade edges.
  const start = Math.floor(samples.length * 0.15);
  const end = Math.floor(samples.length * 0.85);
  let crossings = 0;
  for (let i = start + 1; i < end; i += 1) {
    if (samples[i - 1] <= 0 && samples[i] > 0) crossings += 1;
  }
  const durationSec = (end - start) / sampleRate;
  return crossings / durationSec;
}

function runInChunks(stretcher: StreamingTimeStretcher, input: Float32Array): Float32Array {
  const parts: Float32Array[] = [];
  const chunkSize = 1200;
  for (let i = 0; i < input.length; i += chunkSize) {
    parts.push(stretcher.process(input.subarray(i, Math.min(input.length, i + chunkSize))));
  }
  parts.push(stretcher.flush());
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

test('StreamingTimeStretcher bypasses audio unchanged at 1.0x', () => {
  const stretcher = new StreamingTimeStretcher({ sampleRate: 24000 });
  stretcher.setRate(1.0);
  const input = makeSine(24000, 220, 0.2);
  const out = stretcher.process(input);
  assert.equal(out.length, input.length);
  assert.equal(out[42], input[42]);
});

test('1.3x speeds up duration while preserving pitch near 220 Hz', () => {
  const sr = 24000;
  const input = makeSine(sr, 220, 1.0);
  const stretcher = new StreamingTimeStretcher({ sampleRate: sr });
  stretcher.setRate(1.3);
  const output = runInChunks(stretcher, input);

  const ratio = output.length / input.length;
  assert.ok(ratio > 0.7 && ratio < 0.85, `Expected ~0.77 length ratio, got ${ratio}`);

  const freq = estimateZeroCrossFreq(output, sr);
  assert.ok(Math.abs(freq - 220) < 12, `Expected pitch ~220 Hz, got ${freq}`);
});

test('0.7x slows down duration while preserving pitch near 220 Hz', () => {
  const sr = 24000;
  const input = makeSine(sr, 220, 1.0);
  const stretcher = new StreamingTimeStretcher({ sampleRate: sr });
  stretcher.setRate(0.7);
  const output = runInChunks(stretcher, input);

  const ratio = output.length / input.length;
  assert.ok(ratio > 1.3 && ratio < 1.55, `Expected ~1.43 length ratio, got ${ratio}`);

  const freq = estimateZeroCrossFreq(output, sr);
  assert.ok(Math.abs(freq - 220) < 12, `Expected pitch ~220 Hz, got ${freq}`);
});

test('clampSpeechSpeed bounds speeds to 0.7x–1.3x', () => {
  assert.equal(clampSpeechSpeed(0.2), 0.7);
  assert.equal(clampSpeechSpeed(1.9), 1.3);
  assert.equal(clampSpeechSpeed(1.123), 1.12);
  assert.equal(clampSpeechSpeed(Number.NaN), 1.0);
});
