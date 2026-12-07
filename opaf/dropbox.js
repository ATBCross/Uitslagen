// ATB Opgaan en afzakken - verbinding met Dropbox (dropbox.js)
// Aanmelden met PKCE (geen geheime sleutel in de app). Twee manieren:
//  - in de browser: doorsturen naar Dropbox en terug (redirect);
//  - als app op het startscherm (iPhone/Android): Dropbox toont een code die je in de app plakt. Een app op het
//    startscherm heeft op de iPhone een eigen opslag; doorsturen zou in Safari terechtkomen in plaats van in de app.
// Lezen en schrijven gebeurt rechtstreeks in de Dropbox-map van ATB Timing, zoals de laptops het doen.
(function () {
  'use strict';
  const CFG = window.OPAF_CONFIG;
  const API = 'https://api.dropboxapi.com/2/', CONTENT = 'https://content.dropboxapi.com/2/';
  const OPSLAG = 'opaf-dropbox', PKCE = 'opaf-pkce';
  const lees = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const bewaar = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  class DropboxFout extends Error {
    constructor(bericht, soort, status) { super(bericht); this.soort = soort || ''; this.status = status || 0; }
  }

  const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  async function maakPkce() {
    const v = b64url(crypto.getRandomValues(new Uint8Array(48)));
    const c = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));
    return { verifier: v, challenge: c, state: b64url(crypto.getRandomValues(new Uint8Array(12))) };
  }
  const isStartscherm = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const terugAdres = () => location.origin + location.pathname;

  // ---- aanmelden
  async function aanmeldAdres(metCode) {
    if (!CFG.DROPBOX_APP_KEY) throw new DropboxFout('De Dropbox-app is nog niet ingesteld (DROPBOX_APP_KEY in config.js). Zie LEESMIJ.txt.', 'config');
    const p = await maakPkce();
    const code = metCode ?? isStartscherm();
    bewaar(PKCE, { verifier: p.verifier, state: p.state, code, redirect: code ? null : terugAdres() });
    const q = new URLSearchParams({ client_id: CFG.DROPBOX_APP_KEY, response_type: 'code', code_challenge: p.challenge, code_challenge_method: 'S256',
                                    token_access_type: 'offline', state: p.state });
    if (!code) q.set('redirect_uri', terugAdres());
    return 'https://www.dropbox.com/oauth2/authorize?' + q.toString();
  }
  async function wisselCode(code) {
    const p = lees(PKCE);
    if (!p) throw new DropboxFout('Start het aanmelden opnieuw (knop Aanmelden met Dropbox).', 'auth');
    const f = new URLSearchParams({ code: code.trim(), grant_type: 'authorization_code', code_verifier: p.verifier, client_id: CFG.DROPBOX_APP_KEY });
    if (p.redirect) f.set('redirect_uri', p.redirect);
    const r = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', body: f });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) throw new DropboxFout('Aanmelden lukte niet: ' + (j.error_description || j.error || r.status) + '. Probeer opnieuw; een code is maar één keer en kort geldig.', 'auth', r.status);
    bewaar(PKCE, null);
    bewaar(OPSLAG, { refresh: j.refresh_token, access: j.access_token, tot: Date.now() + (j.expires_in || 14400) * 1000 - 60000 });
  }
  // terug van Dropbox (redirect)? -> code omwisselen en het adres opkuisen
  async function verwerkTerugkeer() {
    const q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error')) return false;
    const p = lees(PKCE);
    history.replaceState(null, '', terugAdres() + location.hash);
    if (q.has('error')) throw new DropboxFout('Aanmelden afgebroken: ' + (q.get('error_description') || q.get('error')), 'auth');
    if (!p || p.state !== q.get('state')) throw new DropboxFout('Aanmelden lukte niet (verlopen). Probeer opnieuw.', 'auth');
    await wisselCode(q.get('code'));
    return true;
  }
  const aangemeld = () => !!(lees(OPSLAG) || {}).refresh;
  async function afmelden() {
    const t = lees(OPSLAG);
    bewaar(OPSLAG, null); WORTEL = null;
    if (t && t.access) { try { await fetch(API + 'auth/token/revoke', { method: 'POST', headers: { Authorization: 'Bearer ' + t.access } }); } catch (e) {} }
  }
  async function sleutel(vernieuw) {
    const t = lees(OPSLAG);
    if (!t || !t.refresh) throw new DropboxFout('Niet aangemeld bij Dropbox.', 'auth');
    if (!vernieuw && t.access && Date.now() < t.tot) return t.access;
    const f = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: CFG.DROPBOX_APP_KEY });
    let r;
    try { r = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', body: f }); }
    catch (e) { throw new DropboxFout('Geen verbinding met Dropbox. Is er internet?', 'net'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) {
      if (r.status === 400 || r.status === 401) { bewaar(OPSLAG, null); throw new DropboxFout('De aanmelding bij Dropbox is verlopen of ingetrokken. Meld je opnieuw aan.', 'auth', r.status); }
      throw new DropboxFout('Dropbox antwoordt niet (' + r.status + '). Probeer later opnieuw.', 'net', r.status);
    }
    t.access = j.access_token; t.tot = Date.now() + (j.expires_in || 14400) * 1000 - 60000; bewaar(OPSLAG, t);
    return t.access;
  }

  // ---- oproepen (met één nieuwe poging na een verlopen sleutel)
  // Dropbox-API-Arg moet ASCII zijn: andere tekens als \uXXXX
  const argKop = o => JSON.stringify(o).replace(/[\u007f-￿]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  async function oproep(maak) {
    for (let poging = 0; poging < 2; poging++) {
      const tok = await sleutel(poging > 0);
      let r;
      try { r = await maak(tok); } catch (e) { throw new DropboxFout('Geen verbinding met Dropbox. Is er internet?', 'net'); }
      if (r.status === 401 && poging === 0) continue;
      if (r.status === 409) {
        const j = await r.json().catch(() => ({}));
        const s = String(j.error_summary || '');
        throw new DropboxFout(s, /not_found/.test(s) ? 'niet_gevonden' : /conflict/.test(s) ? 'conflict' : 'pad', 409);
      }
      if (r.status === 401) { throw new DropboxFout('De aanmelding bij Dropbox is verlopen. Meld je opnieuw aan.', 'auth', 401); }
      if (r.status === 403 || (r.status === 400 && /scope/i.test(await r.clone().text()))) throw new DropboxFout('De Dropbox-app mag dit niet (rechten). Kijk de rechten na in LEESMIJ.txt en meld je opnieuw aan.', 'rechten', r.status);
      if (r.status === 429) throw new DropboxFout('Dropbox vraagt even te wachten. Probeer binnen een minuut opnieuw.', 'net', 429);
      if (!r.ok) throw new DropboxFout('Dropbox gaf een fout (' + r.status + ').', 'net', r.status);
      return r;
    }
  }
  const rpc = (eind, arg) => oproep(tok => fetch(API + eind, { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
                                                               body: arg === null ? 'null' : JSON.stringify(arg) })).then(r => r.json());

  async function lijst(pad) {
    let j = await rpc('files/list_folder', { path: pad, limit: 2000 });
    const uit = [...j.entries];
    while (j.has_more) { j = await rpc('files/list_folder/continue', { cursor: j.cursor }); uit.push(...j.entries); }
    return uit;
  }
  // tekstbestand lezen -> { tekst, rev } of null als het niet bestaat
  async function leesTekst(pad) {
    try {
      const r = await oproep(tok => fetch(CONTENT + 'files/download', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Dropbox-API-Arg': argKop({ path: pad }) } }));
      const tekst = new TextDecoder('utf-8').decode(await r.arrayBuffer()).replace(/^﻿/, '');
      let rev = '';
      try { rev = JSON.parse(r.headers.get('Dropbox-API-Result') || '{}').rev || ''; } catch (e) {}
      if (!rev) { try { rev = (await rpc('files/get_metadata', { path: pad })).rev || ''; } catch (e) {} }
      return { tekst, rev };
    } catch (e) { if (e.soort === 'niet_gevonden') return null; throw e; }
  }
  // tekst schrijven (UTF-8 zonder BOM, zoals ATB Timing). rev = versie die we lazen (null = nieuw bestand).
  // Veranderde het bestand intussen (andere laptop of gsm), dan fout 'conflict' en wordt er niets overschreven.
  async function schrijfTekst(pad, tekst, rev) {
    const mode = rev ? { '.tag': 'update', update: rev } : (rev === undefined ? 'overwrite' : 'add');
    const r = await oproep(tok => fetch(CONTENT + 'files/upload', { method: 'POST',
      headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': argKop({ path: pad, mode, autorename: false, mute: true, strict_conflict: true }) },
      body: new Blob([new TextEncoder().encode(tekst)]) }));
    return (await r.json()).rev;
  }
  // Zoals Write-GedeeldBestand in ATB Timing: eerst de vorige inhoud als .bak, dan het bestand zelf.
  async function schrijfGedeeld(pad, tekst, vorige) {
    if (vorige && vorige.tekst) { try { await schrijfTekst(pad + '.bak', vorige.tekst, undefined); } catch (e) { if (e.soort === 'auth' || e.soort === 'net') throw e; } }
    return schrijfTekst(pad, tekst, vorige ? vorige.rev : null);
  }

  // ---- hoofdmap (eenmalig opzoeken, dan onthouden)
  let WORTEL = null;
  async function hoofdmap() {
    if (WORTEL) return WORTEL;
    const kandidaten = [...new Set([lees('opaf-hoofdmap'), CFG.HOOFDMAP, CFG.HOOFDMAP_NS].filter(Boolean))];
    let laatste = null;
    for (const k of kandidaten) {
      try { const l = await lijst(k); WORTEL = { pad: k, inhoud: l }; bewaar('opaf-hoofdmap', k); return WORTEL; }
      catch (e) { if (e.soort !== 'niet_gevonden' && e.soort !== 'pad') throw e; laatste = e; }
    }
    throw new DropboxFout('De map van ATB Timing (' + CFG.HOOFDMAP + ') is niet te vinden in deze Dropbox. Meld je aan met een Dropbox-account dat toegang heeft tot de gedeelde map ATB Cross.', 'niet_gevonden');
  }
  const pad = (...delen) => delen.join('/').replace(/\/+/g, '/').replace(/^ns:(\d+)\//, 'ns:$1/');
  function relatief(basis, rel) {
    const d = basis.split('/');
    for (const x of rel.split('/')) { if (x === '..') d.pop(); else if (x && x !== '.') d.push(x); }
    return d.join('/');
  }
  async function naam() {
    const v = lees('opaf-naam'); if (v) return v;
    try { const j = await rpc('users/get_current_account', null); const n = (j.name && j.name.display_name) || j.email || ''; bewaar('opaf-naam', n); return n; } catch (e) { return ''; }
  }

  window.Dbx = { DropboxFout, aanmeldAdres, wisselCode, verwerkTerugkeer, aangemeld, afmelden, isStartscherm, lijst, leesTekst, schrijfTekst, schrijfGedeeld, hoofdmap, pad, relatief, naam,
                 vergeetNaam: () => { bewaar('opaf-naam', null); bewaar('opaf-hoofdmap', null); } };
})();
