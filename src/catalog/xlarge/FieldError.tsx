import { Text, type JSX } from "nsh";
import { useLiveRegionAnnouncement } from "../../renderer/accessibility";

export function FieldError(props: {
  readonly testId: string;
  readonly message: string;
  readonly announce?: (message: string) => void;
}): JSX.Element {
  if (props.announce !== undefined) {
    useLiveRegionAnnouncement(() => ({ live: "assertive" }), () => props.message, props.announce);
  }
  return (
    <Text
      testID={props.testId}
      role="alert"
      accessibilityLiveRegion={props.announce ? "assertive" : undefined}
      class="text-xs text-destructive"
    >
      {props.message}
    </Text>
  );
}
