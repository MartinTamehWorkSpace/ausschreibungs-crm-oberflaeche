"use strict";
/* Ausschreibungs CRM von Plumplori. Spricht nur mit dem eigenen Server (/api/v1), alle Texte als textContent.
   fenster merkt sich, welches Seitenfenster offen ist, damit es nach jeder Änderung mit frischen Daten neu gezeichnet wird. */

const S = { daten: null, karte: null, tab: "schnell", stufe: null, schwerpunkt: null, vorgabe: null, plattform: null, land: null, ort: null, such: "", limit: 80, fenster: null, sort: null, akten: [], akte: null };
const akteVon = (id) => S.akten.find((k) => k.id === id);
const auftragVon = (id) => S.daten && S.daten.auftraege.find((a) => a.id === id);
// Was im Netz schon geht, nennt die Netlify Funktion in v1/ich (die Oberfläche ist oft früher online). Am Mac geht alles.
const netzKann = (f) => !S.netz || !!(S.ich && S.ich.faehig && S.ich.faehig.includes(f));

/* Spalten der Liste: Name, Sortierwert, erste Richtung beim Klick (-1 höchster zuerst, 1 niedrigster oder A zuerst) */
const SPALTEN = [
  ["Score", (a) => a.gesamt, -1],
  ["Auftrag", (a) => a.titel.toLowerCase(), 1],
  ["Schwerpunkt", (a) => (a.ausschluss || a.schwerpunkt || "").toLowerCase(), 1],
  ["Portfolio Fit", (a) => a.fit, -1],
  ["Umsetzung", (a) => a.umsetzung, -1],
  ["Volumen", (a) => a.volumen || null, -1],
  ["Frist", (a) => a.frist || null, 1],
  ["Plattform", (a) => (a.plattform || "").toLowerCase(), 1],
  ["Stufe", (a) => PIPE.indexOf(a.stufe), 1],
];

function sortiert(liste) {
  if (!S.sort) return liste;
  const [, wert] = SPALTEN[S.sort.spalte];
  const r = S.sort.richtung;
  // Leere Werte stehen immer unten, gleiche Werte nach Score
  return [...liste].sort((x, y) => {
    const p = wert(x), q = wert(y);
    if (p == null || p === "") return q == null || q === "" ? y.gesamt - x.gesamt : 1;
    if (q == null || q === "") return -1;
    const v = typeof p === "string" ? p.localeCompare(q, "de") : p - q;
    return v ? v * r : y.gesamt - x.gesamt;
  });
}

function kopf() {
  $("thead").replaceChildren(...SPALTEN.map(([name, , erst], i) => {
    const an = S.sort && S.sort.spalte === i;
    const pfeil = an ? (S.sort.richtung === -1 ? "↓" : "↑") : "↕";
    const hinweis = an ? (S.sort.richtung === erst ? "nochmal klicken: umgekehrt" : "nochmal klicken: Standard") : "klicken zum Sortieren";
    return h("button", { class: "sp" + (an ? " an" : "") + (name === "Volumen" ? " geld" : ""), type: "button", role: "columnheader", title: name + ": " + hinweis,
      "aria-sort": an ? (S.sort.richtung === -1 ? "descending" : "ascending") : "none",
      onclick: () => {
        // 1. Klick erste Richtung, 2. Klick umgekehrt, 3. Klick zurück zur Standardreihenfolge
        S.sort = !an ? { spalte: i, richtung: erst } : S.sort.richtung === erst ? { spalte: i, richtung: -erst } : null;
        S.limit = 80;
        zeichnen();
      } }, name, h("i", {}, pfeil));
  }));
}
const SVG = "http://www.w3.org/2000/svg";
const AKTIV = ["vorgemerkt", "vorbereitung", "anfrage_raus", "beantwortet"];
const GEWONNEN = ["projekt", "umsetzung", "uebergeben"];
const PIPE = ["neu", "vorgemerkt", "vorbereitung", "anfrage_raus", "beantwortet", "projekt", "umsetzung", "uebergeben", "bezahlt"];
const VERFAHREN = { "open": "Offen", "de-open": "Öffentliche Ausschreibung", "us-open": "Offen (unterschwellig)",
  "restricted": "Nicht offen, 2 Stufen", "neg-w-call": "Verhandlung mit Teilnahmewettbewerb", "neg-wo-call": "Verhandlung ohne Teilnahmewettbewerb",
  "comp-dial": "Wettbewerblicher Dialog", "innovation": "Innovationspartnerschaft", "oth-single": "Sonstiges, 1 Stufe", "oth-mult": "Sonstiges, mehrere Stufen",
  "de-comp-w-call": "Verhandlung mit Teilnahmewettbewerb", "de-restricted-w-call": "Beschränkt mit Teilnahmewettbewerb" };
const $ = (id) => document.getElementById(id);

/* Strichsymbole in der Linienstärke der Website statt bunter Emojis */
const IKON = {
  blitz: "M13 2 4 14h7l-1 8 9-12h-7z",
  haken: "M5 12.5l4.5 4.5L19 7.5",
  funke: "M12 3v5M12 16v5M3 12h5M16 12h5M6.3 6.3l2.8 2.8M14.9 14.9l2.8 2.8M6.3 17.7l2.8-2.8M14.9 9.1l2.8-2.8",
  clip: "M20.5 11.5l-8.4 8.4a5 5 0 0 1-7.1-7.1l8.4-8.4a3.3 3.3 0 0 1 4.7 4.7l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.7-7.7",
  person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0",
  ordner: "M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z",
  hoch: "M12 16V4M7 9l5-5 5 5M4 16v2.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V16",
  mic: "M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3zM18.5 11.5a6.5 6.5 0 0 1-13 0M12 18v3",
  pfeil: "M7 17 17 7M9 7h8v8",
  weiter: "M5 12h14M13 6l6 6-6 6",
  team: "M16 20v-1.5a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4V20M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM22 20v-1.5a4 4 0 0 0-3-3.9M15.5 4.1a3.5 3.5 0 0 1 0 6.8",
  tuer: "M9 20H5.5A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4H9M15.5 16.5 20 12l-4.5-4.5M20 12H9",
};
const ikon = (name) => svg("svg", { class: "ikon", viewBox: "0 0 24 24", "aria-hidden": "true" }, svg("path", { d: IKON[name] }));

/* Regel: Nach einem Punkt beginnt der nächste Satz in einer neuen Zeile. Abkürzungen wie „z. B.“ oder „ca.“ trennen nicht. */
const SATZ = /(?<=\.)(?<!\b(?:z|B|d|h|u|a|ggf|bzw|inkl|Nr|St|Dr|Abs|ca|vgl|Mio|Tsd|Std)\.)\s+(?=[A-ZÄÖÜ„"0-9])/;
function zeilen(wurzel) {
  for (const el of wurzel.querySelectorAll(".lead, .hinweis, .d-kopf p, .verlangt li, .akte-hinweis, .akte-leer, .ablage small, .stand > p, .leer-karte > p, .schritt p, .nw-liste p, .frist-zeile")) {
    const gang = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const treffer = [];
    while (gang.nextNode()) if (SATZ.test(gang.currentNode.data)) treffer.push(gang.currentNode);
    for (const t of treffer) {
      const teile = t.data.split(SATZ);
      const stueck = document.createDocumentFragment();
      teile.forEach((s, i) => { if (i) stueck.append(document.createElement("br")); stueck.append(s); });
      t.replaceWith(stueck);
    }
  }
}

function h(tag, attrs, ...kinder) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style") Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kinder.flat()) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}

// Beträge tragen die Klasse „geld“: Mitarbeiter sehen sie nicht, der Server liefert sie ihnen gar nicht erst
const euro = (n) => n == null ? "offen" : new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 }).format(n) + " €";
const kurzEuro = (n) => n >= 1e6 ? (n / 1e6).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " Mio. €"
  : n >= 1000 ? Math.round(n / 1000).toLocaleString("de-DE") + " Tsd. €" : euro(n);
const datum = (s) => s ? new Date(s.slice(0, 10) + "T12:00").toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
const stufeName = (id) => (S.daten.stufen.find((s) => s.id === id) || {}).name || id;

async function api(pfad, daten) {
  const opt = daten ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(daten) } : {};
  const r = await fetch(pfad, opt);
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && S.netz && !pfad.startsWith("/api/v1/anmelden")) { anmelden(); throw new Error("Bitte anmelden"); }
  if (!r.ok) throw new Error(j.fehler || "Fehler " + r.status);
  return j;
}
// Aufgaben für den Mac (Netz): kurze Rückmeldung statt Ergebnis
const wartet = (r, was) => r.wartet ? (toast(r.mac ? was + ": Der Mac erledigt das in 1 bis 3 Minuten." : was + ": Wartet, bis der Mac wieder an ist."), abrufStatus(), true) : false;

/* ---------- Konten (nur im Netz) ---------- */
function fensterZeigen(...inhalt) {
  let o = $("login");
  if (!o) { o = h("div", { id: "login", class: "login" }); document.body.append(o); }
  // Bildmarke und Name wie in der Kopfleiste
  const marke = document.querySelector(".kopf .logo").cloneNode(true);
  marke.removeAttribute("href");
  o.replaceChildren(h("div", { class: "loginbox" }, marke, ...inhalt));
  zeilen(o);
  return o;
}
function anmelden() {
  if ($("login")) return;
  const mail = h("input", { type: "email", autocomplete: "username", placeholder: "Mail", required: true });
  const pw = h("input", { type: "password", autocomplete: "current-password", placeholder: "Passwort", required: true });
  const f = h("p", { class: "hinweis" });
  fensterZeigen(h("form", { onsubmit: async (e) => {
    e.preventDefault(); f.textContent = "";
    try { await api("/api/v1/anmelden", { mail: mail.value, passwort: pw.value }); location.reload(); } catch (err) { f.textContent = err.message; }
  } }, mail, pw, f, h("button", { class: "btn", type: "submit" }, "Anmelden")));
  setTimeout(() => mail.focus(), 50);
}
function passwortFestlegen(token) {
  const pw = h("input", { type: "password", autocomplete: "new-password", placeholder: "Neues Passwort, mindestens 12 Zeichen", minlength: "12", required: true });
  const f = h("p", { class: "hinweis" }, "Willkommen. Lege dein Passwort fest.");
  fensterZeigen(h("form", { onsubmit: async (e) => {
    e.preventDefault();
    try { await api("/api/v1/einladung", { token, passwort: pw.value }); location.replace("/"); } catch (err) { f.textContent = err.message; }
  } }, pw, f, h("button", { class: "btn", type: "submit" }, "Passwort speichern")));
}
async function team() {
  const liste = await api("/api/v1/nutzer").catch((e) => (toast(e.message), null));
  if (!liste) return;
  const linkZeigen = (link) => link && (navigator.clipboard?.writeText(link).catch(() => {}), toast("Link kopiert, 72 Stunden gültig. Bitte selbst an die Person schicken."), info.replaceChildren("Link zum Passwort festlegen: ", h("code", {}, link)));
  const info = h("p", { class: "hinweis" });
  const name = h("input", { placeholder: "Name", maxlength: "40" }), mail = h("input", { type: "email", placeholder: "Mail" });
  // Rechte prüft der Server, die Ansicht blendet nur aus. Jeder Admin steht gleich als „Admin“ da.
  const admins = darf("admins");
  const rolle = h("select", {}, h("option", { value: "mitarbeiter" }, "Mitarbeiter"), admins ? h("option", { value: "admin" }, "Admin") : null);
  // mac: letzte Meldung der eigenen Claude Station (PRD 17), 0 heißt verbunden, aber noch nie gemeldet
  const macInfo = (n) => n.mac == null ? "" : n.mac ? " · Mac verbunden, zuletzt " + uhrzeit(n.mac) : " · Mac wird verbunden";
  const zeile = (n) => h("li", {}, h("b", {}, n.name), " ", n.mail, " · ", n.rolle === "admin" ? "Admin" : "Mitarbeiter", n.aktiv ? "" : " · gesperrt", n.passwort ? "" : " · Passwort fehlt", macInfo(n),
    n.mail === S.ich.mail || (n.rolle === "admin" && !admins) ? null : h("span", { class: "d-aktionen" },
      admins ? h("button", { class: "btn zweit", type: "button", onclick: async () => { await api("/api/v1/nutzer", { mail: n.mail, rolle: n.rolle === "admin" ? "mitarbeiter" : "admin" }); team(); } }, n.rolle === "admin" ? "Zu Mitarbeiter" : "Zu Admin") : null,
      h("button", { class: "btn zweit", type: "button", onclick: async () => linkZeigen((await api("/api/v1/nutzer", { mail: n.mail, link: true })).link) }, "Passwort Link"),
      h("button", { class: "btn zweit", type: "button", onclick: async () => { await api("/api/v1/nutzer", { mail: n.mail, aktiv: !n.aktiv }); team(); } }, n.aktiv ? "Sperren" : "Freigeben")));
  oeffnen(h("div", {},
    h("div", { class: "d-kopf" }, h("h2", {}, "Team"), h("p", {}, "Admins holen neue Aufträge, prüfen Unterlagen und verwalten das Team. Mitarbeiter arbeiten mit den vorhandenen Aufträgen.")),
    h("div", { class: "d-sek" }, h("ul", { class: "team" }, ...liste.map(zeile))),
    h("form", { class: "d-sek", onsubmit: async (e) => {
      e.preventDefault();
      try { const r = await api("/api/v1/nutzer", { name: name.value, mail: mail.value, rolle: rolle.value }); await team(); linkZeigen(r.link); } catch (err) { toast(err.message); }
    } }, h("h4", {}, "Person einladen"), h("div", { class: "feld" }, name), h("div", { class: "feld" }, mail), h("div", { class: "feld" }, rolle),
      h("button", { class: "btn", type: "submit" }, "Einladen")),
    info,
    stationTeil(),
    darf("mac") ? h("div", { class: "d-sek" }, h("h4", {}, "Mac mit dem CRM Server"),
      h("p", { class: "hinweis" }, "Er holt neue Aufträge und prüft Unterlagen. Den Schlüssel einmal in data/abgleich.json eintragen."),
      h("button", { class: "btn zweit", type: "button", onclick: async () => { const r = await api("/api/v1/schluessel", {}); info.replaceChildren("Schlüssel, wird nur jetzt angezeigt: ", h("code", {}, r.schluessel)); } }, "Schlüssel erzeugen")) : null));
}
// Rechte, die nur v1/ich nennt (darf). Am Mac gilt alles.
const darf = (recht) => !S.netz || !!(S.ich && S.ich.darf && S.ich.darf.includes(recht));
// Uhrzeit für Meldungen: heute „14:32 Uhr“, sonst „09.12. 14:32 Uhr“. t: Millisekunden oder Ortszeit wie „2026-12-10T14:32:05“
const uhrzeit = (t) => {
  const d = new Date(typeof t === "string" ? t.slice(0, 19) : t);
  if (!t || isNaN(d)) return "";
  return (d.toDateString() === new Date().toDateString() ? "" : d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" }) + " ")
    + d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr";
};
// „um 14:32 Uhr“, an einem anderen Tag „am 09.12. um 14:32 Uhr“
const wann = (t) => { const u = uhrzeit(t); return !u ? "" : /^\d\d\.\d\d\. /.test(u) ? "am " + u.replace(" ", " um ") : "um " + u; };
// Befehl fürs Terminal: sucht das Einrichten in OneDrive, die Ausführungsrechte einer Datei überträgt OneDrive nicht
const STATION_BEFEHL = "f=\"$(find ~/Library/CloudStorage -maxdepth 7 -name mac_verbinden.sh -path '*03 CRM DATEN*' 2>/dev/null | head -1)\"; "
  + "if [ -n \"$f\" ]; then bash \"$f\"; else echo \"Der Ordner AUSSCHREIBUNGEN fehlt in OneDrive auf diesem Mac\"; fi";
const kopierKnopf = (text, was) => h("button", { class: "btn zweit", type: "button", onclick: () => navigator.clipboard?.writeText(text).then(() => toast(was + " kopiert."), () => toast("Bitte von Hand markieren und kopieren.")) }, "Kopieren");
// Eigener Mac als Claude Station (PRD 17, Martin 10.12.2026: „dass jeder lokal sein Claude connecten kann“). Nur online, nur für
// Admins und nicht für den Mac mit dem CRM Server, der baut ohnehin.
function stationTeil() {
  if (!S.netz || !netzKann("station") || S.ich.rolle !== "admin" || S.ich.hauptmac) return null;
  const st = S.ich.station, box = h("div", { class: "d-sek station" });
  const neuLaden = async () => { S.ich = await api("/api/v1/ich"); box.replaceWith(stationTeil() || h("div")); };
  const verbinden = async (e) => {
    e.currentTarget.disabled = true;
    try {
      const r = await api("/api/v1/station/schluessel", {});
      S.ich.station = { t: 0, heute: 0 };
      box.replaceChildren(h("h4", { class: "claude" }, "Claude auf meinem Mac"), h("ol", { class: "schritte" },
        h("li", {}, "Terminal öffnen: Programme, Dienstprogramme, Terminal."),
        h("li", {}, "Diesen Befehl einfügen und Enter drücken:", h("code", {}, STATION_BEFEHL), kopierKnopf(STATION_BEFEHL, "Befehl")),
        h("li", {}, "Fragt das Terminal nach dem Schlüssel, diesen einfügen. Er wird nur jetzt angezeigt:", h("code", {}, r.schluessel), kopierKnopf(r.schluessel, "Schlüssel")),
        h("li", {}, "macOS fragt einmal, ob „Plumplori CRM Station“ auf OneDrive zugreifen darf: Erlauben.")),
      h("p", { class: "hinweis" }, "Dafür braucht dein Mac OneDrive mit dem Ordner AUSSCHREIBUNGEN und Claude Code mit deinem Konto.\nSobald dein Mac sich meldet, steht hier „Mac verbunden“."));
      warten(0);
    } catch (err) { toast(err.message); e.currentTarget.disabled = false; }
  };
  // Nach dem Einrichten meldet sich die Station: dann gleich „Mac verbunden“ zeigen, höchstens 15 Minuten lang nachsehen
  const warten = (n) => setTimeout(async () => {
    if (!box.isConnected || n > 60) return;
    const ich = await api("/api/v1/ich").catch(() => null);
    if (ich && ich.station && ich.station.t) { S.ich = ich; toast("Dein Mac ist verbunden. Claude baut deine Klicks ab jetzt dort."); return box.replaceWith(stationTeil() || h("div")); }
    warten(n + 1);
  }, 15000);
  const trennen = async (e) => {
    e.currentTarget.disabled = true;
    try {
      await api("/api/v1/station/schluessel", { trennen: true });
      toast("Getrennt. Claude baut deine Klicks wieder auf " + macWort(macName(null), true) + ".");
      await neuLaden();
    } catch (err) { toast(err.message); e.currentTarget.disabled = false; }
  };
  const an = st && st.t && Date.now() - st.t < 150000;
  box.append(h("h4", { class: "claude" }, "Claude auf meinem Mac"),
    h("p", { class: "hinweis" }, !st ? "Verbindest du deinen Mac, baut Claude deine Klicks dort mit deinem eigenen Claude Konto.\nIst er aus, baut wie bisher " + macWort(macName(null), false) + "."
      : !st.t ? "Dein Mac wird verbunden.\nSobald er sich meldet, baut Claude deine Klicks dort."
      : (an ? "Mac verbunden und an. " : "Mac verbunden, zuletzt " + uhrzeit(st.t) + ". ") + (st.heute ? st.heute + (st.heute === 1 ? " Lauf" : " Läufe") + " heute.\n" : "\n")
        + "Ist er aus, baut " + macWort(macName(null), false) + "."),
    h("div", { class: "d-aktionen" },
      h("button", { class: st ? "btn zweit" : "btn", type: "button", onclick: verbinden }, st ? "Neu einrichten" : "Meinen Mac verbinden"),
      st ? h("button", { class: "btn zweit", type: "button", onclick: trennen }, "Verbindung trennen") : null));
  return box;
}
async function konto() {
  // Der Mac Server läuft nur unter 127.0.0.1 und kennt keine Konten: dort nicht erst fragen (sonst 1 Fehler 404 in der Konsole)
  if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) { S.ich = { rolle: "admin" }; return true; }
  const r = await fetch("/api/v1/ich");
  if (r.status === 404) { S.ich = { rolle: "admin" }; return true; } // lokaler Mac Server ohne Konten
  S.netz = true;
  document.body.classList.add("netz");
  const t = new URLSearchParams(location.search).get("einladung");
  if (t) { passwortFestlegen(t); return false; }
  if (r.status === 401) { anmelden(); return false; }
  S.ich = await r.json();
  document.body.classList.toggle("mitarbeiter", S.ich.rolle !== "admin");
  // Gleich große Knöpfe mit Symbol, auf dem Mobilgerät nur das Symbol
  $("abruf").after(h("div", { class: "ich" },
    S.ich.rolle === "admin" ? h("button", { class: "cmd", type: "button", title: "Team und Konten", onclick: team }, ikon("team"), h("span", {}, "Team")) : null,
    h("button", { class: "cmd", type: "button", title: S.ich.name + " abmelden, " + S.ich.mail, onclick: async () => { await api("/api/v1/abmelden", {}); location.reload(); } }, ikon("tuer"), h("span", {}, "Abmelden"))));
  return true;
}

function toast(text) {
  const t = $("toast");
  // Auch hier jeder Satz in einer eigenen Zeile (SATZ), egal ob der Text von hier oder vom Server kommt
  t.replaceChildren(...String(text).split(SATZ).flatMap((s, i) => (i ? [h("br"), s] : [s])));
  t.hidden = false;
  clearTimeout(toast.z);
  toast.z = setTimeout(() => (t.hidden = true), 3800);
}

async function laden() {
  if (!S.karte) S.karte = await api("/karte.json").catch(() => null);
  // Firmendaten liegen nur auf dem Mac: im Netz fragt die Oberfläche gar nicht erst danach
  [S.daten, S.akten, S.firma] = await Promise.all([api("/api/v1/daten"), api("/api/v1/akten").catch(() => []),
    S.netz ? null : api("/api/v1/firma").then((r) => r.vollstaendig).catch(() => null)]);
  zeichnen();
  nachZeichnen();
  if (S.akten.some(claudeDran)) claudeBeobachten();
}

/* ---------- Auswahl je Reiter ---------- */
function imReiter(a, tab) {
  switch (tab) {
    case "schnell": return a.stufe === "neu" && !!a.schnell;
    case "passend": return a.stufe === "neu" && !a.ausschluss && !a.nur_vorgabe && a.gesamt >= 60;
    case "neu": return a.neu && !a.ausschluss && !a.nur_vorgabe;
    case "pipeline": return a.stufe !== "neu" && a.stufe !== "verworfen";
    case "alle": return (!a.ausschluss && !a.nur_vorgabe) || a.stufe !== "neu";
    case "aussortiert": return !!a.ausschluss && a.stufe === "neu" || a.stufe === "verworfen";
    default: return true;
  }
}

