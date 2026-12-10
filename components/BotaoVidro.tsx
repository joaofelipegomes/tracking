import { Pressable, StyleSheet, type StyleProp, type ViewStyle, type PressableProps } from 'react-native';

export type Props = Omit<PressableProps, 'style' | 'children' | 'onPress'> & {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  selecionado?: boolean;
  rotulo: string;
  simbolo: 'bookmark' | 'bookmark.fill' | 'checkmark.circle' | 'checkmark.circle.fill' | 'ellipsis';
  apenasIcone?: boolean;
  onPress: () => void;
};

/** Alternativa para plataformas sem controles SwiftUI. */
export function BotaoVidro(props: Props) {
  return (
    <Pressable onPress={props.onPress} disabled={props.disabled} accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.rotulo}
      accessibilityState={{ selected: props.selecionado, disabled: !!props.disabled }}
      style={({ pressed }) => [props.style, pressed && styles.pressionado]}>
      {props.children}
    </Pressable>
  );
}
const styles = StyleSheet.create({ pressionado: { opacity: 0.8 } });
