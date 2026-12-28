/**
 * A2UI Basic Catalog v1 `Column` layout component on Native Shell (`nsh 0.10.0`).
 *
 * Arranges static or template-repeated child `ComponentNode`s vertically,
 * preserving surviving child view identity via `key={(child) => child.id}`.
 */

import {
  View,
  computed,
  effect,
  platform,
  type JSX,
  type ViewStyle,
} from "nsh";
import type { ComponentNode } from "../../core/resolver";
import {
  buildAccessibilitySnapshot,
  buildViewAccessibilityProps,
  mapAccessibilityRole,
  normalizeAccessibility,
  type AccessibilityOptions,
} from "../../renderer/accessibility";
import {
  unwrapNumber,
  weightStyle,
  type A2uiComponentProps,
} from "../../renderer/A2uiSurface";
import {
  extractChildNodes,
  mapAlign,
  mapJustify,
  type FlexDirection,
} from "./layout_helpers";

const CONTAINER_FLEX_DIRECTION: FlexDirection = "column";

export function BasicColumn(props: A2uiComponentProps): JSX.Element {
  const childrenProp = props.bridge.prop("children");
  const justifyProp = props.bridge.prop<string | undefined>("justify");
  const alignProp = props.bridge.prop<string | undefined>("align");
  const weightProp = props.bridge.prop<number | undefined>("weight");

  const children = computed(() => extractChildNodes(childrenProp()));
  const isTerminal = platform.idiom === "terminal";
  // Measured on `nsh 0.11.1` (--target tui): two or more growing children of a
  // column split its whole height by weight, not only the space left over, so the
  // one with much content is cut (headless and web keep each at its content).
  // Then the children are drawn without their weight, at the height of their
  // content. Only that style changes, so no child is built again.
  const weightOf = (child: ComponentNode): unknown =>
    props.store.nodeBridge(child).prop("weight")();
  const dropWeights = computed(
    () =>
      children().filter((child) => (unwrapNumber(weightOf(child)) ?? 0) > 0)
        .length > 1,
  );
  const a11y = computed(() => normalizeAccessibility(props.bridge.accessibility()));
  const a11yOptions = computed<AccessibilityOptions>(() => ({
    defaultRole: mapAccessibilityRole(a11y().label !== undefined ? "group" : undefined),
  }));
  const a11yProps = computed(() =>
    buildViewAccessibilityProps(a11y(), a11yOptions()),
  );

  const containerStyle = computed<ViewStyle>(() => ({
    flexDirection: CONTAINER_FLEX_DIRECTION,
    justifyContent: mapJustify(justifyProp()),
    alignItems: mapAlign(alignProp()),
    gap: 8,
    ...weightStyle(weightProp()),
  }));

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

  return (
    <View
      testID={props.testId}
      style={containerStyle()}
      role={a11yProps().role}
      accessibilityLabel={a11yProps().accessibilityLabel}
      accessibilityDescription={a11yProps().accessibilityDescription}
      accessibilityElementsHidden={a11yProps().accessibilityElementsHidden}
      importantForAccessibility={a11yProps().importantForAccessibility}
      accessibilityLiveRegion={a11yProps().accessibilityLiveRegion}
    >
      <Each of={children()} key={(child) => child.id}>
        {(child) =>
          props.renderNode(
            child(),
            isTerminal
              ? {
                  weight: () =>
                    dropWeights() ? undefined : weightOf(child()),
                }
              : undefined,
          )
        }
      </Each>
    </View>
  );
}