function gefiltert(ohneOrt) {
  const q = S.such.toLowerCase();
  return S.daten.auftraege.filter((a) =>
    (ohneOrt || !S.land || a.bundesland === S.land) &&
    (ohneOrt || !S.ort || S.ort.ids.includes(a.id)) &&
    (S.vorgabe ? !a.ausschluss || a.stufe !== "neu" : S.stufe ? a.stufe === S.stufe : imReiter(a, S.tab)) &&
    (!S.schwerpunkt || a.schwerpunkt === S.schwerpunkt) &&
    (!S.vorgabe || a.vorgaben.some((v) => v.id === S.vorgabe)) &&
    (!S.plattform || a.plattform === S.plattform) &&
    (!q || (a.titel + " " + a.auftraggeber + " " + a.ort + " " + a.plattform).toLowerCase().includes(q)));
}

/* ---------- Zeichnen ---------- */
function zeichnen() {
  const A = S.daten.auftraege;
  const summe = (l) => l.reduce((s, a) => s + (a.volumen || 0), 0);
  const passend = A.filter((a) => imReiter(a, "passend"));
  const schnell = A.filter((a) => imReiter(a, "schnell"));
  const neu = A.filter((a) => imReiter(a, "neu"));
  const aktiv = A.filter((a) => AKTIV.includes(a.stufe));
  const gewonnen = A.filter((a) => GEWONNEN.includes(a.stufe));
  const bezahlt = A.filter((a) => a.stufe === "bezahlt");

  // Klick auf eine Zahl stellt die Liste auf diesen Reiter und springt hin
  const tile = (titel, liste, sub, ziel) => h("button", { class: "tile" + (ziel === "schnell" ? " schnell" : ""), type: "button", title: sub,
    onclick: () => { S.stufe = null; S.tab = ziel; S.limit = 80; zeichnen(); $("tabs").scrollIntoView({ behavior: "smooth", block: "start" }); } },
    h("h3", {}, ziel === "schnell" ? ikon("blitz") : null, titel),
    h("div", { class: "zahl" }, h("div", { class: "n" }, liste.length), h("div", { class: "v geld" }, "ca. " + kurzEuro(summe(liste)))));
  $("tiles").replaceChildren(
    tile("Schnellgeld", schnell, "In 1 Woche übergeben, ohne Termine vor Ort", "schnell"),
    tile("Passend offen", passend, "Score ab 60, noch nicht bearbeitet", "passend"),
    tile("Neu", neu, "In den letzten 2 Tagen veröffentlicht", "neu"),
    tile("In Arbeit", aktiv, "Vorgemerkt bis beantwortet", "pipeline"),
    tile("Gewonnen", gewonnen, "Projekt, Umsetzung, übergeben", "pipeline"),
    tile("Bezahlt", bezahlt, "Auf dem Konto", "pipeline"));

  $("pipe").replaceChildren(...PIPE.map((id) => {
    const l = A.filter((a) => a.stufe === id && (id !== "neu" || imReiter(a, "passend")));
    return h("button", { class: "stage" + (S.stufe === id ? " aktiv" : ""), type: "button", title: id === "neu" ? "Neu und passend" : stufeName(id),
      onclick: () => { S.stufe = S.stufe === id ? null : id; S.limit = 80; zeichnen(); } },
      h("div", { class: "k" }, h("span", { class: "led" + (l.length ? "" : " aus") }), stufeName(id)),
      h("div", { class: "zahl" }, h("div", { class: "n" }, l.length), h("div", { class: "v geld" }, l.length ? "ca. " + kurzEuro(summe(l)) : "0 €")));
  }));

  const tabs = [["schnell", "Schnellgeld", "blitz"], ["passend", "Passend"], ["neu", "Neu"], ["pipeline", "Pipeline"], ["alle", "Alle"], ["plattformen", "Plattformen"], ["aussortiert", "Aussortiert"]];
  $("tabs").replaceChildren(...tabs.map(([id, name, bild]) => {
    const z = id === "plattformen" ? new Set(A.map((a) => a.plattform)).size : A.filter((a) => imReiter(a, id)).length;
    return h("button", { class: "tab" + (!S.stufe && S.tab === id ? " aktiv" : ""), role: "tab", type: "button",
      onclick: () => { S.tab = id; S.stufe = null; S.limit = 80; zeichnen(); } }, bild ? ikon(bild) : null, name, h("span", { class: "z" }, z));
  }));

  $("schwerpunkte").replaceChildren(...S.daten.schwerpunkte.map((s) => {
    const n = A.filter((a) => a.schwerpunkt === s && imReiter(a, S.tab)).length;
    return h("button", { class: "chip" + (S.schwerpunkt === s ? " an" : ""), type: "button",
      onclick: () => { S.schwerpunkt = S.schwerpunkt === s ? null : s; zeichnen(); } }, s, h("span", {}, n));
  }));
  $("vorgaben").replaceChildren(...S.daten.vorgaben.map((v) => h("span", { class: "chip vg" + (S.vorgabe === v.nr ? " an" : "") },
    h("button", { type: "button", title: "Suchwörter: " + v.woerter.join(", "),
      onclick: () => { S.vorgabe = S.vorgabe === v.nr ? null : v.nr; S.tab = "alle"; S.stufe = null; zeichnen(); } },
      ikon("mic"), v.woerter.join(", ") + " (" + A.filter((a) => a.vorgaben.some((x) => x.id === v.nr)).length + ")"),
    h("button", { class: "x", type: "button", title: "Vorgabe löschen", onclick: () => vorgabeLoeschen(v.nr) }, "×"))));
  if (S.plattform) $("vorgaben").append(h("span", { class: "chip an" }, "Plattform: " + S.plattform,
    h("button", { class: "x", type: "button", onclick: () => { S.plattform = null; zeichnen(); } }, "×")));

  $("ortfilter").replaceChildren(
    S.land ? h("span", { class: "chip an" }, "Land: " + landName(S.land), h("button", { class: "x", type: "button", onclick: () => { S.land = null; zeichnen(); } }, "×")) : [],
    S.ort ? h("span", { class: "chip an" }, "Ort: " + S.ort.name, h("button", { class: "x", type: "button", onclick: () => { S.ort = null; zeichnen(); } }, "×")) : []);
  karte();
  akten();
  firmaKarte();
  zeilen(document.querySelector("main"));
  const pf = !S.stufe && S.tab === "plattformen";
  $("thead").hidden = pf;
  if (pf) return plattformen();
  kopf();
  const liste = sortiert(gefiltert());
  const mehr = liste.length > S.limit ? h("button", { class: "mehr", type: "button", onclick: () => { S.limit += 120; zeichnen(); } },
    "Weitere " + Math.min(120, liste.length - S.limit) + " von " + (liste.length - S.limit) + " anzeigen") : [];
  $("liste").replaceChildren(...liste.slice(0, S.limit).map(zeile), ...[mehr].flat());
  $("leer").hidden = liste.length > 0;
  $("leer").textContent = S.vorgabe ? "Zu dieser Vorgabe gibt es in den letzten " + S.daten.tage + " Tagen noch keinen Auftrag. Jeder neue Abruf prüft sie automatisch mit."
    : S.tab === "neu" ? "In den letzten 2 Tagen ist nichts Passendes dazugekommen." : "Keine Aufträge mit diesem Filter.";
  $("fuss").textContent = S.daten.gelesen.toLocaleString("de-DE") + " Dienstleistungsmeldungen der letzten " + S.daten.tage +
    " Tage gelesen, " + A.length + " relevant. Quellen: Datenservice Öffentlicher Einkauf des Bundes (alle angeschlossenen Vergabeplattformen) und service.bund.de. Volumen mit „ca.“ ist geschätzt.";
}

/* ---------- Karte ---------- */
const landName = (id) => ((S.karte && S.karte.laender.find((l) => l.id === id)) || {}).name || id;
const farbe = (g) => g >= 75 ? "var(--neon)" : g >= 55 ? "var(--gelb)" : "var(--rot)";

function svg(tag, attrs, ...kinder) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v);
  }
  kinder.flat().forEach((k) => k && el.append(k));
  return el;
}

function zurListe() {
  S.limit = 400;
  zeichnen();
  const liste = $("liste");
  liste.scrollIntoView({ behavior: "smooth", block: "start" });
  liste.querySelectorAll(".zeile").forEach((z, i) => { if (i < 6) { z.classList.remove("blitz"); void z.offsetWidth; z.classList.add("blitz"); } });
}

function karte() {
  if (!S.karte) return;
  // Nadeln zeigen die Aufträge des aktuellen Reiters und Filters, ohne Orts und Landfilter
  const liste = gefiltert(true).filter((a) => a.punkt);
  const orte = new Map();
  for (const a of liste) {
    const k = a.punkt.join(",");
    const o = orte.get(k) || { x: a.punkt[0], y: a.punkt[1], ids: [], best: 0, name: (a.ort || a.auftraggeber || landName(a.bundesland)) + (a.punkt_genau ? "" : ", Lage ungefähr") };
    o.ids.push(a.id);
    o.best = Math.max(o.best, a.gesamt);
    orte.set(k, o);
  }
  const proLand = {};
  for (const a of liste) if (a.bundesland) proLand[a.bundesland] = (proLand[a.bundesland] || 0) + 1;
  const [bx, by, bw, bh] = S.karte.box;
  const laender = S.karte.laender.map((l) => svg("path", { d: l.d, class: "land" + (proLand[l.id] ? " hat" : "") + (S.land === l.id ? " an" : ""),
    onclick: () => { S.land = S.land === l.id ? null : l.id; S.ort = null; zurListe(); } },
    svg("title", {}, document.createTextNode(l.name + ": " + (proLand[l.id] || 0) + " Aufträge"))));
  const nadeln = [...orte.values()].sort((p, q) => p.best - q.best).map((o) => {
    const n = o.ids.length;
    const r = n > 1 ? Math.min(11, 5.5 + n * 0.9) : 4.6;
    const an = S.ort && S.ort.ids.join() === o.ids.join();
    const titel = S.daten.auftraege.filter((a) => o.ids.includes(a.id)).map((a) => a.gesamt + "  " + a.titel).slice(0, 6).join("\n");
    return svg("g", { class: "nadel" + (an ? " an" : ""), transform: "translate(" + o.x + " " + o.y + ")",
      onclick: (e) => { e.stopPropagation(); S.ort = an ? null : { ids: o.ids, name: o.name + (n > 1 ? " (" + n + ")" : "") }; S.land = null; zurListe(); } },
      svg("circle", { class: "hof", r: r + 5, fill: farbe(o.best) }),
      svg("circle", { class: "kern", r, fill: farbe(o.best) }),
      n > 1 ? svg("text", {}, document.createTextNode(n)) : null,
      svg("title", {}, document.createTextNode(o.name + "\n" + titel)));
  });
  $("karte").replaceChildren(svg("svg", { viewBox: (bx - 8) + " " + (by - 8) + " " + (bw + 16) + " " + (bh + 16), role: "img", "aria-label": "Deutschlandkarte" },
    svg("g", {}, laender), svg("g", {}, nadeln)));
  const vol = {};
  for (const a of liste) if (a.bundesland) vol[a.bundesland] = (vol[a.bundesland] || 0) + (a.volumen || 0);
  const max = Math.max(1, ...Object.values(proLand));
  // Alle 16 Länder, die mit Aufträgen zuerst. So sieht man auch, wo gerade nichts ausgeschrieben ist.
  const reihe = [...S.karte.laender].sort((p, q) => (proLand[q.id] || 0) - (proLand[p.id] || 0) || p.name.localeCompare(q.name, "de"));
  $("laender").replaceChildren(...reihe.map((l) => {
    const n = proLand[l.id] || 0;
    const b = h("b");
    b.style.width = (100 * n / max) + "%";
    return h("button", { class: "lz" + (S.land === l.id ? " an" : ""), type: "button", title: l.name, disabled: !n && S.land !== l.id,
      onclick: () => { S.land = S.land === l.id ? null : l.id; S.ort = null; zurListe(); } },
      h("span", {}, l.name), h("i", {}, b), h("em", {}, n), h("small", { class: "geld" }, n ? "ca. " + kurzEuro(vol[l.id] || 0) : ""));
  }));
  $("linfo").textContent = Object.keys(proLand).length + " von 16 Ländern";
  const ohne = gefiltert(true).length - liste.length;
  $("kinfo").textContent = liste.length + " auf der Karte" + (ohne ? ", " + ohne + " ohne Ort" : "");
}

function balken(wert, name) {
  const k = wert >= 75 ? "" : wert >= 50 ? " mid" : " low";
  const b = h("b");
  b.style.width = wert + "%";
  return h("div", { class: "bar" + k, title: name }, wert + " / 100", h("i", {}, b));
}

function fristZelle(a) {
  if (!a.frist) return h("div", { class: "frist" }, "prüfen", h("small", {}, "keine Angabe"));
  const t = a.frist_tage;
  const k = t != null && t <= 3 ? " knapp" : t != null && t <= 10 ? " bald" : "";
  return h("div", { class: "frist" + k }, datum(a.frist), h("small", {}, t < 0 ? "abgelaufen" : t === 0 ? "heute" : "noch " + t + " Tage"));
}

function zeile(a) {
  const sc = h("div", { class: "score" }, h("b", {}, a.gesamt));
  sc.style.setProperty("--p", a.gesamt);
  sc.style.setProperty("--c", a.ausschluss ? "var(--rot)" : farbe(a.gesamt));
  return h("div", { class: "zeile" + (a.ausschluss && a.stufe === "neu" ? " raus" : ""), role: "button", tabindex: "0",
    onclick: () => detail(a), onkeydown: (e) => { if (e.key === "Enter") detail(a); } },
    sc,
    h("div", { class: "titel" },
      h("div", { class: "t" }, a.neu ? h("span", { class: "neu-badge" }, "NEU") : null, h("span", {}, a.titel)),
      h("small", {}, a.schnell ? h("span", { class: "tempo-badge", title: "In 1 Woche übergeben, ohne Termine vor Ort" }, ikon("blitz"), "ca. " + a.arbeitstage + " Arbeitstage") : null,
        akteVon(a.id) ? h("span", { class: "tempo-badge", title: "Bewerbung läuft, Ordner ist angelegt" }, ikon("ordner"), "Bewerbung") : null,
        pruefMarke(a),
        [a.auftraggeber, a.ort].filter(Boolean).join(", ") || a.quelle)),
    h("div", {}, h("span", { class: "chip" + (a.ausschluss ? " aus" : "") }, a.ausschluss || a.schwerpunkt)),
    balken(a.fit, "Portfolio Fit"),
    balken(a.umsetzung, "Technische Umsetzung"),
    h("div", { class: "vol geld" }, a.volumen ? (a.volumen_geschaetzt ? "ca. " : "") + kurzEuro(a.volumen) : "offen", h("small", {}, a.wert_info || (a.volumen_geschaetzt ? "Schätzung" : "laut Meldung"))),
    fristZelle(a),
    h("div", { class: "platt", title: a.plattform }, a.plattform),
    h("div", { class: "stufe" }, h("span", { class: "chip s-" + a.stufe }, stufeName(a.stufe)), a.verantwortlich ? h("small", {}, a.verantwortlich) : null));
}

function plattformen() {
  const gruppen = {};
  for (const a of S.daten.auftraege) {
    const g = (gruppen[a.plattform] ||= { alle: 0, passend: 0, pipeline: 0, vol: 0 });
    g.alle++;
    if (imReiter(a, "passend")) { g.passend++; g.vol += a.volumen || 0; }
    if (imReiter(a, "pipeline")) g.pipeline++;
  }
  const namen = Object.keys(gruppen).sort((x, y) => gruppen[y].passend - gruppen[x].passend || gruppen[y].alle - gruppen[x].alle);
  $("liste").replaceChildren(h("div", { class: "plattformen" }, namen.map((n) => {
    const g = gruppen[n];
    return h("button", { class: "pf", type: "button", onclick: () => { S.plattform = n; S.tab = "alle"; zeichnen(); } },
      h("b", {}, n),
      h("div", { class: "n" }, h("span", { class: "gruen" }, h("b", {}, g.passend), "passend"), h("span", {}, h("b", {}, g.alle), "relevant"), h("span", {}, h("b", {}, g.pipeline), "in Pipeline")),
      h("small", { class: "geld" }, g.vol ? "Passendes Volumen ca. " + kurzEuro(g.vol) : "Noch nichts Passendes"));
  })));
  $("leer").hidden = namen.length > 0;
  $("leer").textContent = "Noch keine Daten, bitte Aktualisieren drücken.";
}

/* ---------- Bewerbungen: je Auftrag ein Ordner in OneDrive ---------- */
const BEREICH = { "01 VERGABEUNTERLAGEN": "Vergabeunterlagen", "02 ZU BEARBEITEN": "Zu bearbeiten", "03 ANGEBOT": "Angebot",
  "04 EINGEREICHT": "Eingereicht", "05 KOMMUNIKATION": "Kommunikation" };

async function akteAktion(pfad, daten) {
  try {
    const r = await api(pfad, daten);
    if (r.akte) S.akten = S.akten.map((k) => k.id === r.akte.id ? r.akte : k);
    if (typeof r.wissen === "number" && S.daten) S.daten.wissen = r.wissen; // Bestätigen und Anheften füllen die Wissensbasis
    zeichnen();
    nachZeichnen();
    return r;
  } catch (e) { toast(e.message); }
}
const ordnerAuf = (id, bereich) => akteAktion("/api/v1/akte/oeffnen", { id, bereich: bereich || "" });

/* Jeder Punkt liegt in genau 1 Spur: Entwurf von Claude zum Prüfen, baut Claude, braucht euch, fertig.
   Ein älterer Server liefert status und baubar noch nicht, dann liegt alles Offene bei euch. */
const SPUREN = ["entwurf", "claude", "ihr", "fertig"];
const SPUR = { entwurf: "Entwurf prüfen", claude: "Baut Claude", ihr: "Braucht euch", fertig: "Fertig" };
const SPUR_IKON = { entwurf: "haken", claude: "funke", ihr: "person", fertig: "haken" };
const spur = (p) => p.erledigt ? "fertig" : p.status === "entwurf" ? "entwurf" : p.baubar ? "claude" : "ihr";
const zaehlen = (punkte) => punkte.reduce((z, p) => (z[spur(p)]++, z), { entwurf: 0, claude: 0, ihr: 0, fertig: 0 });
const laeuft = (k) => !!(k.claude && k.claude.laeuft);
// Claude Auftrag je Punkt, der neueste zählt: wartet, laeuft, fertig, fehler, zurueck, uebersprungen
const auftragZu = (k, p) => ((k.claude && k.claude.auftraege) || []).find((o) => o.punkt === p.punkt);
const offenBeiClaude = (o) => !!o && (o.stand === "wartet" || o.stand === "laeuft");
const claudeDran = (k) => laeuft(k) || ((k.claude && k.claude.auftraege) || []).some(offenBeiClaude);
const CL_MARKE = { wartet: "wartet", laeuft: "baut", fehler: "Fehler" };
// Auf welchem Mac Claude baut (PRD 17): mac im Auftrag nennt den Admin, auf dessen eigenem Mac er läuft, leer heißt der Mac
// mit dem CRM Server (Name aus v1/status). „Léons Mac“, „Klaus’ Mac“, der eigene heißt „dein Mac“ oder „deinem Mac“.
const macVon = (name) => name + (/[sxzß]$/i.test(name) ? "’" : "s") + " Mac";
const macName = (o) => (o && o.mac) || S.macWer || "Martin";
const macWort = (name, dativ) => S.ich && S.ich.name === name ? (dativ ? "deinem Mac" : "dein Mac") : macVon(name);
const gross = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const startetText = (o) => "Claude startet auf " + macWort(macName(o), true) + " in 1 bis 2 Minuten.";
// Online in jeder Zeile, welcher Mac (PRD 17): „ auf Martins Mac“, „ auf deinem Mac“
const aufMac = (o) => S.netz ? " auf " + macWort(macName(o), true) : "";
// Wann Claude einen Auftrag angenommen hat: der Mac mit dem CRM Server legt ihn an (nr > 0, zeit), eine Station nimmt ihn
// (angenommen). Bis dahin ist er nur gesendet (zeit).
const angenommenUm = (o) => !o ? "" : o.nr > 0 ? o.zeit || "" : o.angenommen || "";
// Wer einen Punkt erledigen kann. Der Server liefert kann, der Stand im Netz erst nach dem Neustart des Mac Servers:
// bis dahin grob wie auf dem Server ableiten (ohne Gruppe, die ins Netz nicht mitgeht)
const MENSCH_PUNKTE = new Set(["Preis eintragen", "Unterschreiben", "Vergabeunterlagen holen", "Angebot einreichen"]);
const kannVon = (p) => p.kann || (MENSCH_PUNKTE.has(p.punkt) ? "mensch" : p.herkunft === "claude" || p.status === "entwurf" || p.baubar ? "claude" : "mensch");
// Wie viel ist automatisch erledigt (PRD 16): Punkte, die CRM oder Claude können, fertig oder als Entwurf da, nicht von Hand
function automatisch(k) {
  const auto = k.punkte.filter((p) => kannVon(p) !== "mensch");
  return { fertig: auto.filter((p) => (p.erledigt || p.status === "entwurf") && p.herkunft !== "hand").length, von: auto.length,
    euch: k.punkte.filter((p) => kannVon(p) === "mensch" && !p.erledigt).length };
}
// Martin 10.12.2026: „von 12 Unterlagen sind jetzt 8 oder 9 schon automatisch ausgefüllt worden, kümmere dich bitte um die
// letzten 2 oder 3“. Rechts, was noch offen ist und wer es macht.
const autoSatz = (k) => {
  const a = automatisch(k), z = zaehlen(k.punkte), n = k.punkte.length;
  const euch = z.ihr === 1 ? "1 braucht euch" : z.ihr + " brauchen euch", zu = claudeGesperrt(k);
  const rest = zu && (z.claude || z.ihr) ? zu + "."
    : z.claude && z.ihr ? z.claude + " kann Claude ausfüllen, " + euch + "."
    : z.claude ? (z.claude === 1 ? "Den letzten kann Claude ausfüllen." : "Die letzten " + z.claude + " kann Claude ausfüllen.")
    : z.ihr ? (z.ihr === 1 ? "Kümmert euch um den letzten." : "Kümmert euch um die letzten " + z.ihr + ".") : "";
  return n ? h("p", { class: "auto-satz" }, h("b", {}, a.fertig + " von " + n),
    (a.fertig === 1 ? " Punkten ist" : " Punkten sind") + (a.fertig ? " schon" : "") + " automatisch erledigt.", rest ? h("span", {}, rest) : null) : null;
};
// Namen aus Dateinamen lesbar machen (Martin 10.12.2026): Formulare der Vergabehandbücher heißen wie ihr Inhalt statt
// „VVB 124_LD ... 07-2019 - Fassung 2022“, dazu Umlaute statt ae und keine Unterstriche oder Bindestriche
const FORMULAR = { "124": "Eigenerklärung zur Eignung", "234": "Erklärung Bietergemeinschaft", "235": "Leistungen anderer Unternehmen",
  "244": "Datenverarbeitung", "248": "Erklärung zu Holzprodukten", "631": "Aufforderung zur Angebotsabgabe", "632": "Bewerbungsbedingungen",
  "633": "Angebotsschreiben", "634": "Besondere Vertragsbedingungen", "635": "Zusätzliche Vertragsbedingungen",
  "5.3": "Vereinbarung Mindestanforderungen Brandenburg" };
