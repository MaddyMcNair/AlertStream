import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, Vibration, View, type LayoutChangeEvent } from "react-native";
import { colors } from "../theme";

type Props = {
  mode: "hold" | "countdown";
  disabled: boolean;
  busy: boolean;
  idleLabel: string;
  busyLabel: string;
  keepHoldingLabel: string;
  releaseToCancelLabel: string;
  cancelledLabel: string;
  countdownLabel: (seconds: number) => string;
  cancelLabel: string;
  onComplete: () => void | Promise<void>;
};

export function EmergencyHoldButton({ mode, disabled, busy, idleLabel, busyLabel, keepHoldingLabel, releaseToCancelLabel, cancelledLabel, countdownLabel, cancelLabel, onComplete }: Props) {
  const progress = useRef(new Animated.Value(0)).current;
  const holding = useRef(false);
  const completed = useRef(false);
  const countdownTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelledTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [width, setWidth] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [showCancelled, setShowCancelled] = useState(false);

  const clearTimers = () => {
    if (countdownTimer.current) clearInterval(countdownTimer.current);
    if (cancelledTimer.current) clearTimeout(cancelledTimer.current);
    countdownTimer.current = null;
    cancelledTimer.current = null;
  };

  useEffect(() => () => {
    clearTimers();
    progress.stopAnimation();
  }, [progress]);

  useEffect(() => {
    if (!disabled && !busy) return;
    holding.current = false;
    setIsHolding(false);
    setCountdown(null);
    clearTimers();
    progress.stopAnimation();
    progress.setValue(0);
  }, [busy, disabled, progress]);

  const showCancellation = () => {
    setShowCancelled(true);
    AccessibilityInfo.announceForAccessibility(cancelledLabel);
    cancelledTimer.current = setTimeout(() => setShowCancelled(false), 1300);
  };

  const finish = () => {
    if (completed.current) return;
    completed.current = true;
    holding.current = false;
    setIsHolding(false);
    setCountdown(null);
    clearTimers();
    Vibration.vibrate([0, 70, 45, 120]);
    void onComplete();
  };

  const beginHold = () => {
    if (mode !== "hold" || disabled || busy || holding.current) return;
    completed.current = false;
    holding.current = true;
    setShowCancelled(false);
    setIsHolding(true);
    progress.setValue(0);
    Vibration.vibrate(20);
    AccessibilityInfo.announceForAccessibility(`${keepHoldingLabel} ${releaseToCancelLabel}`);
    Animated.timing(progress, { toValue: 1, duration: 2000, useNativeDriver: false }).start(({ finished }) => {
      if (finished && holding.current) finish();
    });
  };

  const releaseHold = () => {
    if (mode !== "hold" || !holding.current || completed.current) return;
    holding.current = false;
    setIsHolding(false);
    progress.stopAnimation();
    progress.setValue(0);
    showCancellation();
  };

  const beginCountdown = () => {
    if (mode !== "countdown" || disabled || busy || countdown !== null) return;
    completed.current = false;
    setShowCancelled(false);
    setCountdown(3);
    progress.setValue(0);
    Vibration.vibrate(20);
    AccessibilityInfo.announceForAccessibility(countdownLabel(3));
    Animated.timing(progress, { toValue: 1, duration: 3000, useNativeDriver: false }).start(({ finished }) => {
      if (finished) finish();
    });
    let remaining = 3;
    countdownTimer.current = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) return;
      setCountdown(remaining);
      AccessibilityInfo.announceForAccessibility(countdownLabel(remaining));
    }, 1000);
  };

  const cancelCountdown = () => {
    if (countdown === null || completed.current) return;
    setCountdown(null);
    clearTimers();
    progress.stopAnimation();
    progress.setValue(0);
    showCancellation();
  };

  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);
  const progressWidth = progress.interpolate({ inputRange: [0, 1], outputRange: [0, width] });
  const label = busy ? busyLabel : countdown !== null ? countdownLabel(countdown) : isHolding ? keepHoldingLabel : showCancelled ? cancelledLabel : idleLabel;

  return (
    <View style={styles.group}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={mode === "hold" ? releaseToCancelLabel : undefined}
        accessibilityState={{ disabled: disabled || busy, busy }}
        disabled={disabled || busy || countdown !== null}
        onLayout={onLayout}
        onPress={mode === "countdown" ? beginCountdown : undefined}
        onPressIn={mode === "hold" ? beginHold : undefined}
        onPressOut={mode === "hold" ? releaseHold : undefined}
        style={({ pressed }) => [styles.button, (disabled || busy) && styles.disabled, pressed && !isHolding && styles.pressed]}
      >
        <Animated.View pointerEvents="none" style={[styles.progress, { width: progressWidth }]} />
        <View pointerEvents="none" style={styles.copy}>
          <Text style={styles.label}>{label.toUpperCase()}</Text>
          {isHolding ? <Text style={styles.hint}>{releaseToCancelLabel}</Text> : null}
        </View>
      </Pressable>
      {countdown !== null ? <Pressable accessibilityRole="button" accessibilityLabel={cancelLabel} onPress={cancelCountdown} style={styles.cancel}><Text style={styles.cancelText}>{cancelLabel.toUpperCase()}</Text></Pressable> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 10 },
  button: { minHeight: 68, overflow: "hidden", borderRadius: 8, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, paddingVertical: 10 },
  progress: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: "rgba(255,255,255,0.24)" },
  copy: { alignItems: "center", justifyContent: "center" },
  label: { color: colors.surface, fontSize: 15, lineHeight: 20, fontWeight: "900", textAlign: "center" },
  hint: { color: colors.surface, fontSize: 11, lineHeight: 16, fontWeight: "700", marginTop: 2, textAlign: "center" },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.88 },
  cancel: { minHeight: 58, borderWidth: 2, borderColor: colors.error, borderRadius: 8, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  cancelText: { color: colors.error, fontSize: 15, fontWeight: "900" }
});
