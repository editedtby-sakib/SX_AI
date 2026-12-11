import { useEffect, useState } from "react";
import { api, PHONE_TOKEN_KEY } from "../../services/api";

/** One-time setup so the iPhone allows the microphone: install SX AI's certificate, then open the secure page.
 *  The page checks by itself whether the iPhone trusts the certificate yet (it tries to load a tiny public
 *  image from the secure address), so the secure link is only offered once it will open without a warning. */
const ANDROID = /Android/i.test(navigator.userAgent);

export function TalkSetup({ onClose }: { onClose: () => void }) {
  const [port, setPort] = useState<number | null>(null);
  const [trusted, setTrusted] = useState<boolean | null>(null);
  useEffect(() => { void api.phoneHello().then((h) => setPort(h.https_port)).catch(() => setPort(null)); }, []);
  useEffect(() => {
    if (!port) return;
    const test = () => {
      const img = new Image();
      img.onload = () => setTrusted(true);
      img.onerror = () => setTrusted(false);
      img.src = `https://${location.hostname}:${port}/favicon.svg?check=${Date.now()}`;
    };
    test();
    const t = setInterval(test, 3000);
    document.addEventListener("visibilitychange", test); // coming back from the Settings app
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", test); };
  }, [port]);
  const secure = port ? `https://${location.hostname}:${port}/phone#t=${encodeURIComponent(localStorage.getItem(PHONE_TOKEN_KEY) ?? "")}` : null;

  if (location.protocol === "https:") {
    return (
      <div className="ph-voicehelp" role="alert">
        <b>The microphone is not available</b>
        <p>{ANDROID
          ? "Allow the microphone: tap the lock / settings icon left of the address → Permissions → Microphone → Allow, then try again."
          : "Allow the microphone for this page: iPhone Settings → Apps → Safari → Microphone → Allow, then try again."}</p>
        <button className="ph-btn" onClick={onClose}>OK</button>
      </div>
    );
  }
  return (
    <div className="ph-voicehelp" role="alert">
      <b>One-time setup for talking (2 minutes)</b>
      <p>The phone only lets a page use the microphone on a secure link. Do this once:</p>
      <div className={`ph-check ${trusted ? "ok" : ""}`}>
        {trusted === null ? "Checking the phone…" : trusted ? "✓ The phone trusts SX AI. Tap the button below." : "✗ Not trusted yet — follow steps 1–3."}
      </div>
      {!trusted && ANDROID && (
        <ol>
          <li><a className="ph-btn ph-btn--link" href="/api/phone/ca.crt" download="SX-AI-Home-CA.crt">Get SX AI certificate</a>
            <br />It is saved in <b>Downloads</b>. (If Chrome asks, tap <b>Download</b>.)</li>
          <li>Open the phone <b>Settings</b> app and search for <b>“CA certificate”</b> (or: Security &amp; privacy → More
            security settings → Encryption &amp; credentials → Install a certificate → <b>CA certificate</b>).
            <br /><span className="ph-muted">Samsung: Settings → Security and privacy → Other security settings → Install from device storage → CA certificate.</span></li>
          <li>Tap <b>Install anyway</b>, unlock, pick <b>SX-AI-Home-CA.crt</b> from Downloads. Then come back to Chrome.</li>
        </ol>
      )}
      {!trusted && !ANDROID && (
        <ol>
          <li><a className="ph-btn ph-btn--link" href="/api/phone/ca.crt">Get SX AI certificate</a>
            <br />Tap <b>Allow</b>. When it says “Profile Downloaded”, tap <b>Close</b>.</li>
          <li>Leave Safari. Open the iPhone <b>Settings</b> app (grey gear). At the very top, under your name, tap
            <b> Profile Downloaded</b> → <b>Install</b> (top right) → passcode → <b>Install</b> → <b>Done</b>.
            <br /><span className="ph-muted">Not there? Settings → General → VPN &amp; Device Management → SX AI Home CA → Install.</span></li>
          <li>Settings → <b>General</b> → <b>About</b> → scroll to the bottom → <b>Certificate Trust Settings</b> →
            switch on <b>SX AI Home CA</b> → <b>Continue</b>. Then come back here.</li>
        </ol>
      )}
      {secure
        ? <a className={`ph-btn ph-btn--link ph-btn--big ${trusted ? "" : "is-off"}`} href={trusted ? secure : undefined}
            aria-disabled={!trusted}>{trusted ? "Open secure SX AI" : "Open secure SX AI (after step 3)"}</a>
        : <p>The secure link is not running on the PC: restart SX AI on the PC.</p>}
      <p className="ph-muted">{ANDROID
        ? <>On the secure page, tap Chrome's ⋮ menu → <b>Add to Home screen</b> (or Install app) and remove the old SX AI icon,
          so the Home screen app can talk too.</>
        : <>On the secure page, tap Share → <b>Add to Home Screen</b> and remove the old SX AI icon,
          so the Home Screen app can talk too.</>} The certificate was made on your PC and only works for your home
        network, never for real websites. Until then you can tap the 🎤 on the keyboard to dictate.</p>
      <button className="ph-btn ph-btn--ghost" onClick={onClose}>Later</button>
    </div>
  );
}

