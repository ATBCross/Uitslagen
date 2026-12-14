// ATB Opgaan en afzakken - scherm (app.js)
// Zelfde venster als 'Opgaan en afzakken' in ATB Timing / ATB Renners, voor gsm en tablet.
// Rekenwerk: opaf.js. Dropbox: dropbox.js. Instellingen: config.js.
(function () {
  'use strict';
  const CFG = window.OPAF_CONFIG, O = window.OpAf, D = window.Dbx;
  const $ = id => document.getElementById(id);
  const app = $('app');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rnr = r => 'R' + String(r).padStart(2, '0');
  const fr = O.formatRonde;
  const datumKort = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ''); return m ? `${m[3]}/${m[2]}` : ''; };
  const datumLang = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  const pct = v => v === null || v === undefined || !isFinite(v) ? '' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1).replace('.', ',') + '%';
  const komma = (v, n = 1) => Number(v).toFixed(n).replace('.', ',');
  const lees = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } };
  const bewaar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  // ---- toestand
  const st = {
    seizoenen: [], seizoen: null, wed: [], uit: [], besl: null, bron: '', startAantal: 0, fout: '',
    r: 0, marge: O.STANDAARD_MARGE, minOp: O.STANDAARD_OPGESCHOVEN, topAan: false, topN: 10,
    kand: [], herv: null, sel: new Set(), tab: 'kandidaten', zoek: '', bezig: false, pc: 'gsm-app', wortel: null
  };
  const instel = lees('opaf-instellingen', null);
  if (instel) { st.marge = instel.marge ?? st.marge; st.minOp = instel.minOp ?? st.minOp; }
  const topLokaal = lees('opaf-top', null);
  const bewaarInstel = () => bewaar('opaf-instellingen', { marge: st.marge, minOp: st.minOp });
  const topN = () => st.topAan ? st.topN : 0;
  const heel = () => st.r === O.SEIZOEN_R;
  const selSleutel = k => k.Sleutel + '|' + k.Richting;

  // ---- meldingen
  let toastTimer = 0;
  function toast(t, soort) {
    const el = $('toast'); el.textContent = t; el.className = 'toast toon' + (soort ? ' ' + soort : '');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.className = 'toast'; }, soort === 'fout' ? 7000 : 3200);
  }
  const logo = $('logo'); logo.addEventListener('error', () => { logo.hidden = true; }); if (logo.complete && !logo.naturalWidth) logo.hidden = true;

  // ================================================================ aanmelden
  function tekenAanmelden(fout) {
    $('menuKnop').hidden = true; $('actiebalk').hidden = true;
    const code = D.isStartscherm() || lees('opaf-codevraag', false);
    app.innerHTML = `<div class="wrap smal">
      <section class="welkom">
        <h1>Opgaan en afzakken op je gsm</h1>
        <p class="sub">Kandidaten per wedstrijd, het verloop van elke renner, de herverdeling na het seizoen en het overzicht van de klassewissels. Je beslissingen komen in dezelfde Dropbox-map als die van de laptops met ATB Timing.</p>
        ${fout ? `<div class="melding fout">${esc(fout)}</div>` : ''}
        <ol class="stappen">
          <li>Tik op <b>Aanmelden met Dropbox</b> en meld je aan met het Dropbox-account waarin de map <b>ATB Cross</b> staat.</li>
          <li>Tik bij Dropbox op <b>Toestaan</b>.</li>
          ${code ? '<li>Dropbox toont een <b>code</b>. Kopieer die, kom terug naar deze app en plak ze hieronder.</li>' : '<li>Je komt vanzelf terug in de app.</li>'}
        </ol>
        <button type="button" class="knop primair groot" id="aanmelden">Aanmelden met Dropbox</button>
        <form class="code${code ? '' : ' verborgen'}" id="codeForm">
          <label for="codeVeld">Code van Dropbox</label>
          <div class="rij"><input id="codeVeld" autocomplete="one-time-code" autocapitalize="off" spellcheck="false" placeholder="plak hier de code"><button class="knop primair" type="submit">OK</button></div>
        </form>
        ${code ? '' : '<button type="button" class="link-knop" id="metCode">Lukt het terugkeren niet? Aanmelden met een code</button>'}
        <p class="klein">Alleen bestuursleden met toegang tot de gedeelde Dropbox-map kunnen de app gebruiken. De app bewaart geen wachtwoord; afmelden kan via het menu (⋮).</p>
      </section></div>`;
    // het adres van Dropbox vooraf klaarzetten: een venster openen mag alleen meteen bij de tik (anders blokkeert de browser het)
    let klaar = null, klaarFout = null;
    D.aanmeldAdres(code).then(u => { klaar = u; }, e => { klaarFout = e; });
    $('aanmelden').addEventListener('click', async () => {
      if (klaarFout) { tekenAanmelden(klaarFout.message); return; }
      let url = klaar;
      if (!url) { try { url = await D.aanmeldAdres(code); } catch (e) { tekenAanmelden(e.message); return; } }
      if (code) {
        const v = window.open(url, '_blank', 'noopener');
        if (!v) location.href = url;
        $('codeForm').classList.remove('verborgen'); $('codeVeld').focus();
      } else location.href = url;
    });
    const mc = $('metCode'); if (mc) mc.addEventListener('click', () => { bewaar('opaf-codevraag', true); tekenAanmelden(); });
    $('codeForm').addEventListener('submit', async e => {
      e.preventDefault();
      const c = $('codeVeld').value.trim(); if (!c) return;
      try { await D.wisselCode(c); start(); } catch (x) { tekenAanmelden(x.message); }
    });
  }

  // ================================================================ gegevens
  async function haalJson(url) {
    const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) { const e = new Error(url + ': ' + r.status); e.status = r.status; throw e; }
    return r.json();
  }
  async function websiteIndex() { try { return await haalJson(CFG.UITSLAGEN_DATA + 'index.json'); } catch (e) { return null; } }
  // Uitslagen van een seizoen: eerst de website, anders de kopie die ATB Timing in 07_OpgaanAfzakken bewaart
  async function uitslagen(s) {
    try {
      let d = await haalJson(CFG.UITSLAGEN_DATA + `uitslagen_${s}.json`);
      if (Number(d.formaat) >= 2) {
        const ws = await Promise.all((d.wedstrijden || []).filter(x => x && x.bestand).map(x => haalJson(CFG.UITSLAGEN_DATA + x.bestand)));
        d = { seizoen: Number(s), wedstrijden: ws };
      }
      const nu = new Date();
      return { data: d, bron: `website (${String(nu.getDate()).padStart(2, '0')}/${String(nu.getMonth() + 1).padStart(2, '0')} ${String(nu.getHours()).padStart(2, '0')}:${String(nu.getMinutes()).padStart(2, '0')})` };
    } catch (e) {
      const f = await D.leesTekst(D.pad(st.wortel, String(s), '07_OpgaanAfzakken', `uitslagen_${s}.json`)).catch(() => null);
      if (f) return { data: JSON.parse(f.tekst), bron: 'bewaarde kopie in Dropbox (website niet bereikbaar)' };
      // het seizoen staat (nog) niet op de website: geen fout, gewoon nog geen wedstrijden
      if (e.status === 404) return { data: { wedstrijden: [] }, bron: 'website (nog geen uitslagen)' };
      throw new Error(`De uitslagen van ${s} zijn niet te vinden op de website en er is nog geen bewaarde kopie. Is er internet?`);
    }
  }
  const opafMap = s => D.pad(st.wortel, String(s), '07_OpgaanAfzakken');
  const beslPad = s => D.pad(opafMap(s), 'beslissingen.json');
  const selPad = s => D.pad(opafMap(s), 'wedstrijdselectie.json');
  // Zoals Read-OpAfBeslissingen: bestaat het bestand maar is het onleesbaar, dan een fout (nooit een lege lijst)
  function leesBeslissingen(f) {
    if (!f || !f.tekst.trim()) return { versie: 1, beslissingen: {} };
    let h = null; try { h = JSON.parse(f.tekst); } catch (e) {}
    if (!h || typeof h !== 'object' || !('beslissingen' in h)) throw new Error('De beslissingen (beslissingen.json) zijn beschadigd. Er werd niets gewijzigd. Zet eventueel de reservekopie beslissingen.json.bak terug.');
    if (!h.beslissingen || typeof h.beslissingen !== 'object') h.beslissingen = {};
    return h;
  }
  function leesSelectie(f) { if (!f) return []; try { return (JSON.parse(f.tekst).uit || []).map(Number); } catch (e) { return []; } }

  async function laadSeizoen(stil) {
    st.bezig = true; st.fout = '';
    if (!stil) tekenLaden(`Uitslagen van ${st.seizoen} ophalen…`);
    try {
      const s = st.seizoen;
      const [u, map, fb, fs] = await Promise.all([
        uitslagen(s),
        D.lijst(opafMap(s)).catch(e => { if (e.soort === 'niet_gevonden') return []; throw e; }),
        D.leesTekst(beslPad(s)).catch(e => { if (e.soort === 'niet_gevonden') return null; throw e; }),
        D.leesTekst(selPad(s)).catch(() => null)
      ]);
      const weds = O.wedstrijden(u.data).filter(w => w.Renners.length > 0);
      // startvolgorde (bewaard bij 'Startlijsten maken' op de laptop)
      const namen = new Set(map.filter(x => x['.tag'] === 'file').map(x => x.name));
      st.startAantal = 0;
      await Promise.all(weds.map(async w => {
        const n = `R${String(w.R).padStart(2, '0')}_startvolgorde.csv`;
        if (!namen.has(n)) { w.Start = null; return; }
        const f = await D.leesTekst(D.pad(opafMap(s), n)).catch(() => null);
        O.zetStartvolgorde(w, f ? f.tekst : null); if (f) st.startAantal++;
      }));
      st.besl = leesBeslissingen(fb);
      st.wed = weds; st.bron = u.bron;
      st.uit = leesSelectie(fs).filter(r => weds.some(w => w.R === r));
      if (!weds.some(w => w.R === st.r) && !(heel() && weds.length)) st.r = weds.length ? weds[weds.length - 1].R : 0;
      reken(); st.sel.clear();
      return true;
    } catch (e) {
      st.fout = e.soort === 'auth' ? '' : e.message;
      if (e.soort === 'auth') { tekenAanmelden(e.message); return false; }
      st.wed = []; st.kand = []; st.herv = null;
      return false;
    } finally { st.bezig = false; }
  }
  function reken() {
    if (!st.wed.length || !st.r) { st.kand = []; st.herv = null; return; }
    if (heel()) { st.herv = O.herverdeling(st.wed, st.uit, st.besl); st.kand = st.herv.Kand; }
    else { st.herv = null; st.kand = O.kandidaten(st.wed, st.r, st.marge, st.besl, st.minOp, topN()); }
    // selectie behouden voor wie nog in de lijst staat
    const nu = new Set(st.kand.map(selSleutel)); for (const s of [...st.sel]) if (!nu.has(s)) st.sel.delete(s);
  }

  // ================================================================ tekenen
  function tekenLaden(t) { app.innerHTML = `<div class="wrap"><p class="laden"><span class="draai" aria-hidden="true"></span>${esc(t)}</p></div>`; }

  function teken() {
    $('menuKnop').hidden = false;
    const w = st.wed.find(x => x.R === st.r);
    const opties = st.wed.length ? [`<option value="${O.SEIZOEN_R}"${heel() ? ' selected' : ''}>Heel seizoen ${esc(st.seizoen)} → herverdeling ${Number(st.seizoen) + 1}</option>`,
      ...[...st.wed].reverse().map(x => `<option value="${x.R}"${x.R === st.r ? ' selected' : ''}>${rnr(x.R)} ${esc(x.N)} (${datumKort(x.D)})</option>`)].join('') : '';
    const seizoenKnoppen = st.seizoenen.map(s => `<button type="button" data-seizoen="${esc(s)}" aria-pressed="${String(s) === String(st.seizoen)}">${esc(s)}</button>`).join('');
    let html = `<div class="wrap">
      <div class="seizoenen" role="group" aria-label="Seizoen">${seizoenKnoppen}</div>
      ${st.fout ? `<div class="melding fout">${esc(st.fout)} <button type="button" class="link-knop" data-actie="vernieuw">Opnieuw proberen</button></div>` : ''}
      ${st.wed.length ? `<section class="kiezer">
        <label class="veld wedstrijd"><span>Wedstrijd</span><select id="wedKeuze">${opties}</select></label>
        <div class="regelaars${heel() ? ' uit' : ''}">
          ${stapper('marge', 'Marge', st.marge, '%', 0.5, -10, 10, 1)}
          ${stapper('minOp', 'Opgeschoven', st.minOp, 'pl.', 1, 0, 100, 0)}
          <div class="veld top"><span>Opgaan t.o.v.</span>
            <div class="schakel" role="group" aria-label="Opgaan vergelijken met">
              <button type="button" data-top="0" aria-pressed="${!st.topAan}">mediaan</button>
              <button type="button" data-top="1" aria-pressed="${st.topAan}">top ${st.topN}</button>
            </div>
            ${st.topAan ? `<div class="mini">${['-', '+'].map(t => `<button type="button" data-topstap="${t === '+' ? 1 : -1}" aria-label="${t === '+' ? 'meer' : 'minder'} snelsten">${t === '+' ? '+' : '−'}</button>`).join('')}</div>` : ''}
          </div>
        </div>
        ${heel() ? '<p class="klein">Heel seizoen: index per wedstrijd (mediaan van C = 100), mediaan per renner in zijn klasse, minstens 3 wedstrijden. Marge en opgeschoven tellen hier niet.</p>' : ''}
      </section>
      <nav class="tabs" role="tablist">
        <button type="button" role="tab" data-tab="kandidaten" aria-selected="${st.tab === 'kandidaten'}">Kandidaten <small>${st.kand.length}</small></button>
        <button type="button" role="tab" data-tab="wissels" aria-selected="${st.tab === 'wissels'}">Klassewissels</button>
        <button type="button" role="tab" data-tab="zoek" aria-selected="${st.tab === 'zoek'}">Renner</button>
        <button type="button" role="tab" data-tab="dames" aria-selected="${st.tab === 'dames'}">Dames</button>
      </nav>` : (st.fout ? '' : `<div class="leeg"><h3>Nog geen wedstrijden met tijden in ${esc(st.seizoen)}</h3>Kies hierboven een ander seizoen.</div>`)}`;
    if (st.wed.length) {
      if (st.tab === 'kandidaten') html += tekenKandidaten(w);
      else if (st.tab === 'wissels') html += tekenWissels();
      else if (st.tab === 'dames') html += tekenDames(w);
      else html += tekenZoek();
    }
    html += `<p class="bron">Bron: ${esc(st.bron || '–')} · beslissingen: Dropbox${st.wortel && st.wortel.startsWith('ns:') ? ' (gedeelde map)' : ''} · versie ${esc(CFG.versie)}</p></div>`;
    app.innerHTML = html;
    tekenActiebalk();
    const z = $('zoekVeld'); if (z && st.zoekFocus) { z.focus(); z.setSelectionRange(z.value.length, z.value.length); }
  }
  function stapper(id, label, v, eenheid, stap, min, max, dec) {
    return `<div class="veld"><span>${label}</span><div class="stapper" data-stapper="${id}" data-stap="${stap}" data-min="${min}" data-max="${max}">
      <button type="button" data-d="-1" aria-label="${label} lager">−</button><output>${dec ? komma(v, dec) : v}<small>${eenheid}</small></output><button type="button" data-d="1" aria-label="${label} hoger">+</button></div></div>`;
  }

  function samenvatting(w) {
    if (heel()) {
      const h = st.herv; if (!h) return '';
      const uitNamen = st.wed.filter(x => st.uit.includes(x.R)).map(x => x.N);
      return `<div class="samenvatting">
        <div class="cijfers"><div><b>${h.Op}</b><span>op</span></div><div><b>${h.Af}</b><span>af</span></div><div><b>${h.Wedstrijden}</b><span>wedstrijden</span></div>${h.Sta ? `<div><b>${h.Sta}</b><span>STA naar E (45+?)</span></div>` : ''}</div>
        <div class="klassenrij">${O.LADDER.map(k => `<div class="kl"><b>${k}</b><span>${h.M.has(k) ? komma(h.M.get(k)) : '–'}</span><span>${komma(h.Nu.get(k))} → ${komma(h.Voorstel.get(k))}</span></div>`).join('')}</div>
        <p class="klein">Per klasse: mediaan van de index (C = 100) en gemiddeld aan de start per wedstrijd, nu → met het voorstel (zonder ‘niet aanpassen’). ${uitNamen.length ? 'Zonder ' + esc(uitNamen.join(', ')) + '.' : 'Alle wedstrijden tellen mee.'}
        <button type="button" class="link-knop" data-actie="kiezen">Wedstrijden kiezen</button></p></div>`;
    }
    const nOp = st.kand.filter(k => k.Richting === 'op').length;
    return `<div class="samenvatting">
      <div class="cijfers"><div><b>${nOp}</b><span>opgaan</span></div><div><b>${st.kand.length - nOp}</b><span>afzakken</span></div></div>
      <div class="klassenrij">${O.LADDER.map(k => `<div class="kl"><b>${k}</b><span>${w.Gem.has(k) ? fr(w.Gem.get(k)) : '–'}</span><span>${w.Aantal.get(k) || 0} renners</span></div>`).join('')}</div>
      <p class="klein">Mediaan van de gemiddelde ronde per klasse (ronde 2 tot de laatste). ${w.Start ? 'Startvolgorde bewaard: opgeschoven telt mee.' : 'Geen startvolgorde bewaard: opgeschoven niet te bepalen.'}</p></div>`;
  }

  function kaart(k) {
    const s = selSleutel(k), gekozen = st.sel.has(s);
    const besl = k.Beslissing === 'aanpassen' ? '<span class="badge ja">aanpassen</span>' : k.Beslissing === 'niet' ? '<span class="badge nee">niet aanpassen</span>' : '';
    let feiten;
    if (heel()) {
      const ref = k.Naar === 'E' && k.Klasse === 'D' && k.IndexRef === O.GRENS_E ? `grens E ${O.GRENS_E}` : `mediaan ${k.Naar} ${komma(k.IndexRef)}`;
      feiten = `<dl><div><dt>Index</dt><dd>${komma(k.Index)}</dd></div><div><dt>Mediaan ${esc(k.Klasse)}</dt><dd>${k.IndexKlasse !== null ? komma(k.IndexKlasse) : '–'}</dd></div><div><dt>Vergelijking</dt><dd>${esc(ref)}</dd></div><div><dt>Verschil</dt><dd>${pct(k.Verschil)}</dd></div></dl>
        <p class="reden">${esc(k.Reden)} · ${esc(k.Seizoen)}</p>`;
    } else {
      const sa = k.Startplaats !== null ? `<div><dt>Start › aankomst</dt><dd>${k.Startplaats} › ${esc(k.Plaats)}${k.Gewonnen > 0 ? ` <small>(+${k.Gewonnen})</small>` : ''}</dd></div>` : '';
      feiten = `<dl><div><dt>Gem. ronde</dt><dd>${fr(k.Gem)}</dd></div><div><dt>Eigen kl.</dt><dd>${fr(k.EigenKlasse) || '–'}</dd></div><div><dt>${k.Richting === 'op' && topN() ? 'Top ' + topN() : 'Mediaan'} ${esc(k.Naar)}</dt><dd>${fr(k.Ref) || '–'}</dd></div><div><dt>Verschil</dt><dd>${pct(k.Verschil)}</dd></div>${sa}</dl>
        <p class="reden">${esc(k.Reden)} · <span class="${k.Keer >= 3 ? 'vaak' : ''}">${k.Keer}e keer</span>${k.Eerder ? ` <small>(eerder: ${esc(k.Eerder)})</small>` : ''} · plaats ${esc(k.Plaats) || '–'}</p>`;
    }
    return `<article class="kaart${k.Beslissing === 'aanpassen' ? ' ja' : k.Beslissing === 'niet' ? ' nee' : ''}${gekozen ? ' gekozen' : ''}" data-kand="${esc(s)}">
      <button type="button" class="vink" role="checkbox" aria-checked="${gekozen}" aria-label="Kies ${esc(k.Naam)}" data-vink="${esc(s)}"><span></span></button>
      <button type="button" class="kaart-kern" data-verloop="${esc(s)}">
        <span class="bord">${k.Bib}</span>
        <span class="wie"><b>${esc(k.Naam)}</b><small>${esc(k.Club || 'geen club')}${k.Cat ? ' · ' + esc(k.Cat) : ''}</small></span>
        <span class="wissel">${esc(k.Klasse)}<i aria-hidden="true">${k.Richting === 'op' ? '↑' : '↓'}</i>${esc(k.Naar)}</span>
      </button>
      <div class="kaart-feiten">${feiten}${besl}</div>
    </article>`;
  }
  function tekenKandidaten(w) {
    if (!w && !heel()) return '';
    const op = st.kand.filter(k => k.Richting === 'op'), af = st.kand.filter(k => k.Richting === 'af');
    const kopOp = heel() ? 'Sneller dan de mediaan van de klasse erboven (index).' : topN() ? `Sneller dan het gemiddelde van de top ${topN()} van de klasse erboven, of veel plaatsen opgeschoven.` : 'Sneller dan de mediaan van de klasse erboven, of veel plaatsen opgeschoven.';
    const kopAf = heel() ? `Trager dan de mediaan van de klasse eronder, of D met index vanaf ${O.GRENS_E} naar E (E groter, niet sneller).` : 'Trager dan de mediaan van de klasse eronder.';
    const groep = (titel, uitleg, l, soort) => `<section class="groep ${soort}"><h2>${esc(titel)} <small>${l.length}</small></h2><p class="klein groepuitleg">${esc(uitleg)}</p>${l.length ? `<div class="kaarten">${l.map(kaart).join('')}</div>` : '<p class="klein">Niemand.</p>'}</section>`;
    return `${samenvatting(w)}
      <div class="werkbalk"><button type="button" class="knop" data-actie="allesKiezen">${st.sel.size && st.sel.size === st.kand.length ? 'Niets kiezen' : 'Alles kiezen'}</button>
        <button type="button" class="knop" data-actie="kopieer">Kopiëren</button>
        <button type="button" class="knop" data-actie="vernieuw">Vernieuwen</button></div>
      ${groep('Opgaan', kopOp, op, 'op')}${groep('Afzakken', kopAf, af, 'af')}
      <p class="klein uitleg">Groen = aanpassen, oranje = niet aanpassen (blijft opgevolgd: de volgende keer staat er ‘2e keer’, ‘3e keer’…). Rood = 3e keer of meer. Tik op een naam voor het verloop over het seizoen.</p>`;
  }

  function tekenWissels() {
    const l = O.wissels(st.wed, st.besl);
    return `<section class="groep"><h2>Klassewissels ${esc(st.seizoen)} <small>${l.length}</small></h2>
      <p class="klein">Groen = beslist en doorgevoerd, geel = beslist maar nog niet in een uitslag, wit = gezien in de uitslagen (zonder beslissing).</p>
      <div class="werkbalk"><button type="button" class="knop" data-actie="kopieerWissels">Kopiëren</button></div>
      ${l.length ? `<div class="lijst">${l.map(x => `<div class="wisselrij ${x.Soort === 'beslist' ? (x.Door ? 'ja' : 'geel') : ''}">
        <span class="bord">${x.Bib}</span><span class="wie"><b>${esc(x.Naam)}</b><small>${esc(x.Wedstrijd)} · ${esc(x.Wanneer)}</small><small>${esc(x.Status)}</small></span>
        <span class="wissel">${esc(x.Van)}<i aria-hidden="true">→</i>${esc(x.Naar)}</span></div>`).join('')}</div>` : '<div class="leeg">Nog geen klassewissels dit seizoen.</div>'}</section>`;
  }

  function tekenZoek() {
    const gev = st.zoek.trim() ? O.zoekRenners(st.wed, st.zoek) : [];
    return `<section class="groep"><h2>Renner opzoeken</h2>
      <p class="klein">Naam of rugnummer: je ziet zijn verloop over ${esc(st.seizoen)} met de mediaan van zijn klasse, erboven en eronder.</p>
      <div class="zoek"><input id="zoekVeld" type="search" inputmode="search" autocomplete="off" placeholder="bv. Peeters of 583" value="${esc(st.zoek)}" aria-label="Naam of rugnummer"></div>
      ${st.zoek.trim() ? (gev.length ? `<div class="lijst">${gev.slice(0, 40).map(x => `<button type="button" class="wisselrij knoprij" data-renner="${esc(x.Sleutel)}"><span class="bord">${x.Bib}</span><span class="wie"><b>${esc(x.Naam)}</b><small>${esc(x.Club || 'geen club')} · ${esc(x.Klasse)}</small></span><span class="pijl" aria-hidden="true">›</span></button>`).join('')}</div>`
        : `<div class="leeg">Niemand gevonden met ‘${esc(st.zoek)}’ in ${esc(st.seizoen)}.</div>`) : ''}</section>`;
  }

  // ---- dames: hoeveelste dame in de totaaluitslag (A, B, C, D, E na elkaar; meeste rondes, dan tijd; zonder dagrenners)
  function tekenDames(w) {
    const uitleg = 'Totaaluitslag zoals voor het teamklassement: eerst alle A (met A40+), dan B (met B50+), C, D en E; per klasse meeste rondes, dan snelste tijd. Dagrenners en niet-gestarten tellen niet.';
    if (heel()) {
      const l = O.damesSeizoen(st.wed);
      return `<section class="groep"><h2>Dames ${esc(st.seizoen)} <small>${l.length}</small></h2>
        <p class="klein">Per renster haar plaats bij de dames in elke wedstrijd. ${esc(uitleg)}</p>
        <div class="werkbalk"><button type="button" class="knop" data-actie="kopieerDames">Kopiëren</button></div>
        ${l.length ? `<div class="lijst">${l.map(x => `<div class="wisselrij"><span class="bord">${x.Bib}</span>
          <span class="wie"><b>${esc(x.Naam)}</b><small>${esc(x.Club || 'geen club')} · ${esc(x.Klasse)} · ${x.Aantal} wedstr. · beste ${x.Beste}e · gem. ${komma(x.Gem)}</small>
          <small>${x.Plaatsen.map(p => `${rnr(p.R)} ${p.Dame}e`).join(' · ')}</small></span></div>`).join('')}</div>` : '<div class="leeg">Geen dames gevonden.</div>'}</section>`;
    }
    if (!w) return '';
    const l = O.dames(w);
    return `<section class="groep"><h2>Dames ${rnr(w.R)} ${esc(w.N)} <small>${l.length}</small></h2>
      <p class="klein">${esc(uitleg)}</p>
      <div class="werkbalk"><button type="button" class="knop" data-actie="kopieerDames">Kopiëren</button></div>
      ${l.length ? `<div class="lijst">${l.map(x => `<div class="wisselrij"><span class="bord">${x.Bib}</span>
        <span class="wie"><b>${esc(x.Naam)}</b><small>${esc(x.Club || 'geen club')} · ${esc(x.Klasse)} pl. ${esc(x.Plaats) || '–'} · ${x.Rondes} rondes · ${esc(x.Tijd) || '–'} · totaal ${x.Totaal}e</small></span>
        <span class="wissel">${x.Dame}e<i aria-hidden="true"> dame</i></span></div>`).join('')}</div>` : '<div class="leeg">Geen dames in deze wedstrijd.</div>'}</section>`;
  }
  function damesTekst() {
    if (heel()) return O.damesSeizoen(st.wed).map(x => `${x.Naam} (${x.Bib}, ${x.Klasse}): ${x.Plaatsen.map(p => `${rnr(p.R)} ${p.Dame}e`).join(', ')}`).join('\n');
    const w = st.wed.find(x => x.R === st.r);
    return w ? `Dames ${rnr(w.R)} ${w.N}\n` + O.dames(w).map(x => `${x.Dame}. ${x.Naam} (${x.Bib}) ${x.Klasse} pl. ${x.Plaats} - ${x.Rondes} rondes ${x.Tijd}`).join('\n') : '';
  }

  // ---- verloop van één renner (paneel)
  function toonVerloop(sleutel, naam) {
    const rijen = O.verloop(st.wed, sleutel);
    const oordeel = v => {
      if (v.Cat === 'DAG') return { t: 'dagrenner', c: '' };
      const t = O.test(v.Renner, v.Wed, st.marge, st.minOp, topN());
      let tekst = t.map(x => x.Richting === 'op' ? `opgaan naar ${x.Naar} (${x.Reden}${/opgeschoven/.test(x.Reden) ? `: start ${x.Startplaats}, +${x.Gewonnen}` : ''})` : `afzakken naar ${x.Naar}`).join('; ');
      const b = ['op', 'af'].map(r => { const y = O.beslissing(st.besl, v.R, v.Renner, r); return y ? `${r} = ${y === 'niet' ? 'niet aanpassen' : y}` : ''; }).filter(Boolean).join(', ');
      if (b) tekst = (tekst + ' [' + b + ']').trim();
      return { t: tekst, c: /^opgaan/.test(tekst) ? 'op' : /^afzakken/.test(tekst) ? 'af' : '' };
    };
    const eerste = rijen[0];
    const p = $('paneel');
    p.innerHTML = `<div class="paneel-kop"><div><h2 id="paneelTitel">${esc(naam || (eerste ? eerste.Renner.Naam : ''))}</h2>
        <p class="klein">${eerste ? `nr. ${eerste.Renner.Bib} · ${esc(eerste.Renner.Club || 'geen club')} · ` : ''}verloop ${esc(st.seizoen)} (${rijen.length} wedstrijden met een tijd)</p></div>
        <button type="button" class="sluit" data-actie="sluit" aria-label="Sluiten">×</button></div>
      <div class="paneel-inhoud">${rijen.length ? `<div class="tabel-wrap"><table><thead><tr><th>Wedstrijd</th><th class="breed">Kl.</th><th class="r breed">Pl.</th><th class="r">Gem.</th><th class="r">Eigen</th><th class="r">Erboven</th><th class="r">Eronder</th></tr></thead><tbody>${
        rijen.map(v => { const o = oordeel(v); return `<tr class="${o.c}"><td><b>${rnr(v.R)}</b> ${esc(v.N)}<br><small>${datumLang(v.D)}<span class="smal-info"> · ${esc(v.Klasse)}${v.Cat === 'DAG' ? ' dag' : ''} · pl. ${esc(v.Plaats) || '–'}</span>${o.t ? '<br>' + esc(o.t) : ''}</small></td><td class="breed">${esc(v.Klasse)}${v.Cat === 'DAG' ? ' <small>dag</small>' : ''}</td><td class="r breed">${esc(v.Plaats) || '–'}</td><td class="r"><b>${fr(v.Gem)}</b></td><td class="r">${fr(v.KlasseGem) || '–'}</td><td class="r">${fr(v.Boven) || '–'}</td><td class="r">${fr(v.Onder) || '–'}</td></tr>`; }).join('')
      }</tbody></table></div><p class="klein">Mediaan van de gemiddelde ronde (ronde 2 tot de laatste) van zijn klasse, de klasse erboven en eronder. Groen = in aanmerking om op te gaan, rood = om af te zakken (met de marge en instellingen van hierboven).</p>` : '<div class="leeg">Geen wedstrijden met een tijd gevonden.</div>'}</div>`;
    p.hidden = false; $('paneelAchter').hidden = false; document.body.classList.add('paneel-open');
    p.querySelector('.sluit').focus();
  }
  function sluitPaneel() { $('paneel').hidden = true; $('paneelAchter').hidden = true; document.body.classList.remove('paneel-open'); }

  // ---- wedstrijden kiezen voor 'heel seizoen' (paneel)
  function toonKiezen() {
    const p = $('paneel');
    p.innerHTML = `<div class="paneel-kop"><div><h2 id="paneelTitel">Wedstrijden voor ‘heel seizoen’ ${esc(st.seizoen)}</h2>
      <p class="klein">Vink aan wat meetelt voor de herverdeling. Laat bv. een regendag of een uitzonderlijk parcours weg. De keuze wordt bewaard in Dropbox (alle laptops en gsm’s).</p></div>
      <button type="button" class="sluit" data-actie="sluit" aria-label="Sluiten">×</button></div>
      <div class="paneel-inhoud"><div class="lijst vinklijst">${st.wed.map(w => `<label class="vinkrij"><input type="checkbox" value="${w.R}"${st.uit.includes(w.R) ? '' : ' checked'}><span><b>${rnr(w.R)}</b> ${esc(w.N)} <small>${datumLang(w.D)}</small></span></label>`).join('')}</div>
      <div class="werkbalk"><button type="button" class="knop" data-actie="allesAan">Alles aan</button><button type="button" class="knop primair" data-actie="bewaarKeuze">Bewaren</button></div></div>`;
    p.hidden = false; $('paneelAchter').hidden = false; document.body.classList.add('paneel-open');
  }
  async function bewaarKeuze() {
    const uit = [...$('paneel').querySelectorAll('input[type=checkbox]')].filter(c => !c.checked).map(c => Number(c.value)).sort((a, b) => a - b);
    if (uit.length >= st.wed.length) { toast('Laat minstens één wedstrijd aangevinkt.', 'fout'); return; }
    try {
      const pad = selPad(st.seizoen);
      for (let poging = 0; poging < 3; poging++) {
        const f = await D.leesTekst(pad);
        try { await D.schrijfGedeeld(pad, '{"uit":[' + uit.join(',') + ']}', f); break; }
        catch (e) { if (e.soort !== 'conflict' || poging === 2) throw e; }
      }
      st.uit = uit; reken(); sluitPaneel(); teken(); toast('Keuze bewaard in Dropbox.');
    } catch (e) { toast('Bewaren lukte niet (er werd niets gewijzigd): ' + e.message, 'fout'); }
  }

  // ---- actiebalk (beslissen)
  function tekenActiebalk() {
    const b = $('actiebalk');
    if (!st.sel.size || st.tab !== 'kandidaten') { b.hidden = true; document.body.classList.remove('met-balk'); return; }
    b.hidden = false; document.body.classList.add('met-balk');
    b.innerHTML = `<div class="wrap"><span class="teller"><b>${st.sel.size}</b> gekozen</span>
      <button type="button" class="knop ja" data-beslis="aanpassen">Aanpassen</button>
      <button type="button" class="knop nee" data-beslis="niet">Niet aanpassen</button>
      <button type="button" class="knop" data-beslis="">Wissen</button></div>`;
  }
  let schrijven = false;
  async function beslis(keuze) {
    if (schrijven || !st.sel.size) return;
    const gekozen = st.kand.filter(k => st.sel.has(selSleutel(k)));
    if (!gekozen.length) return;
    schrijven = true; $('actiebalk').classList.add('bezig');
    try {
      const pad = beslPad(st.seizoen);
      let h = null;
      // meteen opnieuw inlezen: een laptop of een andere gsm kan intussen ook beslist hebben
      for (let poging = 0; poging < 3; poging++) {
        const f = await D.leesTekst(pad);
        h = leesBeslissingen(f);
        for (const k of gekozen) O.zetBeslissing(h, st.r, k, keuze, st.pc);
        try { await D.schrijfGedeeld(pad, JSON.stringify(h), f); break; }
        catch (e) { if (e.soort !== 'conflict' || poging === 2) throw e; }
      }
      st.besl = h; st.sel.clear(); reken(); teken();
      toast(`${gekozen.length} ${keuze === 'aanpassen' ? '× aanpassen' : keuze === 'niet' ? '× niet aanpassen' : 'beslissing(en) gewist'} · bewaard in Dropbox`);
    } catch (e) { toast('Bewaren lukte niet (er werd niets gewijzigd): ' + e.message, 'fout'); }
    finally { schrijven = false; $('actiebalk').classList.remove('bezig'); }
  }

  async function kopieer(tekst) {
    try { await navigator.clipboard.writeText(tekst); toast('Gekopieerd: plakken in een mail of bericht.'); return; } catch (e) {}
    const t = document.createElement('textarea'); t.value = tekst; t.setAttribute('readonly', ''); t.className = 'onzichtbaar'; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); toast('Gekopieerd.'); } catch (e) { toast('Kopiëren lukte niet op dit toestel.', 'fout'); }
    t.remove();
  }

  // ---- menu
  async function toonMenu() {
    const m = $('menu'), k = $('menuKnop');
    if (!m.hidden) { m.hidden = true; k.setAttribute('aria-expanded', 'false'); return; }
    const naam = await D.naam();
    m.innerHTML = `<div class="wrap"><div class="menu-inhoud">
      <p><b>Aangemeld bij Dropbox</b>${naam ? '<br>' + esc(naam) : ''}</p>
      <p class="klein">Map: ${esc(st.wortel || '')}</p>
      <button type="button" class="knop" data-actie="vernieuw">Vernieuwen</button>
      <button type="button" class="knop" data-actie="afmelden">Afmelden</button>
      <p class="klein">Op het startscherm zetten: in Safari ‘Deel’ › ‘Zet op beginscherm’; in Chrome ⋮ › ‘App installeren’ of ‘Toevoegen aan startscherm’.</p></div></div>`;
    m.hidden = false; k.setAttribute('aria-expanded', 'true');
  }

  // ================================================================ gebeurtenissen
  async function kiesSeizoen(s) {
    if (st.bezig || String(s) === String(st.seizoen)) return;
    st.seizoen = String(s); bewaar('opaf-seizoen', st.seizoen); st.zoek = '';
    await laadSeizoen(); naLaden();
  }
  // na het laden tekenen, behalve als het aanmeldscherm getoond werd (aanmelding verlopen)
  function naLaden() { if (!app.querySelector('.welkom')) teken(); }
  async function vernieuw() { if (st.bezig) return; $('menu').hidden = true; sluitPaneel(); const ok = await laadSeizoen(); naLaden(); if (ok) toast('Vernieuwd.'); }

  app.addEventListener('click', e => {
    const t = e.target;
    const sz = t.closest('[data-seizoen]'); if (sz) { kiesSeizoen(sz.dataset.seizoen); return; }
    const tab = t.closest('[data-tab]'); if (tab) { st.tab = tab.dataset.tab; st.zoekFocus = st.tab === 'zoek'; teken(); return; }
    const vk = t.closest('[data-vink]'); if (vk) { const s = vk.dataset.vink; if (st.sel.has(s)) st.sel.delete(s); else st.sel.add(s); teken(); return; }
    const vl = t.closest('[data-verloop]'); if (vl) { const k = st.kand.find(x => selSleutel(x) === vl.dataset.verloop); if (k) toonVerloop(k.Sleutel, `${k.Naam} (${k.Bib})`); return; }
    const rn = t.closest('[data-renner]'); if (rn) { toonVerloop(rn.dataset.renner); return; }
    const sp = t.closest('[data-stapper] button');
    if (sp) {
      const box = sp.closest('[data-stapper]'), id = box.dataset.stapper, stap = Number(box.dataset.stap) * Number(sp.dataset.d);
      st[id] = Math.min(Number(box.dataset.max), Math.max(Number(box.dataset.min), Math.round((st[id] + stap) * 10) / 10));
      bewaarInstel(); reken(); teken(); return;
    }
    const tp = t.closest('[data-top]'); if (tp) { st.topAan = tp.dataset.top === '1'; bewaar('opaf-top', { aan: st.topAan, n: st.topN }); reken(); teken(); return; }
    const ts = t.closest('[data-topstap]'); if (ts) { st.topN = Math.min(30, Math.max(3, st.topN + Number(ts.dataset.topstap))); bewaar('opaf-top', { aan: st.topAan, n: st.topN }); reken(); teken(); return; }
    const a = t.closest('[data-actie]'); if (!a) return;
    const actie = a.dataset.actie;
    if (actie === 'vernieuw') vernieuw();
    else if (actie === 'kiezen') toonKiezen();
    else if (actie === 'allesKiezen') { if (st.sel.size === st.kand.length) st.sel.clear(); else st.kand.forEach(k => st.sel.add(selSleutel(k))); teken(); }
    else if (actie === 'kopieer') {
      const w = st.wed.find(x => x.R === st.r);
      kopieer(O.lijstTekst({ kand: st.kand, r: st.r, wed: w, marge: st.marge, minOp: st.minOp, topN: topN(), herv: st.herv, seizoen: st.seizoen, uitNamen: st.wed.filter(x => st.uit.includes(x.R)).map(x => x.N) }));
    }
    else if (actie === 'kopieerDames') kopieer(damesTekst());
    else if (actie === 'kopieerWissels') {
      const l = O.wissels(st.wed, st.besl);
      kopieer([`Klassewissels ${st.seizoen}`, '', ...l.map(x => `${x.Wedstrijd.padEnd(18)} nr ${String(x.Bib).padEnd(4)} ${x.Naam.padEnd(28)} ${x.Van} -> ${x.Naar}   ${x.Wanneer}; ${x.Status}`)].join('\n'));
    }
  });
  app.addEventListener('change', e => {
    if (e.target.id === 'wedKeuze') { st.r = Number(e.target.value); st.sel.clear(); reken(); teken(); window.scrollTo({ top: 0 }); }
  });
  app.addEventListener('input', e => {
    if (e.target.id === 'zoekVeld') { st.zoek = e.target.value; st.zoekFocus = true; teken(); }
  });
  $('actiebalk').addEventListener('click', e => { const b = e.target.closest('[data-beslis]'); if (b) beslis(b.dataset.beslis); });
  $('paneel').addEventListener('click', e => {
    const a = e.target.closest('[data-actie]'); if (!a) return;
    if (a.dataset.actie === 'sluit') sluitPaneel();
    else if (a.dataset.actie === 'allesAan') $('paneel').querySelectorAll('input[type=checkbox]').forEach(c => { c.checked = true; });
    else if (a.dataset.actie === 'bewaarKeuze') bewaarKeuze();
  });
  $('paneelAchter').addEventListener('click', sluitPaneel);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('paneel').hidden) sluitPaneel(); else $('menu').hidden = true; } });
  $('menuKnop').addEventListener('click', toonMenu);
  $('menu').addEventListener('click', async e => {
    const a = e.target.closest('[data-actie]'); if (!a) return;
    if (a.dataset.actie === 'vernieuw') vernieuw();
    else if (a.dataset.actie === 'afmelden') { $('menu').hidden = true; await D.afmelden(); D.vergeetNaam(); tekenAanmelden(); }
  });

  // ================================================================ starten
  async function start() {
    try { await D.verwerkTerugkeer(); } catch (e) { tekenAanmelden(e.message); return; }
    if (!D.aangemeld()) { tekenAanmelden(); return; }
    tekenLaden('Verbinden met Dropbox…');
    try {
      const w = await D.hoofdmap(); st.wortel = w.pad;
      const naam = await D.naam(); st.pc = 'gsm-app' + (naam ? ' (' + naam + ')' : '');
      const jaren = w.inhoud.filter(x => x['.tag'] === 'folder' && /^\d{4}$/.test(x.name)).map(x => x.name);
      const idx = await websiteIndex();
      st.seizoenen = [...new Set([...jaren, ...((idx && idx.seizoenen) || []).map(String)])].sort((a, b) => b - a);
      // 'opgaan t.o.v. top': eigen keuze op dit toestel, anders die van ATB Timing (gedeelde instellingen)
      if (topLokaal) { st.topAan = !!topLokaal.aan; st.topN = topLokaal.n || 10; }
      else {
        try { const f = await D.leesTekst(D.relatief(st.wortel, CFG.GEDEELDE_INSTELLINGEN)); const n = f ? Number(JSON.parse(f.tekst).OpAfTopN) || 0 : 0; if (n > 0) { st.topAan = true; st.topN = Math.max(3, Math.min(30, n)); } } catch (e) {}
      }
      const gekozen = lees('opaf-seizoen', null);
      const voorkeur = gekozen && st.seizoenen.includes(gekozen) ? gekozen : (idx && idx.huidig ? String(idx.huidig) : st.seizoenen[0]);
      st.seizoen = voorkeur || String(new Date().getFullYear());
      if (!st.seizoenen.includes(st.seizoen)) st.seizoenen.unshift(st.seizoen);
      await laadSeizoen();
      // nog niets gereden in het nieuwe seizoen (en niet zelf gekozen): het meest recente seizoen met tijden
      if (!st.wed.length && !gekozen && !st.fout) {
        for (const s of st.seizoenen.filter(x => x !== voorkeur)) { st.seizoen = s; await laadSeizoen(); if (st.wed.length || st.fout) break; }
        if (!st.wed.length) st.seizoen = voorkeur;
      }
      naLaden();
    } catch (e) {
      if (e.soort === 'auth') tekenAanmelden(e.message);
      else { $('menuKnop').hidden = false; app.innerHTML = `<div class="wrap"><div class="melding fout">${esc(e.message)}</div><button type="button" class="knop" data-actie="opnieuw" id="opnieuw">Opnieuw proberen</button></div>`; $('opnieuw').addEventListener('click', start); }
    }
  }
  start();

  if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
})();
