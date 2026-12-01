import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { blocksFor, estimateSeconds, PRESETS, type Preset } from '@/core/transfer/presets';

import { reduceMotion } from '../motion';
import { radius, usePalette } from '../theme';
import { mono, sans } from '../type';
import { formatSeconds } from './parts';
import { Press } from './Press';

/** Numbered how-to steps in a card that folds away once the person knows them. */
export function HowTo({ title, steps, defaultOpen = true }: { title: string; steps: readonly string[]; defaultOpen?: boolean }) {
  const c = usePalette();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Animated.View layout={LinearTransition.duration(220).reduceMotion(reduceMotion())} style={[styles.card, { backgroundColor: c.paper2, borderColor: c.line }]}>
      <Press onPress={() => setOpen((o) => !o)} haptic="selection" accessibilityRole="button" accessibilityLabel={`${title}, ${open ? "tap to hide" : "tap to show"}`}>
        <View style={styles.head}>
          <Text style={[sans(14.5, 600, { color: c.text }), { flex: 1 }]}>{title}</Text>
          <Text style={mono(12, 500, { color: c.muted })}>{open ? 'hide' : 'show'}</Text>
        </View>
      </Press>
      {open && (
        <Animated.View entering={FadeIn.duration(180).reduceMotion(reduceMotion())} exiting={FadeOut.duration(120).reduceMotion(reduceMotion())} style={{ marginTop: 10, gap: 10 }}>
          {steps.map((step, i) => (
            <View key={i} style={styles.step}>
              <View style={[styles.num, { backgroundColor: c.paper3 }]}>
                <Text style={mono(11.5, 600, { color: c.text })}>{i + 1}</Text>
              </View>
              <Text style={[sans(14, 400, { color: c.text, lineHeight: 20 }), { flex: 1 }]}>{step}</Text>
            </View>
          ))}
        </Animated.View>
      )}
    </Animated.View>
  );
}

/** Explains the chosen preset in plain words, with an optional side-by-side of all three for this file. */
export function PresetGuide({ preset, bytes }: { preset: Preset; bytes: number }) {
  const c = usePalette();
  const [compare, setCompare] = useState(false);
  return (
    <Animated.View layout={LinearTransition.duration(220).reduceMotion(reduceMotion())} style={[styles.card, { backgroundColor: c.paper2, borderColor: c.line }]}>
      <Animated.View key={preset.id} entering={FadeIn.duration(200).reduceMotion(reduceMotion())}>
        <Text style={sans(14.5, 600, { color: c.text })}>{`${preset.label}: ${preset.summary}`}</Text>
        <Text style={[sans(13.5, 400, { color: c.muted, lineHeight: 19 }), { marginTop: 4 }]}>{preset.advice}</Text>
      </Animated.View>
      <Press onPress={() => setCompare((v) => !v)} haptic="selection" accessibilityRole="button" accessibilityLabel={compare ? "Hide the speed comparison" : "Compare the three speeds"}>
        <Text style={[mono(12, 500, { color: c.text }), { marginTop: 10, textDecorationLine: 'underline' }]}>{compare ? 'Hide the comparison' : 'Not sure? Compare all three'}</Text>
      </Press>
      {compare && (
        <Animated.View entering={FadeIn.duration(180).reduceMotion(reduceMotion())} style={{ marginTop: 10, gap: 8 }}>
          {PRESETS.map((p) => (
            <View key={p.id} style={[styles.compare, { borderColor: p.id === preset.id ? c.text : c.line }]}>
              <View style={styles.compareHead}>
                <Text style={sans(14, 600, { color: c.text })}>{p.label}</Text>
                <Text style={mono(12, 500, { color: c.text })}>{bytes > 0 ? formatSeconds(estimateSeconds(bytes, p)) : `${((p.blockSize * p.fps) / 1024).toFixed(1)} KB/s`}</Text>
              </View>
              <Text style={sans(12.5, 400, { color: c.muted })}>{p.when}</Text>
              {bytes > 0 && <Text style={mono(11, 400, { color: c.muted })}>{`${blocksFor(bytes, p)} codes to show, ${p.fps} a second`}</Text>}
            </View>
          ))}
        </Animated.View>
      )}
    </Animated.View>
  );
}

export const SENDER_STEPS = [
  'Pick up to 3 files. Tap Edit next to one to shrink it or change its format before it goes.',
  'Ask the other person to open QRelay on their phone and tap Receive a file.',
  'Hold the phones 20 to 30 cm apart, your screen facing their camera. Avoid glare from lamps or windows.',
  'Tap Continue, tick the two checks, then Show the key. An amber code appears first; their phone reads it and asks them to accept.',
  'Green codes follow. Keep both phones still until their screen says Received, then tap Done.',
] as const;

export const RECEIVER_STEPS = [
  'Tap Open the camera below. QRelay asks for camera access the first time.',
  'Point the camera at the sender\'s screen from 20 to 30 cm away, so their code fills most of the square.',
  'The amber key comes first. You will see the file names and sizes, and you choose whether to accept them.',
  'After you accept, hold still while the squares fill in. It is finished when the screen says Received.',
  'Open, share or save the files from there. They also show up under Recent on the home screen.',
] as const;

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.card, padding: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  step: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  num: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: -1 },
  compare: { borderWidth: 1.5, borderRadius: radius.small, padding: 10, gap: 2 },
  compareHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
});
