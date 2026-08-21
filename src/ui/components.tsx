import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { StyleProp, TextStyle, ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { COLORS, RADIUS, SPACE, TAP, TYPE } from "./theme";

/**
 * The shared component vocabulary.
 *
 * Kept small on purpose. Every component here exists because at least two
 * screens need it; anything used once stays in its screen.
 */

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export function Screen({
  children,
  scroll = true,
  footer,
}: {
  children: ReactNode;
  scroll?: boolean;
  footer?: ReactNode;
}) {
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled"
      // The owner may be on a slow phone; disabling the bounce removes a
      // frame-drop source without changing behaviour.
      alwaysBounceVertical={false}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={styles.scrollContent}>{children}</View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      {body}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Stack({ children, gap = SPACE.md }: { children: ReactNode; gap?: number }) {
  return <View style={{ gap }}>{children}</View>;
}

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

type TextProps = { children: ReactNode; style?: StyleProp<TextStyle> };

export const Display = ({ children, style }: TextProps) => (
  <Text style={[styles.display, style]}>{children}</Text>
);
export const Title = ({ children, style }: TextProps) => (
  <Text style={[styles.title, style]}>{children}</Text>
);
export const Subtitle = ({ children, style }: TextProps) => (
  <Text style={[styles.subtitle, style]}>{children}</Text>
);
export const Body = ({ children, style }: TextProps) => (
  <Text style={[styles.body, style]}>{children}</Text>
);
export const Caption = ({ children, style }: TextProps) => (
  <Text style={[styles.caption, style]}>{children}</Text>
);

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  busy = false,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "quiet";
  disabled?: boolean;
  busy?: boolean;
}) {
  const isDisabled = disabled || busy;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy }}
      accessibilityLabel={label}
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        variant === "primary" && styles.buttonPrimary,
        variant === "secondary" && styles.buttonSecondary,
        variant === "quiet" && styles.buttonQuiet,
        pressed && !isDisabled && styles.buttonPressed,
        isDisabled && styles.buttonDisabled,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={variant === "primary" ? COLORS.textInverse : COLORS.primary} />
      ) : (
        <Text
          style={[
            styles.buttonLabel,
            variant !== "primary" && { color: COLORS.primary },
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  hint,
  error,
  multiline = false,
  keyboardType = "default",
  autoCapitalize = "sentences",
  maxLength,
}: {
  label: string;
  value: string;
  onChangeText: (next: string) => void;
  placeholder?: string;
  hint?: string;
  error?: string | null;
  multiline?: boolean;
  keyboardType?: "default" | "email-address" | "number-pad";
  autoCapitalize?: "none" | "sentences" | "words";
  maxLength?: number;
}) {
  return (
    <View style={{ gap: SPACE.xs }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={[styles.input, multiline && styles.inputMultiline, Boolean(error) && styles.inputError]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={COLORS.textMuted}
        multiline={multiline}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        maxLength={maxLength}
        accessibilityLabel={label}
        accessibilityHint={hint}
      />
      {hint && !error ? <Caption>{hint}</Caption> : null}
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

/**
 * A large, single-tap choice. Used for every question in onboarding, because
 * tapping one of three big targets beats typing on a cracked screen.
 */
export function ChoiceRow({
  title,
  description,
  selected,
  onPress,
  trailing,
}: {
  title: string;
  description?: string;
  selected?: boolean;
  onPress: () => void;
  trailing?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: Boolean(selected) }}
      accessibilityLabel={title}
      accessibilityHint={description}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choice,
        selected && styles.choiceSelected,
        pressed && styles.choicePressed,
      ]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.choiceTitle, selected && { color: COLORS.primary }]}>{title}</Text>
        {description ? <Text style={styles.choiceDescription}>{description}</Text> : null}
      </View>
      {trailing}
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Feedback
// ---------------------------------------------------------------------------

export type BannerTone = "info" | "warning" | "danger" | "success";

/**
 * Carries every honest caveat in the product: unverified reference data, an
 * unresolved barangay, an offline write. Always paired with words — the tone
 * colour is reinforcement, never the message itself.
 */
export function Banner({
  tone = "info",
  title,
  children,
}: {
  tone?: BannerTone;
  title?: string;
  children: ReactNode;
}) {
  const toneStyle = {
    info: { bg: COLORS.infoSoft, fg: COLORS.progress },
    warning: { bg: COLORS.warnSoft, fg: COLORS.attention },
    danger: { bg: COLORS.dangerSoft, fg: COLORS.danger },
    success: { bg: COLORS.primarySoft, fg: COLORS.primary },
  }[tone];

  return (
    <View
      accessibilityRole="alert"
      style={[styles.banner, { backgroundColor: toneStyle.bg, borderColor: toneStyle.fg }]}
    >
      {title ? <Text style={[styles.bannerTitle, { color: toneStyle.fg }]}>{title}</Text> : null}
      <Text style={styles.bannerBody}>{children}</Text>
    </View>
  );
}

export function StatusPill({ label, tone }: { label: string; tone: keyof typeof PILL_TONES }) {
  return (
    <View style={[styles.pill, { backgroundColor: PILL_TONES[tone] }]}>
      <Text style={styles.pillLabel}>{label}</Text>
    </View>
  );
}

const PILL_TONES = {
  ready: COLORS.ready,
  progress: COLORS.progress,
  attention: COLORS.attention,
  unknown: COLORS.unknown,
} as const;

export function Loading({ label = "Loading..." }: { label?: string }) {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={COLORS.primary} size="large" />
      <Caption>{label}</Caption>
    </View>
  );
}

/** Progress through onboarding. Dots rather than a percentage, since the
 *  number of remaining questions is adaptive and a bar would lie about it. */
export function StepDots({ total, current }: { total: number; current: number }) {
  return (
    <View
      style={styles.dots}
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${current} of ${total}`}
    >
      {Array.from({ length: total }, (_, index) => (
        <View
          key={index}
          style={[styles.dot, index < current && { backgroundColor: COLORS.primary }]}
        />
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  scrollContent: { padding: SPACE.md, gap: SPACE.md, paddingBottom: SPACE.xl },
  footer: {
    padding: SPACE.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.surface,
    gap: SPACE.sm,
  },

  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACE.md,
    gap: SPACE.sm,
  },

  display: { ...TYPE.display, color: COLORS.text },
  title: { ...TYPE.title, color: COLORS.text },
  subtitle: { ...TYPE.subtitle, color: COLORS.text },
  body: { ...TYPE.body, color: COLORS.text },
  caption: { ...TYPE.caption, color: COLORS.textMuted },

  button: {
    minHeight: TAP.min,
    borderRadius: RADIUS.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACE.md,
  },
  buttonPrimary: { backgroundColor: COLORS.primary },
  buttonSecondary: { backgroundColor: COLORS.primarySoft },
  buttonQuiet: { backgroundColor: "transparent" },
  buttonPressed: { opacity: 0.85 },
  buttonDisabled: { opacity: 0.45 },
  buttonLabel: { ...TYPE.subtitle, color: COLORS.textInverse, textAlign: "center" },

  fieldLabel: { ...TYPE.label, color: COLORS.text },
  input: {
    minHeight: TAP.min,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACE.md,
    paddingVertical: SPACE.sm,
    ...TYPE.body,
    color: COLORS.text,
  },
  inputMultiline: { minHeight: 110, textAlignVertical: "top" },
  inputError: { borderColor: COLORS.danger },
  fieldError: { ...TYPE.caption, color: COLORS.danger },

  choice: {
    minHeight: TAP.min + 8,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE.sm,
    backgroundColor: COLORS.surface,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingHorizontal: SPACE.md,
    paddingVertical: SPACE.sm,
  },
  choiceSelected: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  choicePressed: { opacity: 0.85 },
  choiceTitle: { ...TYPE.subtitle, color: COLORS.text },
  choiceDescription: { ...TYPE.caption, color: COLORS.textMuted },

  banner: {
    borderWidth: 1,
    borderLeftWidth: 4,
    borderRadius: RADIUS.md,
    padding: SPACE.md,
    gap: SPACE.xs,
  },
  bannerTitle: { ...TYPE.label },
  bannerBody: { ...TYPE.caption, color: COLORS.text },

  pill: {
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACE.sm,
    paddingVertical: 3,
    alignSelf: "flex-start",
  },
  pillLabel: { fontSize: 12, lineHeight: 16, fontWeight: "700", color: COLORS.textInverse },

  loading: { paddingVertical: SPACE.xl, alignItems: "center", gap: SPACE.sm },

  dots: { flexDirection: "row", gap: SPACE.xs, alignItems: "center" },
  dot: { width: 22, height: 5, borderRadius: 3, backgroundColor: COLORS.border },
});
