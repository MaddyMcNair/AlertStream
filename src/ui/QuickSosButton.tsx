import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, Text, Vibration } from "react-native";
import { colors } from "../theme";

type Props = {
  disabled: boolean;
  idleLabel: string;
  firstTapLabel: string;
  secondTapLabel: string;
  sendingLabel: string;
  onActivate: () => void | Promise<void>;
};

export function QuickSosButton({ disabled, idleLabel, firstTapLabel, secondTapLabel, sendingLabel, onActivate }: Props) {
  const [tapCount, setTapCount] = useState(0);
  const [sending, setSending] = useState(false);
  const tapCountRef = useRef(0);
  const deadline = useRef(0);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activationLocked = useRef(false);

  const reset = () => {
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = null;
    deadline.current = 0;
    tapCountRef.current = 0;
    setTapCount(0);
  };

  useEffect(() => () => {
    if (resetTimer.current) clearTimeout(resetTimer.current);
  }, []);
  useEffect(() => {
    if (!disabled) return;
    reset();
  }, [disabled]);

  const tap = () => {
    if (disabled || sending || activationLocked.current) return;
    const now = Date.now();
    const current = now <= deadline.current ? tapCountRef.current : 0;
    const next = current + 1;

    if (next < 3) {
      deadline.current = current === 0 ? now + 2000 : deadline.current;
      tapCountRef.current = next;
      setTapCount(next);
      Vibration.vibrate(20);
      const announcement = next === 1 ? firstTapLabel : secondTapLabel;
      AccessibilityInfo.announceForAccessibility(announcement);
      if (resetTimer.current) clearTimeout(resetTimer.current);
      resetTimer.current = setTimeout(reset, Math.max(0, deadline.current - now));
      return;
    }

    reset();
    activationLocked.current = true;
    setSending(true);
    Vibration.vibrate([0, 70, 45, 120]);
    AccessibilityInfo.announceForAccessibility(sendingLabel);
    Promise.resolve(onActivate()).finally(() => {
      setSending(false);
      activationLocked.current = false;
    });
  };

  const label = sending ? sendingLabel : tapCount === 1 ? firstTapLabel : tapCount === 2 ? secondTapLabel : idleLabel;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, busy: sending }} disabled={disabled || sending} onPress={tap} style={({ pressed }) => [styles.button, disabled && styles.disabled, pressed && styles.pressed]}><Text style={styles.label}>{label.toUpperCase()}</Text></Pressable>;
}

const styles = StyleSheet.create({
  button: { minHeight: 56, borderWidth: 2, borderColor: colors.medical, borderRadius: 8, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", paddingHorizontal: 14, paddingVertical: 9 },
  label: { color: colors.medical, fontSize: 14, lineHeight: 19, fontWeight: "900", textAlign: "center" },
  disabled: { opacity: 0.5 },
  pressed: { backgroundColor: "#fee2e2" }
});
