// Desktop-window helpers. In the SX AI desktop app (pywebview) the window itself goes full screen;
// in a normal browser the page uses the browser's full-screen mode.

declare global {
  interface Window {
    pywebview?: {
      api: {
        toggle_fullscreen: () => Promise<boolean>;
        is_fullscreen: () => Promise<boolean>;
        set_app_icon?: (id: string) => Promise<boolean>;
      };
    };
  }
}

/** True when the window/page is full screen. The desktop API appears shortly after load. */
export async function isFullscreen(): Promise<boolean> {
  for (let i = 0; i < 20 && !window.pywebview?.api?.is_fullscreen; i++) await new Promise((r) => setTimeout(r, 150));
  if (window.pywebview?.api?.is_fullscreen) return window.pywebview.api.is_fullscreen();
  return !!document.fullscreenElement;
}

export async function toggleFullscreen(): Promise<boolean> {
  if (window.pywebview?.api?.toggle_fullscreen) return window.pywebview.api.toggle_fullscreen();
  if (document.fullscreenElement) {
    await document.exitFullscreen();
    return false;
  }
  await document.documentElement.requestFullscreen();
  return true;
}

/** Interface scale. 0 = automatic: big screens (taller than 1000 px) get a larger UI so nothing looks tiny. */
export function computeUiScale(setting: number): number {
  if (setting > 0) return setting;
  const h = window.innerHeight;
  if (h <= 1000) return 1;
  let s = Math.min(1.75, h / 985); // ~985 CSS px tall = the whole dashboard without scrolling
  // keep at least 1280 CSS px of width so the dashboard never gets cramped
  s = Math.min(s, window.innerWidth / 1280);
  return Math.max(1, Math.round(s * 100) / 100);
}
/** In the desktop app: shows the chosen icon on the window, taskbar and desktop shortcut. */
export async function setAppIcon(id: string): Promise<boolean> {
  for (let i = 0; i < 20 && !window.pywebview?.api?.set_app_icon; i++) await new Promise((r) => setTimeout(r, 150));
  return window.pywebview?.api?.set_app_icon ? window.pywebview.api.set_app_icon(id) : false;
}
