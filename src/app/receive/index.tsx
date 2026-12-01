import { useCameraPermissions } from '@/features/cameraPermission';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Linking, ScrollView } from 'react-native';

import { Button } from '@/ui/components/Button';
import { HowTo, RECEIVER_STEPS } from '@/ui/components/Guide';
import { BigTitle, Gap, NoteBox, Sub } from '@/ui/components/parts';
import { ScreenFrame } from '@/ui/components/ScreenFrame';

export default function Receive() {
  const [permission, request] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const denied = permission !== null && !permission.granted && !permission.canAskAgain;

  const open = async () => {
    if (permission?.granted) {
      router.replace('/receive/camera');
      return;
    }
    if (denied) {
      await Linking.openSettings();
      return;
    }
    setBusy(true);
    const result = await request();
    setBusy(false);
    if (result.granted) router.replace('/receive/camera');
  };

  return (
    <ScreenFrame
      title="Receive"
      actions={<Button label={denied ? 'Open Settings' : 'Open the camera'} busy={busy} onPress={open} />}
    >
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 12 }}>
      <BigTitle>Camera needed</BigTitle>
      <Gap h={12} />
      <Sub>{"QRelay reads the sender's screen through the camera. Frames are decoded on this phone and never stored or uploaded."}</Sub>
      <Gap />
      <HowTo title="How receiving works" steps={RECEIVER_STEPS} />
      <Gap />
      <NoteBox tint="neutral">Only accept files from someone standing in front of you. If a code shows up that you did not expect, decline it.</NoteBox>
      {denied && (
        <>
          <Gap />
          <NoteBox>Camera access is off for QRelay. Turn it on in Settings to receive.</NoteBox>
        </>
      )}
      </ScrollView>
    </ScreenFrame>
  );
}