const anzeigeName = (n) => {
  const s = String(n).replace(/\.(pdf|docx?|xlsx?|rtf|odt|ods)$/i, ""), nr = s.match(/^(?:VVB|VHB)?\s*(\d{3}|5\.3)(?=[\s_-]|$)/i);
  if (nr && FORMULAR[nr[1]]) return FORMULAR[nr[1]];
  return s.replace(/([a-z])aerung/g, "$1ärung").replace(/([Zz])usaetz/g, "$1usätz").replace(/\bfuer\b/g, "für")
    .replace(/Anforderungensverzeichnis/g, "Anforderungsverzeichnis")
    .replace(/\b(?:Version \d+|Fassung \d{4}|VVB|VHB|LD|\d{2}-\d{4})\b/g, " ")
    .replace(/[_-]+/g, " ").replace(/\s+,/g, ",").replace(/,(?=[A-Za-zÄÖÜäöü])/g, ", ").replace(/\s{2,}/g, " ").trim();
};
const kurzTitel = (k) => k.ordner.replace(/^\d{4}-\d{2}-\d{2}\s+/, "");
// Frist der Bewerbung: aus dem Auftrag, sonst aus den Vergabeunterlagen (etwa nach einer Verlängerung durch die Vergabestelle)
function fristVon(k, a) {
  const f = (a && a.frist) || (k && k.frist_unterlagen) || "";
  if (!f || (a && a.frist)) return a || { frist: f };
  const tage = Math.round((new Date(f.slice(0, 10) + "T12:00") - new Date(new Date().toISOString().slice(0, 10) + "T12:00")) / 864e5);
  return Object.assign({}, a, { frist: f, frist_tage: tage });
}
// Abgesagt, verworfen oder Frist vorbei: dafür baut Claude nichts, es gibt keinen Knopf (Martin 10.12.2026: keine Tokens für
// Anfragen, „die wir am Ende eh nicht einreichen“). Dieselbe Regel prüft der Mac (auftraege.gesperrt), die spätere Frist zählt.
function claudeGesperrt(k) {
  const a = auftragVon(k.id) || {}, f = [a.frist, k.frist_unterlagen].map((x) => String(x || "").slice(0, 10)).sort().pop();
  const grund = a.stufe === "absage" ? "Abgesagt" : a.stufe === "verworfen" ? "Verworfen"
    : f && f < new Date().toLocaleDateString("sv-SE") ? "Frist vorbei" : "";
  return grund ? grund + ", Claude baut hier nichts mehr" : "";
}

// 1 Satz je Punkt: was ist das überhaupt? (Martin 10.12.2026: „Ich habe keine Ahnung, was das sein soll“)
const WAS = [
  [/^Preis eintragen$/, "Euer Preis für diesen Auftrag.\nDas CRM rechnet daraus Summe, Umsatzsteuer und brutto und setzt alles in die Formulare."],
  [/^Unterschreiben$/, "Ort, Datum und Name der Person, die für die Firma unterschreibt.\nIn Textform ersetzt der Name die Unterschrift."],
  [/^Angebot einreichen$/, "Das Hochladen und Absenden auf der Vergabeplattform.\nDas macht immer ein Mensch."],
  [/^Nachweise$/, "Bescheinigungen von Ämtern und Versicherungen, mit denen die Vergabestelle eure Angaben prüft."],
  [/^Referenzen auswählen$/, "Frühere Aufträge, die zeigen, dass ihr so etwas schon umgesetzt habt."],
  [/^Konzept schreiben$/, "Euer inhaltliches Angebot: wie ihr den Auftrag umsetzt."],
  [/^Vergabeunterlagen holen$/, "Die Unterlagen der Vergabestelle mit allen Formularen.\nOhne sie kann das CRM nichts ausfüllen."],
  [/eigenerkl\w*[ _]zur[ _]eignung|^(vvb |vhb )?124(?!\d)/i, "Eure Erklärung, dass die Firma geeignet ist: eingetragen, zahlt Steuern und Beiträge, keine Ausschlussgründe."],
  [/angebotsschreiben|^(vvb |vhb )?633(?!\d)/i, "Das Deckblatt eures Angebots mit Firma, Angebotssumme und Unterschrift."],
  [/preisblatt/i, "Die Preistabelle der Vergabestelle.\nHier stehen eure Einzelpreise."],
  [/tariftreue|mindestentlohnung|mindestanforderung|^5\.3(?!\d)/i, "Eure Zusage, Beschäftigten mindestens den vorgeschriebenen Lohn zu zahlen."],
  [/leistungsbeschreibung/i, "Was genau geliefert werden soll.\nDarin steht auch die Preistabelle für euren Preis."],
  [/anforderung\w*verzeichnis|anforderungskatalog/i, "Die Liste aller Anforderungen an eure Lösung.\nJe Zeile kreuzt ihr an, ob sie zutrifft."],
];
const wasIst = (p) => (WAS.find(([re]) => re.test(p.punkt)) || [])[1]
  || (p.art === "datei" ? "Ein Formular aus den Vergabeunterlagen." : p.auto ? "" : "Ein eigener Punkt dieser Bewerbung.");

// Fortschritt einer Bewerbung: Balken und 3 Zahlen, die nur für diese Bewerbung gelten, nie als Summe über alle (Martin 10.12.2026)
function fortschritt(k, z) {
  const n = k.punkte.length;
  const zahl = (cls, wert, name, text, spuren) => h("button", { class: "az " + cls, type: "button", disabled: !wert,
    title: wert ? wert + " Punkte zeigen" : null, onclick: () => sammelFenster(spuren, k.id) },
    h("span", {}, ikon(SPUR_IKON[spuren[0]]), name), h("b", {}, wert), h("small", {}, text));
  return [h("div", { class: "balken", role: "img", "aria-label": z.fertig + " von " + n + " Punkten fertig" },
    ["fertig", "entwurf", "claude", "ihr"].filter((s) => z[s]).map((s) => { const i = h("i", { class: "b-" + s }); i.style.flex = String(z[s]); return i; })),
  h("div", { class: "auto-zahlen" },
    zahl("fertig", z.fertig, "Fertig", "von " + n + " Punkten", ["fertig"]),
    zahl("claude", z.claude + z.entwurf, "Claude", z.entwurf ? z.entwurf + (z.entwurf === 1 ? " Entwurf" : " Entwürfe") + " zum Prüfen"
      : claudeGesperrt(k) ? "baut hier nichts mehr"
      : S.daten && S.daten.automatik && S.daten.automatik.an ? "baut von selbst"
      // Online ohne Claude Knopf (Netzfunktion noch ohne „claude“) gibt es hier keinen Knopf, gebaut wird an Martins Mac
      : S.netz && !netzKann("claude") ? "baut an Martins Mac" : "baut auf Knopfdruck", ["claude", "entwurf"]),
    zahl("ihr", z.ihr, "Braucht euch", "offen bei euch", ["ihr"]))];
}
// Was Claude in dieser Bewerbung gerade tut, immer mit Uhrzeit: gesendet, angenommen (mit Haken), baut seit. Martin 10.12.2026:
// bestätigt „mit einer Uhrzeit, … damit ich auch klar das Signal habe, hey, Claude hat diesen Auftrag angenommen“
function claudeStatus(k) {
  const c = k.claude || {}, au = c.auftraege || [];
  const bauen = au.filter((o) => o.stand === "laeuft"), warten = au.filter((o) => o.stand === "wartet"), an = warten.filter(angenommenUm);
  const name = (l) => l.length === 1 ? "„" + anzeigeName(l[0].punkt) + "“" : l.length + " Punkte";
  const gesendet = warten[0] && warten[0].zeit ? " " + wann(warten[0].zeit) : "";
  const text = bauen.length ? "Claude baut " + (bauen[0].start ? "seit " + uhrzeit(bauen[0].start) + " " : "gerade ") + name(bauen) + aufMac(bauen[0]) + "."
    : c.laeuft ? "Claude baut gerade " + (c.punkt ? name([{ punkt: c.punkt }]) : "alle baubaren Punkte") + "."
    : an.length ? "Claude hat " + name(an) + " " + wann(angenommenUm(an[0])) + aufMac(an[0]) + " angenommen.\nDer Lauf startet, sobald Claude frei ist."
    : "Gesendet" + gesendet + ": " + name(warten) + "." + (S.netz ? "\n" + startetText(warten[0]) : "");
  const zeichen = bauen.length || c.laeuft ? h("span", { class: "led laeuft" }) : an.length ? ikon("haken") : h("span", { class: "led" });
  return h("div", { class: "claude-laeuft" }, zeichen, h("span", { class: "cl-text" }, text),
    bauen.length && warten.length ? h("small", {}, warten.length + " danach") : null,
    h("button", { class: "textlink nur-lokal", type: "button", onclick: claudeFenster }, "Zusehen", ikon("pfeil")));
}
// Nach dem Lauf: wann Claude zuletzt fertig war und wie viele Entwürfe auf eure Prüfung warten
function letzterLauf(k) {
  const o = ((k.claude && k.claude.auftraege) || []).filter((x) => x.stand === "fertig" && x.ende).sort((x, y) => String(y.ende).localeCompare(String(x.ende)))[0];
  if (!o) return null;
  const e = zaehlen(k.punkte).entwurf;
  return h("p", { class: "cl-fertig" }, ikon("haken"), h("span", {}, "Claude war " + wann(o.ende) + aufMac(o) + " fertig."
    + (e ? "\n" + (e === 1 ? "1 Entwurf wartet" : e + " Entwürfe warten") + " auf eure Prüfung." : "")));
}

/* Fließband (PRD 19): jede Bewerbung durchläuft 6 Stationen. Je Station 1 Punkt: fertig, läuft, wartet auf euch oder noch nicht
   dran. Darunter der eine nächste Schritt. So sieht man 10 Bewerbungen gleichzeitig und weiß, wo ein Mensch gebraucht wird. */
const BAND = [["unterlagen", "Holen"], ["ausgefuellt", "Füllen"], ["claude", "Claude"], ["pruefen", "Prüfen"], ["mappe", "Mappe"], ["abgabe", "Abgabe"]];
const mappeVon = (k) => k.mappe || k.mappe_kurz || null;
function bandStand(k) {
  const z = zaehlen(k.punkte), a = auftragVon(k.id) || {}, m = mappeVon(k), zu = claudeGesperrt(k);
  const mensch = k.punkte.filter((p) => ["Preis eintragen", "Unterschreiben", "Angebot einreichen"].includes(p.punkt));
  const eingereicht = ["eingereicht", "zuschlag", "absage"].includes(a.stufe) || (mensch.length && mensch.every((p) => p.erledigt));
  const st = {
    unterlagen: k.geladen ? "fertig" : "ihr",
    ausgefuellt: !k.geladen ? "" : "fertig",
    claude: !k.geladen ? "" : claudeDran(k) ? "laeuft" : z.claude ? (zu ? "zu" : "bereit") : "fertig",
    pruefen: !k.geladen ? "" : z.entwurf ? "ihr" : z.claude ? "" : "fertig",
    mappe: !k.geladen ? "" : !m ? "bereit" : m.veraltet ? "alt" : m.bereit ? "fertig" : "luecke",
    abgabe: eingereicht ? "fertig" : !k.geladen ? "" : mensch.some((p) => !p.erledigt) ? "ihr" : "",
  };
  const f = fristVon(k, a).frist;
  const bis = f ? " bis " + datum(f) : "";
  const preisOffen = mensch.filter((p) => !p.erledigt && p.punkt !== "Angebot einreichen").map((p) => p.punkt === "Preis eintragen" ? "Preis" : "Unterschrift");
  const rest = z.ihr - preisOffen.length - (st.abgabe === "ihr" && mensch.some((p) => p.punkt === "Angebot einreichen" && !p.erledigt) ? 1 : 0);
  const naechst = zu && !eingereicht ? zu.split(",")[0]
    : st.unterlagen === "ihr" ? "Vergabeunterlagen holen"
    : st.claude === "laeuft" ? "Claude baut gerade"
    : st.claude === "bereit" ? "Claude: " + z.claude + (z.claude === 1 ? " Punkt bauen" : " Punkte bauen")
    : st.pruefen === "ihr" ? (z.entwurf === 1 ? "1 Entwurf prüfen" : z.entwurf + " Entwürfe prüfen")
    : rest > 0 ? (rest === 1 ? "1 offenen Punkt erledigen" : rest + " offene Punkte erledigen")
    : st.mappe === "bereit" || st.mappe === "alt" ? (st.mappe === "alt" ? "Mappe neu bauen" : "Mappe bauen")
    : preisOffen.length ? preisOffen.join(" und ") + " setzen"
    : st.abgabe === "ihr" ? "Einreichen" + bis : "Eingereicht";
  const wer = /prüfen|holen|setzen|Einreichen|erledigen/.test(naechst) ? "ihr" : /Claude|Mappe/.test(naechst) ? "auto" : "fertig";
  return { st, naechst, wer };
}
const BAND_TEXT = { fertig: "fertig", laeuft: "läuft", ihr: "wartet auf euch", bereit: "bereit", luecke: "mit Lücken", alt: "veraltet", zu: "gesperrt", "": "noch nicht dran" };
function fliessband(reihe) {
  const zeile = (k) => {
    const b = bandStand(k), a = auftragVon(k.id), f = fristVon(k, a);
    return h("button", { class: "band-zeile" + (k.id === S.akte ? " an" : ""), type: "button", title: "Bewerbung zeigen",
      onclick: () => { S.akte = k.id; akten(); } },
      h("span", { class: "band-name" }, h("b", {}, a ? a.titel : kurzTitel(k)), h("small", { class: "w-" + b.wer }, b.naechst)),
      h("span", { class: "band-punkte", role: "img", "aria-label": BAND.map(([s, n]) => n + " " + BAND_TEXT[b.st[s]]).join(", ") },
        BAND.map(([s, n]) => h("i", { class: "bp " + (b.st[s] || "offen"), title: n + ": " + BAND_TEXT[b.st[s]] }))),
      h("span", { class: "band-frist" }, f.frist ? fristZelle(f) : null));
  };
  const alle = reihe.map(bandStand);
  const ihr = alle.filter((b) => b.wer === "ihr").length, auto = alle.filter((b) => b.wer === "auto").length;
  return h("section", { class: "band", "aria-label": "Fließband aller Bewerbungen" },
    h("div", { class: "band-kopf" },
      h("span", { class: "band-titel" }, h("b", {}, "Fließband"),
        h("small", {}, reihe.length + (reihe.length === 1 ? " Bewerbung" : " Bewerbungen") + " · " + ihr + " bei euch · " + auto + " automatisch")),
      h("span", { class: "band-legende", "aria-hidden": "true" }, BAND.map(([, n]) => h("em", {}, n)))),
    reihe.map(zeile));
}

/* Abgabemappe (PRD 19): 1 Klick baut alle Dokumente als PDF mit Deckblatt, Inhalt und Prüfprotokoll. Am Mac öffnet ein Klick
   die Mappe und das Protokoll, online sagt die Karte nur den Stand (Dateinamen und Lücken bleiben auf dem Mac). */
function mappeTeil(k, gross) {
  const m = mappeVon(k);
  if (!k.geladen || (!m && (claudeGesperrt(k) || !netzKann("mappe")))) return null;
  const bauen = h("button", { class: "btn klein nur-admin" + (m && m.bereit && !m.veraltet ? " zweit" : ""), type: "button",
    onclick: async () => {
      bauen.disabled = true;
      bauen.replaceChildren(h("span", { class: "led laeuft" }), "Mappe wird gebaut");
      const r = await akteAktion("/api/v1/akte/mappe", { id: k.id });
      if (r && !wartet(r, "Mappe bauen")) {
        const n = mappeVon(akteVon(k.id));
        toast(n ? "Mappe fertig: " + n.seiten + " Seiten in " + String(n.dauer).replace(".", ",") + " Sekunden." : "Mappe fertig.");
      }
      bauen.disabled = false;
    } }, ikon("blitz"), m ? "Mappe neu bauen" : "Mappe bauen");
  if (claudeGesperrt(k) || !netzKann("mappe")) bauen.hidden = true;
  const luecken = m ? (Array.isArray(m.luecken) ? m.luecken.length : m.luecken || 0) : 0;
  const doks = m ? (Array.isArray(m.dokumente) ? m.dokumente.length : m.dokumente || 0) : 0;
  const titel = !m ? "Abgabemappe noch nicht gebaut" : m.veraltet ? "Mappe veraltet" : m.bereit ? "Abgabefertig" : luecken === 1 ? "Mappe mit 1 Lücke" : "Mappe mit " + luecken + " Lücken";
  const text = !m ? "1 Klick: alle Dokumente als PDF in der Reihenfolge des Angebots, mit Deckblatt, Inhalt und Prüfprotokoll."
    : [doks + " Dokumente, " + m.seiten + " Seiten, gebaut " + wann(m.zeit),
       m.veraltet ? "Seitdem hat sich eine Datei geändert." : m.bereit ? "Es fehlt nur noch, was ein Mensch macht." : "Was fehlt, steht im Prüfprotokoll."].join("\n");
  const s = !m || m.veraltet ? "alt" : m.bereit ? "fertig" : "luecke";
  const liste = gross && m && Array.isArray(m.luecken) && m.luecken.length ? h("ul", { class: "mappe-luecken" }, m.luecken.map((x) => h("li", {}, x))) : null;
  const mensch = gross && m && Array.isArray(m.mensch) && m.mensch.length ? h("ul", { class: "mappe-mensch" }, m.mensch.map((x) => h("li", {}, ikon("person"), x))) : null;
  return h("section", { class: "mappe " + s },
    h("div", { class: "mappe-kopf" }, h("span", { class: "mappe-ikon", "aria-hidden": "true" }, ikon(s === "fertig" ? "haken" : "clip")),
      h("div", {}, h("b", {}, titel), h("p", {}, text))),
    liste, mensch,
    h("div", { class: "mappe-knoepfe" }, bauen,
      m && m.da ? h("button", { class: "btn zweit klein nur-lokal", type: "button", onclick: () => akteAktion("/api/v1/akte/oeffnen", { id: k.id, bereich: "Abgabemappe", datei: m.gesamt || "00 Abgabemappe komplett.pdf" }) }, "Mappe öffnen") : null,
      m && m.da ? h("button", { class: "btn zweit klein nur-lokal", type: "button", onclick: () => akteAktion("/api/v1/akte/oeffnen", { id: k.id, datei: "Prüfprotokoll.pdf" }) }, "Prüfprotokoll") : null,
      m && m.da ? h("button", { class: "textlink nur-lokal", type: "button", onclick: () => akteAktion("/api/v1/akte/oeffnen", { id: k.id, bereich: "Abgabemappe" }) }, "Ordner", ikon("pfeil")) : null));
}

/* Anforderungsliste (PRD 19): jede Muss Vorgabe der Vergabestelle mit Fundstelle und wer sie erfüllt. Online nur die Zahlen. */
const ANF_STAND = { erfuellt: "erfüllt", offen: "offen", pruefen: "prüfen" };
function anforderungenTeil(k) {
  const z = k.anf_zahl;
  if (!z || !z.gesamt) return null;
  const liste = k.anforderungen || [];
  const gruppen = ["Abgabe", "Eignung", "Preis", "Leistung"].map((art) => [art, liste.filter((a) => a.art === art)]).filter(([, l]) => l.length);
  return h("div", { class: "d-sek anf" },
    h("h4", {}, "Anforderungen der Vergabestelle · " + z.gesamt),
    h("div", { class: "anf-zahlen" },
      h("span", { class: "erfuellt" }, h("b", {}, z.erfuellt), "erfüllt"),
      h("span", { class: "offen" }, h("b", {}, z.offen), "offen"),
      h("span", { class: "pruefen" }, h("b", {}, z.pruefen), "prüft ihr")),
    liste.length ? gruppen.map(([art, l]) => h("details", { class: "anf-gruppe" },
      h("summary", {}, art, h("small", {}, l.filter((a) => a.stand === "erfuellt").length + " von " + l.length + " erfüllt")),
      h("ul", {}, l.map((a) => h("li", { class: a.stand },
        h("i", { class: "anf-punkt", title: ANF_STAND[a.stand] }),
        h("div", {}, h("p", {}, a.text), h("small", {}, anzeigeName(a.quelle) + (a.punkt ? " · " + anzeigeName(a.punkt) : "")))))))) :
      h("p", { class: "hinweis" }, "Die Sätze aus den Unterlagen stehen nur am Mac."));
}

/* Prompt Bibliothek (PRD 19): was Claude je Art von Punkt baut. Jedes Brain, Martins oder Léons Claude, bekommt diese Texte
   mit jedem Auftrag. Nur am Mac änderbar, jede Fassung bleibt im Verlauf, Standard mit 1 Klick zurück. */
