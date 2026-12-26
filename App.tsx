import { mount, Text, View } from "nsh";
import { A2UI_PROTOCOL_VERSION } from "./src/index";

function App() {
  return (
    <View>
      <Text>{`a2ui-nsh ${A2UI_PROTOCOL_VERSION}`}</Text>
    </View>
  );
}

mount(App);
