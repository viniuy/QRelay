import React from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { reduceMotion } from '../motion';
import { radius, usePalette } from '../theme';
import { mono, sans } from '../type';
import { Button, type ButtonKind } from './Button';
import { badgeFor, formatBytes } from './parts';

export interface ConfirmFile {
  name: string;
  size?: number;
}

/**
 * A yes/no question that must be answered before anything leaves or enters the phone.
 * The file list is the point: people should see exactly what they are agreeing to.
 */
export function ConfirmDialog({
  visible,
  title,
  body,
  files,
  confirmLabel,
  confirmKind = 'primary',
  cancelLabel = 'Not now',
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  body: string;
  files: readonly ConfirmFile[];
  confirmLabel: string;
  confirmKind?: ButtonKind;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const c = usePalette();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onCancel} statusBarTranslucent>
      {visible && (
        <Animated.View entering={FadeIn.duration(160).reduceMotion(reduceMotion())} style={styles.scrim}>
          <Animated.View entering={ZoomIn.duration(220).reduceMotion(reduceMotion())} style={[styles.card, { backgroundColor: c.paper }]} accessibilityViewIsModal>
            <Text style={sans(21, 600, { color: c.text, letterSpacing: -0.4 })} accessibilityRole="header">
              {title}
            </Text>
            <View style={{ marginTop: 12, gap: 8 }}>
              {files.map((f, i) => (
                <View key={`${i}-${f.name}`} style={[styles.file, { backgroundColor: c.paper2, borderColor: c.line }]}>
                  <View style={[styles.badge, { backgroundColor: c.paper3 }]}>
                    <Text style={mono(9.5, 600, { color: c.muted })}>{badgeFor(f.name)}</Text>
                  </View>
                  <Text style={[sans(14, 600, { color: c.text }), { flex: 1 }]} numberOfLines={2}>
                    {f.name}
                  </Text>
                  {f.size !== undefined && <Text style={mono(11.5, 400, { color: c.muted })}>{formatBytes(f.size)}</Text>}
                </View>
              ))}
            </View>
            <Text style={[sans(13.5, 400, { color: c.muted, lineHeight: 19 }), { marginTop: 12 }]}>{body}</Text>
            <View style={{ marginTop: 18, gap: 8 }}>
              <Button label={confirmLabel} kind={confirmKind} onPress={onConfirm} />
              <Button label={cancelLabel} kind="ghost" onPress={onCancel} />
            </View>
          </Animated.View>
        </Animated.View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 20 },
  card: { borderRadius: radius.cardLarge, padding: 20 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: radius.small, padding: 10 },
  badge: { width: 32, height: 38, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
});
