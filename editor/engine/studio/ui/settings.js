// M27: the Settings page (#/settings). Optional cloud services: one switch each, all off by default. Local always works.
// The page never sees a key: the server only says whether the key's environment variable is set.
import { api, toast, esc } from './ui.js';

export async function settingsPage(P) {
  P.innerHTML = '<div class="empty">Loading settings…</div>';
  let rows;
  try { rows = (await api('GET', '/api/services')).services; } catch (e) { P.innerHTML = `<div class="empty">Could not load the settings: ${esc(e.message)}</div>`; return; }
  const chip = (x) => `<span class="svc-chip ${!x.on ? 'off' : x.key ? 'ok' : 'warn'}">${esc(x.state)}</span>`;
  P.innerHTML = `<div class="page-head"><div><h1>Settings</h1><div class="sub">Benefic edits on this PC by default, and nothing leaves it. Switch on a cloud service only if you want what it adds.</div></div></div>
    <section class="svc-sec"><h2>Optional cloud services</h2>
      <div class="svc-list">${rows.map((x) => `
        <div class="svc" data-id="${esc(x.id)}">
          <label class="svc-switch" title="${x.on ? 'Switch off' : 'Switch on'}"><input type="checkbox" ${x.on ? 'checked' : ''}><span></span></label>
          <div class="svc-body">
            <div class="svc-top"><b>${esc(x.label)}</b> ${chip(x)} <span class="svc-cost">${x.paid ? `about $${x.usdPerHour} per hour of audio` : 'free tier'}</span></div>
            <div class="svc-what">Adds: ${esc(x.gives)}. Used for: ${esc(x.uses.join(', '))}. When off: ${esc(x.local)}.</div>
            ${x.on ? `<div class="svc-privacy">On: ${esc(x.privacy)}.</div>` : ''}
            ${x.on && !x.key ? `<div class="svc-key">Key not found. In your own terminal run <code class="mono">setx ${esc(x.env)} &lt;your key&gt;</code>, then restart Claude Code and the Studio (${esc(x.keyTip)}). Until then Benefic uses ${esc(x.local)}. Never paste a key into the chat.</div>` : ''}
          </div>
        </div>`).join('')}</div>
      <p class="svc-note">Paid calls over $0.25 stop and ask first (Claude says the estimate). A service that fails falls back to the local way and the report says why.</p>
    </section>`;
  P.querySelectorAll('.svc input[type=checkbox]').forEach((cb) => cb.addEventListener('change', async () => {
    const id = cb.closest('.svc').dataset.id;
    try { const r = await api('POST', '/api/services', { id, on: cb.checked }); toast(`${r.service.label}: ${r.service.state}`); settingsPage(P); }
    catch (e) { cb.checked = !cb.checked; toast(`Could not change it: ${e.message}`, null, { err: true }); }
  }));
}
