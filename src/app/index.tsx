import { router, useFocusEffect } from "expo-router";
import { createContext, useCallback, useContext, useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";

import { fileExists, openFile } from "@/files/files";
import {
  filterHistory,
  fullDate,
  GROUP_LABELS,
  groupHistory,
  type HistoryDirection,
  type HistoryEntry,
  type HistoryGroup,
  type HistorySort,
  KIND_LABELS,
  type KindFilter,
  SORT_LABELS,
  sortHistory,
  useHistory,
} from "@/state/history";
import { useSend } from "@/state/send";
import { IconButton } from "@/ui/components/Button";
import { ConfirmDialog } from "@/ui/components/ConfirmDialog";
import { Dropdown } from "@/ui/components/Dropdown";
import { Eyebrow, formatBytes } from "@/ui/components/parts";
import { Press } from "@/ui/components/Press";
import { ScreenFrame } from "@/ui/components/ScreenFrame";
import { toast } from "@/ui/components/Toast";
import { Icon, type IconName, Mark } from "@/ui/Icons";
import { reduceMotion } from "@/ui/motion";
import { radius, usePalette } from "@/ui/theme";
import { mono, sans } from "@/ui/type";

const DESKTOP = Platform.OS === "web";

export default function Home() {
  const c = usePalette();
  const entries = useHistory((s) => s.entries);
  const resetSend = useSend((s) => s.reset);
  // A clock value in state, refreshed on focus: calling Date.now() during render
  // gets cached by the React Compiler and the groups would never move on.
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
    }, []),
  );
  const removeEntry = useHistory((s) => s.remove);
  const [removing, setRemoving] = useState<{ entry: HistoryEntry; close: () => void } | null>(null);
  const [kind, setKind] = useState<KindFilter>("all");
  const [sort, setSort] = useState<HistorySort>("date");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const byKind = filterHistory(entries, kind);
  const shown = q ? byKind.filter((e) => e.name.toLowerCase().includes(q)) : byKind;
  const groups = groupHistory(shown, now);
  const sorted = sortHistory(shown, sort);

  // Receive and Scan need a camera, so the desktop app shows Send and Edit only.
  const tiles: TileSpec[] = [
    {
      icon: "send",
      title: "Send a file",
      subtitle: "Show it as a stream of QR codes",
      onPress: () => {
        resetSend();
        router.push("/send");
      },
    },
    ...(DESKTOP
      ? []
      : ([
          {
            icon: "camera",
            title: "Receive a file",
            subtitle: "Point the camera at the sender's screen",
            onPress: () => router.push("/receive"),
          },
          {
            icon: "scanDoc",
            title: "Scan",
            subtitle: "Photograph a document and turn it into a file",
            onPress: () => router.push("/scan"),
          },
        ] as TileSpec[])),
    {
      icon: "edit",
      title: "Edit a file",
      subtitle: "Convert, compress or merge, then save it",
      onPress: () => {
        resetSend();
        router.push({ pathname: "/send/edit", params: { solo: "1" } });
      },
    },
  ];

  return (
    <ScreenFrame
      showBack={false}
      titleNode={
        <View style={styles.brand}>
          <Mark size={22} ink={c.ink} paper={c.paper} accent={c.key} />
          <Text style={sans(16, 600, { color: c.text })}>QRelay</Text>
        </View>
      }
      trailing={
        <IconButton
          icon="settings"
          label="Settings"
          size={38}
          onPress={() => router.push("/settings")}
        />
      }
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.grid}>
          {tiles.map((t, i) => (
            // Checkerboard: top-left and bottom-right are dark.
            <ActionTile key={t.title} {...t} primary={i % 4 === 0 || i % 4 === 3} />
          ))}
        </View>
        <View style={{ height: 22 }} />
        <View style={styles.recentHead}>
          <View style={{ flex: 1 }}>
            <Eyebrow>Recent</Eyebrow>
          </View>
          {entries.length > 0 && (
            <>
              <Dropdown<KindFilter>
                label="File type"
                value={kind}
                options={(Object.keys(KIND_LABELS) as KindFilter[]).map((k) => ({ value: k, label: KIND_LABELS[k] }))}
                onChange={setKind}
              />
              <Dropdown<HistorySort>
                label="Sort"
                value={sort}
                options={(Object.keys(SORT_LABELS) as HistorySort[]).map((k) => ({ value: k, label: SORT_LABELS[k] }))}
                onChange={setSort}
              />
            </>
          )}
        </View>
        {entries.length > 0 && (
          <View style={[styles.search, { backgroundColor: c.paper2, borderColor: c.line2 }]}>
            <Icon name="search" size={16} color={c.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search files"
              placeholderTextColor={c.muted}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              accessibilityLabel="Search files"
              style={[sans(14, 400, { color: c.text }), styles.searchInput]}
            />
            {query.length > 0 && (
              <Press onPress={() => setQuery("")} accessibilityRole="button" accessibilityLabel="Clear search">
                <Icon name="close" size={14} color={c.muted} />
              </Press>
            )}
          </View>
        )}
        {entries.length === 0 ? (
          <Text
            style={[sans(14, 400, { color: c.muted }), { paddingVertical: 12 }]}
          >
            {DESKTOP
              ? "Nothing yet. Files you send or edit show up here."
              : "Nothing yet. Files you send, receive, scan or edit show up here."}
          </Text>
        ) : (
          <RemoveContext.Provider value={(entry, close) => setRemoving({ entry, close })}>
            {shown.length === 0 ? (
              <Text
                style={[sans(14, 400, { color: c.muted }), { paddingVertical: 12 }]}
              >
                {q
                  ? `No files match "${query.trim()}".`
                  : `No ${KIND_LABELS[kind]} files in Recent.`}
              </Text>
            ) : sort === "date" ? (
              groups.map((g, i) => (
                <HistorySection
                  key={`${kind}-${g.group}`}
                  group={g.group}
                  entries={g.entries}
                  startOpen={i === 0}
                />
              ))
            ) : (
              <RecentList key={`${kind}-${sort}`} entries={sorted} />
            )}
          </RemoveContext.Provider>
        )}
      </ScrollView>
      <ConfirmDialog
        visible={removing !== null}
        title="Remove from Recent?"
        files={removing ? [{ name: removing.entry.name, size: removing.entry.size }] : []}
        body="It only comes off this list. The file itself is not deleted."
        confirmLabel="Remove"
        cancelLabel="Keep it"
        onConfirm={() => {
          if (removing) removeEntry(removing.entry.id);
          setRemoving(null);
        }}
        onCancel={() => {
          removing?.close();
          setRemoving(null);
        }}
      />
    </ScreenFrame>
  );
}

