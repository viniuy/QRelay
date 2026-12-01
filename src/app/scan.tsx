import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import { BackHandler, Image, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, LinearTransition, ZoomIn } from 'react-native-reanimated';

import { useCameraPermissions } from '@/features/cameraPermission';
import { recodeToJpeg } from '@/features/edit/imageCodec';
import { buildScan, NoTextFound, type ShotPage } from '@/features/scan/buildScan';
import { scanName } from '@/features/scan/scanDocument';
import { exportCopy, openFile, pickFiles, type SavedFile, saveBytes } from '@/files/files';
import { useHistory } from '@/state/history';
import { useSend } from '@/state/send';
import { Button, IconButton } from '@/ui/components/Button';
import { ConfirmDialog } from '@/ui/components/ConfirmDialog';
import { DocCamera, type DocCameraHandle } from '@/ui/components/DocCamera';
import { BigTitle, FileCard, formatBytes, Gap, NoteBox, Sub } from '@/ui/components/parts';
import { Press } from '@/ui/components/Press';
import { ScreenFrame } from '@/ui/components/ScreenFrame';
import { toast } from '@/ui/components/Toast';
import { Toggle } from '@/ui/components/Toggle';
import { Icon } from '@/ui/Icons';
import { haptic, reduceMotion } from '@/ui/motion';
import { radius, usePalette } from '@/ui/theme';
import { mono, sans } from '@/ui/type';

// Big enough to read small print, small enough that one page is about a minute of QR stream.
const PAGE_SPEC = { maxEdge: 1800, quality: 0.72 };
const MAX_PAGES = 20;

interface Shot extends ShotPage {
  id: string;
  preview: string;
}

interface Made {
  name: string;
  mime: string;
  bytes: Uint8Array;
  saved: SavedFile;
  words: number;
}

type Phase = 'camera' | 'review' | 'done';

let nextShot = 1;

