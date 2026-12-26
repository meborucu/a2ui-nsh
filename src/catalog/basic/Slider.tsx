/**
 * A2UI Basic Catalog v1 `Slider` component on Native Shell (`nsh 0.10.0`).
 *
 * Wraps `nsh/base` `<Slider>` with A2UI `min` (default `0`), `max`, two-way
 * `DynamicNumber` `value`, division-count `steps` translation (`step = (max - min) / steps`,
 * or continuous `step={0}` when omitted), optional `label`, `weight`,
 * `Checkable` `@checks` via `ValidationFeedback`, and full `@accessibility`
 * plumbing on the slider and an outer `<View>` container.
 */

import {
  Text,
  View,
  computed,
  effect,
  signal,
  type JSX,
  type ViewRef,
} from "nsh";
import { Slider, type SliderValue } from "nsh/base";
import {
  buildAccessibilitySnapshot,
  buildViewAccessibilityProps,
  mapAccessibilityRole,
  normalizeAccessibility,
  resolveEffectiveLabel,
  useLiveRegionAnnouncement,
  type AccessibilityOptions,
} from "../../renderer/accessibility";
import {
  unwrapNumber,
  unwrapString,
  weightStyle,
  type A2uiComponentProps,
} from "../../renderer/A2uiSurface";
import {
  ValidationFeedback,
  extractCheckableState,
  writeBinding,
} from "./validation_feedback";

export interface SliderBounds {
  readonly min: number;
  readonly max: number;
}

/**
 * Resolves valid finite `[min, max]` bounds for an A2UI `Slider`.
 * Defaults `min` to `0` and ensures `max >= min`.
 */
export function resolveSliderBounds(
  minRaw: unknown,
  maxRaw: unknown,
): SliderBounds {
  const min =
    typeof minRaw === "number" && Number.isFinite(minRaw) ? minRaw : 0;
  const maxCandidate =
    typeof maxRaw === "number" && Number.isFinite(maxRaw)
      ? maxRaw
      : Math.max(min, 100);
  const max = maxCandidate >= min ? maxCandidate : min;
  return { min, max };
}

/**
 * A2UI v1 `steps` is `integer, minimum: 1`: returns it when it is one, else
 * `undefined`, so `0`, negatives, fractions, `NaN` and infinities read as omitted.
 */
function sliderDivisions(stepsRaw: unknown): number | undefined {
  return Number.isInteger(stepsRaw) && (stepsRaw as number) >= 1
    ? (stepsRaw as number)
    : undefined;
}

/**
 * Translates A2UI's division count `steps` (integer >= 1) into `nsh/base`'s
 * `step` increment (`(max - min) / steps`). Returns `0` (continuous in
 * `nsh/base`) when `steps` is omitted or not an integer >= 1, or when `max <= min`.
 */