/** Rows ask the screen to confirm a removal; `close` slides the row back if they keep it. */
const RemoveContext = createContext<(entry: HistoryEntry, close: () => void) => void>(() => {});

interface TileSpec {
  icon: IconName;
  title: string;
  subtitle: string;
  onPress: () => void;
}

function ActionTile({
  primary,
  icon,
  title,
  subtitle,
  onPress,
}: TileSpec & { primary: boolean }) {
  const c = usePalette();
  const fg = primary ? c.paper : c.text;
  // Press puts its style on the inner view, so the width lives on this wrapper.
  return (
    <View style={styles.tileWrap}>
      <Press onPress={onPress} pressedScale={0.97} accessibilityLabel={title}>
        <View
          style={[
            styles.tile,
            {
              backgroundColor: primary ? c.ink : c.paper2,
              borderColor: primary ? c.ink : c.line2,
            },
          ]}
        >
          <Icon name={icon} size={52} color={fg} strokeWidth={1.6} />
          <View style={{ height: 14 }} />
          <Text
            style={[
              sans(18, 600, { color: fg, lineHeight: 22, letterSpacing: -0.3 }),
              { textAlign: "center" },
            ]}
          >
            {title}
          </Text>
          <Text
            style={[
              sans(12, 400, { color: primary ? c.paper : c.muted, lineHeight: 16 }),
              primary && { opacity: 0.72 },
              { marginTop: 4, textAlign: "center" },
            ]}
          >
            {subtitle}
          </Text>
        </View>
      </Press>
    </View>
  );
}

const FLAT_PREVIEW = 20;

function RecentList({ entries }: { entries: HistoryEntry[] }) {
  const c = usePalette();
  const [all, setAll] = useState(false);
  const shown = all ? entries : entries.slice(0, FLAT_PREVIEW);
  return (
    <Animated.View
      entering={FadeIn.duration(180).reduceMotion(reduceMotion())}
      style={{ marginTop: 6 }}
    >
      {shown.map((e) => (
        <HistoryRow key={e.id} entry={e} />
      ))}
      {entries.length > FLAT_PREVIEW && (
        <Press
          onPress={() => setAll((v) => !v)}
          haptic="selection"
          accessibilityRole="button"
          accessibilityLabel={all ? "Show fewer" : `Show all ${entries.length}`}
        >
          <Text
            style={[
              mono(12, 500, { color: c.text }),
              { paddingVertical: 8, textDecorationLine: "underline" },
            ]}
          >
            {all ? "Show fewer" : `Show all ${entries.length}`}
          </Text>
        </Press>
      )}
    </Animated.View>
  );
}

const PREVIEW = 6;

