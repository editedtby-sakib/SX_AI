import { useCallback, useEffect, useState } from "react";
import { Mic, QrCode, RotateCcw, ShieldCheck, Smartphone, Unlink } from "lucide-react";
import { api } from "../../services/api";
import type { PhoneStatus } from "../../services/api";
import { useApp } from "../../state/AppContext";
import { Toggle } from "../ui";

/** Settings → Phone Access: turn Wi-Fi access on/off and pair a phone with a QR code. */
export function PhoneAccess() {
  const { toast } = useApp();
  const [st, setSt] = useState<PhoneStatus | null>(null);
  const [qr, setQr] = useState<{ url: string; svg: string; code: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [cert, setCert] = useState<{ url: string; qr_svg: string; fingerprint: string | null } | null>(null);

  const load = useCallback(async () => {
    try { setSt(await api.phoneStatus()); } catch (e) { toast((e as Error).message, "error"); }
  }, [toast]);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  };

  if (!st) return <div className="skeleton" style={{ height: 160 }} />;

  return (
    <div className="phone-access">
      <div className="set-row">
        <div>
          <strong>Use SX AI from your phone</strong>
          <small>Talk or type to SX AI, today's tasks and live PC status, over your home Wi-Fi only.
            Off by default.</small>
        </div>
        <div className="set-control">
          <Toggle label="Phone access" checked={st.enabled} onChange={(v) => run(async () => {
            setSt(await api.phoneEnable(v));
            if (!v) setQr(null);
            toast(v ? "Phone access turned on. Restart SX AI to apply." : "Phone access turned off. Restart SX AI to apply.", "ok");
          })} />
        </div>
      </div>

      {st.restart_needed && (
        <div className="mic-warn">
          <RotateCcw size={18} />
          <div>
            <strong>Restart SX AI to apply</strong>
            Close the SX AI window and open it again from the Desktop icon.
            {st.enabled && <> The first time, Windows may ask whether Python may use the network: choose <b>Allow</b>.</>}
          </div>
        </div>
      )}

      {st.enabled && (
        <>
          <div className="set-row">
            <div>
              <strong>Pair a phone</strong>
              <small>{st.paired ? `A phone is paired (since ${st.paired_at?.replace("T", " ") ?? "earlier"}). Pairing again replaces it.`
                : "No phone paired yet."}</small>
            </div>
            <div className="set-control" style={{ gap: 8 }}>
              <button className="btn btn--primary" disabled={busy} onClick={() => run(async () => {
                const r = await api.phonePair();
                setQr({ url: r.url, svg: r.qr_svg, code: r.code });
                setSt(r);
              })}><QrCode size={16} /> {st.paired ? "Pair again" : "Pair a phone"}</button>
              {st.paired && (
                <button className="btn btn--ghost" disabled={busy} onClick={() => run(async () => {
                  setSt(await api.phoneRevoke());
                  setQr(null);
                  toast("Phone unpaired. Its link no longer works.", "ok");
                })}><Unlink size={16} /> Unpair</button>
              )}
            </div>
          </div>

          {qr && (
            <div className="phone-qr">
              {/* SVG produced by our own backend (segno), never by user content */}
              <div className="phone-qr-code" dangerouslySetInnerHTML={{ __html: qr.svg }} />
              <ol>
                <li>Connect the phone (iPhone or Android) to the same Wi-Fi as this PC.</li>
                <li>Open the phone <b>Camera</b> (Android: Camera or Google Lens), point it at this code and tap the link.</li>
                <li>To install it: iPhone Safari → <b>Share</b> (□↑) → <b>Add to Home Screen</b>.
                  Android Chrome → <b>⋮</b> → <b>Add to Home screen</b> / <b>Install app</b>.</li>
                <li>Open <b>SX AI</b> from the Home Screen and type the code below. Done — it stays connected.</li>
              </ol>
              <div className="phone-code" aria-label="Pairing code">
                <span>Code for the Home Screen app</span>
                <strong>{qr.code.slice(0, 3)} {qr.code.slice(3)}</strong>
                <small>Works for 10 minutes (in the browser and the Home Screen app).</small>
              </div>
              <p className="muted" style={{ fontSize: 12 }}>
                This code is a private key to your SX AI. Don't share a screenshot of it. It is shown only now; press
                "Pair again" to make a new one.
              </p>
            </div>
          )}

          <div className="set-row">
            <div>
              <strong><Smartphone size={15} /> Full control from phone</strong>
              <small>Off: the phone can chat, talk, see today's tasks and PC status. On: the paired phone can use
                every SX AI page (Dashboard, AI Chat, Agents, Settings…) like this PC. Phone Access itself
                (pairing, this switch) can only be changed here on the PC.</small>
            </div>
            <div className="set-control">
              <Toggle label="Full control from phone" checked={st.full_control} onChange={(v) => run(async () => {
                setSt(await api.phoneFullControl(v));
                toast(v ? "The phone can now use all of SX AI. Open the All tab on the phone." : "The phone is back to chat, tasks and status.", "ok");
              })} />
            </div>
          </div>

          <div className="set-row">
            <div>
              <strong><Mic size={15} /> Talk from the phone (iPhone / Android)</strong>
              <small>{st.https_ready
                ? "One-time setup: the iPhone only lets a page use its microphone over a secure link. Install SX AI's own certificate on the iPhone, then pair (again)."
                : "Restart SX AI once with phone access on to create the secure link."}</small>
            </div>
            <div className="set-control">
              <button className="btn btn--ghost" disabled={busy || !st.https_ready} onClick={() => run(async () => {
                setCert(cert ? null : await api.phoneCert());
              })}><ShieldCheck size={16} /> {cert ? "Hide setup" : "Show setup"}</button>
            </div>
          </div>

          {cert && (
            <div className="phone-qr">
              {/* SVG produced by our own backend (segno), never by user content */}
              <div className="phone-qr-code" dangerouslySetInnerHTML={{ __html: cert.qr_svg }} />
              <ol>
                <li><b>Android:</b> easier from the phone itself — open SX AI on the phone, tap <b>Talk to SX AI</b> and follow the Android steps shown there.</li>
                <li>iPhone: scan this code with the <b>Camera</b> and open the link. Tap <b>Allow</b> to download the profile.</li>
                <li>Open iPhone <b>Settings</b> → <b>Profile Downloaded</b> (top) → <b>Install</b> → enter your iPhone passcode → <b>Install</b>.</li>
                <li><b>Settings</b> → <b>General</b> → <b>About</b> → <b>Certificate Trust Settings</b> → turn on <b>SX AI Home CA</b>.</li>
                <li>In the SX AI phone app tap <b>Talk to SX AI</b> → <b>Open secure SX AI</b>, then Share → <b>Add to Home Screen</b> again.</li>
                <li>In the SX AI phone app tap <b>Talk to SX AI</b> and allow the microphone. Speak; SX AI answers out loud.</li>
              </ol>
              <p className="muted" style={{ fontSize: 12 }}>
                This certificate was made on this PC and only works for home-network addresses (192.168.x.x, 10.x.x.x),
                never for real websites. Its private key never leaves this PC. Check on the iPhone that the
                fingerprint starts with <code>{cert.fingerprint ?? "…"}</code>. You can remove it any time in
                Settings → General → VPN &amp; Device Management.
              </p>
            </div>
          )}

          <div className="privacy">
            <p><ShieldCheck size={14} /> <strong>Security:</strong> only a paired phone can connect{st.full_control ? ", and it can use every page (Phone Access itself stays PC-only)." : ", and only to chat, tasks and status. Settings, pairing and the log stay on the PC."}
              {" "}Every refused attempt is logged.</p>
            <p><Smartphone size={14} /> <strong>Address:</strong> <code>{st.lan_ip ?? "no network"}:{st.port}</code>
              {st.https_ready && <> · secure <code>https://{st.lan_ip}:{st.https_port}</code></>}
              {st.listening_on_network ? " · reachable on your Wi-Fi" : " · not reachable yet (restart needed)"}</p>
          </div>
        </>
      )}
    </div>
  );
}
