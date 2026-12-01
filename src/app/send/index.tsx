import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutDown, LinearTransition } from 'react-native-reanimated';

import { blocksFor, estimateSeconds, PRESETS, type PresetId, presetById, WARN_ABOVE_BYTES } from '@/core/transfer/presets';
import { isPacking, MAX_FILES, type PickOutcome, rawBytes, type SendItem, streamBytes, useSend } from '@/state/send';
import { Button, IconButton } from '@/ui/components/Button';
import { HowTo, PresetGuide, SENDER_STEPS } from '@/ui/components/Guide';
import { BigTitle, FileCard, formatBytes, formatSeconds, Gap, NoteBox } from '@/ui/components/parts';
import { Press } from '@/ui/components/Press';
import { ScreenFrame } from '@/ui/components/ScreenFrame';
import { Segmented } from '@/ui/components/Segmented';
import { toast } from '@/ui/components/Toast';
import { reduceMotion } from '@/ui/motion';
import { usePalette } from '@/ui/theme';
import { mono, sans } from '@/ui/type';

export default function Send() {
  const c = usePalette();
  const { items, preset: presetId, error, pick, remove, setPreset } = useSend();
  const [picking, setPicking] = useState(false);
  const opened = useRef(false);

  const afterPick = (result: PickOutcome, popOnCancel: boolean) => {
    if (result === 'error') toast(useSend.getState().error ?? 'That file could not be read.');
    if (result === 'trimmed') toast(`Only ${MAX_FILES} files fit in one send. Kept the first ones.`);
    if (result === 'cancelled' && popOnCancel && useSend.getState().items.length === 0) router.back();
  };

  const doPick = async (popOnCancel: boolean) => {
    if (picking) return;
    setPicking(true);
    const result = await pick();
    setPicking(false);
    afterPick(result, popOnCancel);
  };

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (items.length > 0) return;
    void pick().then((result) => afterPick(result, true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const preset = presetById(presetId);
  const size = rawBytes(items);
  const bytes = streamBytes(items);
  const packing = isPacking(items);
  const saved = !packing && size > 0 ? 1 - bytes / size : 0;
  const blocks = blocksFor(bytes, preset);
  const estimate = formatSeconds(estimateSeconds(bytes, preset));
  const many = items.length > 1;
  const canShrink = items.some((it) => it.file.mime === 'application/pdf' || it.file.mime.startsWith('image/'));

  return (
    <ScreenFrame title="Send" actions={items.length > 0 && <Button label="Continue" onPress={() => router.push('/send/check')} />}>
      {items.length === 0 ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.emptyScroll}>
          <View style={styles.empty}>
            <Text style={[sans(16, 400, { color: c.muted }), { textAlign: 'center' }]}>{error ?? 'Pick a file to send'}</Text>
            <Text style={[sans(13, 400, { color: c.muted }), { textAlign: 'center', marginTop: 6 }]}>{`Up to ${MAX_FILES} files, sent together.`}</Text>
            <Gap />
            <Button label="Choose files" expand={false} busy={picking} onPress={() => doPick(false)} />
          </View>
          <HowTo title="How sending works" steps={SENDER_STEPS} />
        </ScrollView>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 12 }}>
          <BigTitle>Ready to send</BigTitle>
          <Gap />
          <View style={{ gap: 8 }}>
            {items.map((it, i) => (
              <Animated.View key={it.id} layout={LinearTransition.duration(220).reduceMotion(reduceMotion())} entering={FadeInUp.duration(220).reduceMotion(reduceMotion())} exiting={FadeOutDown.duration(140).reduceMotion(reduceMotion())}>
                <ItemCard item={it} index={i} count={items.length} preset={presetId} onRemove={() => remove(it.id)} />
              </Animated.View>
            ))}
          </View>
          {items.length < MAX_FILES && (
            <>
              <Gap h={10} />
              <Press onPress={() => doPick(false)} disabled={picking} pressedScale={0.98} accessibilityRole="button" accessibilityLabel="Add another file">
                <View style={[styles.add, { borderColor: c.line2 }]}>
                  <Text style={sans(14, 600, { color: c.text })}>{picking ? 'Opening…' : '+ Add another file'}</Text>
                  <Text style={mono(11.5, 400, { color: c.muted })}>{`${items.length} of ${MAX_FILES}`}</Text>
                </View>
              </Press>
            </>
          )}
          <Gap h={20} />
          <Text style={sans(14, 600, { color: c.text })}>Speed</Text>
          <Gap h={8} />
          <Segmented<PresetId> options={PRESETS.map((p) => ({ value: p.id, label: p.label }))} value={presetId} onChange={setPreset} />
          <Gap h={10} />
          <PresetGuide preset={preset} bytes={packing ? 0 : bytes} />
          <Gap />
          <Row label="Estimated time" value={packing ? '…' : estimate} />
          {many && <Row label="Together" value={packing ? `${formatBytes(size)} · packing…` : `${formatBytes(size)} · ${blocks} blocks`} />}
          <Row label="Frame" value={`${preset.blockSize} B · ${preset.fps} fps · QR v${preset.qrVersion}`} />
          <Row label="Packing" value={packing ? 'working…' : saved > 0.01 ? `deflate, −${Math.round(saved * 100)}%` : 'none (already compact)'} />
          <Row label="Encryption" value="AES-256-GCM, key shown once" animate={false} />
          {!packing && bytes > WARN_ABOVE_BYTES && (
            <>
              <Gap />
              <NoteBox>
                {`${formatBytes(bytes)} over a QR stream means both phones stay put for ${estimate.replace('about ', '')}. ${
                  canShrink ? 'Tap Edit on a PDF or photo and choose Compress; that usually cuts it by more than half.' : 'The Fast preset halves it on recent phones.'
                }`}
              </NoteBox>
            </>
          )}
          <Gap />
          <HowTo title="How sending works" steps={SENDER_STEPS} defaultOpen={false} />
        </ScrollView>
      )}
    </ScreenFrame>
  );
}

