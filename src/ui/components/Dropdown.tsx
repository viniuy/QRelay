import { useRef, useState } from "react";
import { type HostInstance, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { Icon } from "../Icons";
import { reduceMotion } from "../motion";
import { radius, usePalette } from "../theme";
import { sans } from "../type";
import { Press } from "./Press";

interface Props<T extends string> {
  /** Read out before the value, e.g. "File type". */
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}

const MENU_WIDTH = 180;

/** A small pill that shows the current choice and opens a menu under itself. */
export function Dropdown<T extends string>({ label, value, options, onChange }: Props<T>) {
  const c = usePalette();
  const anchor = useRef<HostInstance>(null);
  const window = useWindowDimensions();
  const [menu, setMenu] = useState<{ top: number; left: number } | null>(null);
  const current = options.find((o) => o.value === value)?.label ?? "";

  const open = () => {
    anchor.current?.measureInWindow((x, y, w, h) => {
      // Keep the menu on screen: right-align it with the pill when it would run off.
      const left = x + MENU_WIDTH <= window.width - 8 ? x : Math.max(8, x + w - MENU_WIDTH);
      setMenu({ top: y + h + 6, left });
    });
  };

  return (
    <>
      <View ref={anchor} collapsable={false}>
        <Press
          onPress={open}
          haptic="selection"
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${current}`}
        >
          <View style={[styles.pill, { borderColor: c.line2 }]}>
            <Text style={sans(12.5, 500, { color: c.text })} numberOfLines={1}>
              {current}
            </Text>
            <Icon name="chevronDown" size={14} color={c.muted} strokeWidth={2} />
          </View>
        </Press>
      </View>
      <Modal visible={menu !== null} transparent animationType="none" onRequestClose={() => setMenu(null)}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenu(null)} accessibilityLabel="Close the list" />
        {menu && (
          <Animated.View
            entering={FadeIn.duration(140).reduceMotion(reduceMotion())}
            style={[styles.menu, { top: menu.top, left: menu.left, backgroundColor: c.paper2, borderColor: c.line, shadowColor: "#000" }]}
            accessibilityRole="menu"
          >
            {options.map((o) => {
              const on = o.value === value;
              return (
                <Pressable
                  key={o.value}
                  onPress={() => {
                    setMenu(null);
                    if (!on) onChange(o.value);
                  }}
                  accessibilityRole="menuitem"
                  accessibilityState={{ selected: on }}
                  style={({ pressed }) => [styles.item, pressed && { backgroundColor: c.paper3 }]}
                >
                  <Text style={[sans(14, on ? 600 : 400, { color: c.text }), { flex: 1 }]}>{o.label}</Text>
                  {on && <Icon name="check" size={15} color={c.text} />}
                </Pressable>
              );
            })}
          </Animated.View>
        )}
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingLeft: 11,
    paddingRight: 8,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  menu: {
    position: "absolute",
    width: MENU_WIDTH,
    paddingVertical: 6,
    borderRadius: radius.card,
    borderWidth: 1,
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  item: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10 },
});