async function promptFenster() {
  let r;
  try { r = await api("/api/v1/prompts"); } catch (e) { return toast(e.message); }
  const karte = (p) => {
    const feld = h("textarea", { rows: "6", maxlength: "4000", "aria-label": p.titel });
    feld.value = p.text;
    const speichernKnopf = h("button", { class: "btn klein", type: "button", disabled: true, onclick: async () => {
      speichernKnopf.disabled = true;
      try { const x = await api("/api/v1/prompts", { name: p.name, text: feld.value, von: (S.ich && S.ich.name) || "Martin" }); toast(x.geaendert ? "Gespeichert, gilt ab dem nächsten Lauf." : "Unverändert."); promptFenster(); }
      catch (e) { toast(e.message); speichernKnopf.disabled = false; }
    } }, "Speichern");
    feld.addEventListener("input", () => { speichernKnopf.disabled = feld.value.trim() === p.text.trim(); });
    return h("article", { class: "prompt" + (p.geaendert ? " eigen" : "") },
      h("div", { class: "prompt-kopf" }, h("b", {}, p.titel), h("small", {}, p.zweck),
        h("span", { class: "chip" + (p.geaendert ? " an" : "") }, p.geaendert ? "Eigene Fassung " + p.stand : "Standard")),
      h("div", { class: "feld" }, feld),
      h("div", { class: "prompt-fuss" }, speichernKnopf,
        p.geaendert ? h("button", { class: "btn zweit klein", type: "button", onclick: async () => {
          try { await api("/api/v1/prompts", { name: p.name, text: "", von: (S.ich && S.ich.name) || "Martin" }); toast("Standard gilt wieder."); promptFenster(); } catch (e) { toast(e.message); }
        } }, "Standard") : null,
        p.zeit ? h("small", {}, "Geändert " + wann(p.zeit) + (p.von ? " von " + p.von : "") + (p.verlauf ? " · " + p.verlauf + " ältere Fassungen" : "")) : null));
  };
  oeffnen(h("div", {},
    h("div", { class: "d-kopf" }, h("div", { class: "chips" }, h("span", { class: "chip an" }, ikon("funke"), "Prompt Bibliothek")),
      h("h2", {}, "So baut Claude"),
      h("p", {}, "Jeder Bau Lauf bekommt diese Texte, auf Martins Mac und auf jeder Station.\nSo arbeitet jedes Brain nach denselben Anweisungen.\nPreise, Bankdaten, Einreichen und Erfinden bleiben fest gesperrt, egal was hier steht.")),
    h("div", { class: "prompts" }, r.prompts.map(karte))), { art: "prompts" });
}

// Automatik (Martin 10.12.2026: „automatisiere so weit, wie es geht“): an heißt, nach jedem Ausfüllen baut Claude alles Baubare
// von selbst. Dazu der Tagesstand und die Größe der Wissensbasis. Ohne Schaltrecht zeigt ein Punkt den Stand.
function automatikZeile() {
  const box = $("automatik"), au = S.daten && S.daten.automatik;
  if (!box) return;
  // Online erst, wenn die Netzfunktion die Automatik kennt
  if (!au || (S.netz && !netzKann("automatik"))) return box.replaceChildren();
  const wissen = S.daten.wissen || 0;
  const schalter = !darf("automatik") ? h("i", { class: "auto-punkt" + (au.an ? " an" : ""), "aria-hidden": "true" })
    : h("button", { class: "schalter" + (au.an ? " an" : ""), type: "button", role: "switch", "aria-checked": String(!!au.an),
    "aria-label": "Automatik", title: au.an ? "Automatik ausschalten" : "Automatik einschalten",
    onclick: async () => {
      schalter.disabled = true;
      try {
        const r = await api("/api/v1/automatik", { an: !au.an });
        // Mac: der neue Stand direkt, online: der Stand unter automatik, der Mac übernimmt den Schalter beim nächsten Abgleich
        const { an, heute, grenze, grenze_erreicht } = Object.assign({}, au, S.netz ? r.automatik : r);
        S.daten.automatik = Object.assign({}, au, { an, heute, grenze, grenze_erreicht });
        toast(an ? "Automatik an: Nach jedem Ausfüllen baut Claude alles Baubare von selbst." : "Automatik aus: Claude baut nur noch auf Knopfdruck.");
        if (S.netz && r.wartet) abrufStatus();
        akten();
        // Die Automatik stellt gleich Aufträge an: mitschauen, ohne „fertig“ zu melden, falls es nichts zu bauen gibt
        if (an) claudeBeobachten();
      } catch (e) { toast(e.message); schalter.disabled = false; }
    } }, h("i"));
  box.replaceChildren(schalter,
    h("div", { class: "auto-text" }, h("b", {}, "Automatik " + (au.an ? "an" : "aus")),
      h("small", {}, au.an ? "Claude baut nach jedem Ausfüllen alles Baubare von selbst." : "Claude baut nur, wenn ihr auf den Knopf drückt.")),
    h("div", { class: "auto-zahl", title: "Höchstens " + au.grenze + " Läufe am Tag, danach wartet Claude bis morgen" },
      h("b", { class: au.grenze_erreicht ? "voll" : "" }, au.heute + " von " + au.grenze), h("small", {}, "Läufe heute")),
    // Am Mac öffnet die Zahl die Wissensbasis im Fenster Firma, online gibt es nur die Zahl (Texte bleiben auf dem Mac)
    h(S.netz ? "div" : "button", { class: "auto-zahl", type: S.netz ? null : "button", onclick: S.netz ? null : () => firmaFenster("fs-wissen"),
      title: "Geprüfte Texte früherer Bewerbungen, auf denen Claude aufbaut" + (S.netz ? "" : ". Klick zeigt sie.") },
      h("b", {}, wissen), h("small", {}, wissen === 1 ? "Text im Wissen" : "Texte im Wissen")));
}

// Bewerbungen mit offener Arbeit zuerst, dann nach Frist, abgelaufene Fristen ans Ende
function aktenReihe() {
  const heute = new Date().toISOString().slice(0, 10);
  const frist = (k) => { const f = fristVon(k, auftragVon(k.id)).frist || ""; return !f ? "9999" : f.slice(0, 10) < heute ? "9998" + f : f; };
  const arbeit = (k) => !k.geladen || k.offen > 0;
  return [...S.akten].sort((x, y) => (arbeit(y) - arbeit(x)) || frist(x).localeCompare(frist(y)));
}

/* Rechte Hälfte: oben die Auswahl der Bewerbungen, darunter die gewählte Bewerbung mit ihren Zahlen und Spuren */
function akten() {
  automatikZeile();
  const reihe = aktenReihe();
  if (!reihe.length) {
    $("akten").replaceChildren(h("p", { class: "akte-leer" }, S.netz ? (netzKann("akte") && S.ich.rolle === "admin"
      ? "Noch keine Bewerbung. Öffne in der Liste einen Auftrag und drücke Bewerbung vorbereiten lassen. Martins Mac legt dann den Ordner an und füllt aus."
      : "Noch keine Bewerbung. Bewerbungen legt Martin auf seinem Mac an, dann erscheinen sie hier.")
      : "Noch keine Bewerbung. Öffne in der Liste einen Auftrag und drücke Bewerben. Dann entsteht der Ordner mit allen Unterlagen und das CRM füllt aus."));
    return zeilen($("akten"));
  }
  if (!reihe.some((k) => k.id === S.akte)) S.akte = reihe[0].id;
  const reiter = h("div", { class: "akte-reiter", role: "tablist", "aria-label": "Bewerbungen" }, reihe.map((k) => {
    const zk = zaehlen(k.punkte);
    // Abgesagt, verworfen oder Frist vorbei: kein Zähler, dort ist nichts mehr zu tun
    const marke = claudeGesperrt(k) ? null : !k.geladen ? h("i", { class: "ihr", title: "Vergabeunterlagen fehlen" }, "!")
      : zk.ihr ? h("i", { class: "ihr", title: zk.ihr + " braucht euch" }, zk.ihr)
      : zk.claude + zk.entwurf ? h("i", { class: "claude", title: "Claude ist dran" }, zk.claude + zk.entwurf)
      : h("i", { class: "fertig", title: "Alles fertig" }, ikon("haken"));
    return h("button", { class: "akte-tab" + (k.id === S.akte ? " an" : ""), type: "button", role: "tab", "aria-selected": String(k.id === S.akte),
      title: (auftragVon(k.id) || {}).titel || kurzTitel(k), onclick: () => { S.akte = k.id; akten(); } },
      claudeDran(k) ? h("em", { class: "led laeuft", title: "Claude ist dran" }) : null, h("span", {}, kurzTitel(k)), marke);
  }));
  $("akten").replaceChildren(reihe.length > 1 ? fliessband(reihe) : "", reiter, akteKarte(akteVon(S.akte)));
  zeilen($("akten"));
}

/* Firmendaten fürs Ausfüllen: je vollständiger, desto mehr füllt das CRM selbst. Nur auf Martins Mac. */
function firmaKarte() {
  const v = S.firma;
  if (!v) return $("firmaKarte").replaceChildren();
  const teil = (name, wert, von, text, ziel, anzeige) => {
    const em = h("em");
    em.style.width = Math.min(100, 100 * wert / Math.max(1, von)) + "%";
    return h("button", { class: "fk" + (wert >= von ? " voll" : ""), type: "button", title: text, onclick: () => firmaFenster(ziel) },
      h("span", {}, name), h("b", {}, anzeige || wert + " von " + von), h("i", {}, em));
  };
  $("firmaKarte").replaceChildren(
    h("div", { class: "khead" }, h("h3", {}, "Firmendaten fürs Ausfüllen"), h("span", {}, "Je vollständiger, desto mehr füllt das CRM selbst")),
    h("div", { class: "fk-reihe" },
      teil("Angaben", v.felder, v.von, "Stammdaten und Erklärungen für jedes Formular", "fs-1"),
      teil("Referenzen", v.referenzen, 3, "Das CRM setzt je Ausschreibung die 3 passendsten ein", "fs-referenzen", v.referenzen + " hinterlegt"),
      teil("Nachweise", v.nachweise, v.nachweise_von, "Nachweise, die das CRM jeder Bewerbung beilegt", "fs-nachweise"),
      h("button", { class: "fk voll", type: "button", title: "Was Claude je Punkt baut, für jedes Brain gleich", onclick: promptFenster },
        h("span", {}, "Prompts"), h("b", {}, "So baut Claude"), h("i", { class: "fk-voll" }, h("em")))));
}

// 1 Punkt als Knopf in der Farbe seiner Spur, Formulare zum Ausfüllen mit Büroklammer, dazu der Stand bei Claude
const pchip = (k, p) => {
  const o = auftragZu(k, p), m = o && !p.erledigt && (offenBeiClaude(o) || (o.stand === "fehler" && p.status !== "entwurf")) ? CL_MARKE[o.stand] : "";
  return h("button", { class: "pchip " + spur(p), type: "button", title: anzeigeName(p.punkt) + (p.hinweis ? "\n" + p.hinweis : ""),
    onclick: () => punktFenster(k.id, p.punkt) }, ikon(spur(p) === "ihr" && p.art === "datei" ? "clip" : SPUR_IKON[spur(p)]), h("span", {}, anzeigeName(p.punkt)),
    m ? h("em", { class: "cl-marke st-" + o.stand }, m) : null);
};
// Punkte, die Claude bauen kann und die noch keinen offenen Auftrag haben: dafür gibt es den großen Knopf
const nochZuBauen = (k) => k.punkte.filter((p) => spur(p) === "claude" && !offenBeiClaude(auftragZu(k, p)));
const allesKnopf = (k, klein) => {
  const n = nochZuBauen(k).length;
  return n && netzKann("claude") && !claudeGesperrt(k) ? h("button", { class: "btn nur-admin" + (klein ? " klein" : ""), type: "button", onclick: () => claudeBauen(k.id) },
    ikon("funke"), n === 1 ? "Claude baut den Punkt" : "Claude macht alle " + n + " fertig") : null;
};

function akteKarte(k) {
  const a = auftragVon(k.id);
  const z = zaehlen(k.punkte);
  const chips = (s) => k.punkte.filter((p) => spur(p) === s).map((p) => pchip(k, p));
  const block = (s, extra) => z[s] ? h("div", { class: "spur " + s }, h("h5", {}, ikon(SPUR_IKON[s]), SPUR[s] + " · " + z[s]), h("div", { class: "pchips" }, chips(s)), extra) : null;
  const knopf = allesKnopf(k, true);
  return h("article", { class: "akte", "aria-label": kurzTitel(k) },
    h("button", { class: "akte-kopf", type: "button", title: "Alle Punkte, Ordner und Notizen", onclick: () => akteFenster(k.id) },
      h("div", { class: "akte-titel" }, h("b", {}, a ? a.titel : kurzTitel(k)), h("small", {}, [a && a.auftraggeber, k.vergabenummer].filter(Boolean).join(" · ") || k.ordner)),
      a || k.frist_unterlagen ? fristZelle(fristVon(k, a)) : null),
    k.punkte.length ? autoSatz(k) : null,
    k.punkte.length ? fortschritt(k, z) : null,
    mappeTeil(k),
    // Oben in der Übersicht der Bewerbung (Martin 10.12.2026): was Claude gerade tut, mit Uhrzeit, dazu der Knopf mit der Zahl
    // offener Punkte. Claude baut nur auf diesen Klick (Automatik aus), sonst steht da, wann Claude zuletzt fertig war.
    claudeDran(k) ? claudeStatus(k) : null,
    knopf ? h("div", { class: "spur-knopf nur-admin" }, knopf, h("small", {}, S.daten && S.daten.automatik && S.daten.automatik.an
      ? "Claude legt Entwürfe zum Prüfen ab." : "Claude baut nur auf Klick und legt Entwürfe zum Prüfen ab.")) : claudeDran(k) ? null : letzterLauf(k),
    // Leere Bewerbung: statt 1 Punkt mit Ablagefeld gleich erklären, warum die Unterlagen fehlen und wie ihr sie holt
    k.geladen ? [block("entwurf"), block("claude"), block("ihr"), block("fertig")] : unterlagenFehlen(k),
    h("div", { class: "akte-fuss" },
      h("button", { class: "btn zweit klein", type: "button", onclick: () => akteFenster(k.id) }, "Alle Punkte und Notizen"),
      k.geladen && netzKann("claude") && !claudeGesperrt(k) ? h("button", { class: "btn zweit klein nur-admin", type: "button", onclick: () => akteFenster(k.id, true) }, ikon("funke"), "Anfrage an Claude") : null,
      h("button", { class: "btn zweit klein nur-lokal", type: "button", onclick: () => ordnerAuf(k.id) }, ikon("ordner"), "Ordner"),
      k.unterlagen_link ? h("a", { class: "btn zweit klein", href: k.unterlagen_link, target: "_blank", rel: "noopener noreferrer" }, "Vergabeplattform", ikon("pfeil")) : null));
}

/* Leere Bewerbung (Martin 10.12.2026): sagen, warum die Unterlagen fehlen, den Weg in 3 Schritten zeigen und was schon
   bereitliegt. 0 Punkte darf nie wie fertig aussehen. Gesperrte Plattformen wie evergabe ruft das CRM nie selbst ab. */
function unterlagenFehlen(k) {
  const p = k.punkte.find((x) => x.punkt === "Vergabeunterlagen holen");
  const d = (p && p.details) || [];
  const grund = d.find((x) => !x.schritt && /Anmeldung|nicht frei/.test(x.text));
  const schritte = d.filter((x) => x.schritt);
  return h("div", { class: "leer-karte" },
    h("b", { class: "stand-titel" }, "Die Vergabeunterlagen fehlen noch"),
    h("p", {}, grund ? grund.text : S.netz ? "Martin lädt sie auf seinem Mac hoch.\nDann füllt das CRM alle Formulare aus."
      : "Ohne die Unterlagen kann das CRM nichts ausfüllen."),
    schritte.length ? schrittListe(k, schritte) : k.unterlagen_link ? h("a", { class: "btn zweit klein", href: k.unterlagen_link, target: "_blank",
      rel: "noopener noreferrer" }, hostVon(k.unterlagen_link) + " öffnen", ikon("pfeil")) : null,
    d.filter((x) => x !== grund && !x.schritt).map((x) => h("p", { class: "hinweis" }, x.text)));
}

// Schritte mit Nummer: Link zur Plattform, Dateiliste mit Ordner, im Schritt „ablegen“ gleich die Ablage
const hostVon = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return "Plattform"; } };
const ENDUNG = { pdf: "PDF", docx: "Word", doc: "Word", rtf: "Word", xlsx: "Excel", xls: "Excel" };
const dateiListe = (namen) => h("ul", { class: "dateiliste" }, namen.map((n) => {
  const e = ((n.match(/\.([a-z]{2,4})$/i) || [])[1] || "").toLowerCase();
  return h("li", {}, ikon("clip"), h("span", {}, anzeigeName(n)), e ? h("small", {}, ENDUNG[e] || e.toUpperCase()) : null);
}));
function schrittListe(k, schritte) {
  return h("ol", { class: "schritte" }, schritte.map((d) => {
    const [kopf, ...mehr] = d.text.replace(/^Schritt \d+: /, "").split("\n");
    const dateien = d.dateien || [];
    return h("li", {}, h("span", { class: "nr", "aria-hidden": "true" }, d.schritt),
      h("div", { class: "schritt" }, h("b", {}, kopf), mehr.length ? h("p", {}, mehr.join("\n")) : null,
        d.link ? h("a", { class: "btn zweit klein", href: d.link, target: "_blank", rel: "noopener noreferrer" }, hostVon(d.link) + " öffnen", ikon("pfeil")) : null,
        dateien.length ? dateiListe(dateien) : null,
        dateien.length ? h("button", { class: "btn zweit klein nur-lokal", type: "button", onclick: () => ordnerAuf(k.id, "02 ZU BEARBEITEN") }, ikon("ordner"), "Ordner öffnen") : null,
        /\bablegen\b/.test(kopf) && !k.geladen ? ablage("Vergabeunterlagen hier hineinziehen", "ZIP oder einzelne Dateien, je bis 25 MB.", true,
          (name, inhalt) => anheften(k.id, "", name, inhalt)) : null));
  }));
}

/* Ablage für Dokumente: hineinziehen oder klicken. Nur auf Martins Mac, weil dabei Dateien entstehen. */
const ENDUNGEN = ".pdf,.docx,.doc,.xlsx,.xls,.rtf,.odt,.ods,.txt,.png,.jpg,.jpeg,.zip";
const lesen = (d) => new Promise((ok, nein) => { const l = new FileReader(); l.onload = () => ok(String(l.result).split(",")[1]); l.onerror = nein; l.readAsDataURL(d); });
function ablage(text, klein, mehrere, hochladen) {
  const datei = h("input", { type: "file", accept: ENDUNGEN, multiple: mehrere || null });
  const zone = h("label", { class: "ablage nur-lokal" }, ikon("hoch"), h("b", {}, text), h("small", {}, klein), datei);
  const los = async (liste) => {
    if (!liste.length || zone.classList.contains("laedt")) return;
    zone.classList.add("laedt");
    for (const d of mehrere ? liste : liste.slice(0, 1)) {
      if (d.size > 25 * 1024 * 1024) { toast(d.name + " ist größer als 25 MB."); continue; }
      let inhalt;
      try { inhalt = await lesen(d); } catch { toast(d.name + " ließ sich nicht lesen."); continue; }
      if (!(await hochladen(d.name, inhalt))) break;
    }
    zone.classList.remove("laedt");
    datei.value = "";
  };
  datei.addEventListener("change", () => los([...datei.files]));
  zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("drueber"); });
  zone.addEventListener("dragleave", () => zone.classList.remove("drueber"));
  zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("drueber"); los([...e.dataTransfer.files]); });
  return zone;
}
async function anheften(id, punkt, name, inhalt) {
  const r = await akteAktion("/api/v1/akte/anheften", { id, punkt, name, inhalt });
  if (r) toast(punkt ? "Angeheftet: " + name + ". Der Punkt ist erledigt." : name + " liegt jetzt in den Vergabeunterlagen. Das CRM füllt neu aus.");
  return !!r;
}

/* 1 Zeile je Punkt im Fenster der Bewerbung: Haken, Name mit Hinweis, Klick zeigt alle Angaben, × nur bei eigenen Punkten */
function punktZeile(k, p) {
  const box = h("input", { type: "checkbox", "aria-label": anzeigeName(p.punkt) + " erledigt" });
  box.checked = p.erledigt;
  box.addEventListener("change", () => akteAktion("/api/v1/akte/punkt", { id: k.id, punkt: p.punkt, erledigt: box.checked }));
  const fehlt = (p.fehlt || "").split("; ").filter(Boolean);
  const unter = [p.hinweis, fehlt.length ? "Fehlt: " + fehlt.join(", ") : ""].filter(Boolean).join(" · ");
  const auf = () => punktFenster(k.id, p.punkt);
  return h("li", { class: spur(p) },
    box,
    h("button", { class: "punkt-knopf", type: "button", onclick: auf }, h("b", {}, anzeigeName(p.punkt)), unter ? h("small", {}, unter) : null),
    h("span", { class: "pfeil", "aria-hidden": "true", onclick: auf }, "›"),
    p.art === "aufgabe" && !p.auto ? h("button", { class: "x", type: "button", title: "Punkt löschen", "aria-label": "Punkt löschen",
      onclick: () => akteAktion("/api/v1/akte/punkt", { id: k.id, punkt: p.punkt, loeschen: true }) }, "×") : null);
}

function akteInhalt(k, a) {
  const neu = h("input", { placeholder: "Eigenen Punkt ergänzen, zum Beispiel Arbeitsprobe erstellen, dann Enter", maxlength: "200" });
  neu.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && neu.value.trim()) akteAktion("/api/v1/akte/punkt", { id: k.id, punkt: neu.value.trim(), neu: true });
  });
  const notiz = h("textarea", { placeholder: "Arbeitsstand: was ist erledigt, was fehlt, wer macht was …" });
  notiz.value = (a && a.notiz) || "";
  notiz.addEventListener("blur", () => { if (a && notiz.value !== (a.notiz || "")) speichern(a.id, "notiz", notiz.value); });
  // Alle Punkte nach Spuren, dann Ordner mit Ablage für Nachträge, Lesestoff, Ausfüllhilfe und Arbeitsstand
  const z = zaehlen(k.punkte);
  const unterlagen = k.unterlagen || [];
  const kopieren = (wert) => navigator.clipboard?.writeText(wert).then(() => toast("Kopiert: " + wert)).catch(() => toast(wert));
  return h("div", {},
    k.da ? null : h("p", { class: "warn" }, "Ordner nicht gefunden. Wurde er in OneDrive verschoben oder umbenannt?"),
    SPUREN.filter((s) => z[s]).map((s) => h("div", { class: "d-sek" }, h("h4", { class: s }, SPUR[s] + " · " + z[s]),
      h("ul", { class: "punkte" }, k.punkte.filter((p) => spur(p) === s).map((p) => punktZeile(k, p))))),
    h("div", { class: "feld eigener" }, neu),
    h("div", { class: "d-sek" }, h("h4", {}, "Ordner"),
      h("div", { class: "bereiche" }, k.bereiche.map((b) =>
        h("button", { class: "bereich", type: "button", title: b.name + " im Finder öffnen", onclick: () => ordnerAuf(k.id, b.name) },
          h("b", {}, b.anzahl), h("span", {}, BEREICH[b.name] || b.name)))),
      k.geladen ? ablage("Nachtrag oder weitere Vergabeunterlagen hineinziehen", "Sie landen in 01 VERGABEUNTERLAGEN. Danach füllt das CRM alle Formulare neu aus.", true, (n, inhalt) => anheften(k.id, "", n, inhalt)) : null,
      unterlagen.length ? h("details", { class: "unterlagen" }, h("summary", {}, unterlagen.length + " Unterlagen nur zum Lesen oder für Partner"),
        h("ul", {}, unterlagen.map((u) => h("li", {}, anzeigeName(u.punkt), h("small", {}, u.gruppe === "entfaellt" ? (u.hinweis || "entfällt") : "lesen"))))) : null,
      k.hilfe && k.hilfe.length ? h("details", { class: "unterlagen hilfe" }, h("summary", {}, "Ausfüllhilfe zum Kopieren"),
        h("ul", {}, k.hilfe.filter(([, w]) => w).map(([n, w]) => h("li", {}, h("small", {}, n),
          h("button", { class: "kopie", type: "button", title: "Kopieren", onclick: () => kopieren(w) }, w))))) : null),
    h("div", { class: "d-sek" }, h("h4", {}, "Arbeitsstand"), h("div", { class: "feld" }, notiz)),
    h("div", { class: "d-aktionen" },
      h("button", { class: "btn zweit nur-lokal", type: "button", onclick: () => ordnerAuf(k.id) }, ikon("ordner"), "Ordner öffnen"),
      k.geladen && netzKann("ausfuellen") ? h("button", { class: "btn zweit nur-admin", type: "button", title: "Alle Formulare mit den aktuellen Firmendaten neu ausfüllen",
        onclick: async () => { const r = await akteAktion("/api/v1/akte/ausfuellen", { id: k.id }); if (r && !wartet(r, "Neu ausfüllen")) toast("Neu ausgefüllt"); } }, "Neu ausfüllen") : null,
      k.unterlagen_link ? h("a", { class: "btn zweit", href: k.unterlagen_link, target: "_blank", rel: "noopener noreferrer" }, "Vergabeplattform", ikon("pfeil")) : null,
      a ? h("button", { class: "btn zweit", type: "button", onclick: () => detail(a) }, "Auftrag ansehen") : null));
}

