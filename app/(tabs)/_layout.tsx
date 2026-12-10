import { NativeTabs } from 'expo-router/native-tabs';

import { useCores } from '@/constants/theme';

/**
 * Barra de abas nativa: Liquid Glass no iOS 26+, barra Material no Android.
 * Ícones: SF Symbols no iOS (sf) e Material Symbols no Android (md).
 * No iOS 26+ o sistema desenha o fundo da barra: backgroundColor só vale no Android e iOS antigo.
 */
export default function TabsLayout() {
  const cores = useCores();
  return (
    <NativeTabs
      tintColor={cores.primaria}
      iconColor={{ default: cores.textoSuave, selected: cores.primaria }}
      labelStyle={{
        default: { color: cores.textoSuave },
        selected: { color: cores.primaria },
      }}
      backgroundColor={cores.superficie}
      indicatorColor={cores.primariaSuave}
      minimizeBehavior="onScrollDown"
    >
      <NativeTabs.Trigger name="index" contentStyle={{ backgroundColor: cores.fundo }}>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'books.vertical', selected: 'books.vertical.fill' }}
          md="shelves"
        />
        <NativeTabs.Trigger.Label>Estante</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="buscar" contentStyle={{ backgroundColor: cores.fundo }}>
        <NativeTabs.Trigger.Icon sf="magnifyingglass" md="search" />
        <NativeTabs.Trigger.Label>Buscar</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
