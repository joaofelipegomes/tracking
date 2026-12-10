import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type Theme } from 'expo-router';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { paletas, useCores, useEsquema, type Cores } from '@/constants/theme';
import { DATABASE_NAME, migrateDbIfNeeded } from '@/lib/db/migrations';
import { remoteAdapter } from '@/lib/sync/config';
import { sincronizar } from '@/lib/sync/engine';

/** Sincroniza ao abrir o app e ao voltar para ele. Não faz nada sem backend configurado. */
function SyncAutomatico() {
  const db = useSQLiteContext();

  useEffect(() => {
    const remote = remoteAdapter;
    if (!remote) return;

    const rodar = () =>
      sincronizar(db, remote).catch((e) => console.warn('[sync] falhou, tenta depois:', e));

    rodar();
    const sub = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') rodar();
    });
    return () => sub.remove();
  }, [db]);

  return null;
}

/** Tema da navegação com as cores do app: evita flashes brancos no modo escuro. */
function temaDaNavegacao(base: Theme, cores: Cores): Theme {
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: cores.primaria,
      background: cores.fundo,
      card: cores.fundo,
      text: cores.texto,
      border: cores.borda,
    },
  };
}

const TEMAS = {
  claro: temaDaNavegacao(DefaultTheme, paletas.claro),
  escuro: temaDaNavegacao(DarkTheme, paletas.escuro),
};

export default function RootLayout() {
  const cores = useCores();
  const esquema = useEsquema();
  return (
    <ThemeProvider value={TEMAS[esquema]}>
      <SafeAreaProvider>
        <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDbIfNeeded}>
          <SyncAutomatico />
          <StatusBar style="auto" />
          <Stack
            screenOptions={{
              headerTintColor: cores.primaria,
              headerTitleStyle: { color: cores.texto },
              // iOS: cabeçalho transparente, o conteúdo rola por baixo (o sistema aplica
              // o efeito de vidro e o espaçamento nas telas com ScrollView "automatic").
              // Android: cabeçalho sólido na cor do fundo.
              ...(Platform.OS === 'ios'
                ? { headerTransparent: true }
                : { headerStyle: { backgroundColor: cores.fundo } }),
              headerShadowVisible: false,
              contentStyle: { backgroundColor: cores.fundo },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen
              name="item/[id]"
              options={{ title: '', headerTransparent: true, headerTintColor: '#FFFFFF', headerBackButtonDisplayMode: 'minimal', contentStyle: { backgroundColor: '#111C17' } }}
            />
            <Stack.Screen
              name="categoria/[id]"
              options={{ headerLargeTitle: true, headerLargeTitleShadowVisible: false }}
            />
            <Stack.Screen name="perfil" options={{ title: 'Perfil', presentation: 'modal' }} />
          </Stack>
        </SQLiteProvider>
      </SafeAreaProvider>
    </ThemeProvider>
  );
}