export default function Scan() {
  const c = usePalette();
  const [permission, request] = useCameraPermissions();
  const camera = useRef<DocCameraHandle>(null);
  const [phase, setPhase] = useState<Phase>('camera');
  const [shots, setShots] = useState<Shot[]>([]);
  const [busy, setBusy] = useState(false);
  const [blackAndWhite, setBlackAndWhite] = useState(true);
  const [readWords, setReadWords] = useState(true);
  const [step, setStep] = useState<{ label: string; fraction: number } | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const addHistory = useHistory((s) => s.add);

  // Back steps through the phases, and asks before throwing away pages not yet made into a file.
  const goBack = useCallback(() => {
    // Nothing leaves mid-build: the file would land on a screen that is gone.
    if (busy && phase === 'review') return;
    if (phase === 'review') setPhase('camera');
    else if (phase === 'camera' && shots.length > 0) setDiscarding(true);
    else router.back();
  }, [busy, phase, shots.length]);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        goBack();
        return true;
      });
      return () => sub.remove();
    }, [goBack]),
  );

  const discardDialog = (
    <ConfirmDialog
      visible={discarding}
      title={`Throw away ${shots.length} ${shots.length === 1 ? 'page' : 'pages'}?`}
      body="They have not been made into a file yet. Leaving now deletes them."
      files={[]}
      confirmLabel="Throw away"
      cancelLabel="Keep scanning"
      onConfirm={() => {
        setDiscarding(false);
        router.back();
      }}
      onCancel={() => setDiscarding(false)}
    />
  );

  const denied = permission !== null && !permission.granted && !permission.canAskAgain;
  const total = shots.reduce((n, s) => n + s.jpeg.length, 0);

  const addPage = async (uri: string, ext: string) => {
    const out = await recodeToJpeg(uri, ext, PAGE_SPEC);
    setShots((list) => [...list, { id: `p${nextShot++}`, preview: uri, jpeg: out.bytes, width: out.width, height: out.height }]);
  };

  const shoot = async () => {
    if (busy || shots.length >= MAX_PAGES) return;
    setBusy(true);
    try {
      const uri = await camera.current?.capture();
      if (!uri) return;
      haptic('light');
      await addPage(uri, 'jpg');
    } catch (e) {
      toast(`The photo did not come through. ${e instanceof Error ? e.message : ''}`.trim());
    } finally {
      setBusy(false);
    }
  };

  const importPhotos = async (): Promise<number> => {
    if (busy) return 0;
    let added = 0;
    setBusy(true);
    try {
      const picked = await pickFiles({ mimeTypes: 'image/*' });
      if (picked.kind !== 'picked') return 0;
      const room = MAX_PAGES - shots.length;
      for (const f of picked.files.slice(0, room)) {
        if (!f.uri) continue;
        const dot = f.name.lastIndexOf('.');
        await addPage(f.uri, dot > 0 ? f.name.slice(dot + 1).toLowerCase() : 'jpg');
        added++;
      }
      if (picked.files.length > room) toast(`A scan holds ${MAX_PAGES} pages. Kept the first ones.`);
    } catch (e) {
      toast(`Those photos could not be read. ${e instanceof Error ? e.message : ''}`.trim());
    } finally {
      setBusy(false);
    }
    return added;
  };

  const make = async () => {
    if (busy || shots.length === 0) return;
    setBusy(true);
    setStep({ label: 'Starting', fraction: 0 });
    // Reading several pages can take minutes; the screen must not sleep meanwhile.
    void activateKeepAwakeAsync('scan').catch(() => {});
    try {
      const at = Date.now();
      const base = scanName(at);
      const name = `${base}.pdf`;
      const built = await buildScan(
        shots,
        { blackAndWhite, readText: readWords },
        base,
        (label, fraction) => setStep({ label, fraction }),
      );
      const saved = saveBytes(built.bytes, name, 'scanned');
      addHistory({ name: saved.name, size: built.bytes.length, direction: 'scanned', at, uri: saved.uri, mime: 'application/pdf' });
      setMade({ name: saved.name, mime: 'application/pdf', bytes: built.bytes, saved, words: built.words });
      setPhase('done');
      haptic('success');
    } catch (e) {
      toast(e instanceof NoTextFound ? e.message : `That did not work. ${e instanceof Error ? e.message : ''}`.trim());
    } finally {
      setBusy(false);
      setStep(null);
      void deactivateKeepAwake('scan').catch(() => {});
    }
  };

  const saveCopy = async () => {
    if (!made) return;
    try {
      const outcome = await exportCopy(made.bytes, made.name, made.mime);
      if (outcome === 'saved') toast(`Saved ${made.name}`);
    } catch (e) {
      toast(`Could not save. ${e instanceof Error ? e.message : ''}`.trim());
    }
  };

  const send = () => {
    if (!made) return;
    const s = useSend.getState();
    s.reset();
    if (!s.addFile({ name: made.name, mime: made.mime, bytes: made.bytes, uri: made.saved.uri })) {
      toast(useSend.getState().error ?? 'That file does not fit in one send.');
      return;
    }
    router.replace('/send');
  };

  // Permission still loading: a blank frame, not a flash of "Camera needed".
  if (phase === 'camera' && permission === null) return <ScreenFrame title="Scan" onBack={goBack}>{null}</ScreenFrame>;

  // ---- Permission (only the camera needs it; review works from image files) ----
  if (phase === 'camera' && !permission?.granted) {
    return (
      <ScreenFrame
        title="Scan"
        actions={
          <>
            <Button
              label={denied ? 'Open Settings' : 'Open the camera'}
              onPress={async () => {
                if (denied) await Linking.openSettings();
                else await request();
              }}
            />
            <Button
              label="Choose image files"
              kind="ghost"
              onPress={async () => {
                if ((await importPhotos()) > 0) setPhase('review');
              }}
            />
          </>
        }
      >
        <BigTitle>Camera needed</BigTitle>
        <Gap h={12} />
        <Sub>Photograph each page of a document and QRelay puts them together as a PDF or Word file. The photos stay on this phone.</Sub>
        {denied && (
          <>
            <Gap />
            <NoteBox>Camera access is off for QRelay. Turn it on in Settings to scan.</NoteBox>
          </>
        )}
      </ScreenFrame>
    );
  }

  // ---- Camera ----
  if (phase === 'camera') {
    return (
      <ScreenFrame
        title={shots.length === 0 ? 'Scan' : `Scan · ${shots.length} ${shots.length === 1 ? 'page' : 'pages'}`}
        trailing={<IconButton icon="image" label="Add image files" size={38} onPress={() => void importPhotos()} />}
        onBack={goBack}
        still
      >
        {discardDialog}
        <View style={[styles.viewfinder, { backgroundColor: '#000' }]}>
          <DocCamera ref={camera} active={phase === 'camera'} />
          <View pointerEvents="none" style={styles.guide}>
            <View style={[styles.corner, styles.tl]} />
            <View style={[styles.corner, styles.tr]} />
            <View style={[styles.corner, styles.bl]} />
            <View style={[styles.corner, styles.br]} />
          </View>
          <Text style={[mono(11.5, 500, { color: '#FFFFFF' }), styles.hint]}>Fit the page inside the corners. Flat, in good light.</Text>
        </View>
        <View style={styles.controls}>
          <Press onPress={() => setPhase('review')} disabled={shots.length === 0} accessibilityLabel="Review pages">
            <View style={[styles.thumbBox, { borderColor: c.line2, backgroundColor: c.paper3, opacity: shots.length === 0 ? 0.4 : 1 }]}>
              {shots.length > 0 && <Image source={{ uri: shots[shots.length - 1].preview }} style={styles.thumbImg} />}
              {shots.length > 0 && (
                <Animated.View key={shots.length} entering={ZoomIn.duration(220).reduceMotion(reduceMotion())} style={[styles.count, { backgroundColor: c.ink }]}>
                  <Text style={mono(11, 600, { color: c.paper })}>{shots.length}</Text>
                </Animated.View>
              )}
            </View>
          </Press>
          <Press onPress={shoot} disabled={busy || shots.length >= MAX_PAGES} pressedScale={0.9} haptic="none" accessibilityLabel="Take a photo of this page">
            <View style={[styles.shutter, { borderColor: c.ink }]}>
              <View style={[styles.shutterCore, { backgroundColor: busy ? c.line2 : c.ink }]} />
            </View>
          </Press>
          <View style={{ width: 64 }}>
            {shots.length > 0 && <Button label="Done" kind="secondary" onPress={() => setPhase('review')} />}
          </View>
        </View>
      </ScreenFrame>
    );
  }

  // ---- Review ----
  if (phase === 'review') {
    return (
      <ScreenFrame
        title="Scan"
        onBack={goBack}
        actions={
          <Button
            label="Make the PDF"
            busy={busy}
            disabled={shots.length === 0}
            onPress={make}
          />
        }
      >
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 12 }}>
          <BigTitle>{shots.length === 0 ? 'No pages yet' : `${shots.length} ${shots.length === 1 ? 'page' : 'pages'}`}</BigTitle>
          <Gap h={6} />
          <Sub>{shots.length === 0 ? 'Go back and take a photo of each page.' : `In this order. ${formatBytes(total)} so far.`}</Sub>
          <Gap />
          <View style={styles.pages}>
            {shots.map((s, i) => (
              <Animated.View key={s.id} layout={LinearTransition.duration(200).reduceMotion(reduceMotion())} entering={FadeIn.duration(160).reduceMotion(reduceMotion())} style={styles.pageWrap}>
                <View style={[styles.page, { borderColor: c.line, backgroundColor: c.paper3 }]}>
                  <Image source={{ uri: s.preview }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                  <View style={[styles.pageNo, { backgroundColor: c.ink }]}>
                    <Text style={mono(10.5, 600, { color: c.paper })}>{i + 1}</Text>
                  </View>
                  <View style={styles.remove}>
                    <Press onPress={() => setShots((list) => list.filter((x) => x.id !== s.id))} accessibilityLabel={`Remove page ${i + 1}`}>
                      <View style={[styles.removeDot, { backgroundColor: c.paper2 }]}>
                        <Icon name="close" size={13} color={c.text} />
                      </View>
                    </Press>
                  </View>
                </View>
              </Animated.View>
            ))}
            <View style={styles.pageWrap}>
              <Press onPress={() => setPhase('camera')} accessibilityLabel="Add another page">
                <View style={[styles.page, styles.addPage, { borderColor: c.line2 }]}>
                  <Icon name="camera" size={22} color={c.muted} />
                  <Text style={sans(12, 500, { color: c.muted })}>Add a page</Text>
                </View>
              </Press>
            </View>
          </View>
          <Gap />
          <OptionRow
            label="Black and white"
            hint="Clean, sharp pages like a photocopy, and a much smaller file."
            value={blackAndWhite}
            onChange={setBlackAndWhite}
            disabled={busy}
          />
          <OptionRow
            label="Read the text"
            hint="Puts the words under the picture, so you can search and copy them."
            value={readWords}
            onChange={setReadWords}
            disabled={busy}
          />
          <Gap h={8} />
          <Text style={sans(13, 400, { color: c.muted })}>
            {readWords
              ? 'One A4 page per photo, looking exactly like the scan, with searchable text. Clear print reads well; check names and amounts, since handwriting and faint print come out wrong.'
              : 'One A4 page per photo. Opens the same on every phone and computer.'}
          </Text>
          {step && (
            <Animated.View entering={FadeIn.duration(180).reduceMotion(reduceMotion())} style={{ marginTop: 16 }}>
              <View style={styles.progressRow}>
                <Text style={[sans(14, 400, { color: c.muted }), { flex: 1 }]}>{step.label}</Text>
                <Text style={mono(13, 500, { color: c.text })}>{Math.round(step.fraction * 100)}%</Text>
              </View>
              <View style={[styles.bar, { backgroundColor: c.paper3 }]}>
                <View style={[styles.fill, { backgroundColor: c.ink, width: `${Math.min(100, Math.round(step.fraction * 100))}%` }]} />
              </View>
            </Animated.View>
          )}
        </ScrollView>
      </ScreenFrame>
    );
  }

  // ---- Done ----
  return (
    <ScreenFrame
      title="Scan"
      onBack={() => router.back()}
      actions={
        <>
          <View style={styles.pair}>
            <View style={{ flex: 1 }}>
              <Button label="Open" kind="ghost" onPress={() => made && openFile(made.saved.uri, made.mime).catch(() => toast('No app here opens that file.'))} />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="Save a copy" kind="secondary" onPress={saveCopy} />
            </View>
          </View>
          <Button label="Send this" onPress={send} />
        </>
      }
    >
      <Animated.View entering={FadeInDown.duration(260).reduceMotion(reduceMotion())}>
        <BigTitle>Done</BigTitle>
        <Gap h={12} />
        {made && <FileCard name={made.name} meta={`${formatBytes(made.bytes.length)} · ${shots.length} ${shots.length === 1 ? 'page' : 'pages'}${made.words > 0 ? ` · ${made.words} words read` : ''}`} />}
        <Gap h={10} />
        <Sub>It is in Recent on the home screen. Save a copy to put it in your files.</Sub>
      </Animated.View>
    </ScreenFrame>
  );
}