/* Anfrage an Claude (Martin 10.12.2026): ein freier Wunsch wird ein eigener Punkt der Bewerbung, Claude legt dazu einen
   Entwurf ab. Am Mac und online, Claude startet ohne 2. Freigabe. */
function anfrageForm(k) {
  if (!netzKann("claude") || claudeGesperrt(k)) return null;
  const feld = h("textarea", { id: "anfrage-text", maxlength: "2000", rows: "3", placeholder: "Zum Beispiel: Bieterfrage zur Abgabefrist, ob 1 Woche Verlängerung möglich ist" });
  const knopf = h("button", { class: "btn", type: "submit" }, ikon("funke"), "An Claude");
  return h("form", { class: "d-sek anfrage nur-admin", onsubmit: async (e) => {
      e.preventDefault();
      const t = feld.value.trim();
      if (!t) return feld.focus();
      knopf.disabled = true;
      if (await claudeBauen(k.id, "", t, "anfrage")) { feld.value = ""; feld.blur(); nachZeichnen(); }
      knopf.disabled = false;
    } },
    h("h4", { class: "claude" }, "Anfrage an Claude"),
    h("p", { class: "hinweis" }, "Schreibt, was Claude für diese Bewerbung bauen soll.\nEs wird ein eigener Punkt, Claude legt den Entwurf dazu ab."),
    // Der Hinweis darüber sagt es schon, das Etikett bleibt nur für Bildschirmleser
    h("div", { class: "feld" }, h("label", { for: "anfrage-text", class: "versteckt" }, "Was soll Claude bauen?"), feld), knopf);
}

/* Seitenfenster einer Bewerbung: Fortschritt, Claude, alle Punkte, Ordner, Unterlagen, Ausfüllhilfe, Arbeitsstand */
function akteFenster(id, zurAnfrage) {
  const k = akteVon(id);
  if (!k) return schliessen();
  const a = auftragVon(id);
  const z = zaehlen(k.punkte);
  const f = fristVon(k, a).frist;
  const knopf = allesKnopf(k);
  oeffnen(h("div", {},
    h("div", { class: "d-kopf" },
      h("div", { class: "chips" }, h("span", { class: "chip an" }, ikon("ordner"), "Bewerbung"), a ? h("span", { class: "chip s-" + a.stufe }, stufeName(a.stufe)) : null),
      h("h2", {}, a ? a.titel : kurzTitel(k)),
      h("p", {}, [a && a.auftraggeber, f ? "Abgabe bis " + datum(f) + (f.length >= 16 ? " um " + f.slice(11, 16) + " Uhr" : "") : null].filter(Boolean).join(" · ") || k.ordner)),
    k.punkte.length ? h("div", { class: "d-sek balken-box" }, autoSatz(k), fortschritt(k, z)) : null,
    claudeDran(k) ? claudeStatus(k) : null,
    knopf ? h("div", { class: "d-aktionen" }, knopf) : null,
    mappeTeil(k, true),
    anforderungenTeil(k),
    k.geladen ? null : h("div", { class: "d-sek" }, unterlagenFehlen(k)),
    k.geladen ? anfrageForm(k) : null,
    akteInhalt(k, a)), { art: "akte", id });
  if (zurAnfrage && $("anfrage-text")) setTimeout(() => { $("anfrage-text").scrollIntoView({ block: "center", behavior: "smooth" }); $("anfrage-text").focus({ preventScroll: true }); }, 80);
}

/* Seitenfenster eines Punkts (Martin 10.12.2026): oben 1 Satz, was das ist, darunter groß der Stand mit genau 1 Handlung.
   Fehlende Angaben gibt man direkt hier ein. Zitate aus den Vergabeunterlagen stehen nur eingeklappt darunter. */
const STAND_TITEL = { fertig: "Fertig", ihr: "Braucht euch", claude: "Claude kann das bauen", entwurf: "Entwurf zum Prüfen" };
const geldGenau = (n) => n == null ? "" : Number(n).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const standKarte = (s, titel, text, ...aktion) => h("section", { class: "stand " + s },
  h("b", { class: "stand-titel" }, titel), text ? h("p", {}, text) : null,
  aktion.flat().some(Boolean) ? h("div", { class: "stand-aktion" }, aktion.flat()) : null);
const dateienSek = (d, titel) => {
  const namen = d.flatMap((x) => x.dateien || []);
  return namen.length ? h("div", { class: "d-sek" }, h("h4", {}, titel), dateiListe(namen)) : null;
};

function punktFenster(id, name) {
  const k = akteVon(id);
  const p = k && k.punkte.find((x) => x.punkt === name);
  if (!p) return k ? akteFenster(id) : schliessen();
  const s = spur(p), d = p.details || [];
  const haken = (wert) => akteAktion("/api/v1/akte/punkt", { id, punkt: p.punkt, erledigt: wert });
  const teil = { "Preis eintragen": preisTeil, "Unterschreiben": unterschriftTeil, "Angebot einreichen": einreichenTeil,
    "Nachweise": nachweisTeil, "Vergabeunterlagen holen": holenTeil }[p.punkt] || allgemeinTeil;
  // Zitate: Sätze aus den Vergabeunterlagen, dazu die Stellen, an denen die Nachweise verlangt sind
  const zitate = d.filter((x) => x.quelle).concat(d.filter((x) => x.beleg).map((x) => ({ text: x.beleg, quelle: x.beleg_quelle })))
    .filter((x, i, alle) => alle.findIndex((y) => y.text === x.text) === i);
  oeffnen(h("div", { class: "punkt-fenster" },
    h("button", { class: "zurueck", type: "button", onclick: () => akteFenster(id) }, "‹", h("span", {}, kurzTitel(k))),
    h("div", { class: "d-kopf" },
      h("div", { class: "chips" }, h("span", { class: "chip " + s }, ikon(SPUR_IKON[s]), SPUR[s]), h("span", { class: "chip" }, p.art === "datei" ? "Formular" : "Aufgabe")),
      h("h2", {}, anzeigeName(p.punkt)),
      wasIst(p) ? h("p", { class: "was" }, wasIst(p)) : null),
    teil(k, p, s, d, haken),
    claudeDran(k) && !offenBeiClaude(auftragZu(k, p)) ? claudeStatus(k) : null,
    zitate.length ? h("details", { class: "unterlagen zitate" }, h("summary", {}, "Was die Vergabeunterlagen dazu sagen · " + zitate.length),
      h("ul", { class: "verlangt" }, zitate.map((x) => h("li", {}, x.text, h("small", {}, "Aus " + anzeigeName(x.quelle)))))) : null,
    S.netz && !d.length ? h("p", { class: "hinweis" }, "Die genauen Angaben und Dateien stehen im Dashboard auf Martins Mac.") : null),
    { art: "punkt", id, punkt: p.punkt });
}

// Wunsch an Claude: optionales Feld und 1 Knopf. bauen für einen neuen Punkt, neu für einen Entwurf oder einen fertigen Punkt.
function wunschForm(k, p, text, art, zweit) {
  if (claudeGesperrt(k)) return h("p", { class: "hinweis" }, claudeGesperrt(k) + ".");
  const id = "wunsch-" + art;
  const feld = h("textarea", { id, maxlength: "2000", rows: "2", placeholder: art === "neu" ? "Was soll besser werden? Zum Beispiel kürzer, mit Bezug auf Anforderung 4"
    : "Optional: was Claude beachten soll" });
  const knopf = h("button", { class: "btn" + (zweit ? " zweit" : ""), type: "submit" }, ikon("funke"), text);
  return h("form", { class: "wunsch nur-admin", onsubmit: async (e) => {
      e.preventDefault();
      knopf.disabled = true;
      // Erst nach dem Leeren zeichnet nachZeichnen das Fenster neu, ein angefangener Wunsch hält den Neuaufbau sonst an
      if (await claudeBauen(k.id, p.punkt, feld.value.trim(), art)) { feld.value = ""; feld.blur(); nachZeichnen(); } else knopf.disabled = false;
    } }, h("label", { class: "versteckt", for: id }, "Wunsch an Claude"), feld, knopf);
}
// Worauf Claudes Entwurf aufbaut: geprüfte Texte früherer Bewerbungen aus der Wissensbasis
const grundlageZeile = (p) => p.grundlage && p.grundlage.length ? h("p", { class: "grundlage" }, ikon("haken"), "Aufgebaut auf geprüften Texten: ",
  p.grundlage.map((g) => "„" + anzeigeName(g.punkt) + "“" + (g.akte ? " aus " + g.akte : "")).join(", ")) : null;
// Offenen Auftrag stoppen oder zurückziehen: Aufträge des Mac mit dem CRM Server über nr, die einer Station über schluessel.
// Online steht bis zum Abgleich ein Platzhalter mit nr 0 ohne schluessel, der hat keinen Knopf.
// Am Mac sofort erledigt, online beim nächsten Takt des Mac, der den Auftrag baut
const zurueckText = (lief, r, o) => {
  if (!S.netz) return lief ? "Claude ist gestoppt." : "Zurückgezogen.";
  const wer = macWort(macName(o), false);
  if (o && o.schluessel && !lief) return "Zurückgezogen.";
  if (r && r.mac === false) return lief ? "Claude wird gestoppt, sobald " + wer + " wieder an ist." : "Zurückgezogen. " + gross(wer) + " nimmt den Auftrag heraus, sobald er wieder an ist.";
  return lief ? "Claude wird gestoppt. " + gross(wer) + " hält den Lauf in 1 bis 2 Minuten an." : "Zurückgezogen. " + gross(wer) + " nimmt den Auftrag in 1 bis 2 Minuten heraus.";
};
const zurueckKnopf = (o) => offenBeiClaude(o) && (o.nr > 0 || (S.netz && o.schluessel)) && netzKann("claude") ? h("button", { class: "btn zweit nur-admin", type: "button", onclick: async (e) => {
  e.currentTarget.disabled = true;
  const r = await akteAktion(S.netz ? "/api/v1/claude/zurueck" : "/api/v1/claude/auftrag", S.netz ? (o.nr > 0 ? { nr: o.nr } : { schluessel: o.schluessel }) : { zurueck: o.nr });
  if (!r) return;
  toast(zurueckText(o.stand === "laeuft", r, o));
  if (!S.netz) aktenNeu();
} }, o.stand === "laeuft" ? "Stoppen" : "Zurückziehen") : null;

// Stand bei Claude für 1 Punkt: wartet oder baut (mit Zurückziehen), Fehler mit Grund, sonst der Knopf
function claudeKarte(k, p, s, o) {
  if (!netzKann("claude")) return standKarte(s, STAND_TITEL[s], (p.hinweis ? p.hinweis + "\n" : "") + "Claude baut das im Dashboard auf Martins Mac.");
  if (offenBeiClaude(o)) {
    // Gesendet (wer, wann), angenommen (wann, welcher Mac), baut seit: jede Stufe mit Uhrzeit
    const an = angenommenUm(o), teile = [o.von ? "Angestoßen von " + o.von + (o.nr > 0 || !o.zeit ? "" : " " + wann(o.zeit)) + "." : "",
      an ? "Angenommen " + wann(an) + aufMac(o) + "." : ""];
    if (o.stand === "laeuft") teile.push(o.start ? "Claude baut seit " + uhrzeit(o.start) + "." : "", "Der Entwurf erscheint hier, sobald er fertig ist.");
    else teile.push(an ? "Der Lauf startet, sobald Claude frei ist." : S.netz ? startetText(o) : "");
    return standKarte("claude", o.stand === "laeuft" ? "Claude baut das gerade" : an ? "Claude hat den Auftrag angenommen" : "Gesendet, wartet auf Claude",
      teile.filter(Boolean).join("\n"), zurueckKnopf(o));
  }
  if (o && o.stand === "fehler")
    return standKarte("claude", "Claude hat keinen Entwurf abgelegt", (S.netz || !o.ergebnis ? "Den Grund zeigt das Dashboard auf Martins Mac." : o.ergebnis.slice(0, 600)),
      wunschForm(k, p, "Noch einmal versuchen", "neu"));
  return standKarte("claude", claudeGesperrt(k) ? "Claude baut das nicht mehr" : STAND_TITEL.claude, p.hinweis, wunschForm(k, p, "Claude baut das", "bauen"));
}

// Formulare, Konzept, Referenzen und eigene Punkte: Stand, 1 Handlung, was das CRM gemacht hat, Datei und eigene Fassung
function allgemeinTeil(k, p, s, d, haken) {
  const fehlt = (p.fehlt || "").split("; ").filter(Boolean);
  const angaben = d.filter((x) => !x.quelle && !x.art && !x.schritt);
  const bereich = p.bereich || (p.art === "datei" ? "02 ZU BEARBEITEN" : "03 ANGEBOT");
  const zeigen = p.datei ? h("button", { class: "btn zweit nur-lokal", type: "button", onclick: () => ordnerAuf(k.id, bereich) }, ikon("ordner"), "Im Ordner zeigen") : null;
  const o = auftragZu(k, p);
  // Neu machen lassen: bei Entwürfen und bei Punkten, die Claude gebaut hat, auch wenn sie schon fertig sind
  const neuMachen = (s === "entwurf" || (s === "fertig" && kannVon(p) === "claude")) && netzKann("claude") && !offenBeiClaude(o) && !claudeGesperrt(k)
    ? h("details", { class: "unterlagen neu-machen nur-admin" }, h("summary", {}, "Neu machen lassen"), wunschForm(k, p, "Neu machen lassen", "neu", true)) : null;
  const aktion = s === "entwurf" ? [h("button", { class: "btn", type: "button", onclick: () => haken(true) }, ikon("haken"), "Entwurf passt"), zurueckKnopf(o)]
    : p.punkt === "Referenzen auswählen" ? h("button", { class: "btn" + (s === "fertig" ? " zweit" : "") + " nur-lokal", type: "button", onclick: () => firmaFenster("fs-referenzen") }, "Referenzen ansehen")
    : s === "ihr" && fehlt.length && p.art === "datei" && !S.netz ? fehltFelder(fehlt)
    : s === "ihr" ? h("button", { class: "btn", type: "button", onclick: () => haken(true) }, ikon("haken"), "Erledigt")
    : zeigen;
  const entwurfText = [p.hinweis, offenBeiClaude(o) ? "Claude baut gerade eine neue Fassung." : "Passt er, hakt ihn ab.\nDann lernt Claude daraus für die nächsten Bewerbungen."].filter(Boolean).join("\n");
  return [s === "claude" ? claudeKarte(k, p, s, o) : standKarte(s, STAND_TITEL[s], s === "entwurf" ? entwurfText : p.hinweis, aktion),
    s === "entwurf" || s === "fertig" ? grundlageZeile(p) : null,
    neuMachen,
    angaben.length ? h("div", { class: "d-sek" }, h("h4", {}, s === "fertig" ? "Was das CRM gemacht hat" : "Gut zu wissen"),
      h("ul", { class: "verlangt" }, angaben.map((x) => h("li", { class: /^(Ausweg|Es fehlen)/.test(x.text) ? "ausweg" : "" }, x.text)))) : null,
    p.datei && aktion !== zeigen ? h("div", { class: "d-sek nur-lokal" }, h("h4", {}, "Datei"),
      h("div", { class: "datei-zeile" }, ikon("clip"), h("b", {}, anzeigeName(p.datei)), zeigen)) : null,
    s !== "fertig" && !S.netz ? h("details", { class: "unterlagen" }, h("summary", {}, "Eigene fertige Fassung ablegen"),
      ablage("Fertiges Dokument hier hineinziehen oder klicken", "PDF, Word oder Excel bis 25 MB.\nEs landet in " + (p.art === "datei" ? "02 ZU BEARBEITEN" : "03 ANGEBOT")
        + " und der Punkt ist erledigt.", false, (n, inhalt) => anheften(k.id, p.punkt, n, inhalt))) : null,
    s === "fertig" ? h("button", { class: "textlink wieder", type: "button", onclick: () => haken(false) }, "Wieder öffnen") : null];
}

// Fehlende Firmenangaben direkt im Punkt eingeben: dieselben Felder wie unter Firma, danach füllt das CRM alles neu aus
function fehltFelder(fehlt) {
  const box = h("div", { class: "fehlt-felder" }, h("p", { class: "hinweis" }, "Lädt die Felder …"));
  api("/api/v1/firma").then((st) => {
    const felder = fehlt.map((n) => st.felder.find((f) => f.name === n)).filter(Boolean);
    const rest = fehlt.filter((n) => !st.felder.some((f) => f.name === n));
    box.replaceChildren(...felder.map((f) => firmaFeld(f, st.werte[f.schluessel])),
      rest.length ? h("div", { class: "fehlt-liste" }, rest.map((n) => h("span", { class: "chip ihr" }, n))) : null,
      felder.length ? h("p", { class: "hinweis" }, "Gespeichert wird sofort.\nDanach füllt das CRM alle Bewerbungen neu aus.")
        : h("button", { class: "btn", type: "button", onclick: () => firmaFenster() }, "Firmendaten ergänzen"));
  }).catch(() => box.replaceChildren(h("button", { class: "btn", type: "button", onclick: () => firmaFenster() }, "Firmendaten ergänzen")));
  return box;
}

// Preis: je Preisstelle 1 Eingabe, bei 1 Stelle auch Tage mal Tagessatz. Das CRM rechnet netto, Umsatzsteuer und brutto.
// Preise gibt es nur auf Martins Mac, nie im Netz und nie für Claude (Martin 19.11.2026).
function preisTeil(k, p, s, d) {
  const pr = k.preis;
  if (!pr) return [standKarte(s, s === "fertig" ? "Preis eingetragen" : "Preis offen",
    S.netz ? "Preise trägt Martin auf seinem Mac ein.\nSie gehen nie ins Netz." : p.hinweis)];
  const zahlText = (n) => n == null || n === "" ? "" : Number(n).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const zahl = (t) => { const x = parseFloat(String(t).replace(/\./g, "").replace(",", ".")); return isFinite(x) ? x : null; };
  const eingabe = (id, wert, lang) => { const el = h("input", { id, inputmode: "decimal", maxlength: lang, placeholder: "0,00", autocomplete: "off" }); el.value = wert; return el; };
  const felder = pr.stellen.map((st, i) => ({ st, el: eingabe("preis-" + i, zahlText(st.wert), "16") }));
  const tage = eingabe("preis-tage", pr.tage == null ? "" : String(pr.tage).replace(".", ","), "8");
  const satz = eingabe("preis-satz", zahlText(pr.tagessatz), "12");
  tage.placeholder = "0";
  const rechnen = () => {
    const a = zahl(tage.value), b = zahl(satz.value);
    if (a != null && b != null && felder.length === 1) felder[0].el.value = zahlText(Math.round(a * b * 100) / 100);
  };
  tage.addEventListener("input", rechnen);
  satz.addEventListener("input", rechnen);
  const form = h("form", { class: "preis-form", onsubmit: async (e) => {
      e.preventDefault();
      const r = await akteAktion("/api/v1/akte/preis", { id: k.id, werte: Object.fromEntries(felder.map(({ st, el }) => [st.stelle, el.value.trim()])),
        tage: tage.value.trim(), tagessatz: satz.value.trim() });
      if (r) toast(r.akte && r.akte.preis && r.akte.preis.summe ? "Preis gespeichert. Die Summen stehen jetzt in allen Formularen." : "Gespeichert. Es fehlen noch Preise.");
    } },
    felder.map(({ st, el }) => h("div", { class: "preis-zeile" },
      h("label", { for: el.id }, h("b", {}, [st.pos, String(st.text || "").replace(/\s+[–-]\s+/g, ", ")].filter(Boolean).join(" ")),
        h("small", {}, st.menge ? "Menge " + st.menge + (st.einheit ? " " + st.einheit : "") + ", Einzelpreis netto in Euro" : "Preis netto in Euro")),
      el)),
    felder.length === 1 ? h("div", { class: "preis-tage" }, h("label", { for: "preis-tage" }, "Tage"), tage, h("span", { "aria-hidden": "true" }, "×"),
      h("label", { for: "preis-satz" }, "Tagessatz in Euro"), satz) : null,
    h("button", { class: "btn", type: "submit" }, ikon("haken"), "Preis speichern"));
  const sm = pr.summe;
  return [standKarte(s, sm ? geldGenau(sm.netto) + " netto" : "Preis offen",
      sm ? "Dazu 19 % Umsatzsteuer: " + geldGenau(sm.ust) + "\nBrutto: " + geldGenau(sm.brutto) + "\nSo steht es in allen Formularen."
        : (felder.length === 1 ? "1 Preis eintragen." : felder.length + " Einzelpreise eintragen.") + "\nDas CRM rechnet Summe, 19 % Umsatzsteuer und brutto.",
      form),
    dateienSek(d, "In diese Formulare kommt der Preis")];
}

