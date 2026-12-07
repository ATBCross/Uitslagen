// ATB Opgaan en afzakken - instellingen (config.js)
// Pas alleen dit bestand aan als een adres of de Dropbox-app verandert. Uitleg: LEESMIJ.txt.
window.OPAF_CONFIG = {
  versie: '1.0',

  // App key van de Dropbox-app "ATB Opgaan en afzakken" (dropbox.com/developers/apps → Settings → App key).
  // Geen geheim: de app gebruikt PKCE, er is geen App secret nodig.
  DROPBOX_APP_KEY: 'uk9x58er3mqypik',   // Dropbox-app "ATB Cross Opgaan Afzakken" (aangemaakt 07/12/2026)

  // Hoofdmap van ATB Timing in Dropbox (zoals 'BasisMap' in ATB Timing, met / in plaats van \).
  // Lukt die niet (bv. de map ATB Cross staat bij iemand op een andere plaats), dan probeert de app HOOFDMAP_NS:
  // dezelfde map via de gedeelde map zelf (ns:<nummer van de gedeelde map ATB Cross>/...), die bij elk lid werkt.
  HOOFDMAP: '/ATB Cross/ATB algemeen/Wedstrijden',
  HOOFDMAP_NS: 'ns:15049967699/ATB algemeen/Wedstrijden',

  // Gedeelde instellingen van ATB Timing, vanaf de hoofdmap (alleen gelezen: 'opgaan t.o.v. top' als beginwaarde).
  GEDEELDE_INSTELLINGEN: '../IT/ATB Timing/ATB_Timing_instellingen_gedeeld.json',

  // Uitslagen: dezelfde bestanden die ATB Timing op de uitslagensite zet.
  UITSLAGEN_DATA: 'https://uitslagen.atbcross.com/data/'
};
