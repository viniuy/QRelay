import { router, useFocusEffect } from 'expo-router';
import React, { useCallback } from 'react';
import { BackHandler, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { exportCopy, openFile, shareFile } from '@/files/files';
import { type ReceivedFile, useReceive } from '@/state/receive';
import { Button, IconButton } from '@/ui/components/Button';
import { Checkmark } from '@/ui/components/Checkmark';
import { BigTitle, FileCard, formatBytes, Gap, Sub } from '@/ui/components/parts';
import { ScreenFrame } from '@/ui/components/ScreenFrame';
import { toast } from '@/ui/components/Toast';
import { ENTER, reduceMotion } from '@/ui/motion';

const PAIR = Platform.OS === 'android';

async function open(f: ReceivedFile) {
  try {
    await openFile(f.saved.uri, f.mime);
  } catch {
    toast('No app on this phone opens that file. Share it instead.');
  }
}

async function share(f: ReceivedFile) {
  try {
    await shareFile(f.saved.uri, f.mime);
  } catch (e) {
    toast(e instanceof Error ? e.message : 'Could not share.');
  }
}

async function saveCopy(f: ReceivedFile) {
  try {
    const outcome = await exportCopy(f.bytes, f.saved.name, f.mime);
    if (outcome === 'saved') toast(`Saved ${f.saved.name}`);
  } catch (e) {
    toast(`Could not save. ${e instanceof Error ? e.message : ''}`.trim());
  }
}

export default function Done() {
  const state = useReceive();
  const files = state.files;
  const one = files.length === 1 ? files[0] : null;
  const seconds = state.finishedAt ? (state.finishedAt - state.startedAt) / 1000 : 0;

  const goHome = useCallback(() => {
    router.dismissAll();
    router.replace('/');
  }, []);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        goHome();
        return true;
      });
      return () => sub.remove();
    }, [goHome]),
  );

  const footer = (
    <View style={styles.pair}>
      <View style={{ flex: 1 }}>
        <Button label="Receive another" kind="ghost" onPress={() => router.replace('/receive/camera')} />
      </View>
      <View style={{ flex: 1 }}>
        <Button label="Home" kind="ghost" onPress={goHome} />
      </View>
    </View>
  );

  return (
    <ScreenFrame
      onBack={goHome}
      still
      actions={
        one ? (
          <>
            <Button label="Open" onPress={() => open(one)} />
            {PAIR ? (
              <View style={styles.pair}>
                <View style={{ flex: 1 }}>
                  <Button label="Save a copy" kind="secondary" onPress={() => saveCopy(one)} />
                </View>
                <View style={{ flex: 1 }}>
                  <Button label="Share" kind="secondary" icon="share" onPress={() => share(one)} />
                </View>
              </View>
            ) : (
              <Button label="Share or save to Files" kind="secondary" icon="share" onPress={() => share(one)} />
            )}
            {footer}
          </>
        ) : (
          footer
        )
      }
    >
      <ScrollView contentContainerStyle={styles.center} showsVerticalScrollIndicator={false}>
        <Checkmark />
        <Gap h={10} />
        <Animated.View entering={FadeInUp.duration(ENTER.duration as number).delay(350).reduceMotion(reduceMotion())} style={{ alignSelf: 'stretch' }}>
          <BigTitle center>{files.length > 1 ? `Received ${files.length} files` : 'Received'}</BigTitle>
          <Gap h={6} />
          <Sub center>{"Decrypted and checked against the sender's SHA-256. Nothing was changed on the way."}</Sub>
          <Gap h={20} />
          <View style={{ gap: 8 }}>
            {files.map((f) => (
              <FileCard
                key={f.saved.uri}
                name={f.saved.name}
                meta={one ? `${formatBytes(f.bytes.length)} · ${state.blockCount} blocks · ${seconds.toFixed(1)} s` : formatBytes(f.bytes.length)}
                trailing={
                  one ? undefined : (
                    <View style={styles.rowActions}>
                      <IconButton icon="open" label={`Open ${f.saved.name}`} size={36} onPress={() => open(f)} />
                      {PAIR && <IconButton icon="folder" label={`Save a copy of ${f.saved.name}`} size={36} onPress={() => saveCopy(f)} />}
                      <IconButton icon="share" label={`Share ${f.saved.name}`} size={36} onPress={() => share(f)} />
                    </View>
                  )
                }
              />
            ))}
          </View>
          {!one && (
            <>
              <Gap h={10} />
              <Sub center>{`${formatBytes(files.reduce((n, f) => n + f.bytes.length, 0))} in ${seconds.toFixed(1)} s. They are also listed under Recent on the home screen.`}</Sub>
            </>
          )}
        </Animated.View>
      </ScrollView>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  center: { flexGrow: 1, alignItems: 'center', paddingTop: 18, paddingBottom: 12 },
  pair: { flexDirection: 'row', gap: 10 },
  rowActions: { flexDirection: 'row', gap: 6 },
});