function HistorySection({
  group,
  entries,
  startOpen,
}: {
  group: HistoryGroup;
  entries: HistoryEntry[];
  startOpen: boolean;
}) {
  const c = usePalette();
  const [open, setOpen] = useState(startOpen);
  const [all, setAll] = useState(false);
  const shown = all ? entries : entries.slice(0, PREVIEW);
  return (
    <Animated.View
      layout={LinearTransition.duration(220).reduceMotion(reduceMotion())}
      style={{ marginTop: 10 }}
    >
      <Press
        onPress={() => setOpen((o) => !o)}
        haptic="selection"
        accessibilityRole="button"
        accessibilityLabel={`${GROUP_LABELS[group]}, ${entries.length} ${entries.length === 1 ? "transfer" : "transfers"}, ${open ? "tap to hide" : "tap to show"}`}
      >
        <View style={[styles.sectionHead, { borderBottomColor: c.line }]}>
          <Text style={[sans(14, 600, { color: c.text }), { flex: 1 }]}>
            {GROUP_LABELS[group]}
          </Text>
          <Text style={mono(11.5, 400, { color: c.muted })}>
            {entries.length} · {open ? "hide" : "show"}
          </Text>
        </View>
      </Press>
      {open && (
        <Animated.View
          entering={FadeIn.duration(180).reduceMotion(reduceMotion())}
        >
          {shown.map((e) => (
            <HistoryRow key={e.id} entry={e} />
          ))}
          {entries.length > PREVIEW && (
            <Press
              onPress={() => setAll((v) => !v)}
              haptic="selection"
              accessibilityRole="button"
              accessibilityLabel={all ? "Show fewer" : `Show all ${entries.length}`}
            >
              <Text
                style={[
                  mono(12, 500, { color: c.text }),
                  { paddingVertical: 8, textDecorationLine: "underline" },
                ]}
              >
                {all ? "Show fewer" : `Show all ${entries.length}`}
              </Text>
            </Press>
          )}
        </Animated.View>
      )}
    </Animated.View>
  );
}

const VERB: Record<HistoryDirection, string> = {
  sent: "Sent",
  received: "Received",
  edited: "Edited",
  scanned: "Scanned",
};

function HistoryRow({ entry }: { entry: HistoryEntry }) {
  const c = usePalette();
  const askRemove = useContext(RemoveContext);
  const swipe = useRef<SwipeableMethods>(null);
  // On the web, letting go of a swipe also lands as a tap on the row; ignore that tap.
  const draggedAt = useRef(0);
  const dragged = () => {
    draggedAt.current = Date.now();
  };
  const sent = entry.direction === "sent";
  const verb = VERB[entry.direction] ?? "Sent";
  const dot =
    entry.direction === "received"
      ? c.lock
      : entry.direction === "sent"
        ? c.key
        : c.ink;
  return (
    <Animated.View exiting={FadeOut.duration(180).reduceMotion(reduceMotion())} layout={LinearTransition.duration(200).reduceMotion(reduceMotion())}>
    <ReanimatedSwipeable
      ref={swipe}
      friction={1.6}
      rightThreshold={56}
      overshootRight={false}
      renderRightActions={() => (
        <Press
          onPress={() => askRemove(entry, () => swipe.current?.close())}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${entry.name} from Recent`}
        >
          <View style={[styles.removeAction, { backgroundColor: c.danger }]}>
            <Text style={sans(13, 600, { color: "#FFFFFF" })}>Remove</Text>
          </View>
        </Press>
      )}
      onSwipeableOpenStartDrag={dragged}
      onSwipeableCloseStartDrag={dragged}
      onSwipeableOpen={() => {
        dragged();
        askRemove(entry, () => swipe.current?.close());
      }}
    >
    <Press
      pressedScale={0.985}
      // Long press does the same as the swipe, for mice and screen readers.
      onLongPress={() => askRemove(entry, () => {})}
      haptic="selection"
      accessibilityLabel={`${entry.name}, ${verb.toLowerCase()} ${fullDate(entry.at)}, ${formatBytes(entry.size)}`}
      onPress={async () => {
        if (Date.now() - draggedAt.current < 600) return;
        if (sent) {
          router.push("/send");
          return;
        }
        if (entry.uri && fileExists(entry.uri)) {
          await openFile(
            entry.uri,
            entry.mime ?? "application/octet-stream",
          ).catch(() => toast("No app here opens that file."));
        } else {
          toast(
            entry.direction === "received"
              ? "That copy is gone. Receive it again."
              : "That copy is gone.",
          );
        }
      }}
    >
      <View style={[styles.row, { backgroundColor: c.paper }]}>
        <View style={[styles.dot, { backgroundColor: dot }]} />
        <View style={{ flex: 1 }}>
          <Text style={sans(14, 600, { color: c.text })} numberOfLines={1}>
            {entry.name}
          </Text>
          <Text style={mono(11.5, 400, { color: c.muted })} numberOfLines={1}>
            {verb} {fullDate(entry.at)}
          </Text>
        </View>
        <Text style={mono(11.5, 500, { color: c.text })}>
          {formatBytes(entry.size)}
        </Text>
      </View>
    </Press>
    </ReanimatedSwipeable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: "row", alignItems: "center", gap: 8 },
  scroll: { paddingBottom: 24 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 12,
  },
  tileWrap: { width: "48.5%" },
  tile: {
    minHeight: 178,
    paddingHorizontal: 12,
    paddingVertical: 18,
    borderRadius: radius.cardLarge,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  recentHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
  },
  // outlineStyle drops the browser focus ring on the desktop build.
  searchInput: { flex: 1, paddingVertical: 0, outlineStyle: "none" } as object,
  removeAction: {
    width: 96,
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 11,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
