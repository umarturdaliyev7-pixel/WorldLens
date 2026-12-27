import { useEffect, useMemo, useRef, type ComponentRef } from "react";
import { StyleSheet, View, type GestureResponderEvent, type ViewProps } from "react-native";
import { Touch, type Touched } from "@/gl/touch";

/** A clear pane over a drawing that turns fingers into movements. */
export function Fingers({ does, ...rest }: { does: Touched } & ViewProps) {
  const pane = useRef<ComponentRef<typeof View>>(null);
  const corner = useRef({ x: 0, y: 0 });
  const latest = useRef(does);
  useEffect(() => {
    latest.current = does;
  });
  const touch = useMemo(
    () =>
      new Touch({
        hold: () => latest.current.hold(),
        drag: (...a) => latest.current.drag(...a),
        pinch: (...a) => latest.current.pinch(...a),
        fling: (...a) => latest.current.fling(...a),
        tap: (...a) => latest.current.tap(...a),
        doubleTap: (...a) => latest.current.doubleTap(...a),
      }),
    [],
  );
  useEffect(() => () => touch.close(), [touch]);
  const measure = () => pane.current?.measureInWindow((x, y) => (corner.current = { x, y }));
  const read = ({ nativeEvent: e }: GestureResponderEvent) =>
    touch.set(
      (e.touches ?? []).map((t) => ({ id: t.identifier, x: t.pageX - corner.current.x, y: t.pageY - corner.current.y })),
      e.timestamp,
    );
  return (
    <View
      ref={pane}
      onLayout={measure}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderStart={read}
      onResponderMove={read}
      onResponderEnd={read}
      onResponderTerminate={(e) => touch.set([], e.nativeEvent.timestamp)}
      style={StyleSheet.absoluteFill}
      {...rest}
    />
  );
}
