import { Button, Host } from '@expo/ui/swift-ui';
import { buttonBorderShape, buttonStyle, controlSize, disabled as desabilitado, labelStyle, tint } from '@expo/ui/swift-ui/modifiers';
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { Props } from './BotaoVidro';

/** O próprio Button SwiftUI desenha e anima o vidro, sem Pressable ou sobreposição. */
export function BotaoVidro({ rotulo, simbolo, apenasIcone = false, selecionado = false, onPress, disabled }: Props) {
  const vidro = isGlassEffectAPIAvailable() && isLiquidGlassAvailable();
  return (
    <Host matchContents colorScheme="dark">
      <Button label={rotulo} systemImage={simbolo} onPress={onPress}
        modifiers={[
          buttonStyle(vidro ? (selecionado ? 'glassProminent' : 'glass') : (selecionado ? 'borderedProminent' : 'bordered')),
          buttonBorderShape(apenasIcone ? 'circle' : 'capsule'),
          controlSize('large'),
          desabilitado(!!disabled),
          tint('#FFFFFF'),
          ...(apenasIcone ? [labelStyle('iconOnly')] : []),
        ]}
      />
    </Host>
  );
}