// Unterschrift in Textform: 1 Klick am Mac setzt Ort, Datum und Name überall, nie Claude und nie das Netz
function unterschriftTeil(k, p, s, d) {
  const u = k.unterschrift;
  if (!u) return [standKarte(s, s === "fertig" ? "Unterschrieben" : "Noch nicht unterschrieben", S.netz ? "Unterschreiben geht nur auf Martins Mac." : p.hinweis)];
  const preisFehlt = /Preis/.test(p.fehlt || "");
  const klick = async (setzen) => {
    if (await akteAktion("/api/v1/akte/unterschrift", { id: k.id, setzen })) toast(setzen
      ? "Unterschrieben. Ort, Datum und Name stehen in den Formularen" + (k.mappe_kurz ? ", die Mappe baut sich mit Handschrift neu." : ".")
      : "Unterschrift zurückgenommen" + (k.mappe_kurz ? ", die Mappe baut sich neu." : "."));
  };
  const karte = u.datum
    ? standKarte(s, "Unterschrieben am " + u.datum, "Von " + u.wer + (u.zeit ? " um " + u.zeit + " Uhr" : "") + " in Textform.\nÄndert sich der Preis, ist die Unterschrift wieder offen.",
      h("button", { class: "btn zweit", type: "button", onclick: () => klick(false) }, "Unterschrift zurücknehmen"))
    : standKarte(s, "Noch nicht unterschrieben",
      (u.wer ? "Unterschreibt: " + u.wer + "." : "Unter Firma fehlt die Person, die für die Firma erklärt.") + "\n"
        + (preisFehlt ? "Erst den Preis eintragen, dann unterschreiben." : "1 Klick, dann stehen Ort, Datum und Name in allen Formularen."),
      preisFehlt ? h("button", { class: "btn", type: "button", onclick: () => punktFenster(k.id, "Preis eintragen") }, "Zuerst den Preis eintragen", ikon("weiter"))
        : h("button", { class: "btn", type: "button", disabled: !u.wer, onclick: () => klick(true) }, ikon("haken"), "Unterschreiben"));
  return [karte, S.netz ? null : handschriftTeil(k), dateienSek(d, "Diese Formulare tragen die Unterschrift"),
    !u.datum && k.klaeren && k.klaeren.length ? h("div", { class: "d-sek" }, h("h4", { class: "ihr" }, "Vorher mit Léon klären"),
      h("ul", { class: "verlangt klaeren" }, k.klaeren.map((x) => h("li", { class: "ausweg" }, x)))) : null];
}

// Handschrift: 1 Mal zeichnen, sie bleibt nur auf diesem Mac. Nach dem Klick „Unterschreiben“ setzt die Mappe sie über jede Unterschriftszeile.
function handschriftTeil(k) {
  const sek = h("div", { class: "d-sek handschrift nur-lokal" }, h("h4", {}, "Handschrift"));
  const zeigen = async () => {
    let st = { da: false };
    try { st = await api("/api/v1/handschrift"); } catch (e) { /* ohne Server bleibt das Feld zum Zeichnen */ }
    sek.replaceChildren(h("h4", {}, "Handschrift"), st.da ? fertig(st) : feld());
  };
  const fertig = (st) => h("div", { class: "hs-fertig" },
    h("img", { class: "hs-bild", src: "/api/v1/handschrift.png?t=" + Date.now(), alt: "Hinterlegte Handschrift" }),
    h("p", { class: "hinweis" }, "Hinterlegt am " + st.zeit + ".\nSie steht nur auf diesem Mac und kommt beim Bau der Mappe über jede Unterschriftszeile, sobald unterschrieben ist."),
    h("div", { class: "hs-knoepfe" },
      h("button", { class: "btn zweit klein", type: "button", onclick: () => { sek.replaceChildren(h("h4", {}, "Handschrift"), feld()); } }, "Neu zeichnen"),
      h("button", { class: "textlink", type: "button", onclick: async () => {
        try { await api("/api/v1/handschrift", { loeschen: true }); toast("Handschrift entfernt, sie liegt im Papierkorb."); zeigen(); } catch (e) { toast(e.message); }
      } }, "Entfernen")));
  const feld = () => {
    const c = h("canvas", { class: "hs-feld", width: "900", height: "300", "aria-label": "Feld zum Unterschreiben" });
    const g = c.getContext("2d");
    let zieht = false, leer = true, x0 = 0, y0 = 0;
    const punkt = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
    g.lineCap = "round"; g.lineJoin = "round"; g.lineWidth = 6; g.strokeStyle = "#10224a";
    c.addEventListener("pointerdown", (e) => { zieht = true; [x0, y0] = punkt(e); c.setPointerCapture(e.pointerId); e.preventDefault(); });
    c.addEventListener("pointermove", (e) => {
      if (!zieht) return;
      const [x, y] = punkt(e);
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x, y); g.stroke();
      x0 = x; y0 = y; leer = false; e.preventDefault();
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach((t) => c.addEventListener(t, () => { zieht = false; }));
    // Nur den gezeichneten Bereich speichern, mit etwas Luft, transparent
    const zuschneiden = () => {
      const px = g.getImageData(0, 0, c.width, c.height).data;
      let l = c.width, o = c.height, r = 0, u = 0;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (px[(y * c.width + x) * 4 + 3]) { l = Math.min(l, x); r = Math.max(r, x); o = Math.min(o, y); u = Math.max(u, y); }
      const rand = 8, b = Math.min(c.width, r + rand) - Math.max(0, l - rand), hh = Math.min(c.height, u + rand) - Math.max(0, o - rand);
      const z = h("canvas", { width: String(b), height: String(hh) });
      z.getContext("2d").drawImage(c, Math.max(0, l - rand), Math.max(0, o - rand), b, hh, 0, 0, b, hh);
      return z.toDataURL("image/png");
    };
    return h("div", { class: "hs-zeichnen" },
      h("p", { class: "hinweis" }, (k.unterschrift && k.unterschrift.wer ? "Hier unterschreibt " + k.unterschrift.wer + ", so wie in den Formularen.\n" : "")
        + "Mit Finger, Stift oder Maus unterschreiben.\nDie Handschrift bleibt auf diesem Mac und geht nie ins Netz, nach OneDrive oder zu Claude."),
      c,
      h("div", { class: "hs-knoepfe" },
        h("button", { class: "btn", type: "button", onclick: async () => {
          if (leer) return toast("Bitte zuerst im Feld unterschreiben.");
          try { await api("/api/v1/handschrift", { bild: zuschneiden() }); toast("Handschrift hinterlegt."); zeigen(); } catch (e) { toast(e.message); }
        } }, ikon("haken"), "Handschrift speichern"),
        h("button", { class: "btn zweit klein", type: "button", onclick: () => { g.clearRect(0, 0, c.width, c.height); leer = true; } }, "Leeren")));
  };
  zeigen();
  return sek;
}

// Einreichen macht immer ein Mensch: was noch fehlt, führt zum passenden Punkt, sonst die 3 Schritte mit Dateien
function einreichenTeil(k, p, s, d, haken) {
  const luecken = (p.fehlt || "").split("; ").filter(Boolean);
  // Jede Lücke führt zu ihrem Punkt, offene Formulare zum ersten, das noch nicht fertig ist
  const ZIEL = { Preis: "Preis eintragen", Unterschrift: "Unterschreiben", Nachweise: "Nachweise" };
  const formular = k.punkte.find((q) => q.art === "datei" && spur(q) !== "fertig");
  const ziel = (x) => ZIEL[x] || (/Formular/.test(x) && formular ? formular.punkt : "");
  const weiter = luecken.find((x) => ziel(x) && k.punkte.some((q) => q.punkt === ziel(x)));
  const und = (l) => l.length > 1 ? l.slice(0, -1).join(", ") + " und " + l[l.length - 1] : l.join("");
  const frist = d.find((x) => /^Frist:/.test(x.text));
  const schritte = d.filter((x) => x.schritt);
  // Ist nichts mehr offen, liegen genau die Dateien für die Plattform im Ordner Hochladen: 1 Klick öffnet Ordner und Plattform
  const hoch = (k.mappe && k.mappe.hochladen) || [];
  const plattform = (schritte.find((x) => x.link) || {}).link;
  const abgabe = hoch.length && s !== "fertig" ? h("div", { class: "d-sek nur-lokal" }, h("h4", {}, "Abgabe"),
    h("p", { class: "hinweis" }, hoch.length + (hoch.length === 1 ? " Datei liegt" : " Dateien liegen") + " fertig im Ordner Hochladen.\nDer Knopf öffnet den Ordner und die Plattform.\nDort alle Dateien auf einmal hineinziehen."),
    h("button", { class: "btn", type: "button", onclick: () => {
      if (plattform) window.open(plattform, "_blank", "noopener,noreferrer");
      akteAktion("/api/v1/akte/oeffnen", { id: k.id, bereich: "Hochladen" });
    } }, ikon("ordner"), "Abgabe starten"),
    h("button", { class: "textlink", type: "button", onclick: () => akteAktion("/api/v1/akte/oeffnen", { id: k.id, datei: "Abgabeblatt.pdf" }) }, "Abgabeblatt", ikon("pfeil"))) : null;
  return [abgabe, standKarte(s, s === "fertig" ? "Eingereicht" : luecken.length ? "Noch nicht bereit" : "Bereit zum Einreichen",
      s === "fertig" ? "Das Angebot ist eingereicht." : luecken.length ? "Es fehlen noch " + und(luecken) + "."
        : "Alles ist vorbereitet.\nJetzt auf der Plattform hochladen und absenden.",
      s === "fertig" ? h("button", { class: "btn zweit", type: "button", onclick: () => haken(false) }, "Wieder öffnen")
        : weiter ? h("button", { class: "btn", type: "button", onclick: () => punktFenster(k.id, ziel(weiter)) }, "Weiter: " + (ZIEL[weiter] || anzeigeName(ziel(weiter))), ikon("weiter"))
        : h("button", { class: "btn", type: "button", onclick: () => haken(true) }, ikon("haken"), "Ist eingereicht")),
    frist ? h("p", { class: "frist-zeile" }, frist.text) : null,
    schritte.length ? h("div", { class: "d-sek" }, h("h4", {}, "So reicht ihr ein"), schrittListe(k, schritte)) : null];
}

// Nachweise: je Bescheinigung der Stand, der Weg zur Stelle und ein Antragstext zum Kopieren. Ausstellen kann sie nur die Stelle.
const NW_SPUR = { beigelegt: "fertig", fehlt: "ihr" };
const NW_TEXT = { beigelegt: "liegt bei", fehlt: "fehlt", "auf Verlangen": "erst auf Verlangen" };
function nachweisTeil(k, p, s, d) {
  const liste = d.filter((x) => x.art);
  // Im Netz fehlen die Einzelheiten, dort zählt die Liste der fehlenden Nachweise
  const fehlen = liste.length ? liste.filter((x) => x.stand === "fehlt").length : (p.fehlt || "").split("; ").filter(Boolean).length;
  const kopieren = (text) => (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject(new Error("ohne Zwischenablage")))
    .then(() => toast("Antrag kopiert. Jetzt in eine Mail oder in ELSTER einfügen.")).catch(() => toast("Kopieren ging nicht."));
  return [standKarte(s, fehlen ? fehlen + (fehlen === 1 ? " Nachweis fehlt" : " Nachweise fehlen") : "Nichts offen", p.hinweis,
      h("button", { class: "btn" + (fehlen ? "" : " zweit") + " nur-lokal", type: "button", onclick: () => firmaFenster("fs-nachweise") },
        fehlen ? "Nachweis hochladen" : "Nachweise ansehen")),
    liste.length ? h("div", { class: "d-sek" }, h("h4", {}, "Je Nachweis"), h("ul", { class: "nw-liste" }, liste.map((x) => {
      const zusatz = (x.text.match(/gültig bis [\d.]+|ist abgelaufen|der alte ist abgelaufen/) || [])[0];
      return h("li", { class: NW_SPUR[x.stand] || "" },
        h("div", { class: "nw-kopf" }, h("b", {}, x.name || x.text.split(/ (?:liegt|wird|kommt) /)[0]),
          h("span", { class: "chip " + (NW_SPUR[x.stand] || "") }, (NW_TEXT[x.stand] || x.stand) + (zusatz ? ", " + zusatz : ""))),
        x.weg ? h("p", {}, x.weg) : null,
        x.link || x.antrag ? h("div", { class: "nw-aktion" },
          x.link ? h("a", { class: "btn zweit klein", href: x.link, target: "_blank", rel: "noopener noreferrer" }, hostVon(x.link), ikon("pfeil")) : null,
          x.antrag ? h("button", { class: "btn zweit klein", type: "button", onclick: () => kopieren(x.antrag) }, "Antrag kopieren") : null) : null);
    }))) : null];
}

// Vergabeunterlagen holen: warum sie fehlen, 1 Knopf zur Plattform, 3 Schritte, Ablage, bei freien Plattformen auch per Link
function holenTeil(k, p, s, d) {
  const grund = d.find((x) => !x.schritt && /Anmeldung|nicht frei/.test(x.text));
  const schritte = d.filter((x) => x.schritt);
  const start = (schritte.find((x) => x.link) || {}).link || k.unterlagen_link || "";
  const rest = d.filter((x) => x !== grund && !x.schritt);
  const feld = h("input", { id: "unterlagen-link", type: "url", maxlength: "600", placeholder: "https://", autocomplete: "off" });
  const frei = start && !/(^|\.)evergabe\.de$/.test(hostVon(start));
  const perLink = frei && !k.geladen && netzKann("link");
  return [standKarte(k.geladen ? s : "ihr", k.geladen ? STAND_TITEL[s] : "Die Unterlagen fehlen noch",
      grund ? grund.text : S.netz ? (perLink ? "Sind sie frei ladbar, tragt unten den Link ein.\nMartins Mac lädt sie und füllt alle Formulare aus."
        : "Martin lädt sie auf seinem Mac hoch.\nDann füllt das CRM alle Formulare aus.") : p.hinweis,
      start ? h("a", { class: "btn", href: start, target: "_blank", rel: "noopener noreferrer" }, hostVon(start) + " öffnen", ikon("pfeil")) : null),
    schritte.length ? h("div", { class: "d-sek" }, h("h4", {}, "So holt ihr sie"), schrittListe(k, schritte.map((x) => Object.assign({}, x, { link: "" })))) : null,
    rest.length ? h("div", { class: "d-sek" }, h("h4", {}, "Gut zu wissen"), h("ul", { class: "verlangt" }, rest.map((x) => h("li", {}, x.text)))) : null,
    perLink ? h("form", { class: "d-sek link-form nur-admin", onsubmit: async (e) => {
        e.preventDefault();
        const r = feld.value.trim() && await akteAktion("/api/v1/akte/link", { id: k.id, link: feld.value.trim() });
        if (!r) return;
        if (!wartet(r, "Unterlagen laden")) toast("Unterlagen geladen. Das CRM füllt die Bewerbung aus.");
        feld.value = "";
        feld.blur();
        nachZeichnen();
      } },
      h("h4", {}, "Oder per Link"), h("div", { class: "feld" }, h("label", { for: "unterlagen-link" }, "Link zu frei ladbaren Vergabeunterlagen"), feld),
      h("button", { class: "btn zweit klein", type: "submit" }, "Unterlagen laden")) : null];
}

/* Alle Punkte einer Spur in 1 Bewerbung (id) oder über alle, zum Beispiel alles, was euch braucht */
function sammelFenster(spuren, id) {
  const gruppen = S.akten.filter((k) => !id || k.id === id).map((k) => ({ k, punkte: k.punkte.filter((p) => spuren.includes(spur(p))) })).filter((g) => g.punkte.length);
  if (!gruppen.length) return schliessen();
  oeffnen(h("div", {},
    h("div", { class: "d-kopf" }, h("h2", {}, spuren.map((s) => SPUR[s]).join(" und ")), h("p", {}, "Klick auf einen Punkt zeigt, was verlangt ist, und nimmt das fertige Dokument an.")),
    gruppen.map(({ k, punkte }) => h("div", { class: "d-sek" }, h("h4", {}, kurzTitel(k)),
      h("div", { class: "pchips" }, punkte.map((p) => pchip(k, p)))))),
    { art: "sammel", spuren, id });
}

// Das offene Seitenfenster mit frischen Daten neu zeichnen, ohne Scrollposition oder laufende Eingaben zu verlieren
function nachZeichnen() {
  const f = S.fenster, fokus = document.activeElement;
  if (!f || !$("drawer").classList.contains("offen")) return;
  if ($("drawer").contains(fokus) && (fokus.tagName === "TEXTAREA" || (fokus.tagName === "INPUT" && !/checkbox|file/.test(fokus.type)))) return;
  // Angefangene Wünsche an Claude oder einen eingetragenen Link nicht durch einen Neuaufbau verlieren
  if ([...$("drawer").querySelectorAll(".wunsch textarea, .anfrage textarea, .link-form input")].some((x) => x.value.trim())) return;
  const y = $("drawer").scrollTop;
  if (f.art === "akte") akteFenster(f.id);
  else if (f.art === "punkt") punktFenster(f.id, f.punkt);
  else if (f.art === "sammel") sammelFenster(f.spuren, f.id);
  else if (f.art === "auftrag" && auftragVon(f.id)) detail(auftragVon(f.id));
  $("drawer").scrollTop = y;
}

/* Claude Auftrag (Martin 10.12.2026: Knopf drücken, Claude startet sofort, auch online): bauen (1 Punkt oder alle baubaren),
   neu (mit Wunsch), anfrage (freier Wunsch wird ein eigener Punkt). Der Mac arbeitet 1 Lauf nach dem anderen ab. */
async function claudeBauen(id, punkt, notiz, art) {
  const k = akteVon(id), vorher = punkt ? [punkt] : k && art !== "anfrage" ? nochZuBauen(k).map((p) => p.punkt) : [];
  const r = await akteAktion("/api/v1/akte/claude", { id, punkt: punkt || "", notiz: notiz || "", art: art || "bauen" });
  if (!r) return false;
  const namen = r.punkte || vorher;
  const was = art === "anfrage" ? "Die Anfrage" : namen.length === 1 ? "„" + anzeigeName(namen[0]) + "“" : namen.length ? namen.length + " Punkte" : "Der Auftrag";
  // r.station: die eigene Station baut, sonst der Mac mit dem CRM Server. Online ist der Auftrag erst gesendet, angenommen
  // meldet claudeBeobachten mit Uhrzeit, sobald der Mac ihn nimmt. Am Mac ist er sofort angenommen.
  const wo = r.station ? { mac: S.ich && S.ich.name } : null, um = wann(Date.now());
  const wen = was === "Die Anfrage" ? "die Anfrage" : was === "Der Auftrag" ? "den Auftrag" : was;
  toast(S.netz ? "Gesendet " + um + ": " + wen + ". " + (r.mac ? startetText(wo) : "Claude startet, sobald " + macWort(macName(wo), false) + " wieder an ist.")
    : "Claude hat " + wen + " " + um + " angenommen. Die Entwürfe erscheinen hier zum Prüfen.");
  if (S.netz) abrufStatus();
  claudeBeobachten(true);
  return true;
}
async function aktenNeu() {
  try { S.akten = await api("/api/v1/akten"); akten(); nachZeichnen(); } catch { /* der nächste Abruf holt es */ }
}
// Entwürfe als Kennung je Punkt und Datei: daraus zählt die Meldung am Ende, wie viele neu sind
const entwuerfe = () => new Set(S.akten.flatMap((k) => k.punkte.filter((p) => p.status === "entwurf").map((p) => k.id + "|" + p.punkt + "|" + (p.datei || ""))));
// Offene Aufträge, die Claude schon angenommen hat, je Bewerbung und Punkt: daraus meldet das Beobachten jede neue Annahme
const angenommene = () => new Map(S.akten.flatMap((k) => ((k.claude && k.claude.auftraege) || [])
  .filter((o) => offenBeiClaude(o) && angenommenUm(o)).map((o) => [k.id + "|" + o.punkt, o])));
// Solange Claude dran ist, den Stand nachladen: am Mac alle 4 Sekunden, online alle 20 (der Mac gleicht jede Minute ab)
function claudeBeobachten(gestartet) {
  clearTimeout(claudeBeobachten.z);
  if (gestartet) claudeBeobachten.lief = true;
  if (!claudeBeobachten.vorher) claudeBeobachten.vorher = entwuerfe();
  if (!claudeBeobachten.an) claudeBeobachten.an = angenommene();
  claudeBeobachten.z = setTimeout(async () => {
    if (document.hidden) return claudeBeobachten();
    let neu;
    try { neu = await api("/api/v1/akten"); } catch { return claudeBeobachten(); }
    // Nur neu zeichnen, wenn sich etwas geändert hat: sonst verliert ein Klick, der gerade auf einen Knopf geht, sein Ziel
    const anders = JSON.stringify(neu) !== JSON.stringify(S.akten);
    S.akten = neu;
    if (anders) { akten(); nachZeichnen(); }
    // Die Bestätigung mit Uhrzeit, sobald der Mac oder die Station einen gesendeten Auftrag nimmt
    const an = angenommene(), neuAn = [...an].filter(([x]) => !claudeBeobachten.an.has(x)).map(([, o]) => o);
    claudeBeobachten.an = an;
    if (neuAn.length) toast("Claude hat " + (neuAn.length === 1 ? "„" + anzeigeName(neuAn[0].punkt) + "“" : neuAn.length + " Punkte") + " "
      + wann(angenommenUm(neuAn[0])) + aufMac(neuAn[0]) + " angenommen.");
    if (S.akten.some(claudeDran)) { claudeBeobachten.lief = true; return claudeBeobachten(); }
    // Fertig: nur melden, was wirklich neu ist (nach Stoppen oder Fehler zeigt der Punkt selbst den Stand)
    const vorher = claudeBeobachten.vorher;
    claudeBeobachten.vorher = null;
    claudeBeobachten.an = null;
    if (claudeBeobachten.lief) {
      claudeBeobachten.lief = false;
      automatikNeu();
      const neu = [...entwuerfe()].filter((x) => !vorher.has(x)).length;
      if (neu) toast("Claude ist " + wann(Date.now()) + " fertig. " + (neu === 1 ? "1 neuer Entwurf steht" : neu + " neue Entwürfe stehen") + " unter Entwurf prüfen.");
    }
  }, S.netz ? 20000 : 4000);
}
// Nach einem Lauf zählt „Läufe heute“ weiter: am Mac aus der Warteschlange, online mit dem ganzen Stand
async function automatikNeu() {
  try {
    if (S.netz) return await laden();
    const q = await api("/api/v1/claude/auftraege");
    S.daten.automatik = { an: q.an, heute: q.heute, grenze: q.grenze, grenze_erreicht: q.grenze_erreicht, wartet: q.wartet, laeuft: q.laeuft };
    automatikZeile();
  } catch { /* der nächste Abruf holt es */ }
}

/* ---------- Firma: einmal hinterlegen, jede Bewerbung füllt sich damit ---------- */
const standText = (v) => v.felder + " von " + v.von + " Angaben · " + v.referenzen + " Referenzen · " + v.nachweise + " von " + v.nachweise_von + " Nachweisen";

async function firmaSpeichern(pfad, daten, was) {
  try {
    const r = await api(pfad, daten);
    toast(was + " gespeichert. Alle Bewerbungen werden neu ausgefüllt.");
    if ($("firmaStand") && r.vollstaendig) $("firmaStand").textContent = standText(r.vollstaendig);
    if (r.vollstaendig) { S.firma = r.vollstaendig; firmaKarte(); }
    // Das Neuausfüllen läuft im Hintergrund: danach die Bewerbungen mit dem neuen Stand zeigen
    clearTimeout(firmaSpeichern.z);
    firmaSpeichern.z = setTimeout(async () => { try { S.akten = await api("/api/v1/akten"); akten(); nachZeichnen(); } catch { /* nächster Abruf holt es */ } }, 6000);
    return r;
  } catch (e) { toast(e.message); return null; }
}

function firmaFeld(f, wert) {
  if (f.art === "ja") {
    const box = h("input", { type: "checkbox" });
    box.checked = wert === "ja";
    box.addEventListener("change", () => firmaSpeichern("/api/v1/firma", { [f.schluessel]: box.checked ? "ja" : "nein" }, "Erklärung"));
    return h("label", { class: "erkl" }, box, h("span", {}, f.name));
  }
  const id = "fi-" + f.schluessel;
  const zahl = f.art === "geld" || f.art === "zahl";
  const el = h("input", { id, maxlength: "500", inputmode: zahl ? "decimal" : null, placeholder: f.art === "geld" ? "in Euro" : "" });
  el.value = wert || "";
  el.addEventListener("change", () => { el.closest(".feld").classList.toggle("ohne", !el.value.trim()); firmaSpeichern("/api/v1/firma", { [f.schluessel]: el.value }, f.name); });
  return h("div", { class: "feld" + (wert ? "" : " ohne") + (zahl ? " geld" : "") }, h("label", { for: id }, f.name), el);
}

function referenzForm(st, r) {
  const f = {};
  const id = (k) => "rf-" + (r ? r.nr : "neu") + "-" + k;
  const felder = st.referenz_felder.map((rf) => {
    const k = rf.schluessel;
    const el = k === "beschreibung" ? h("textarea", { id: id(k), maxlength: "1500" })
      : k === "schwerpunkt" ? h("select", { id: id(k) }, h("option", { value: "" }, "Schwerpunkt wählen"), st.schwerpunkte.map((s) => h("option", { value: s }, s)))
      : h("input", { id: id(k), maxlength: "300" });
    el.value = r ? r[k] || "" : k === "freigabe" ? "ja" : "";
    f[k] = el;
    return h("div", { class: "feld" + (k === "beschreibung" || k === "titel" ? " breit" : "") }, h("label", { for: id(k) }, rf.name), el);
  });
  const loeschen = r ? h("button", { class: "btn zweit", type: "button" }, "Löschen") : null;
  if (loeschen) loeschen.addEventListener("click", async () => {
    // 2 Klicks statt Dialog: erst fragen, dann löschen
    if (!loeschen.dataset.sicher) { loeschen.dataset.sicher = "1"; loeschen.textContent = "Wirklich löschen?"; return; }
    if (await firmaSpeichern("/api/v1/firma/referenz", { nr: r.nr, loeschen: true }, "Referenz")) firmaFenster("fs-referenzen");
  });
  return h("form", { class: "ref-form", onsubmit: async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value]));
    if (r) d.nr = r.nr;
    if (await firmaSpeichern("/api/v1/firma/referenz", d, "Referenz")) firmaFenster("fs-referenzen");
  } }, h("div", { class: "ref-felder" }, felder), h("div", { class: "d-aktionen" }, h("button", { class: "btn", type: "submit" }, "Referenz speichern"), loeschen));
}

