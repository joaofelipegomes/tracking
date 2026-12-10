import * as WebBrowser from 'expo-web-browser';

/** Abre uma página no navegador do app. */
export async function abrirLink(url: string) {
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch (e) {
    console.error('[link] não foi possível abrir', url, e);
  }
}