function ItemCard({ item, index, count, preset, onRemove }: { item: SendItem; index: number; count: number; preset: PresetId; onRemove: () => void }) {
  const size = item.file.bytes.length;
  const packed = item.packed;
  const blocks = blocksFor(packed?.bytes.length ?? size, presetById(preset));
  const meta =
    packed === null
      ? `${formatBytes(size)} · packing…`
      : packed.method === 'deflate'
        ? `${formatBytes(size)} → ${formatBytes(packed.bytes.length)} packed${count === 1 ? ` · ${blocks} blocks` : ''}`
        : `${formatBytes(size)}${count === 1 ? ` · ${blocks} blocks` : ''}`;
  return (
    <FileCard
      name={item.file.name}
      meta={item.original ? `edited · ${meta}` : meta}
      trailing={
        <View style={styles.itemActions}>
          <Button label="Edit" kind="secondary" expand={false} onPress={() => router.push({ pathname: '/send/edit', params: { id: item.id } })} />
          <IconButton icon="close" label={`Remove ${item.file.name}`} size={34} onPress={onRemove} />
        </View>
      }
      badge={count > 1 ? `${index + 1}/${count}` : undefined}
    />
  );
}

function Row({ label, value, animate = true }: { label: string; value: string; animate?: boolean }) {
  const c = usePalette();
  return (
    <View style={styles.row}>
      <Text style={sans(14, 400, { color: c.muted })}>{label}</Text>
      <View style={styles.valueWrap}>
        {animate ? (
          <Animated.Text key={value} entering={FadeInUp.duration(220).reduceMotion(reduceMotion())} exiting={FadeOutDown.duration(120).reduceMotion(reduceMotion())} style={[mono(13, 500, { color: c.text }), styles.value]} numberOfLines={1}>
            {value}
          </Animated.Text>
        ) : (
          <Text style={[mono(13, 500, { color: c.text }), styles.value]} numberOfLines={1}>
            {value}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyScroll: { flexGrow: 1, paddingBottom: 16 },
  empty: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 40, paddingHorizontal: 12 },
  add: { borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 14, paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 6, minHeight: 32 },
  valueWrap: { flexShrink: 1, alignItems: 'flex-end' },
  value: { textAlign: 'right' },
});
