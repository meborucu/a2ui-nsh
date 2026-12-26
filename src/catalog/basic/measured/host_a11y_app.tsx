/**
 * Headless app entry for the `nsh/base` component-host accessibility probe
 * (`host_a11y.test.tsx`): each host the Basic Catalog wraps, with a label and a
 * description, once alone and once described by another view; one host hidden
 * from accessibility; and a plain view with the same props.
 */

import { Text, View, mount, signal, type ViewRef } from "nsh";
import {
  Button,
  Checkbox,
  DatePicker,
  Radio,
  RadioGroup,
  Slider,
  Tab,
  Tabs,
  TextView,
  TimeField,
} from "nsh/base";

function Hosts(props: { prefix: string; describedBy: ViewRef | null }) {
  const a11y = (name: string) => ({
    testID: `${props.prefix}${name}`,
    accessibilityLabel: `${props.prefix}${name} label`,
    accessibilityDescription: "Own description",
  });
  return (
    <View testID={`${props.prefix}hosts`}>
      <Button {...a11y("button")} accessibilityDescribedBy={props.describedBy}>
        <Text>Child</Text>
      </Button>
      <Checkbox
        {...a11y("checkbox")}
        accessibilityDescribedBy={props.describedBy}
      >
        <Text>Child</Text>
      </Checkbox>
      <Slider
        {...a11y("slider")}
        value={3}
        accessibilityDescribedBy={props.describedBy}
      />
      <DatePicker
        {...a11y("date")}
        value="2026-01-02"
        trigger={<Text>2026-01-02</Text>}
        accessibilityDescribedBy={props.describedBy}
      />
      <TimeField
        {...a11y("time")}
        value="10:20"
        accessibilityDescribedBy={props.describedBy}
      />
      <RadioGroup
        {...a11y("radiogroup")}
        accessibilityDescribedBy={props.describedBy}
      >
        <Radio checked={true} accessibilityLabel={`${props.prefix}radio label`}>
          <Text>Child</Text>
        </Radio>
      </RadioGroup>
      <Tabs {...a11y("tabs")} accessibilityDescribedBy={props.describedBy}>
        <Tab selected={true}>
          <Text>Child</Text>
        </Tab>
      </Tabs>
      <TextView
        {...a11y("textview")}
        role="text"
        markdown="Child"
        accessibilityDescribedBy={props.describedBy}
      />
    </View>
  );
}

export function HostA11yProbe() {
  const errorRef = signal<ViewRef | null>(null);
  return (
    <View testID="root" role="group" accessibilityLabel="Root">
      <Hosts prefix="" describedBy={null} />
      <Hosts prefix="described-" describedBy={errorRef()} />
      <Button
        testID="hidden-host"
        accessibilityLabel="Hidden host label"
        accessibilityElementsHidden={true}
      >
        <Text>Hidden host child</Text>
      </Button>
      <Text
        testID="plain"
        accessibilityLabel="Plain label"
        accessibilityDescription="Plain description"
      >
        Plain child
      </Text>
      <View ref={(el) => errorRef.set(el)}>
        <Text>Error text</Text>
      </View>
    </View>
  );
}

mount(HostA11yProbe);