function nachweisZeile(n) {
  const datei = h("input", { type: "file", accept: ".pdf,.jpg,.jpeg,.png,.heic,.docx" });
  const bis = h("input", { type: "date", "aria-label": n.name + " gültig bis", title: "Gültig bis" });
  bis.value = n.gueltig_bis || "";
  datei.addEventListener("change", async () => {
    const d = datei.files[0];
    if (!d) return;
    if (d.size > 15 * 1024 * 1024) { toast("Datei größer als 15 MB"); return; }
    const inhalt = await new Promise((ok, nein) => { const l = new FileReader(); l.onload = () => ok(String(l.result).split(",")[1]); l.onerror = nein; l.readAsDataURL(d); });
    if (await firmaSpeichern("/api/v1/firma/nachweis", { art: n.art, name: d.name, inhalt, gueltig_bis: bis.value }, n.name)) firmaFenster("fs-nachweise");
  });
  bis.addEventListener("change", async () => { if (await firmaSpeichern("/api/v1/firma/nachweis", { art: n.art, gueltig_bis: bis.value }, n.name)) firmaFenster("fs-nachweise"); });
  const stand = n.stand === "da" ? (n.gueltig_bis ? "da, gültig bis " + datum(n.gueltig_bis) : "da") : n.stand === "abgelaufen" ? "abgelaufen am " + datum(n.gueltig_bis) : "fehlt";
  return h("li", { class: "nachweis " + n.stand },
    h("div", { class: "nw-name" }, h("b", {}, n.name), h("small", {}, stand)),
    h("label", { class: "btn zweit nur-lokal datei" }, n.stand === "fehlt" ? "Datei wählen" : "Ersetzen", datei), bis);
}

/* Wissensbasis (wissen.py): geprüfte Texte früherer Bewerbungen, ohne Beträge. Je Punkt gilt die zuletzt bestätigte Fassung.
   Den ganzen Text lädt erst das Aufklappen, Herausnehmen braucht 2 Klicks. */
function wissenZeile(b) {
  const text = h("p", { class: "wissen-text" }, b.anfang + (b.zeichen > 280 ? " …" : ""));
  const weg = h("button", { class: "btn zweit klein", type: "button", onclick: async () => {
    if (!weg.classList.contains("sicher")) {
      weg.classList.add("sicher");
      weg.textContent = "Wirklich herausnehmen";
      setTimeout(() => { weg.classList.remove("sicher"); weg.textContent = "Aus dem Wissen nehmen"; }, 4000);
      return;
    }
    try {
      await api("/api/v1/bausteine", { loeschen: b.nr });
      zeile.remove();
      if (S.daten) S.daten.wissen = Math.max(0, (S.daten.wissen || 1) - 1);
      automatikZeile();
      toast("Herausgenommen. Claude nutzt den Text nicht mehr.");
    } catch (e) { toast(e.message); }
  } }, "Aus dem Wissen nehmen");
  const zeile = h("details", { class: "ref wissen", ontoggle: async () => {
      if (!zeile.open || zeile.dataset.ganz) return;
      try { text.textContent = (await api("/api/v1/bausteine?nr=" + b.nr)).text; zeile.dataset.ganz = "1"; } catch (e) { toast(e.message); }
    } },
    h("summary", {}, h("b", {}, anzeigeName(b.punkt)),
      h("small", {}, [b.akte, datum(b.zeit), b.herkunft === "hand" ? "eigene Fassung" : "von Claude, von euch bestätigt",
        b.genutzt ? (b.genutzt === 1 ? "1 Mal genutzt" : b.genutzt + " Mal genutzt") : "noch nicht genutzt"].filter(Boolean).join(" · "))),
    text, h("div", { class: "d-aktionen" }, weg));
  return zeile;
}

async function firmaFenster(ziel) {
  let st, bs;
  try { [st, bs] = await Promise.all([api("/api/v1/firma"), api("/api/v1/bausteine").catch(() => [])]); } catch (e) { toast(e.message); return; }
  const gruppen = [];
  for (const f of st.felder) {
    let g = gruppen.find((x) => x.name === f.gruppe);
    if (!g) gruppen.push(g = { name: f.gruppe, felder: [] });
    g.felder.push(f);
  }
  // Erklärungen zuerst: dort bestätigt ihr, was das CRM in jedem Formular ankreuzt
  gruppen.sort((a, b) => (b.name === "Erklärungen") - (a.name === "Erklärungen"));
  const sek = (id, titel, ...inhalt) => h("section", { class: "d-sek", id }, h("h4", {}, titel), ...inhalt);
  const neueRef = h("div");
  oeffnen(h("div", { class: "firma" },
    h("div", { class: "d-kopf" }, h("h2", {}, "Firma"),
      h("p", {}, "Einmal hinterlegen. Das CRM setzt es in jede Bewerbung ein und füllt alle offenen Bewerbungen neu aus."),
      h("p", { class: "firma-stand", id: "firmaStand" }, standText(st.vollstaendig)),
      st.zugriff === false ? h("p", { class: "warn" }, "Der CRM Dienst darf OneDrive gerade nicht lesen. Nachweise erscheinen erst, wenn der Mac es erlaubt.") : null,
      h("div", { class: "chips" }, [["fs-0", "Erklärungen"], ["fs-1", "Stammdaten"], ["fs-referenzen", "Referenzen"], ["fs-nachweise", "Nachweise"], ["fs-wissen", "Wissen"]].map(([i, n]) =>
        h("button", { class: "chip", type: "button", onclick: () => $(i)?.scrollIntoView({ behavior: "smooth" }) }, n)))),
    // Was nur Léon beantworten kann: steht oben, bis es erledigt ist
    st.offen && st.offen.length ? h("section", { class: "d-sek" }, h("h4", { class: "ihr" }, "Mit Léon klären · " + st.offen.length),
      h("ul", { class: "verlangt klaeren" }, st.offen.map((x) => h("li", { class: "ausweg" }, x)))) : null,
    gruppen.map((g, i) => sek("fs-" + i, g.name,
      g.name === "Erklärungen" ? h("p", { class: "hinweis" }, "Mit dem Haken bestätigt ihr die Erklärung für alle Bewerbungen, das CRM kreuzt sie dann in den Formularen an. Bestätigen darf nur, wer für die Firma erklären darf. Stimmt etwas nicht mehr, Haken sofort entfernen.") : null,
      h("div", { class: g.name === "Erklärungen" ? "erkl-liste" : "firma-felder" }, g.felder.map((f) => firmaFeld(f, st.werte[f.schluessel]))))),
    sek("fs-referenzen", "Referenzen · " + st.referenzen.length,
      h("p", { class: "hinweis" }, "Das CRM wählt je Ausschreibung die 3 passendsten freigegebenen Referenzen und setzt sie in jede Referenzliste ein."),
      st.referenzen.map((r) => h("details", { class: "ref" + ((r.freigabe || "").toLowerCase() === "ja" ? "" : " entwurf") },
        h("summary", {}, h("b", {}, r.titel || "Ohne Titel"), h("small", {}, [r.auftraggeber, [r.von, r.bis].filter(Boolean).join(" bis "),
          (r.freigabe || "").toLowerCase() === "ja" ? "" : "Entwurf, wartet auf Léon"].filter(Boolean).join(" · "))), referenzForm(st, r))),
      neueRef,
      h("button", { class: "btn zweit", type: "button", onclick: (e) => { e.currentTarget.remove(); neueRef.replaceChildren(h("div", { class: "ref neu" }, referenzForm(st, null))); } }, "+ Referenz")),
    sek("fs-nachweise", "Nachweise · " + st.vollstaendig.nachweise + " von " + st.vollstaendig.nachweise_von,
      // Kein Ordnerpfad im Text: die Oberfläche liegt öffentlich auf GitHub (Martin: Pfade nie online)
      h("p", { class: "hinweis" }, "Die Dateien liegen nur auf dem Mac im Ordner der Firmennachweise. Das CRM legt sie jeder Bewerbung bei, die sie verlangt."),
      h("ul", { class: "nachweise" }, st.nachweise.map(nachweisZeile))),
    sek("fs-wissen", "Wissen · " + bs.length,
      h("p", { class: "hinweis" }, "Hier stehen geprüfte Texte früherer Bewerbungen, Claude baut neue Entwürfe darauf auf.\nEin Text kommt dazu, wenn ihr „Entwurf passt“ drückt oder eine eigene Fassung anheftet.\nBeträge nimmt das CRM vorher heraus."),
      bs.length ? h("div", { class: "wissen-liste" }, bs.map(wissenZeile)) : h("p", { class: "hinweis" }, "Noch leer.\nDer 1. bestätigte Entwurf kommt hierher."))));
  if (ziel) setTimeout(() => $(ziel)?.scrollIntoView({ block: "start" }), 60);
}

/* ---------- Unterlagenprüfung ---------- */
const AMPEL = { rot: "Unterlagen: scheitert", gelb: "Unterlagen: Haken", gruen: "Unterlagen geprüft", offen: "Unterlagen offen" };
// Plattformen, deren Unterlagen das CRM selbst lädt: Ländermarktplätze und DTVP, Vergabemanager, Meldungen von service.bund.de
const FREI = /\/(VMPSatellite|Satellite)\/(notice|public\/company\/project)\/CX|\/NetServer\/(PublicationControllerServlet|TenderingProcedureDetails)\?|\/\/(www\.)?service\.bund\.de\//;
const plattformLink = (a) => (a.pruefung && a.pruefung.link) || a.link;
function pruefMarke(a) {
  const p = a.pruefung;
  if (!p || p.ampel === "offen") return null;
  const n = p.befunde.filter((f) => f.stufe === p.ampel).length;
  return h("span", { class: "pruef-badge " + p.ampel, title: p.befunde.map((f) => f.text).join(", ") || "Keine Haken gefunden" },
    p.ampel === "gruen" ? "✓ Unterlagen ok" : p.ampel === "rot" ? "✕ " + p.befunde[0].text
      : n === 1 ? "! " + p.befunde.find((f) => f.stufe === "gelb").text : "! " + n + " Haken");
}
function pruefBlock(a) {
  const p = a.pruefung;
  const auto = FREI.test(a.link || "") && !(p && p.ampel === "offen");
  const link = h("input", { placeholder: "Link zur Ausschreibung auf der Vergabeplattform", maxlength: "600" });
  const knopf = h("button", { class: "btn zweit", type: "button" }, p && p.ampel !== "offen" ? "Neu prüfen" : "Unterlagen jetzt prüfen");
  knopf.addEventListener("click", async () => {
    knopf.disabled = true;
    knopf.textContent = "Lese Unterlagen …";
    try {
      const r = await api("/api/v1/pruefen", { id: a.id, link: link.value.trim() });
      if (wartet(r, "Unterlagenprüfung")) { knopf.textContent = "Prüfung beauftragt"; return; }
      toast(r.pruefung.fehler || AMPEL[r.pruefung.ampel] + ", " + r.pruefung.dateien + " Dateien gelesen");
      await laden();
    } catch (err) { toast(err.message); knopf.disabled = false; knopf.textContent = "Unterlagen jetzt prüfen"; }
  });
  const liste = p ? p.befunde.map((f) => h("li", { class: f.stufe },
    h("b", {}, f.text),
    ...f.belege.map((b) => h("small", {}, "„" + b.satz + "“ ", h("i", {}, b.datei))))) : [];
  return h("div", { class: "d-sek" }, h("h4", {}, "Unterlagenprüfung"),
    p ? h("p", { class: "pruef-kopf " + p.ampel }, AMPEL[p.ampel] + (p.dateien ? ", " + p.dateien + " Dateien gelesen am " + datum(p.geprueft) : "")) : null,
    p && p.fehler ? h("p", { class: "hinweis" }, p.fehler) : null,
    p && p.link ? h("p", { class: "hinweis" }, "Gefunden auf der Vergabeplattform: ",
      h("a", { href: p.link, target: "_blank", rel: "noopener noreferrer" }, new URL(p.link).hostname + " ↗")) : null,
    liste.length ? h("ul", { class: "befunde" }, ...liste) : p && p.ampel === "gruen" ? h("p", { class: "hinweis" }, "Kein KI Verbot, keine Mindestreferenzen, kein Mindestumsatz, keine Termine vor Ort gefunden.") : null,
    !p ? h("p", { class: "hinweis" }, auto ? "Das CRM prüft die Unterlagen beim nächsten Lauf selbst oder jetzt auf Klick." :
      "Diese Plattform gibt die Unterlagen nicht frei heraus. Link zur Ausschreibung auf einem Vergabemarktplatz der Länder, DTVP oder einem Vergabemanager eintragen, dann prüft das CRM.") : null,
    auto ? null : h("div", { class: "feld nur-admin" }, link),
    h("div", { class: "d-aktionen nur-admin" }, knopf));
}

function bewerbenBlock(a) {
  const k = akteVon(a.id);
  // Online bereitet Martins Mac die Bewerbung vor (Martin 10.12.2026), solange die Netlify Funktion das schon kann
  if (!k && S.netz && !netzKann("akte")) return h("div", { class: "d-sek nur-admin" }, h("h4", {}, "Bewerbung"),
    h("p", { class: "hinweis" }, "Die Bewerbung legt Martin im Dashboard auf seinem Mac an, weil dabei Dateien entstehen."));
  // Schon beauftragt: kein 2. Knopf, bis der Mac die Bewerbung angelegt hat (der Neuaufbau des Fensters würde ihn sonst zurückholen)
  if (!k && S.netz && S.vorbereitet && S.vorbereitet.has(a.id)) return h("div", { class: "d-sek nur-admin" }, h("h4", {}, "Bewerbung"),
    h("p", { class: "hinweis" }, "Beauftragt.\nMartins Mac legt die Bewerbung an, sie erscheint in wenigen Minuten unter Bewerbungen."));
  if (k) {
    const z = zaehlen(k.punkte);
    return h("div", { class: "d-sek" }, h("h4", {}, "Bewerbung"),
      h("p", { class: "akte-kurz" }, k.ordner, h("br"), z.fertig + " von " + k.punkte.length + " Punkten fertig"
        + (z.ihr ? ", " + z.ihr + " braucht euch" : "") + (z.claude ? ", " + z.claude + " baut Claude" : "")),
      h("div", { class: "d-aktionen" },
        h("button", { class: "btn", type: "button", onclick: () => { S.akte = a.id; akten(); akteFenster(a.id); } }, "Zur Bewerbung"),
        h("button", { class: "btn zweit nur-lokal", type: "button", onclick: () => ordnerAuf(a.id) }, ikon("ordner"), "Ordner öffnen")));
  }
  const auto = FREI.test(plattformLink(a) || "") && !(a.pruefung && a.pruefung.ampel === "offen");
  const link = h("input", { placeholder: "Link zur Ausschreibung auf der Vergabeplattform", maxlength: "600" });
  const kurz = h("input", { placeholder: "Kurzname für den Ordner, zum Beispiel Museumsführer Forst", maxlength: "60" });
  const text = () => [ikon("ordner"), S.netz ? "Bewerbung vorbereiten lassen" : "Bewerben: Ordner anlegen und Unterlagen laden"];
  const knopf = h("button", { class: "btn", type: "button" }, ...text());
  knopf.addEventListener("click", async () => {
    knopf.disabled = true;
    knopf.textContent = S.netz ? "Wird beauftragt …" : "Lade Unterlagen …";
    // Online erst merken, dann senden: akteAktion zeichnet das Fenster neu und soll dann schon „Beauftragt“ zeigen
    if (S.netz) (S.vorbereitet = S.vorbereitet || new Set()).add(a.id);
    const r = await akteAktion("/api/v1/akte", { id: a.id, link: link.value.trim(), kurzname: kurz.value.trim() });
    if (r && wartet(r, "Bewerbung vorbereiten")) return;
    if (S.netz) { S.vorbereitet.delete(a.id); nachZeichnen(); }
    if (r) {
      toast(r.geladen ? "Ordner angelegt, " + r.formulare + " Formulare zum Ausfüllen" : r.hinweis);
      // Die neue Bewerbung steht danach rechts oben und ihr Fenster ist offen
      S.akte = a.id;
      await laden();
      if (akteVon(a.id)) akteFenster(a.id);
    } else { knopf.disabled = false; knopf.replaceChildren(...text()); }
  });
  return h("div", { class: "d-sek nur-admin" }, h("h4", {}, "Bewerbung"),
    S.netz ? h("p", { class: "hinweis" }, "Martins Mac legt den Ordner an, lädt die Unterlagen und füllt alle Formulare aus.\nIst die Automatik an, baut Claude danach alles Baubare.") : null,
    h("p", { class: "hinweis" }, auto ? "Die Unterlagen lädt das CRM selbst von der Plattform." :
      "Für diese Plattform den Link zur Ausschreibung auf der Vergabeplattform eintragen. Bei Vergabemarktplätzen der Länder und DTVP lädt das CRM dann alles selbst, sonst entsteht nur der Ordner."),
    auto ? null : h("div", { class: "feld" }, link),
    h("div", { class: "feld" }, kurz),
    h("div", { class: "d-aktionen" }, knopf));
}

/* ---------- Seitenfenster ---------- */
// fenster sagt, was offen ist ({ art, id, punkt }), damit nachZeichnen es mit frischen Daten neu zeichnen kann.
// Ein anderes Fenster beginnt oben, dasselbe behält die Scrollposition.
function oeffnen(inhalt, fenster) {
  const anders = !$("drawer").classList.contains("offen") || JSON.stringify(fenster || null) !== JSON.stringify(S.fenster);
  S.fenster = fenster || null;
  $("drawerInhalt").replaceChildren(inhalt);
  zeilen($("drawerInhalt"));
  if (anders) $("drawer").scrollTop = 0;
  $("drawer").classList.add("offen");
  $("drawer").setAttribute("aria-hidden", "false");
  $("scrim").hidden = false;
  document.body.classList.add("offen");
}
function schliessen() {
  $("drawer").classList.remove("offen");
  $("drawer").setAttribute("aria-hidden", "true");
  $("scrim").hidden = true;
  document.body.classList.remove("offen");
  S.fenster = null;
}

async function speichern(id, feld, wert) {
  try {
    await api("/api/v1/crm", { id, [feld]: wert });
    await laden();
  } catch (e) { toast(e.message); }
}

