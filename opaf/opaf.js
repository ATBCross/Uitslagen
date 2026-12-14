// ATB Opgaan en afzakken - rekenwerk (opaf.js)
// Zelfde regels als ATB Timing 3.70, onderdeel 08_Renners_OpAf.ps1 (Get-OpAfWedstrijden, Test-OpAf, Get-OpAfKandidaten,
// Get-OpAfHerverdeling, Get-OpAfVerloop, Get-OpAfWissels). Pas een regel hier alleen aan samen met het programma,
// anders tonen gsm en laptop andere kandidaten. Geen verbinding met internet of Dropbox in dit bestand.
(function (root) {
  'use strict';
  const LADDER = ['A', 'B', 'C', 'D', 'E'];          // van snel naar traag; A40+, B50+, jeugd doen niet mee
  const MIN_RENNERS = 3;                               // minstens zoveel tijden om een mediaan per klasse te maken
  const STANDAARD_MARGE = -2.0;
  const STANDAARD_OPGESCHOVEN = 25;
  const SEIZOEN_R = 99;                                // 'wedstrijd' 99 = heel seizoen (sleutel van de beslissingen)
  const SEIZOEN_MIN_WED = 3;
  const HOOFDKLASSE = { 'A40+': 'A', 'B50+': 'B' };
  const GRENS_E = 112.0;
  const E_MARGE = 2.0;
  const E_KAT = ['DAM', 'SEN', 'VET'];

  // ---- getallen en tijden (zoals ConvertTo-Getal / ConvertTo-Seconden)
  const GETAL = /^\s*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?\s*$/;
  function getal(v) { const t = String(v ?? '').replace(/,/g, '.'); return GETAL.test(t) ? Number(t) : 0; }
  function seconden(t) {
    if (t === null || t === undefined || t === '') return Infinity;
    let d = 0;
    for (const p of String(t).replace(/,/g, '.').split(':')) { if (!GETAL.test(p)) return Infinity; d = d * 60 + Number(p); }
    return d;
  }
  // afronden zoals .NET ([math]::Round en [int]): bij precies ,5 naar het even getal
  function rondAf(x) { const f = Math.floor(x), r = x - f; if (r > 0.5) return f + 1; if (r < 0.5) return f; return f % 2 === 0 ? f : f + 1; }
  function formatRonde(sec) {
    if (sec === null || sec === undefined || !isFinite(sec)) return '';
    const s = rondAf(Number(sec));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function zoekNaam(t) {
    if (!t) return '';
    return String(t).normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function vergelijk(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function rennerSleutel(rij) { return String(rondAf(getal(rij[0]))) + '|' + zoekNaam(String(rij[1] ?? '')).split(' ').sort(vergelijk).join(' '); }
  function mediaan(lijst) {
    const a = [...lijst].map(Number).sort((x, y) => x - y), n = a.length;
    if (!n) return null;
    return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
  }
  const isGeldig = v => v > 0 && isFinite(v);

  // Gemiddelde ronde: met rondetijden ronde 2 tot de laatste (de eerste is een startronde), anders eindtijd / rondes
  function gemRonde(rij) {
    const laps = [];
    if (rij.length > 8 && Array.isArray(rij[8])) for (const l of rij[8]) { const v = seconden(String(l ?? '')); if (isGeldig(v)) laps.push(v); }
    if (laps.length >= 2) { let s = 0; for (let i = 1; i < laps.length; i++) s += laps[i]; return s / (laps.length - 1); }
    if (laps.length === 1) return null;
    const ro = getal(rij[6]), sec = seconden(String(rij[7] ?? ''));
    if (ro >= 2 && isGeldig(sec)) return sec / ro;
    return null;
  }

  // Per wedstrijd: mediaan per klasse en per renner zijn gemiddelde (zoals Get-OpAfWedstrijden)
  function wedstrijden(data, log) {
    const uit = [];
    const lijst = [...((data && data.wedstrijden) || [])].sort((a, b) => getal(a.r) - getal(b.r));
    for (const w of lijst) {
      const renners = [], index = new Map(), per = new Map(), dag = new Set(), starters = new Map();
      for (const ruw of (w.rijen || [])) {
        const rij = Array.isArray(ruw) ? ruw : [];
        if (rij.length < 8) continue;
        const bib = rondAf(getal(rij[0]));
        if (String(rij[4] ?? '') === 'DAG') dag.add(bib);
        if (getal(rij[6]) >= 1) { const k = String(rij[2] ?? ''); if (!starters.has(k)) starters.set(k, new Set()); starters.get(k).add(bib); }
        const g = gemRonde(rij);
        if (g === null) continue;
        const kl = String(rij[2] ?? '');
        const o = { Sleutel: rennerSleutel(rij), Bib: bib, Naam: String(rij[1] ?? ''), Klasse: kl, Club: String(rij[3] ?? ''), Cat: String(rij[4] ?? ''),
                    Plaats: String(rij[5] ?? ''), Rondes: String(rij[6] ?? ''), Tijd: String(rij[7] ?? ''), Gem: g };
        renners.push(o); index.set(o.Sleutel, o);
        if (!per.has(kl)) per.set(kl, []);
        per.get(kl).push(g);
      }
      const gem = new Map(), aantal = new Map();
      const zetGem = () => { for (const [k, v] of per) { aantal.set(k, v.length); if (v.length >= MIN_RENNERS) gem.set(k, mediaan(v)); } };
      zetGem();
      // onmogelijke rondetijd (minder dan 60% van de mediaan van de eigen klasse: dubbele of foute doorkomsten): niet meenemen
      const weg = renners.filter(o => gem.has(o.Klasse) && o.Gem < 0.6 * gem.get(o.Klasse));
      for (const o of weg) {
        renners.splice(renners.indexOf(o), 1); index.delete(o.Sleutel);
        const p = per.get(o.Klasse), i = p.indexOf(o.Gem); if (i >= 0) p.splice(i, 1);
        if (log) log(`R${w.r} nr. ${o.Bib} ${o.Naam}: rondetijd ${formatRonde(o.Gem)} onmogelijk (mediaan ${formatRonde(gem.get(o.Klasse))}), niet meegenomen`);
      }
      if (weg.length) zetGem();
      const tijden = new Map(); for (const [k, v] of per) tijden.set(k, [...v].sort((a, b) => a - b));
      uit.push({ R: rondAf(getal(w.r)), N: String(w.n ?? ''), D: String(w.d ?? ''), Gem: gem, Aantal: aantal, Tijden: tijden, Renners: renners, Index: index,
                 Starters: starters, Dag: dag, Start: null, Rijen: w.rijen || [] });
    }
    return uit;
  }

  // Startvolgorde (R<nn>_startvolgorde.csv: Klasse;Startplaats;Rugnummer;Naam), hernummerd onder wie effectief startte
  function zetStartvolgorde(wed, csv) {
    if (!csv) { wed.Start = null; return; }
    const sv = { Pos: new Map(), Aantal: new Map() }, lijst = new Map();
    const regels = String(csv).replace(/^﻿/, '').split(/\r?\n/).slice(1);
    for (const l of regels) {
      if (l === '') continue;
      const d = l.split(';'); if (d.length < 3) continue;
      const kl = d[0], pos = rondAf(getal(d[1])), bib = rondAf(getal(d[2]));
      if (!lijst.has(kl)) lijst.set(kl, []);
      lijst.get(kl).push({ Pos: pos, Bib: bib });
    }
    for (const [kl, l] of lijst) {
      let nr = 0;
      for (const x of [...l].sort((a, b) => a.Pos - b.Pos || a.Bib - b.Bib)) {
        if (!(wed.Starters.has(kl) && wed.Starters.get(kl).has(x.Bib))) continue;   // niet gestart
        nr++; sv.Pos.set(kl + '|' + x.Bib, nr);
      }
      sv.Aantal.set(kl, nr);   // wie niet op de lijst staat (nieuw, dagrenner, klassewissel) start daarna
    }
    wed.Start = sv;
  }

  function topRef(wed, klasse, topN) {
    const t = wed.Tijden.get(klasse); if (!t || t.length < MIN_RENNERS) return null;
    const n = Math.min(topN, t.length); let s = 0; for (let i = 0; i < n; i++) s += t[i];
    return s / n;
  }

  // Komt deze renner in aanmerking? opgaan: rondetijd <= vergelijking klasse erboven (+ marge) of opgeschoven; afzakken: >= mediaan eronder (- marge)
  function test(renner, wed, marge, minOp = 0, topN = 0) {
    if (!renner) return [];
    const i = LADDER.indexOf(renner.Klasse);
    if (i < 0 || renner.Cat === 'DAG') return [];
    const res = [];
    if (i > 0) {
      const k = LADDER[i - 1];
      const ref = topN > 0 ? topRef(wed, k, topN) : (wed.Gem.has(k) ? wed.Gem.get(k) : null);
      const reden = [];
      const mOp = topN > 0 ? 0 : marge;
      if (ref !== null && renner.Gem <= ref * (1 + mOp / 100)) reden.push(topN > 0 ? `rondetijd top ${topN}` : 'rondetijd');
      let sp = null, gew = null;
      const sv = wed.Start;
      if (sv && sv.Aantal.has(renner.Klasse)) {
        const s = renner.Klasse + '|' + renner.Bib;
        sp = sv.Pos.has(s) ? sv.Pos.get(s) : sv.Aantal.get(renner.Klasse) + 1;
        const pl = rondAf(getal(renner.Plaats));
        if (pl > 0) { gew = sp - pl; if (minOp > 0 && gew >= minOp) reden.push('opgeschoven'); }
      }
      if (reden.length) res.push({ Richting: 'op', Naar: k, Ref: ref, Reden: reden.join(' + '), Startplaats: sp, Gewonnen: gew });
    }
    if (i < LADDER.length - 1) {
      const k = LADDER[i + 1];
      if (wed.Gem.has(k) && renner.Gem >= wed.Gem.get(k) * (1 - marge / 100)) res.push({ Richting: 'af', Naar: k, Ref: wed.Gem.get(k), Reden: 'rondetijd', Startplaats: null, Gewonnen: null });
    }
    return res;
  }

  // ---- beslissingen ({versie:1, beslissingen:{ "<r>|<rugnummer>|<naam>|<op/af>": {b, naam, bib, van, naar, datum, pc, ...} }})
  const sleutelBeslissing = (r, renner, richting) => `${r}|${renner.Sleutel}|${richting}`;
  function beslissing(h, r, renner, richting) {
    const b = h && h.beslissingen && h.beslissingen[sleutelBeslissing(r, renner, richting)];
    return b ? String(b.b ?? '') : '';
  }
  function zetBeslissing(h, r, kand, keuze, pc, nu) {
    const s = sleutelBeslissing(r, kand, kand.Richting);
    if (!keuze) { delete h.beslissingen[s]; return; }
    h.beslissingen[s] = { b: keuze, naam: kand.Naam, bib: kand.Bib, van: kand.Klasse, naar: kand.Naar, datum: datumTijd(nu || new Date()), pc: pc };
  }
  function datumTijd(d) {
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function sorteerKand(l) {
    return l.map((x, i) => [x, i]).sort(([a, ia], [b, ib]) =>
      (a.Richting === 'op' ? 0 : 1) - (b.Richting === 'op' ? 0 : 1) || LADDER.indexOf(a.Klasse) - LADDER.indexOf(b.Klasse) ||
      Math.abs(b.Verschil ?? 0) - Math.abs(a.Verschil ?? 0) || ia - ib).map(([x]) => x);
  }

  // Kandidaten voor wedstrijd r: reden, hoeveelste keer (in dezelfde klasse, sinds de laatste 'aanpassen') en beslissing
  function kandidaten(weds, r, marge, besl, minOp = 0, topN = 0) {
    const wed = weds.find(w => w.R === r);
    if (!wed) return [];
    const eerder = weds.filter(w => w.R < r);
    const uit = [];
    for (const rn of wed.Renners) {
      for (const t of test(rn, wed, marge, minOp, topN)) {
        let keren = [];
        for (const w of eerder) {
          const x = w.Index.get(rn.Sleutel);
          if (!x || x.Klasse !== rn.Klasse) continue;
          if (beslissing(besl, w.R, x, t.Richting) === 'aanpassen') { keren = []; continue; }
          if (test(x, w, marge, minOp, topN).some(y => y.Richting === t.Richting)) keren.push('R' + String(w.R).padStart(2, '0'));
        }
        const verschil = t.Ref !== null ? (rn.Gem - t.Ref) / t.Ref * 100 : null;
        uit.push({ Richting: t.Richting, Bib: rn.Bib, Naam: rn.Naam, Club: rn.Club, Klasse: rn.Klasse, Naar: t.Naar, Sleutel: rn.Sleutel, Cat: rn.Cat,
                   Gem: rn.Gem, Ref: t.Ref, EigenKlasse: wed.Gem.has(rn.Klasse) ? wed.Gem.get(rn.Klasse) : null, Verschil: verschil, Plaats: rn.Plaats, Rondes: rn.Rondes,
                   Keer: keren.length + 1, Eerder: keren.join(', '), Beslissing: beslissing(besl, r, rn, t.Richting),
                   Reden: t.Reden, Startplaats: t.Startplaats, Gewonnen: t.Gewonnen });
      }
    }
    return sorteerKand(uit);
  }

  // ---- heel seizoen = herverdeling van de klassen voor volgend seizoen (zoals Get-OpAfHerverdeling)
  const hoofdklasse = k => HOOFDKLASSE[k] || k;
  function herverdeling(weds, uitgesloten, besl) {
    const uitS = new Set((uitgesloten || []).map(Number));
    const alle = [...weds].sort((a, b) => a.R - b.R);
    const mee = alle.filter(w => !uitS.has(w.R) && w.Renners.length > 0);
    const res = { Kand: [], Alles: [], M: new Map(), Nu: new Map(), Voorstel: new Map(), Wedstrijden: mee.length, Sta: 0, Op: 0, Af: 0 };
    if (!mee.length) return res;
    const tot = Math.max(...mee.map(w => w.R));
    // 1. klasse per rugnummer: die van de laatste wedstrijd t/m de laatste gekozen wedstrijd
    const klasse = new Map();
    for (const w of alle.filter(w => w.R <= tot)) {
      for (const [k, bibs] of w.Starters) {
        const hk = hoofdklasse(k); if (!LADDER.includes(hk)) continue;
        for (const b of bibs) { if (w.Dag.has(b)) continue; klasse.set(b, hk); }
      }
    }
    // 2. index per wedstrijd (C = 100)
    const idx = new Map(), info = new Map();
    for (const w of mee) {
      const c = w.Renners.filter(x => x.Cat !== 'DAG' && x.Klasse === 'C').map(x => x.Gem);
      if (c.length < MIN_RENNERS) continue;
      const cm = mediaan(c);
      for (const x of w.Renners) {
        if (x.Cat === 'DAG') continue;
        const hk = hoofdklasse(x.Klasse); if (!LADDER.includes(hk)) continue;
        if (!idx.has(x.Sleutel)) idx.set(x.Sleutel, []);
        idx.get(x.Sleutel).push({ R: w.R, I: 100 * x.Gem / cm, K: hk }); info.set(x.Sleutel, x);
      }
    }
    // 3. per renner de mediaan in zijn klasse
    const rij = new Map();
    for (const [sl, l] of idx) {
      const x = info.get(sl); const kl = klasse.get(x.Bib) || hoofdklasse(x.Klasse);
      const eigen = l.filter(e => e.K === kl).map(e => e.I);
      rij.set(sl, { X: x, Klasse: kl, N: eigen.length, I: eigen.length >= SEIZOEN_MIN_WED ? mediaan(eigen) : null });
    }
    const M = new Map();
    for (const k of LADDER) { const v = [...rij.values()].filter(o => o.Klasse === k && o.I !== null).map(o => o.I); if (v.length) M.set(k, mediaan(v)); }
    // 4. voorstel
    const kand = [], alles = [];
    for (const [sl, o] of rij) {
      const x = o.X, k = o.Klasse, i = o.I;
      let naar = null, reden = '', ref = null;
      if (i === null) { alles.push({ Bib: x.Bib, Naam: x.Naam, Club: x.Club, Cat: x.Cat, Klasse: k, Wedstrijden: o.N, Index: null, Voorstel: k, Reden: `te weinig wedstrijden (min. ${SEIZOEN_MIN_WED}) in zijn klasse: blijft` }); continue; }
      const p = LADDER.indexOf(k);
      const boven = p > 0 ? LADDER[p - 1] : null, onder = p < LADDER.length - 1 ? LADDER[p + 1] : null;
      if (k === 'D' && i >= GRENS_E) { naar = 'E'; ref = GRENS_E; reden = `index vanaf ${GRENS_E}: in het tempo van E (E groter, niet sneller)`; }
      else if (boven && M.has(boven) && i <= M.get(boven)) {
        if (!(k === 'E' && i > M.get(boven) * (1 - E_MARGE / 100))) { naar = boven; ref = M.get(boven); reden = `sneller dan de mediaan van ${boven}`; }
      }
      else if (onder && M.has(onder) && i >= M.get(onder)) { naar = onder; ref = M.get(onder); reden = `trager dan de mediaan van ${onder}`; }
      let sta = false;
      if (naar === 'E' && !E_KAT.includes(x.Cat)) { sta = true; reden += ` - ${x.Cat}: alleen als 45+ (leeftijd nakijken)`; }
      alles.push({ Bib: x.Bib, Naam: x.Naam, Club: x.Club, Cat: x.Cat, Klasse: k, Wedstrijden: o.N, Index: i, Voorstel: naar || k, Reden: reden });
      if (!naar) continue;
      const richting = LADDER.indexOf(naar) < p ? 'op' : 'af';
      kand.push({ Richting: richting, Bib: x.Bib, Naam: x.Naam, Club: x.Club, Klasse: k, Naar: naar, Sleutel: sl, Cat: x.Cat,
                  Gem: null, Ref: null, EigenKlasse: null, Index: i, IndexKlasse: M.has(k) ? M.get(k) : null, IndexRef: ref, Verschil: (i / ref - 1) * 100,
                  Plaats: '', Rondes: '', Keer: o.N, Eerder: '', Seizoen: `${o.N} wedstr. in ${k}`, Sta: sta,
                  Beslissing: beslissing(besl, SEIZOEN_R, x, richting), Reden: reden, Startplaats: null, Gewonnen: null });
    }
    // 5. gemiddeld aantal starters per wedstrijd: nu en met het voorstel (zonder 'niet aanpassen')
    const nieuw = new Map(); for (const c of kand) if (c.Beslissing !== 'niet') nieuw.set(c.Bib, c.Naar);
    const nu = new Map(), vo = new Map(); for (const k of LADDER) { nu.set(k, 0); vo.set(k, 0); }
    for (const w of mee) {
      for (const [k, bibs] of w.Starters) {
        const hk = hoofdklasse(k); if (!LADDER.includes(hk)) continue;
        for (const b of bibs) {
          if (w.Dag.has(b)) continue;
          const eig = klasse.has(b) ? klasse.get(b) : hk;
          nu.set(eig, nu.get(eig) + 1);
          const v = nieuw.has(b) ? nieuw.get(b) : eig; vo.set(v, vo.get(v) + 1);
        }
      }
    }
    for (const k of LADDER) { nu.set(k, nu.get(k) / mee.length); vo.set(k, vo.get(k) / mee.length); }
    res.Kand = sorteerKand(kand);
    res.Alles = alles.map((x, i) => [x, i]).sort(([a, ia], [b, ib]) => LADDER.indexOf(a.Klasse) - LADDER.indexOf(b.Klasse) || (a.Index ?? 999) - (b.Index ?? 999) || ia - ib).map(([x]) => x);
    res.M = M; res.Nu = nu; res.Voorstel = vo;
    res.Sta = kand.filter(c => c.Sta).length; res.Op = kand.filter(c => c.Richting === 'op').length; res.Af = kand.length - res.Op;
    return res;
  }

  // Verloop van één renner: per wedstrijd zijn gemiddelde en de mediaan van zijn klasse, erboven en eronder
  function verloop(weds, sleutel) {
    const uit = [];
    for (const w of weds) {
      const x = w.Index.get(sleutel); if (!x) continue;
      const i = LADDER.indexOf(x.Klasse);
      const g = k => (k && w.Gem.has(k)) ? w.Gem.get(k) : null;
      uit.push({ R: w.R, N: w.N, D: w.D, Klasse: x.Klasse, Cat: x.Cat, Plaats: x.Plaats, Rondes: x.Rondes, Gem: x.Gem, Renner: x, Wed: w,
                 KlasseGem: g(x.Klasse), Boven: i > 0 ? g(LADDER[i - 1]) : null, Onder: (i >= 0 && i < LADDER.length - 1) ? g(LADDER[i + 1]) : null });
    }
    return uit;
  }

  // Overzicht klassewissels: beslissingen 'aanpassen' en de echte wissels in de uitslagen
  function datumNl(t) { const m = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}$/.exec(String(t || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(t || ''); }
  function wissels(weds, besl) {
    const uit = [], vorige = new Map(), echt = [];
    for (const w of weds) {
      for (const x of w.Renners) {
        if (x.Cat === 'DAG' || !LADDER.includes(x.Klasse)) continue;
        const v = vorige.get(x.Sleutel);
        if (v && v.Klasse !== x.Klasse) echt.push({ R: w.R, N: w.N, Sleutel: x.Sleutel, Bib: x.Bib, Naam: x.Naam, Van: v.Klasse, Naar: x.Klasse, VorigeR: v.R });
        vorige.set(x.Sleutel, { Klasse: x.Klasse, R: w.R });
      }
    }
    const namen = new Map(weds.map(w => [w.R, w.N]));
    const gebruikt = new Set();
    const rn = r => 'R' + String(r).padStart(2, '0');
    for (const [s, b] of Object.entries((besl && besl.beslissingen) || {})) {
      if (!b || String(b.b) !== 'aanpassen') continue;
      const d = s.split('|'); const r = parseInt(d[0], 10) || 0; const sl = d[1] + '|' + d[2];
      const door = echt.filter(e => e.Sleutel === sl && e.R > r && e.Naar === String(b.naar)).sort((a, c) => a.R - c.R)[0];
      if (door) gebruikt.add(door.R + '|' + sl);
      const dat = datumNl(b.datum);
      const heel = r >= SEIZOEN_R;
      const status = door ? `doorgevoerd vanaf ${rn(door.R)} ${door.N}`
        : ('doorgevoerd' in b ? `in het klassement gezet op ${datumNl(b.doorgevoerd)}, nog niet in een uitslag` : 'nog niet doorgevoerd (fase 6, Klassement: klassewissels)');
      uit.push({ R: r, Wedstrijd: heel ? 'Heel seizoen' : `${rn(r)} ${namen.get(r) ?? ''}`, Bib: rondAf(getal(b.bib)), Naam: String(b.naam ?? ''), Van: String(b.van ?? ''), Naar: String(b.naar ?? ''),
                Soort: 'beslist', Wanneer: heel ? `beslist na het seizoen op ${dat}` : `beslist na ${rn(r)} op ${dat}`, Status: status, Door: !!door });
    }
    for (const e of echt) {
      if (gebruikt.has(e.R + '|' + e.Sleutel)) continue;
      uit.push({ R: e.R, Wedstrijd: `${rn(e.R)} ${e.N}`, Bib: e.Bib, Naam: e.Naam, Van: e.Van, Naar: e.Naar, Soort: 'uitslag',
                 Wanneer: `in de uitslag vanaf ${rn(e.R)}`, Status: `vorige wedstrijd ${rn(e.VorigeR)} in ${e.Van}`, Door: false });
    }
    return uit.sort((a, b) => b.R - a.R || a.Naam.localeCompare(b.Naam, 'nl'));
  }

  // Renner zoeken binnen een seizoen: op rugnummer of op alle woorden van de naam
  function zoekRenners(weds, tekst) {
    const t = String(tekst || '').trim(); if (!t) return [];
    const isNr = /^\d+$/.test(t), nr = Number(t);
    const woorden = zoekNaam(t).split(' ').filter(Boolean);
    const gev = new Map();
    for (const w of weds) for (const x of w.Renners) {
      if (isNr) { if (x.Bib === nr && x.Cat !== 'DAG') gev.set(x.Sleutel, x); continue; }
      const z = ' ' + zoekNaam(x.Naam) + ' ';
      if (woorden.every(wd => z.includes(wd))) gev.set(x.Sleutel, x);
    }
    return [...gev.values()];
  }

  // Tekst om te kopiëren (zoals 'Lijst kopiëren' op de laptop)
  function lijstTekst(opt) {
    const { kand, r, wed, marge, minOp, topN, herv, seizoen, uitNamen } = opt;
    const regels = [];
    const pad = (s, n) => String(s).padEnd(n);
    if (r === SEIZOEN_R && herv) {
      const vol = Number(seizoen) + 1;
      regels.push(`Herverdeling van de klassen voor ${vol} (heel seizoen ${seizoen}, ${herv.Wedstrijden} wedstrijden${uitNamen && uitNamen.length ? ', zonder ' + uitNamen.join(', ') : ''})`);
      regels.push('Gemiddeld aan de start nu > voorstel:  ' + grootteTekst(herv));
      regels.push('Mediaan index per klasse (C = 100): ' + LADDER.filter(k => herv.M.has(k)).map(k => `${k} ${herv.M.get(k).toFixed(1)}`).join('  '), '');
      for (const [b, t] of [['aanpassen', 'AANPASSEN'], ['niet', 'NIET AANPASSEN'], ['', 'NOG GEEN BESLISSING']]) {
        const l = kand.filter(k => k.Beslissing === b); if (!l.length) continue;
        regels.push(t + ':');
        for (const k of l) regels.push(`  ${pad(k.Bib, 4)} ${pad(k.Naam, 28)} ${k.Klasse} -> ${k.Naar}   (index ${k.Index.toFixed(1)}; ${k.Reden}; ${k.Seizoen})`);
        regels.push('');
      }
      return regels.join('\n');
    }
    regels.push(`Opgaan en afzakken na wedstrijd ${r} (${wed ? wed.N : ''}), marge ${marge}%, opgeschoven vanaf ${minOp} plaatsen` +
      (topN > 0 ? `, opgaan t.o.v. de top ${topN} van de klasse erboven` : ', opgaan t.o.v. de mediaan van de klasse erboven'), '');
    for (const [b, t] of [['aanpassen', 'AANPASSEN'], ['niet', 'NIET AANPASSEN (opvolgen)'], ['', 'NOG GEEN BESLISSING']]) {
      const l = kand.filter(k => k.Beslissing === b); if (!l.length) continue;
      regels.push(t + ':');
      for (const k of l) regels.push(`  ${pad(k.Bib, 4)} ${pad(k.Naam, 28)} ${k.Klasse} -> ${k.Naar}   (${k.Reden}; ${formatRonde(k.Gem)} vs ${formatRonde(k.Ref)}` +
        `${k.Gewonnen !== null && /opgeschoven/.test(k.Reden) ? `, start ${k.Startplaats} > ${k.Plaats}` : ''}, ${k.Keer}e keer)`);
      regels.push('');
    }
    return regels.join('\n');
  }
  // ---- dames (niet in ATB Timing): hoeveelste dame in de totaaluitslag van een wedstrijd.
  // Totaaluitslag zoals TotaalRang in Race Result (teamklassement): A (met A40+), B (met B50+), C, D, E na elkaar;
  // per klasse meeste rondes, dan snelste tijd. Dagrenners, E-bike, OPEN en jeugd tellen niet. Niet gestart (0 rondes) telt niet.
  function totaalVolgorde(rijen) {
    const uit = [];
    for (const ruw of rijen || []) {
      const rij = Array.isArray(ruw) ? ruw : [];
      if (rij.length < 8 || String(rij[4] ?? '') === 'DAG') continue;
      const kl = String(rij[2] ?? ''), hoofd = HOOFDKLASSE[kl] || kl, ki = LADDER.indexOf(hoofd);
      const ro = getal(rij[6]);
      if (ki < 0 || ro < 1) continue;
      uit.push({ Bib: rondAf(getal(rij[0])), Naam: String(rij[1] ?? ''), Klasse: kl, Club: String(rij[3] ?? ''), Cat: String(rij[4] ?? ''),
                 Plaats: String(rij[5] ?? ''), Rondes: ro, Tijd: String(rij[7] ?? ''), Sleutel: rennerSleutel(rij), _k: ki, _s: seconden(String(rij[7] ?? '')) });
    }
    uit.sort((a, b) => a._k - b._k || b.Rondes - a.Rondes || a._s - b._s || a.Bib - b.Bib);
    uit.forEach((x, i) => { x.Totaal = i + 1; });
    return uit;
  }
  function dames(w) {
    const alle = totaalVolgorde(w && w.Rijen);
    return alle.filter(x => x.Cat === 'DAM').map((x, i) => ({ ...x, Dame: i + 1, Van: 0 })).map((x, _, l) => ({ ...x, Van: l.length }));
  }
  // per renster: haar plaats bij de dames in elke wedstrijd van het seizoen
  function damesSeizoen(weds) {
    const per = new Map();
    for (const w of weds || []) for (const x of dames(w)) {
      if (!per.has(x.Sleutel)) per.set(x.Sleutel, { Sleutel: x.Sleutel, Bib: x.Bib, Naam: x.Naam, Club: x.Club, Klasse: x.Klasse, Plaatsen: [] });
      const p = per.get(x.Sleutel); p.Klasse = x.Klasse; p.Club = x.Club || p.Club; p.Plaatsen.push({ R: w.R, N: w.N, Dame: x.Dame, Van: x.Van });
    }
    const l = [...per.values()];
    for (const p of l) { p.Aantal = p.Plaatsen.length; p.Beste = Math.min(...p.Plaatsen.map(x => x.Dame)); p.Gem = p.Plaatsen.reduce((s, x) => s + x.Dame, 0) / p.Aantal; }
    return l.sort((a, b) => b.Aantal - a.Aantal || a.Gem - b.Gem || a.Naam.localeCompare(b.Naam));
  }
  function grootteTekst(h) { return LADDER.map(k => `${k} ${h.Nu.get(k).toFixed(1)} > ${h.Voorstel.get(k).toFixed(1)}`).join('   '); }

  const OpAf = { LADDER, MIN_RENNERS, STANDAARD_MARGE, STANDAARD_OPGESCHOVEN, SEIZOEN_R, SEIZOEN_MIN_WED, GRENS_E, E_KAT,
    getal, seconden, rondAf, formatRonde, zoekNaam, rennerSleutel, mediaan, gemRonde, wedstrijden, zetStartvolgorde, test,
    sleutelBeslissing, beslissing, zetBeslissing, datumTijd, kandidaten, herverdeling, verloop, wissels, zoekRenners, lijstTekst, grootteTekst, datumNl, totaalVolgorde, dames, damesSeizoen };
  if (typeof module === 'object' && module.exports) module.exports = OpAf; else root.OpAf = OpAf;
})(typeof globalThis !== 'undefined' ? globalThis : this);