function OptionRow({ label, hint, value, onChange, disabled }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void; disabled: boolean }) {
  const c = usePalette();
  return (
    <View style={[styles.option, { borderBottomColor: c.line, opacity: disabled ? 0.5 : 1 }]} pointerEvents={disabled ? 'none' : 'auto'}>
      <View style={{ flex: 1 }}>
        <Text style={sans(14.5, 500, { color: c.text })}>{label}</Text>
        <Text style={sans(12.5, 400, { color: c.muted })}>{hint}</Text>
      </View>
      <Toggle value={value} onChange={onChange} label={label} />
    </View>
  );
}

const CORNER = 26;

const styles = StyleSheet.create({
  viewfinder: { flex: 1, borderRadius: radius.cardLarge, overflow: 'hidden', minHeight: 320 },
  guide: { position: 'absolute', top: '8%', bottom: '14%', left: '9%', right: '9%' },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: '#FFFFFF' },
  tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 8 },
  tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 8 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 8 },
  br: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 8 },
  hint: { position: 'absolute', bottom: 14, left: 0, right: 0, textAlign: 'center', opacity: 0.85 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 16, paddingHorizontal: 4 },
  thumbBox: { width: 52, height: 64, borderRadius: 8, borderWidth: 1.5, overflow: 'hidden' },
  thumbImg: { width: '100%', height: '100%' },
  count: { position: 'absolute', right: 3, bottom: 3, minWidth: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  shutter: { width: 74, height: 74, borderRadius: 37, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  shutterCore: { width: 58, height: 58, borderRadius: 29 },
  pages: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  pageWrap: { width: '31%' },
  page: { aspectRatio: 0.72, borderRadius: 10, borderWidth: 1, overflow: 'hidden' },
  addPage: { borderStyle: 'dashed', borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', gap: 6 },
  pageNo: { position: 'absolute', left: 6, bottom: 6, minWidth: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  remove: { position: 'absolute', top: 4, right: 4 },
  removeDot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pair: { flexDirection: 'row', gap: 10 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  progressRow: { flexDirection: 'row', alignItems: 'baseline', marginBottom: 8 },
  bar: { height: 6, borderRadius: 999, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 999 },
});