export function resolveSliderStep(
  min: number,
  max: number,
  stepsRaw: unknown,
): number {
  const divisions = sliderDivisions(stepsRaw);
  if (divisions === undefined || max <= min) {
    return 0;
  }
  return (max - min) / divisions;
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

function cleanFloat(value: number): number {
  const rounded = Number(value.toPrecision(12));
  return normalizeZero(rounded);
}

/**
 * Clamps `rawValue` to `[min, max]` and, when discrete `steps >= 1` is given,
 * snaps to the nearest division `min + k * ((max - min) / steps)`.
 */
export function clampAndSnapSliderValue(
  rawValue: number,
  min: number,
  max: number,
  stepsRaw: unknown,
): number {
  if (!Number.isFinite(rawValue)) {
    return normalizeZero(min);
  }
  const clamped = Math.min(max, Math.max(min, rawValue));
  const step = resolveSliderStep(min, max, stepsRaw);
  if (step <= 0 || max <= min) {
    return normalizeZero(clamped);
  }
  const divisions = sliderDivisions(stepsRaw) as number;
  const index = Math.min(
    divisions,
    Math.max(0, Math.round((clamped - min) / step)),
  );
  if (index === 0) {
    return normalizeZero(min);
  }
  if (index === divisions) {
    return normalizeZero(max);
  }
  const snapped = min + index * step;
  return Math.min(max, Math.max(min, cleanFloat(snapped)));
}

/** The number an `nsh/base` `Slider` event reports: its value, or a range's end. */
export function sliderEventNumber(value: SliderValue): number {
  return Array.isArray(value) ? value[1] : value;
}

/** The `nsh/base` `Slider` handlers `BasicSlider` sets. */
export interface SliderValueHandlers {
  readonly onChange: (event: { value: SliderValue }) => void;
  readonly onChangeEnd: (event: { value: SliderValue }) => void;
}

/**
 * Builds `nsh/base` `Slider` handlers that pass every value the slider
 * reports to `onValue`, from `onChange` and from `onChangeEnd`.
 * Measured on nsh 0.10.0 (138a434), `--target web`: a drag on the slider
 * reaches `onChangeEnd` with the released value but never `onChange`
 * (headless, both fire), so a bound value written only from `onChange`
 * never changes there.
 */
export function sliderValueHandlers(
  onValue: (raw: number) => void,
): SliderValueHandlers {
  const report = (event: { value: SliderValue }): void => {
    onValue(sliderEventNumber(event.value));
  };
  return { onChange: report, onChangeEnd: report };
}

/** Formats a slider value concisely for display without trailing zeroes. */
export function formatSliderDisplayValue(value: number): string {
  if (!Number.isFinite(value)) {
    return "0";
  }
  const normalized = normalizeZero(value);
  if (Number.isInteger(normalized)) {
    return String(normalized);
  }
  const fixed = normalized.toFixed(4).replace(/\.?0+$/, "");
  return fixed === "-0" ? "0" : fixed;
}

export function BasicSlider(props: A2uiComponentProps): JSX.Element {
  const labelProp = props.bridge.prop("label");
  const minProp = props.bridge.prop("min");
  const maxProp = props.bridge.prop("max");
  const valueProp = props.bridge.prop("value");
  const stepsProp = props.bridge.prop("steps");
  const weightProp = props.bridge.prop<number | undefined>("weight");
  const isValidProp = props.bridge.prop<boolean | undefined>("isValid");
  const validationErrorsProp = props.bridge.prop("validationErrors");
  const validationResultsProp = props.bridge.prop("validationResults");

  const feedbackRef = signal<ViewRef | null>(null);

  const labelText = computed(() => unwrapString(labelProp()));
  const bounds = computed(() =>
    resolveSliderBounds(unwrapNumber(minProp()), unwrapNumber(maxProp())),
  );
  const stepsRaw = computed(() => unwrapNumber(stepsProp()));
  const stepValue = computed(() => {
    const b = bounds();
    return resolveSliderStep(b.min, b.max, stepsRaw());
  });
  const currentValue = computed(() => {
    const b = bounds();
    const raw = unwrapNumber(valueProp());
    if (raw === undefined) {
      return normalizeZero(b.min);
    }
    return normalizeZero(Math.min(b.max, Math.max(b.min, raw)));
  });
  const formattedValue = computed(() =>
    formatSliderDisplayValue(currentValue()),
  );

  const checkState = computed(() =>
    extractCheckableState(
      isValidProp(),
      validationErrorsProp(),
      validationResultsProp(),
    ),
  );

  const a11y = computed(() =>
    normalizeAccessibility(props.bridge.accessibility()),
  );
  const a11yOptions = computed<AccessibilityOptions>(() => ({
    defaultRole: mapAccessibilityRole("adjustable"),
    fallbackLabel: labelText().length > 0 ? labelText() : undefined,
  }));
  const effectiveLabel = computed(() =>
    resolveEffectiveLabel(a11y(), a11yOptions().fallbackLabel),
  );
  const a11yProps = computed(() =>
    buildViewAccessibilityProps(a11y(), a11yOptions()),
  );

  useLiveRegionAnnouncement(a11y, () =>
    labelText().length > 0
      ? `${labelText()} ${formattedValue()}`
      : formattedValue(),
  );

  if (props.onAccessibilitySnapshot) {
    const report = props.onAccessibilitySnapshot;
    effect(() => {
      report(
        props.node.componentId,
        props.node.instanceId,
        buildAccessibilitySnapshot(a11y(), a11yOptions()),
      );
    });
  }

  const rangeClass = computed(() =>
    checkState().isInvalid
      ? "rounded-full bg-destructive"
      : "rounded-full bg-primary",
  );
  const thumbClass = computed(() =>
    checkState().isInvalid
      ? "size-5 rounded-full border-2 border-destructive bg-background focus-visible:outline-2"
      : "size-5 rounded-full border-2 border-primary bg-background focus-visible:outline-2",
  );

  return (
    // Outer View carries `hidden` and the live region, which cover the slider
    // and its feedback, and `weight`. `description` and `invalid` stay here too:
    // `nsh/base` `Slider` puts them on its own outer box, not on the adjustable
    // node (`measured/host_a11y.test.tsx`).
    <View
      testID={`${props.testId}:container`}
      class="w-full gap-1"
      style={weightStyle(weightProp())}
      role={a11y().live === "assertive" ? "alert" : undefined}
      accessibilityDescription={a11yProps().accessibilityDescription}
      accessibilityElementsHidden={a11yProps().accessibilityElementsHidden}
      importantForAccessibility={a11yProps().importantForAccessibility}
      accessibilityState={
        checkState().isInvalid ? { invalid: true } : undefined
      }
      accessibilityLiveRegion={a11yProps().accessibilityLiveRegion}
    >
      <View class="flex-row items-center justify-between gap-2">
        <If when={labelText().length > 0}>
          <Text
            testID={`${props.testId}:label`}
            class={
              checkState().isInvalid
                ? "text-sm font-medium text-destructive"
                : "text-sm font-medium text-foreground"
            }
          >
            {labelText()}
          </Text>
        </If>
        <Text
          testID={`${props.testId}:value`}
          class="text-xs text-muted-foreground"
        >
          {formattedValue()}
        </Text>
      </View>

      <Slider
        testID={props.testId}
        min={bounds().min}
        max={bounds().max}
        step={stepValue()}
        value={currentValue()}
        accessibilityLabel={effectiveLabel() ?? null}
        accessibilityDescribedBy={
          checkState().results.length > 0 ? feedbackRef() : null
        }
        class="w-full"
        trackClass="h-10 w-full justify-center"
        indicatorClass="h-2 w-full rounded-full bg-muted"
        rangeClass={rangeClass()}
        thumbClass={thumbClass()}
        {...sliderValueHandlers((raw) => {
          const b = bounds();
          const next = clampAndSnapSliderValue(raw, b.min, b.max, stepsRaw());
          // onChangeEnd repeats the last onChange value where both fire.
          if (next !== unwrapNumber(valueProp())) {
            writeBinding(valueProp(), next, props.store.surface);
          }
        })}
      />

      <ValidationFeedback
        testId={`${props.testId}:checks`}
        results={checkState().results}
        ref={(el) => feedbackRef.set(el)}
      />
    </View>
  );
}
