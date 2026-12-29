import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyLatency,
  computeRms,
  downsampleTo16k,
  float32ToInt16Base64,
  formatLatency,
  formatTimestamp,
  int16Base64ToFloat32,
  NoiseGate,
} from './pcmCodec';

test('computeRms returns 0 for silence and accurate amplitude for steady signal', () => {
  assert.equal(computeRms(new Float32Array([0, 0, 0, 0])), 0);
  const rms = computeRms(new Float32Array([0.5, -0.5, 0.5, -0.5]));
  assert.ok(Math.abs(rms - 0.5) < 0.0001);
});

test('PCM base64 round-trip preserves clamped samples accurately', () => {
  const input = new Float32Array([-1.2, -0.5, 0, 0.5, 1.2]);
  const base64 = float32ToInt16Base64(input);
  const decoded = int16Base64ToFloat32(base64);

  assert.equal(decoded.length, input.length);
  assert.ok(decoded[0] <= -0.999);
  assert.ok(Math.abs(decoded[1] - -0.5) < 0.001);
  assert.equal(decoded[2], 0);
  assert.ok(Math.abs(decoded[3] - 0.5) < 0.001);
  assert.ok(decoded[4] >= 0.999);
});

test('downsampleTo16k reduces 48kHz audio by factor of 3', () => {
  const input = new Float32Array(480);
  input.fill(0.25);
  const output = downsampleTo16k(input, 48000, 16000);
  assert.equal(output.length, 160);
  assert.ok(Math.abs(output[0] - 0.25) < 0.0001);
});

test('NoiseGate ignores brief spike and releases after quiet hold window', () => {
  const gate = new NoiseGate({ threshold: 0.02, attackFrames: 2, releaseMs: 400 });

  // Single loud spike (desk tap) should not open the gate.
  assert.equal(gate.process(0.05, 0).open, false);
  assert.equal(gate.process(0.005, 100).open, false);

  // Two consecutive loud frames open it.
  assert.equal(gate.process(0.04, 200).open, false);
  const opened = gate.process(0.05, 300);
  assert.equal(opened.open, true);
  assert.equal(opened.speechStarted, true);

  // Stays open across a brief pause between words.
  assert.equal(gate.process(0.005, 500).open, true);

  // Closes once quiet exceeds releaseMs.
  const closed = gate.process(0.005, 720);
  assert.equal(closed.open, false);
  assert.equal(closed.speechEnded, true);
  assert.equal(gate.getLastLoudAtMs(), 300);
});

test('classifyLatency and formatting match the 1.5s and 2.0s targets', () => {
  assert.equal(classifyLatency(950), 'fast');
  assert.equal(classifyLatency(1500), 'ok');
  assert.equal(classifyLatency(2100), 'slow');
  assert.equal(formatLatency(1120), '1.12 s');
  assert.equal(formatTimestamp(65000), '1:05');
});
