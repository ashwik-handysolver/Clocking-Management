import { useTheme } from "../../hooks/useTheme";
import { Segmented } from "../admin/AdminPage";
import { Row } from "./parts";

/** Remembered in this browser. */
export default function AppearanceSection() {
  const { dark, toggle } = useTheme();
  return (
    <Row label="Theme">
      <Segmented
        size="sm"
        label="Theme"
        value={dark ? "dark" : "light"}
        onChange={(v) => (v === "dark") !== dark && toggle()}
        options={[
          ["light", "Light"],
          ["dark", "Dark"],
        ]}
      />
    </Row>
  );
}