function detail(a) {
  const skala = (name, wert, text) => {
    const em = h("em");
    em.style.width = wert + "%";
    return h("div", { class: "skala" }, h("span", {}, name), h("b", {}, wert), h("i", {}, em), h("div", { class: "hinweis" }, text));
  };
  const notiz = h("textarea", { placeholder: "Notizen, Rückfragen, Absprachen mit Lukas …" });
  notiz.value = a.notiz || "";
  notiz.addEventListener("blur", () => { if (notiz.value !== (a.notiz || "")) speichern(a.id, "notiz", notiz.value); });
  const wert = h("input", { inputmode: "numeric", placeholder: a.volumen ? String(Math.round(a.volumen)) : "z. B. 12000" });
  wert.addEventListener("change", () => speichern(a.id, "wert_manuell", wert.value));
  const neuP = h("input", { placeholder: "Name eintragen", maxlength: "40" });
  neuP.addEventListener("keydown", async (e) => {
    if (e.key !== "Enter" || !neuP.value.trim()) return;
    try { await api("/api/v1/personen", { name: neuP.value.trim() }); await speichern(a.id, "verantwortlich", neuP.value.trim()); }
    catch (err) { toast(err.message); }
  });
  const verlauf = h("ul", { class: "verlauf" });
  api("/api/v1/verlauf/" + encodeURIComponent(a.id)).then((l) => verlauf.replaceChildren(...(l.length ? l : [{ zeit: "", was: "Noch keine Änderungen" }])
    .map((v) => h("li", {}, h("span", {}, v.zeit ? datum(v.zeit) + " " + v.zeit.slice(11, 16) : ""), v.was)))).catch(() => {});

  const inhalt = h("div", {},
    h("div", { class: "d-kopf" },
      h("div", { class: "chips" }, h("span", { class: "chip an" }, a.schwerpunkt), a.ausschluss ? h("span", { class: "chip aus" }, "Aussortiert: " + a.ausschluss) : null,
        h("span", { class: "chip" }, a.plattform), a.neu ? h("span", { class: "chip an" }, "Neu") : null),
      h("h2", {}, a.titel),
      h("p", {}, [a.auftraggeber, a.ort].filter(Boolean).join(", "))),
    h("div", { class: "d-aktionen" },
      a.link ? h("a", { class: "btn", href: a.link, target: "_blank", rel: "noopener noreferrer" }, "Ausschreibung öffnen", ikon("pfeil")) : null,
      a.stufe === "neu" ? h("button", { class: "btn zweit", type: "button", onclick: () => speichern(a.id, "stufe", "vorgemerkt") }, "Vormerken") : null,
      a.stufe === "neu" ? h("button", { class: "btn zweit", type: "button", onclick: () => speichern(a.id, "stufe", "verworfen") }, "Verwerfen") : null),
    pruefBlock(a),
    bewerbenBlock(a),
    h("div", { class: "d-sek" }, h("h4", {}, "Bewertung"),
      h("div", { class: "skalen" },
        skala("Schnellgeld", a.tempo ?? 50, a.arbeitstage ? "ca. " + a.arbeitstage + " Arbeitstage bis zur Übergabe" : "Aufwand offen"),
        skala("Gesamt", a.gesamt, "Fit, Umsetzung und Frist"),
        skala("Portfolio Fit", a.fit, "Wie gut es zu dem passt, was wir heute bauen"),
        skala("Technische Umsetzung", a.umsetzung, "Wie schnell wir es selbst liefern")),
      h("ul", { class: "gruende" },
        a.schnell ? h("li", { class: "chip an" }, ikon("blitz"), "In 1 Woche machbar") : null,
        (a.tempo_gruende || []).map((g) => h("li", { class: "chip" + (/^Preis/.test(g) ? "" : " aus") }, g)),
        a.stichworte.map((w) => h("li", { class: "chip" }, "Treffer: " + w)),
        a.vorgaben.map((v) => h("li", { class: "chip vg" }, ikon("mic"), v.text)),
        a.gruende.map((g) => h("li", { class: "chip" + (/Betrieb|groß|knapp|TYPO3|Schnittstellen/.test(g) ? " aus" : "") }, g)))),
    h("div", { class: "d-sek" }, h("h4", {}, "Eckdaten"),
      h("div", { class: "fakten" },
        h("div", { class: "fakt geld" }, h("span", {}, "Volumen"), h("b", {}, (a.volumen_geschaetzt ? "ca. " : "") + euro(a.volumen))),
        h("div", { class: "fakt" }, h("span", {}, "Abgabefrist"), h("b", {}, a.frist ? datum(a.frist) + (a.frist.length > 10 ? " " + a.frist.slice(11, 16) : "") : "prüfen")),
        h("div", { class: "fakt" }, h("span", {}, "Veröffentlicht"), h("b", {}, datum(a.veroeffentlicht) || "offen")),
        h("div", { class: "fakt" }, h("span", {}, "Plattform"), h("b", {}, a.plattform)),
        h("div", { class: "fakt" }, h("span", {}, "Ort"), h("b", {}, [a.plz, a.ort].filter(Boolean).join(" ") + (a.bundesland ? ", " + landName(a.bundesland) : "") || "offen")),
        h("div", { class: "fakt" }, h("span", {}, "CPV"), h("b", {}, a.cpv || "offen")),
        h("div", { class: "fakt" }, h("span", {}, "Verfahren"), h("b", {}, VERFAHREN[a.verfahren] || a.verfahren || "offen")),
        h("div", { class: "fakt" }, h("span", {}, "Vertragslaufzeit"), h("b", {}, a.laufzeit_tage ? (a.laufzeit_tage < 60 ? a.laufzeit_tage + " Tage" : Math.round(a.laufzeit_tage / 30) + " Monate") : "offen")),
        h("div", { class: "fakt" }, h("span", {}, "Preis im Zuschlag"), h("b", {}, a.preis_anteil != null ? a.preis_anteil + " %" : "offen")))),
    h("div", { class: "d-sek" }, h("h4", {}, "Stufe"),
      h("div", { class: "stufenwahl" }, S.daten.stufen.map((s) =>
        h("button", { type: "button", class: a.stufe === s.id ? "an" : "", onclick: () => speichern(a.id, "stufe", s.id) }, s.name)))),
    h("div", { class: "d-sek" }, h("h4", {}, "Wer setzt um"),
      h("div", { class: "personen" },
        S.daten.personen.map((p) => h("span", { class: "chip" + (a.verantwortlich === p ? " an" : "") },
          h("button", { type: "button", onclick: () => speichern(a.id, "verantwortlich", a.verantwortlich === p ? "" : p) }, p),
          h("button", { class: "x", type: "button", title: p + " aus der Liste nehmen", onclick: async () => {
            try { await api("/api/v1/personen", { name: p, loeschen: true }); await laden(); } catch (e) { toast(e.message); }
          } }, "×"))),
        h("span", { class: "neuP" }, neuP))),
    h("div", { class: "d-sek" }, h("h4", {}, "Volumen und Notizen"),
      h("div", { class: "feld geld" }, h("label", {}, "Echtes Volumen in Euro, sobald bekannt"), wert),
      h("div", { class: "feld" }, h("label", {}, "Notiz (speichert beim Verlassen des Feldes)"), notiz)),
    a.beschreibung ? h("div", { class: "d-sek" }, h("h4", {}, "Beschreibung aus der Meldung"), h("div", { class: "beschr" }, a.beschreibung)) : null,
    h("div", { class: "d-sek" }, h("h4", {}, "Verlauf"), verlauf));
  oeffnen(inhalt, { art: "auftrag", id: a.id });
}

function neuFormular() {
  const f = {};
  const feld = (name, label, attrs) => h("div", { class: "feld" }, h("label", { for: "f-" + name }, label), (f[name] = h("input", Object.assign({ id: "f-" + name }, attrs || {}))));
  const form = h("form", { onsubmit: async (e) => {
    e.preventDefault();
    try {
      const r = await api("/api/v1/manuell", Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.value])));
      if (wartet(r, "Auftrag von Hand")) { schliessen(); return; }
      toast("Auftrag angelegt und vorgemerkt");
      S.tab = "pipeline";
      await laden();
      if (auftragVon(r.id)) detail(auftragVon(r.id));
    } catch (err) { toast(err.message); }
  } },
    h("div", { class: "d-kopf" }, h("h2", {}, "Auftrag von Hand anlegen"), h("p", {}, "Für Funde von Lukas, aus Mails oder von Plattformen ohne offene Daten.")),
    h("div", { class: "d-sek" },
      feld("titel", "Titel", { required: true, maxlength: "300" }),
      feld("auftraggeber", "Auftraggeber", { maxlength: "200" }),
      h("div", { class: "zwei" }, feld("wert", "Volumen in Euro", { inputmode: "numeric" }), feld("frist", "Abgabefrist", { type: "date" })),
      h("div", { class: "zwei" }, feld("plattform", "Plattform", { maxlength: "80", placeholder: "z. B. evergabe.de" }),
        feld("plz", "Postleitzahl Auftraggeber", { maxlength: "5", inputmode: "numeric" })),
      feld("link", "Link zur Ausschreibung", { type: "url", maxlength: "600" }),
      h("div", { class: "feld" }, h("label", { for: "f-beschreibung" }, "Beschreibung"), (f.beschreibung = h("textarea", { id: "f-beschreibung", maxlength: "4000" }))),
      h("button", { class: "btn", type: "submit" }, "Anlegen")));
  oeffnen(form);
  setTimeout(() => f.titel.focus(), 250);
}

/* ---------- Befehle an Claude: gesprochen oder geschrieben, nur im Dashboard auf Martins Mac ---------- */
const CL = { z: null, zeichen: null };
const CL_STATUS = { laeuft: "arbeitet", fertig: "fertig", fehler: "Fehler", abgebrochen: "abgebrochen" };
const PLATZHALTER = "Sag oder schreib Claude, was zu tun ist, zum Beispiel: Leg für Forst die Bewerbung an";

async function claudeSenden(text, neu) {
  text = (text || "").trim();
  if (!text) return;
  try {
    await api("/api/v1/claude", { text, neu: !!neu });
    $("befehlText").value = "";
    await claudeFenster();
  } catch (e) { toast(e.message); }
}

function claudeEintrag(b) {
  const stopp = b.status === "laeuft" ? h("button", { class: "x", type: "button", onclick: async () => {
    try { await api("/api/v1/claude", { stopp: b.nr }); claudeAktualisieren(); } catch (e) { toast(e.message); } } }, "Stopp") : null;
  return h("li", { class: "cl " + b.status },
    h("p", { class: "cl-frage" }, b.frage),
    b.schritte.length ? h("ol", { class: "cl-schritte" }, b.schritte.map((s) => h("li", {}, s))) : null,
    b.antwort ? h("p", { class: "cl-antwort" }, b.antwort) : b.status === "laeuft" ? h("p", { class: "cl-antwort warte" }, "Claude arbeitet …") : null,
    h("small", {}, (CL_STATUS[b.status] || b.status) + " · " + (b.zeit || "").slice(11, 16), stopp));
}

/* Aufträge an Claude je Bewerbung (auftraege.py): was baut, was wartet, was zuletzt fertig wurde, mit Grund und Zurückziehen */
const AUFTRAG_STAND = { wartet: "wartet", laeuft: "baut", fertig: "fertig", fehler: "Fehler", zurueck: "zurückgezogen", uebersprungen: "übersprungen" };
const AUFTRAG_ART = { bauen: "", neu: "neu machen", anfrage: "Anfrage" };
function auftragZeile(o, schritte) {
  const offen = offenBeiClaude(o);
  const k = akteVon(o.aid);
  const zum = k && k.punkte.some((p) => p.punkt === o.punkt);
  // Stand als st-…: „zurueck“ allein ist schon die Klasse des Zurück Knopfs im Punktfenster
  return h("li", { class: "cl-auftrag st-" + o.stand },
    h("div", { class: "cl-a-kopf" },
      h("span", { class: "cl-marke st-" + o.stand }, AUFTRAG_STAND[o.stand] || o.stand),
      h(zum ? "button" : "b", { class: "cl-a-punkt", type: zum ? "button" : null, onclick: zum ? () => punktFenster(o.aid, o.punkt) : null }, anzeigeName(o.punkt)),
      offen ? h("button", { class: "x", type: "button", onclick: async (e) => {
        e.currentTarget.disabled = true;
        try { await api("/api/v1/claude/auftrag", { zurueck: o.nr }); toast(zurueckText(o.stand === "laeuft")); aktenNeu(); claudeAktualisieren(); }
        catch (err) { toast(err.message); }
      } }, o.stand === "laeuft" ? "Stoppen" : "Zurückziehen") : null),
    h("small", {}, [o.titel, AUFTRAG_ART[o.art], o.von && "von " + o.von + (o.quelle === "netz" ? " online" : ""), (o.zeit || "").slice(11, 16) + " Uhr"].filter(Boolean).join(" · ")),
    o.notiz ? h("p", { class: "cl-wunsch" }, "Wunsch: " + o.notiz) : null,
    schritte && schritte.length ? h("ol", { class: "cl-schritte" }, schritte.map((s) => h("li", {}, s))) : null,
    !offen && o.ergebnis && o.stand !== "fertig" ? h("p", { class: "cl-grund" }, o.ergebnis.slice(0, 400)) : null);
}
function schlangeZeigen(q, bau) {
  const alle = q.auftraege || [];
  const offen = alle.filter(offenBeiClaude).sort((a, b) => (b.stand === "laeuft") - (a.stand === "laeuft") || a.nr - b.nr);
  const zuletzt = alle.filter((o) => !offenBeiClaude(o)).slice(0, 8);
  const gezeigt = new Set();
  // Laufen mehrere Punkte einer Bewerbung in 1 Lauf, stehen Claudes Schritte nur beim ersten
  const schritte = (o) => {
    if (o.stand !== "laeuft" || gezeigt.has(o.befehl)) return null;
    gezeigt.add(o.befehl);
    return ((bau.find((b) => b.nr === o.befehl) || {}).schritte || []).slice(-6);
  };
  return [
    h("li", { class: "cl-a-stand" }, "Automatik " + (q.an ? "an" : "aus") + " · heute " + q.heute + " von " + q.grenze + " Läufen"
      + (q.grenze_erreicht ? " · Grenze erreicht, Claude wartet bis morgen" : "")),
    ...(offen.length ? offen.map((o) => auftragZeile(o, schritte(o))) : [h("li", { class: "hinweis" }, "Gerade baut Claude nichts.\nJeder Knopf „Claude baut das“ stellt hier einen Auftrag an.")]),
    zuletzt.length ? h("li", { class: "cl-a-titel" }, "Zuletzt") : null,
    ...zuletzt.map((o) => auftragZeile(o))].filter(Boolean); // replaceChildren schreibt null sonst als Text „null“
}

async function claudeAktualisieren() {
  clearTimeout(CL.z);
  const box = $("clListe"), schlange = $("clSchlange");
  if (!box || !$("drawer").classList.contains("offen")) return; // Fenster geschlossen oder ein anderes offen
  let r, q;
  try { [r, q] = await Promise.all([api("/api/v1/claude"), api("/api/v1/claude/auftraege").catch(() => null)]); }
  catch (e) { box.replaceChildren(h("li", { class: "hinweis" }, e.message)); return; }
  const weiter = r.laeuft || (q && (q.wartet || q.laeuft));
  // Unverändert: nicht neu zeichnen, damit Stoppen und Zurückziehen beim Klicken nicht unter der Maus verschwinden
  const zeichen = JSON.stringify([r, q]);
  if (zeichen === CL.zeichen) { if (weiter) CL.z = setTimeout(claudeAktualisieren, 2000); return; }
  CL.zeichen = zeichen;
  const alle = r.befehle || [];
  // Bau Läufe gehören zu einer Bewerbung (akte) und stehen oben, das Gespräch sind nur die eigenen Befehle
  const gespraech = alle.filter((b) => !b.akte);
  const g = gespraech.length ? gespraech[gespraech.length - 1].gespraech : 0;
  const jetzt = gespraech.filter((b) => b.gespraech === g);
  if (schlange && q) { schlange.replaceChildren(...schlangeZeigen(q, alle.filter((b) => b.akte))); zeilen(schlange); }
  box.replaceChildren(...(jetzt.length ? jetzt.map(claudeEintrag) : [h("li", { class: "hinweis" }, "Noch kein Befehl. Sprich oder schreib, was Claude tun soll.")]));
  if (weiter) CL.z = setTimeout(claudeAktualisieren, 2000);
}

async function claudeFenster() {
  const feld = h("textarea", { id: "clText", placeholder: "Nächster Befehl, Enter schickt ab", maxlength: "2000", rows: "2", "aria-label": "Nächster Befehl an Claude" });
  const senden = (neu) => { const t = feld.value; feld.value = ""; claudeSenden(t, neu); };
  feld.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); senden(false); } });
  oeffnen(h("div", { class: "claude" },
    h("div", { class: "d-kopf" }, h("h2", {}, "Claude"),
      h("p", {}, "Claude arbeitet auf Martins Mac. Es baut Entwürfe in den Bewerbungsordnern und bedient das CRM. Es sendet nichts und reicht nichts ein.")),
    h("section", { class: "d-sek" }, h("h4", { class: "claude" }, "Bewerbungen"), h("ul", { class: "cl-schlange", id: "clSchlange" })),
    h("section", { class: "d-sek" }, h("h4", {}, "Gespräch"),
      h("ul", { class: "cl-liste", id: "clListe" }),
      h("div", { class: "feld" }, feld),
      h("div", { class: "d-aktionen" },
        h("button", { class: "btn", type: "button", onclick: () => senden(false) }, "Senden"),
        h("button", { class: "btn zweit", type: "button", title: "Claude vergisst das bisherige Gespräch", onclick: () => senden(true) }, "Als neues Gespräch senden")))));
  CL.zeichen = null; // frisches Fenster: immer zeichnen
  await claudeAktualisieren();
}

async function vorgabeLoeschen(nr) {
  try { await api("/api/v1/vorgaben", { loeschen: nr }); if (S.vorgabe === nr) S.vorgabe = null; await laden(); }
  catch (e) { toast(e.message); }
}

function mikrofon() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const knopf = $("mic");
  if (!SR) { knopf.addEventListener("click", () => toast("Spracherkennung gibt es nur im Chrome Fenster. Alternativ Diktat mit 2 Mal fn.")); return; }
  let rec = null;
  knopf.addEventListener("click", () => {
    if (rec) { rec.stop(); return; }
    rec = new SR();
    rec.lang = "de-DE";
    rec.interimResults = true;
    rec.continuous = false;
    let fertig = "";
    rec.onresult = (e) => {
      let zwischen = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) fertig += e.results[i][0].transcript;
        else zwischen += e.results[i][0].transcript;
      }
      $("befehlText").value = (fertig + " " + zwischen).trim();
    };
    rec.onerror = (e) => toast(e.error === "not-allowed" ? "Mikrofon ist nicht freigegeben. Bitte im Fenster erlauben." : "Spracherkennung: " + e.error);
    // Nie ungesehen abschicken: erst zeigen, was verstanden wurde, Martin schickt mit „An Claude“ oder Enter
    rec.onend = () => {
      knopf.classList.remove("an");
      rec = null;
      const feld = $("befehlText");
      feld.placeholder = PLATZHALTER;
      if (fertig.trim()) { feld.focus(); toast("Verstanden: „" + fertig.trim() + "“. Mit Enter an Claude schicken oder korrigieren."); }
      else toast("Ich habe nichts verstanden. Bitte noch mal und etwas näher ans Mikrofon.");
    };
    knopf.classList.add("an");
    $("befehlText").value = "";
    $("befehlText").placeholder = "Ich höre zu …";
    rec.start();
  });
}

/* ---------- Abruf ---------- */
async function abrufStatus() {
  let st;
  try { st = await api("/api/v1/status"); } catch { $("sync").className = "sync fehler"; $("syncText").textContent = "Server aus"; return; }
  const laeuft = st.laeuft;
  $("abruf").classList.toggle("laeuft", laeuft);
  $("abrufText").textContent = laeuft ? (st.gesamt ? "Lädt " + st.fertig + " / " + st.gesamt : "Mac arbeitet") : "Aktualisieren";
  $("progress").hidden = !laeuft;
  $("progressBar").style.width = (st.gesamt ? (100 * st.fertig) / st.gesamt : 0) + "%";
  // Online: ist Martins Mac aus, steht das hier, damit niemand auf einen Claude Lauf wartet, der erst später kommt
  const macAus = S.netz && st.mac === false;
  const seit = st.mac_t ? new Date(st.mac_t) : null;
  const seitText = seit ? (seit.toDateString() === new Date().toDateString() ? "" : seit.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" }) + " ")
    + seit.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "";
  $("sync").className = "sync" + (laeuft ? " laeuft" : st.fehler ? " fehler" : macAus ? " aus" : "");
  if (st.mac_wer) S.macWer = st.mac_wer; // Name des Mac mit dem CRM Server für die Texte zu Claude
  const macTitel = gross(macWort(macName(null), false));
  $("sync").title = !S.netz ? "" : st.mac ? macTitel + " ist verbunden und erledigt Aufträge in 1 bis 2 Minuten" : seit ? macTitel + " zuletzt erreichbar " + seitText + " Uhr" : macTitel + " war noch nie verbunden";
  const zuletzt = S.daten && S.daten.zuletzt;
  $("syncText").textContent = laeuft ? st.text : st.fehler ? st.fehler : macAus ? "Mac aus" + (seit ? " seit " + seitText : "")
    : zuletzt ? "Stand " + (zuletzt.slice(0, 10) === new Date().toLocaleDateString("sv-SE") ? "" : datum(zuletzt).slice(0, 6) + " ") + zuletzt.slice(11, 16) : "noch kein Abruf";
  if (laeuft) {
    clearTimeout(abrufStatus.z);
    abrufStatus.z = setTimeout(async () => { abrufStatus.war = true; await abrufStatus(); }, S.netz ? 10000 : 1500);
  } else if (abrufStatus.war) {
    abrufStatus.war = false;
    await laden();
    $("syncText").textContent = "Stand " + new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    if (st.neu) toast(st.neu + " Meldungen eingelesen");
  }
}

/* ---------- Start ---------- */
$("abruf").addEventListener("click", async () => {
  try {
    const r = await api("/api/v1/abruf", {});
    if (wartet(r, "Aktualisieren")) return;
    if (!r.gestartet && !r.status.laeuft) toast("Gerade erst aktualisiert, in 1 Minute wieder möglich");
    abrufStatus.war = true;
    abrufStatus();
  } catch (e) { toast(e.message); }
});
$("befehlForm").addEventListener("submit", (e) => { e.preventDefault(); claudeSenden($("befehlText").value); });
$("claudeBtn").addEventListener("click", claudeFenster);
$("firmaBtn").addEventListener("click", () => firmaFenster());
$("such").addEventListener("input", (e) => { S.such = e.target.value; S.limit = 80; zeichnen(); });
$("neuBtn").addEventListener("click", neuFormular);
$("drawerClose").addEventListener("click", schliessen);
$("scrim").addEventListener("click", schliessen);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") schliessen(); });
mikrofon();
// Auf dem Mobilgerät passt nur ein kurzer Platzhalter in das Befehlsfeld
if (matchMedia("(max-width: 700px)").matches) $("befehlText").placeholder = "Was soll Claude bauen?";
konto().then((ok) => ok && laden().then(abrufStatus)).catch((e) => { $("leer").hidden = false; $("leer").textContent = "Server nicht erreichbar: " + e.message; });
setInterval(() => { if (!document.hidden && !S.fenster) laden().catch(() => {}); }, 120000);
// Eine Datei neben die Ablage fallen lassen würde sie im Browser öffnen und das Dashboard verlassen
for (const art of ["dragover", "drop"]) addEventListener(art, (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) e.preventDefault(); });
