/*!
 * Přenos postupu malých appek ze staré adresy garon92.github.io na garon.cz.
 *
 * Stejný soubor leží v kořeni garon92.github.io i garon.cz a appky ho načítají
 * jako první skript v <head>:
 *  - na staré adrese sbalí data appek z localStorage a pošle je v kotvě odkazu
 *    na garon.cz/prenos/ (kotva se na žádný server neposílá),
 *  - na garon.cz při první návštěvě Karet nebo Náramků jednou zajde pro data na
 *    starou adresu (hry od verze 3.0 starý postup nepoužijí, tak nikam nechodí),
 *  - stránka garon.cz/prenos/ data zapíše tam, kde ještě nic není, a pokračuje
 *    do appky.
 * Když cokoli selže, appka běží dál tam, kde je. Data na staré adrese zůstávají.
 * Appka nainstalovaná na ploše a appka bez internetu zůstávají, kde jsou.
 */
(function () {
  'use strict';

  var STARA = 'garon92.github.io';
  var NOVA = 'garon.cz';
  var APPKY = ['spojovacka', 'tanky', 'komari', 'ryby', 'dots', 'KartyProNas', 'Naramky'];
  /** Kdo přijde rovnou na garon.cz, zajde pro data na starou adresu jen u appek, které je umí použít. */
  var CHODI_PRO_DATA = ['KartyProNas', 'Naramky'];
  /**
   * Klíče localStorage, které patří stěhovaným appkám (ostatní appky na staré adrese mají jiné předpony).
   * Data zrušených appek (Menu, Matematika, Čeština) se nepřenáší, jen by zabírala místo v odkazu.
   */
  var KLICE = /^(?:g92:(?!anglictina:|(?:matematika|cestina|menu)[:@])|kpn:|naramky:|(?:spojovacka|tanky|komari|ryby|dots)[._:-])/;
  var ZNACKA = 'garon:prenos'; // garon.cz: data ze staré adresy už jednou přišla
  var PAUZA = 'garon:prenos-pauza'; // stará adresa: do kdy nepřesměrovávat
  var TAH = 'garon:prenos-tah'; // garon.cz, sessionStorage: v téhle relaci se pro data už šlo
  var MAX = 60000; // nejdelší kotva v odkazu (znaky)
  var DEN = 864e5;

  function cti(uloziste, klic) {
    try { return uloziste.getItem(klic); } catch (e) { return null; }
  }
  function zapis(uloziste, klic, hodnota) {
    try { uloziste.setItem(klic, hodnota); return uloziste.getItem(klic) === hodnota; } catch (e) { return false; }
  }
  /** Na garon.cz má appka adresu malými písmeny (/kartypronas/), na staré jako repozitář. */
  function appkaZCesty(cesta) {
    var prvni = String(cesta).split('/')[1] || '';
    for (var i = 0; i < APPKY.length; i++) if (prvni === APPKY[i] || prvni === APPKY[i].toLowerCase()) return APPKY[i];
    return null;
  }
  /** Zbytek cesty za jménem appky, i s lomítkem. */
  function zaAppkou(cesta, appka) { return cesta.slice(appka.length + 1); }
  /** Běžná karta prohlížeče s internetem, ne rámeček ani appka na ploše. */
  function beznaKarta() {
    try {
      if (window.top !== window.self) return false;
      if (navigator.onLine === false) return false;
      if (navigator.standalone === true) return false;
      if (!window.matchMedia || !window.matchMedia('(display-mode: browser)').matches) return false;
      return true;
    } catch (e) { return false; }
  }
  function skryj() {
    try {
      document.documentElement.style.visibility = 'hidden';
      // Návrat tlačítkem Zpět může stránku obnovit i se skrytím.
      window.addEventListener('pageshow', function (u) { if (u.persisted) ukaz(); });
    } catch (e) { /* nic */ }
  }
  function ukaz() {
    try { document.documentElement.style.visibility = ''; } catch (e) { /* nic */ }
  }

  function naB64(bajty) {
    var s = '';
    for (var i = 0; i < bajty.length; i += 0x8000) s += String.fromCharCode.apply(null, bajty.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function zB64(text) {
    var s = text.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s);
    var bajty = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bajty[i] = bin.charCodeAt(i);
    return bajty;
  }
  function umiKomprimovat() {
    try { return typeof CompressionStream === 'function' && !!new CompressionStream('deflate-raw'); } catch (e) { return false; }
  }
  function komprimuj(text) {
    var proud = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Response(proud).arrayBuffer().then(function (buf) { return naB64(new Uint8Array(buf)); });
  }
  function dekomprimuj(bajty) {
    var proud = new Blob([bajty]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(proud).text();
  }

  // ── Stará adresa: sbalit a poslat ──────────────────────────────────────────
  function odeslat() {
    var appka = appkaZCesty(location.pathname);
    if (!appka || !beznaKarta()) return;
    if (/[?&]zustat(?:[=&]|$)/.test(location.search)) {
      zapis(localStorage, PAUZA, String(Date.now() + 30 * DEN));
      return;
    }
    if (Number(cti(localStorage, PAUZA)) > Date.now()) return;
    var data = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var klic = localStorage.key(i);
        if (klic && KLICE.test(klic)) data[klic] = localStorage.getItem(klic);
      }
    } catch (e) { return; }
    var balik = JSON.stringify({ v: 1, c: location.pathname + location.search + location.hash, ls: data });
    var cil = 'https://' + NOVA + '/prenos/#';
    var prosty = 'j.' + naB64(new TextEncoder().encode(balik));
    if (prosty.length <= MAX) {
      skryj();
      location.replace(cil + prosty);
      return;
    }
    if (!umiKomprimovat()) return;
    skryj();
    komprimuj(balik).then(function (zkratka) {
      if (zkratka.length + 2 <= MAX) location.replace(cil + 'd.' + zkratka);
      else ukaz();
    }, ukaz);
  }

  // ── garon.cz, stránka appky: jednou zajít pro data na starou adresu ────────
  function vyzvednout() {
    var appka = appkaZCesty(location.pathname);
    if (CHODI_PRO_DATA.indexOf(appka) < 0 || !beznaKarta()) return;
    if (cti(localStorage, ZNACKA) !== null) return;
    if (cti(sessionStorage, TAH) !== null) return;
    // Bez fungujícího úložiště by se chodilo pořád dokola, proto radši nic.
    if (!zapis(sessionStorage, TAH, '1')) return;
    if (!zapis(localStorage, 'garon:prenos-zkouska', '1')) return;
    try { localStorage.removeItem('garon:prenos-zkouska'); } catch (e) { /* nic */ }
    skryj();
    location.replace('https://' + STARA + '/' + appka + zaAppkou(location.pathname, appka) + location.search + location.hash);
  }

  // ── garon.cz/prenos/: zapsat a pokračovat ──────────────────────────────────
  /** Skupina klíčů = data jedné appky; skupina se přenáší celá, nebo vůbec. */
  function skupina(klic) {
    if (klic === 'g92:settings' || klic === 'g92:activity') return klic;
    var m = /^g92:([^:]+):/.exec(klic);
    if (m) return m[1];
    if (klic.indexOf('kpn:') === 0) return 'KartyProNas';
    if (klic.indexOf('naramky:') === 0) return 'Naramky';
    m = /^(spojovacka|tanky|komari|ryby|dots)[._:-]/.exec(klic);
    return m ? m[1] : klic;
  }
  function slouc(stara) {
    var skupiny = {};
    var klic;
    for (klic in stara) {
      if (!Object.prototype.hasOwnProperty.call(stara, klic) || typeof stara[klic] !== 'string' || !KLICE.test(klic)) continue;
      var s = skupina(klic);
      (skupiny[s] = skupiny[s] || []).push(klic);
    }
    var obsazene = {};
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k) obsazene[skupina(k)] = true;
    }
    var zapsano = 0;
    for (var jmeno in skupiny) {
      if (!Object.prototype.hasOwnProperty.call(skupiny, jmeno)) continue;
      if (jmeno === 'g92:activity' && obsazene[jmeno]) {
        // Záznamy „naposledy hráno“: doplnit appky, které tu ještě nejsou.
        try {
          var nove = JSON.parse(localStorage.getItem(jmeno)) || {};
          var stare = JSON.parse(stara[jmeno]) || {};
          var pridano = false;
          for (var appId in stare) {
            if (Object.prototype.hasOwnProperty.call(stare, appId) && !Object.prototype.hasOwnProperty.call(nove, appId)) {
              nove[appId] = stare[appId];
              pridano = true;
            }
          }
          if (pridano && zapis(localStorage, jmeno, JSON.stringify(nove))) zapsano++;
        } catch (e) { /* poškozený záznam nechat být */ }
        continue;
      }
      if (obsazene[jmeno]) continue;
      for (var j = 0; j < skupiny[jmeno].length; j++) {
        if (zapis(localStorage, skupiny[jmeno][j], stara[skupiny[jmeno][j]])) zapsano++;
      }
    }
    return zapsano;
  }
  /** Jen cesta do stěhované appky na garon.cz, nikam jinam. */
  function bezpecnaCesta(c) {
    if (typeof c !== 'string' || c.charAt(0) !== '/' || c.charAt(1) === '/' || c.indexOf('\\') >= 0) return null;
    var appka = appkaZCesty(c);
    if (!appka || zaAppkou(c, appka).charAt(0) !== '/') return null;
    try {
      var url = new URL(c, location.origin);
      if (url.origin !== location.origin || appkaZCesty(url.pathname) !== appka) return null;
      return '/' + appka.toLowerCase() + zaAppkou(url.pathname, appka) + url.search + url.hash;
    } catch (e) { return null; }
  }
  function prijmout() {
    var kotva = location.hash.slice(1);
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* nic */ }
    // Stránka /prenos/ podle atributu na <html> ukáže zprávu.
    var stav = function (jmeno, cesta) {
      document.documentElement.setAttribute('data-prenos', jmeno);
      if (jmeno !== 'chyba') return;
      // Po chybě se v téhle relaci pro data znovu nechodí (jinak by se to opakovalo dokola).
      zapis(sessionStorage, TAH, '1');
      var appka = cesta ? appkaZCesty(cesta) : null;
      if (!appka) return;
      var doplnit = function () {
        var stara = document.querySelector('[data-prenos-odkaz="stara"]');
        var nova = document.querySelector('[data-prenos-odkaz="nova"]');
        if (stara) stara.setAttribute('href', 'https://' + STARA + '/' + appka + '/?zustat=1');
        if (nova) nova.setAttribute('href', '/' + appka.toLowerCase() + '/');
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', doplnit);
      else doplnit();
    };
    if (!/^[jd]\.[A-Za-z0-9_-]+$/.test(kotva)) { stav('prazdne'); return; }
    var bajty;
    try { bajty = zB64(kotva.slice(2)); } catch (e) { stav('chyba'); return; }
    var text = kotva.charAt(0) === 'd' ? dekomprimuj(bajty) : Promise.resolve(new TextDecoder().decode(bajty));
    text.then(function (t) {
      var balik = JSON.parse(t);
      if (!balik || balik.v !== 1 || typeof balik.ls !== 'object' || balik.ls === null) throw new Error('balik');
      var cesta = bezpecnaCesta(balik.c);
      if (!cesta) throw new Error('cesta');
      try {
        slouc(balik.ls);
      } catch (e) {
        stav('chyba', cesta);
        return;
      }
      zapis(localStorage, ZNACKA, JSON.stringify({ kdy: Date.now() }));
      stav('hotovo', cesta);
      location.replace(cesta);
    }).catch(function () { stav('chyba'); });
  }

  try {
    if (location.hostname === STARA) odeslat();
    else if (location.hostname === NOVA || location.hostname === 'www.' + NOVA) {
      if (location.pathname === '/prenos/') prijmout();
      else vyzvednout();
    }
  } catch (e) {
    ukaz();
  }
})();
