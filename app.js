"use strict";
/* Auftrags CRM Oberfläche. Spricht nur mit dem eigenen Server (/api/v1), alle Texte als textContent. */

const S = { daten: null, karte: null, tab: "schnell", stufe: null, schwerpunkt: null, vorgabe: null, plattform: null, land: null, ort: null, such: "", limit: 80, offen: null, sort: null, akten: [], auf: new Set() };
const akteVon = (id) => S.akten.find((k) => k.id === id);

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
  o.replaceChildren(h("div", { class: "loginbox" }, h("div", { class: "brand" }, h("span", { class: "mark" }), h("span", { class: "app" }, "AUSSCHREIBUNGS CRM")), ...inhalt));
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
  // Admins verwaltet nur Martin als Hyper Admin, sein Konto kann niemand ändern. Die Sperre setzt der Server durch,
  // die Ansicht blendet nur aus. Liefert ein älterer Server kein Feld hyper, bleibt die Ansicht wie bisher.
  const hyper = S.ich.hyper !== false;
  const rolle = h("select", {}, h("option", { value: "mitarbeiter" }, "Mitarbeiter"), hyper ? h("option", { value: "admin" }, "Admin") : null);
  const zeile = (n) => h("li", {}, h("b", {}, n.name), " ", n.mail, " · ", n.hyper ? "Hyper Admin" : n.rolle === "admin" ? "Admin" : "Mitarbeiter", n.aktiv ? "" : " · gesperrt", n.passwort ? "" : " · Passwort fehlt",
    n.mail === S.ich.mail || n.hyper || (n.rolle === "admin" && !hyper) ? null : h("span", { class: "d-aktionen" },
      hyper ? h("button", { class: "btn zweit", type: "button", onclick: async () => { await api("/api/v1/nutzer", { mail: n.mail, rolle: n.rolle === "admin" ? "mitarbeiter" : "admin" }); team(); } }, n.rolle === "admin" ? "Zu Mitarbeiter" : "Zu Admin") : null,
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
    hyper ? h("div", { class: "d-sek" }, h("h4", {}, "Mac verbinden"),
      h("p", { class: "hinweis" }, "Ein Mac mit dem CRM Server holt neue Aufträge und prüft Unterlagen. Den Schlüssel einmal in data/abgleich.json eintragen."),
      h("button", { class: "btn zweit", type: "button", onclick: async () => { const r = await api("/api/v1/schluessel", {}); info.replaceChildren("Schlüssel, wird nur jetzt angezeigt: ", h("code", {}, r.schluessel)); } }, "Schlüssel erzeugen")) : null));
}
async function konto() {
  const r = await fetch("/api/v1/ich");
  if (r.status === 404) { S.ich = { rolle: "admin" }; return true; } // lokaler Mac Server ohne Konten
  S.netz = true;
  document.body.classList.add("netz");
  const t = new URLSearchParams(location.search).get("einladung");
  if (t) { passwortFestlegen(t); return false; }
  if (r.status === 401) { anmelden(); return false; }
  S.ich = await r.json();
  document.body.classList.toggle("mitarbeiter", S.ich.rolle !== "admin");
  $("sync").after(h("div", { class: "ich" }, S.ich.rolle === "admin" ? h("button", { class: "cmd", type: "button", onclick: team }, "Team") : null,
    h("button", { class: "cmd", type: "button", title: S.ich.mail, onclick: async () => { await api("/api/v1/abmelden", {}); location.reload(); } }, S.ich.name + " abmelden")));
  return true;
}

function toast(text) {
  const t = $("toast");
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.z);
  toast.z = setTimeout(() => (t.hidden = true), 3800);
}

async function laden() {
  if (!S.karte) S.karte = await api("/karte.json").catch(() => null);
  [S.daten, S.akten] = await Promise.all([api("/api/v1/daten"), api("/api/v1/akten").catch(() => [])]);
  zeichnen();
  if (S.offen) {
    const a = S.daten.auftraege.find((x) => x.id === S.offen);
    if (a) detail(a, true);
  }
}

/* ---------- Auswahl je Reiter ---------- */
function imReiter(a, tab) {
  switch (tab) {
    case "schnell": return a.stufe === "neu" && !!a.schnell;
    case "bewerbungen": return !!akteVon(a.id);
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

  const tile = (titel, liste, sub, ziel) => h("button", { class: "tile" + (ziel === "schnell" ? " schnell" : ""), type: "button", onclick: () => { S.stufe = null; S.tab = ziel; zeichnen(); } },
    h("h3", {}, titel), h("div", { class: "n" }, liste.length), h("div", { class: "v geld" }, "ca. " + kurzEuro(summe(liste))), h("div", { class: "s" }, sub));
  $("tiles").replaceChildren(
    tile("⚡ Schnellgeld", schnell, "in 1 Woche übergeben, ohne Termine", "schnell"),
    tile("Passend offen", passend, "Score ab 60, noch nicht bearbeitet", "passend"),
    tile("Neu", neu, "in den letzten 2 Tagen veröffentlicht", "neu"),
    tile("In Arbeit", aktiv, "vorgemerkt bis beantwortet", "pipeline"),
    tile("Gewonnen", gewonnen, "Projekt, Umsetzung, übergeben", "pipeline"),
    tile("Bezahlt", bezahlt, "auf dem Konto", "pipeline"));

  $("pipe").replaceChildren(...PIPE.map((id) => {
    const l = A.filter((a) => a.stufe === id && (id !== "neu" || imReiter(a, "passend")));
    return h("button", { class: "stage" + (S.stufe === id ? " aktiv" : ""), type: "button", title: id === "neu" ? "Neu und passend" : "",
      onclick: () => { S.stufe = S.stufe === id ? null : id; S.limit = 80; zeichnen(); } },
      h("div", { class: "k" }, h("span", { class: "led" + (l.length ? "" : " aus") }), stufeName(id)),
      h("div", { class: "n" }, l.length), h("div", { class: "v geld" }, l.length ? "ca. " + kurzEuro(summe(l)) : "0 €"));
  }));

  const tabs = [["schnell", "⚡ Schnellgeld"], ["bewerbungen", "📁 Bewerbungen"], ["passend", "Passend"], ["neu", "Neu"], ["pipeline", "Pipeline"], ["alle", "Alle"], ["plattformen", "Plattformen"], ["aussortiert", "Aussortiert"]];
  $("tabs").replaceChildren(...tabs.map(([id, name]) => {
    const z = id === "plattformen" ? new Set(A.map((a) => a.plattform)).size : A.filter((a) => imReiter(a, id)).length;
    return h("button", { class: "tab" + (!S.stufe && S.tab === id ? " aktiv" : ""), role: "tab", type: "button",
      onclick: () => { S.tab = id; S.stufe = null; S.limit = 80; zeichnen(); } }, name, h("span", { class: "z" }, z));
  }));

  $("schwerpunkte").replaceChildren(...S.daten.schwerpunkte.map((s) => {
    const n = A.filter((a) => a.schwerpunkt === s && imReiter(a, S.tab)).length;
    return h("button", { class: "chip" + (S.schwerpunkt === s ? " an" : ""), type: "button",
      onclick: () => { S.schwerpunkt = S.schwerpunkt === s ? null : s; zeichnen(); } }, s, h("span", {}, n));
  }));
  $("vorgaben").replaceChildren(...S.daten.vorgaben.map((v) => h("span", { class: "chip vg" + (S.vorgabe === v.nr ? " an" : "") },
    h("button", { type: "button", title: "Suchwörter: " + v.woerter.join(", "),
      onclick: () => { S.vorgabe = S.vorgabe === v.nr ? null : v.nr; S.tab = "alle"; S.stufe = null; zeichnen(); } },
      "🎙 " + v.woerter.join(", ") + " (" + A.filter((a) => a.vorgaben.some((x) => x.id === v.nr)).length + ")"),
    h("button", { class: "x", type: "button", title: "Vorgabe löschen", onclick: () => vorgabeLoeschen(v.nr) }, "×"))));
  if (S.plattform) $("vorgaben").append(h("span", { class: "chip an" }, "Plattform: " + S.plattform,
    h("button", { class: "x", type: "button", onclick: () => { S.plattform = null; zeichnen(); } }, "×")));

  $("ortfilter").replaceChildren(
    S.land ? h("span", { class: "chip an" }, "Land: " + landName(S.land), h("button", { class: "x", type: "button", onclick: () => { S.land = null; zeichnen(); } }, "×")) : [],
    S.ort ? h("span", { class: "chip an" }, "Ort: " + S.ort.name, h("button", { class: "x", type: "button", onclick: () => { S.ort = null; zeichnen(); } }, "×")) : []);
  karte();
  const pf = !S.stufe && S.tab === "plattformen";
  const bw = !S.stufe && S.tab === "bewerbungen";
  $("thead").hidden = pf || bw;
  if (pf) return plattformen();
  if (bw) return bewerbungen();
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
const farbe = (g) => g >= 75 ? "var(--blue)" : g >= 55 ? "var(--amber)" : "var(--red)";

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
  const reihe = S.karte.laender.filter((l) => proLand[l.id]).sort((p, q) => proLand[q.id] - proLand[p.id]);
  $("laender").replaceChildren(...reihe.map((l) => {
    const b = h("b");
    b.style.width = (100 * proLand[l.id] / max) + "%";
    return h("button", { class: "lz" + (S.land === l.id ? " an" : ""), type: "button", onclick: () => { S.land = S.land === l.id ? null : l.id; S.ort = null; zurListe(); } },
      h("span", {}, l.name), h("i", {}, b), h("em", {}, proLand[l.id]), h("small", { class: "geld" }, "ca. " + kurzEuro(vol[l.id] || 0)));
  }));
  $("linfo").textContent = reihe.length + " von 16 Ländern";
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
  sc.style.setProperty("--c", a.ausschluss ? "var(--red)" : a.gesamt >= 75 ? "var(--blue)" : a.gesamt >= 55 ? "var(--amber)" : "var(--red)");
  return h("div", { class: "zeile" + (a.ausschluss && a.stufe === "neu" ? " raus" : ""), role: "button", tabindex: "0",
    onclick: () => detail(a), onkeydown: (e) => { if (e.key === "Enter") detail(a); } },
    sc,
    h("div", { class: "titel" },
      h("div", { class: "t" }, a.neu ? h("span", { class: "neu-badge" }, "NEU") : null, h("span", {}, a.titel)),
      h("small", {}, a.schnell ? h("span", { class: "tempo-badge", title: "In 1 Woche übergeben, ohne Termine vor Ort" }, "⚡ ca. " + a.arbeitstage + " Arbeitstage") : null,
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
      h("div", { class: "n" }, h("span", { class: "blau" }, h("b", {}, g.passend), "passend"), h("span", {}, h("b", {}, g.alle), "relevant"), h("span", {}, h("b", {}, g.pipeline), "in Pipeline")),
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
    zeichnen();
    if (S.offen) { const a = S.daten.auftraege.find((x) => x.id === S.offen); if (a) detail(a, true); }
    return r;
  } catch (e) { toast(e.message); }
}
const ordnerAuf = (id, bereich) => akteAktion("/api/v1/akte/oeffnen", { id, bereich: bereich || "" });

function fortschritt(k) {
  const n = k.punkte.length, fertig = n - k.offen;
  const b = h("b");
  b.style.width = (n ? 100 * fertig / n : 0) + "%";
  return h("div", { class: "fortschritt", title: fertig + " von " + n + " erledigt" }, h("i", {}, b), h("span", {}, n ? fertig + " von " + n + " erledigt" : "keine Punkte"));
}

function punktZeile(k, p) {
  const box = h("input", { type: "checkbox" });
  box.checked = p.erledigt;
  box.addEventListener("change", () => akteAktion("/api/v1/akte/punkt", { id: k.id, punkt: p.punkt, erledigt: box.checked }));
  const fehlt = (p.fehlt || "").split("; ").filter(Boolean);
  return h("li", { class: p.erledigt ? "fertig" : "" },
    h("label", {}, box, h("span", {}, p.punkt,
      p.hinweis ? h("small", { class: "hinw" }, p.hinweis) : null)),
    // Firmendaten pflegt nur der Mac: im Netz steht nur, was fehlt
    fehlt.length ? (S.netz ? h("small", { class: "fehlt" }, "Fehlt: " + fehlt.join(", "))
      : h("button", { class: "fehlt nur-admin", type: "button", title: "In den Firmendaten ergänzen", onclick: () => firmaFenster() }, "Fehlt: " + fehlt.join(", "))) : null,
    p.art === "aufgabe" && !p.auto ? h("button", { class: "x", type: "button", title: "Punkt löschen",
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
  // Was das System ausgefüllt hat, und was ihr macht. Lesen und Partnerformulare zählen nicht mit.
  const sys = k.punkte.filter((p) => p.gruppe === "system"), ihr = k.punkte.filter((p) => p.gruppe !== "system");
  const fertigSys = sys.filter((p) => p.erledigt).length;
  const unterlagen = k.unterlagen || [];
  const kopieren = (wert) => navigator.clipboard?.writeText(wert).then(() => toast("Kopiert: " + wert)).catch(() => toast(wert));
  return h("div", { class: "akte-inhalt" },
    k.da ? null : h("p", { class: "warn" }, "Ordner nicht gefunden. Wurde er in OneDrive verschoben oder umbenannt?"),
    h("div", { class: "bereiche" }, k.bereiche.map((b) =>
      h("button", { class: "bereich", type: "button", title: b.name + " im Finder öffnen", onclick: () => ordnerAuf(k.id, b.name) },
        h("b", {}, b.anzahl), h("span", {}, BEREICH[b.name] || b.name)))),
    sys.length ? h("h5", {}, "Füllt das System · " + fertigSys + " von " + sys.length + " fertig") : null,
    sys.length ? h("ul", { class: "punkte" }, sys.map((p) => punktZeile(k, p))) : null,
    h("h5", {}, sys.length ? "Macht ihr · " + ihr.filter((p) => !p.erledigt).length + " offen" : "Zu erledigen"),
    h("ul", { class: "punkte" }, ihr.map((p) => punktZeile(k, p))),
    h("div", { class: "feld" }, neu),
    unterlagen.length ? h("details", { class: "unterlagen" }, h("summary", {}, unterlagen.length + " Unterlagen nur zum Lesen oder für Partner"),
      h("ul", {}, unterlagen.map((u) => h("li", {}, u.punkt, h("small", {}, u.gruppe === "entfaellt" ? (u.hinweis || "entfällt") : "lesen"))))) : null,
    k.hilfe && k.hilfe.length ? h("details", { class: "unterlagen hilfe" }, h("summary", {}, "Ausfüllhilfe zum Kopieren"),
      h("ul", {}, k.hilfe.filter(([, w]) => w).map(([n, w]) => h("li", {}, h("small", {}, n),
        h("button", { class: "kopie", type: "button", title: "Kopieren", onclick: () => kopieren(w) }, w))))) : null,
    h("h5", {}, "Arbeitsstand"),
    h("div", { class: "feld" }, notiz),
    h("div", { class: "d-aktionen" },
      h("button", { class: "btn nur-lokal", type: "button", onclick: () => ordnerAuf(k.id) }, "Ordner öffnen"),
      k.geladen ? h("button", { class: "btn zweit nur-admin nur-lokal", type: "button", title: "Alle Formulare mit den aktuellen Firmendaten neu ausfüllen",
        onclick: async () => { if (await akteAktion("/api/v1/akte/ausfuellen", { id: k.id })) toast("Neu ausgefüllt"); } }, "Neu ausfüllen") : null,
      k.unterlagen_link ? h("a", { class: "btn zweit", href: k.unterlagen_link, target: "_blank", rel: "noopener noreferrer" }, "Vergabeplattform ↗") : null,
      a ? h("button", { class: "btn zweit", type: "button", onclick: () => detail(a) }, "Auftrag ansehen") : null));
}

function bewerbungen() {
  const A = S.daten.auftraege;
  $("liste").replaceChildren(h("div", { class: "akten" }, S.akten.map((k) => {
    const a = A.find((x) => x.id === k.id);
    const d = h("details", { class: "akte" });
    d.open = S.auf.has(k.id);
    d.addEventListener("toggle", () => { d.open ? S.auf.add(k.id) : S.auf.delete(k.id); });
    d.append(
      h("summary", {},
        h("div", { class: "akte-titel" }, h("b", {}, a ? a.titel : k.ordner), h("small", {}, k.ordner + (a && a.auftraggeber ? " · " + a.auftraggeber : ""))),
        a ? fristZelle(a) : h("div"),
        h("div", { class: "akte-zahl" }, h("b", {}, k.dateien), h("small", {}, "Dateien")),
        h("div", { class: "akte-zahl" + (k.offen ? " offen" : "") }, h("b", {}, k.offen), h("small", {}, "offen")),
        fortschritt(k),
        a ? h("span", { class: "chip s-" + a.stufe }, stufeName(a.stufe)) : h("span")),
      akteInhalt(k, a));
    return d;
  })));
  $("leer").hidden = S.akten.length > 0;
  $("leer").textContent = "Noch keine Bewerbung. Öffne einen Auftrag und drücke „Bewerben“, dann entsteht der Ordner in OneDrive mit allen Unterlagen.";
}

/* ---------- Firma: einmal hinterlegen, jede Bewerbung füllt sich damit ---------- */
const standText = (v) => v.felder + " von " + v.von + " Angaben · " + v.referenzen + " Referenzen · " + v.nachweise + " von " + v.nachweise_von + " Nachweisen";

async function firmaSpeichern(pfad, daten, was) {
  try {
    const r = await api(pfad, daten);
    toast(was + " gespeichert. Alle Bewerbungen werden neu ausgefüllt.");
    if ($("firmaStand") && r.vollstaendig) $("firmaStand").textContent = standText(r.vollstaendig);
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

async function firmaFenster(ziel) {
  let st;
  try { st = await api("/api/v1/firma"); } catch (e) { toast(e.message); return; }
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
      h("div", { class: "chips" }, [["fs-0", "Erklärungen"], ["fs-1", "Stammdaten"], ["fs-referenzen", "Referenzen"], ["fs-nachweise", "Nachweise"]].map(([i, n]) =>
        h("button", { class: "chip", type: "button", onclick: () => $(i)?.scrollIntoView({ behavior: "smooth" }) }, n)))),
    gruppen.map((g, i) => sek("fs-" + i, g.name,
      g.name === "Erklärungen" ? h("p", { class: "hinweis" }, "Mit dem Haken bestätigt ihr die Erklärung für alle Bewerbungen, das CRM kreuzt sie dann in den Formularen an. Bestätigen darf nur, wer für die Firma erklären darf. Stimmt etwas nicht mehr, Haken sofort entfernen.") : null,
      h("div", { class: g.name === "Erklärungen" ? "erkl-liste" : "firma-felder" }, g.felder.map((f) => firmaFeld(f, st.werte[f.schluessel]))))),
    sek("fs-referenzen", "Referenzen · " + st.referenzen.length,
      h("p", { class: "hinweis" }, "Das CRM wählt je Ausschreibung die 3 passendsten freigegebenen Referenzen und setzt sie in jede Referenzliste ein."),
      st.referenzen.map((r) => h("details", { class: "ref" }, h("summary", {}, h("b", {}, r.titel || "Ohne Titel"), h("small", {}, [r.auftraggeber, [r.von, r.bis].filter(Boolean).join(" bis ")].filter(Boolean).join(" · "))), referenzForm(st, r))),
      neueRef,
      h("button", { class: "btn zweit", type: "button", onclick: (e) => { e.currentTarget.remove(); neueRef.replaceChildren(h("div", { class: "ref neu" }, referenzForm(st, null))); } }, "+ Referenz")),
    sek("fs-nachweise", "Nachweise · " + st.vollstaendig.nachweise + " von " + st.vollstaendig.nachweise_von,
      h("p", { class: "hinweis" }, "Die Dateien liegen nur auf dem Mac in OneDrive unter AUSSCHREIBUNGEN/00 FIRMIERUNG/02 NACHWEISE. Das CRM legt sie jeder Bewerbung bei, die sie verlangt."),
      h("ul", { class: "nachweise" }, st.nachweise.map(nachweisZeile)))));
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
    p.ampel === "gruen" ? "✓ Unterlagen ok" : p.ampel === "rot" ? "✕ " + p.befunde[0].text : "! " + n + " Haken");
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
  // Ordner anlegen und Unterlagen laden schreibt Dateien: das geht nur auf Martins Mac, nie aus dem Netz
  if (!k && S.netz) return h("div", { class: "d-sek nur-admin" }, h("h4", {}, "Bewerbung"),
    h("p", { class: "hinweis" }, "Die Bewerbung legt Martin im Dashboard auf seinem Mac an, weil dabei Dateien entstehen."));
  if (k) return h("div", { class: "d-sek" }, h("h4", {}, "Bewerbung"),
    h("p", { class: "akte-kurz" }, k.ordner, h("br"), k.dateien + " Dateien, " + k.offen + " von " + k.punkte.length + " Punkten offen"),
    h("div", { class: "d-aktionen" },
      h("button", { class: "btn nur-lokal", type: "button", onclick: () => ordnerAuf(a.id) }, "Ordner öffnen"),
      h("button", { class: "btn zweit", type: "button", onclick: () => { schliessen(); S.tab = "bewerbungen"; S.stufe = null; S.auf.add(a.id); zeichnen(); } }, "Zur Bewerbung")));
  const auto = FREI.test(plattformLink(a) || "") && !(a.pruefung && a.pruefung.ampel === "offen");
  const link = h("input", { placeholder: "Link zur Ausschreibung auf der Vergabeplattform", maxlength: "600" });
  const kurz =h("input", { placeholder: "Kurzname für den Ordner, zum Beispiel Museumsführer Forst", maxlength: "60" });
  const knopf = h("button", { class: "btn", type: "button" }, "📁 Bewerben: Ordner anlegen und Unterlagen laden");
  knopf.addEventListener("click", async () => {
    knopf.disabled = true;
    knopf.textContent = "Lade Unterlagen …";
    const r = await akteAktion("/api/v1/akte", { id: a.id, link: link.value.trim(), kurzname: kurz.value.trim() });
    if (r && wartet(r, "Bewerbungsordner")) { knopf.textContent = "Ordner beauftragt"; return; }
    if (r) {
      S.akten = await api("/api/v1/akten").catch(() => S.akten);
      toast(r.geladen ? "Ordner angelegt, " + r.formulare + " Formulare zum Ausfüllen" : r.hinweis);
      await laden();
    } else { knopf.disabled = false; knopf.textContent = "📁 Bewerben: Ordner anlegen und Unterlagen laden"; }
  });
  return h("div", { class: "d-sek nur-admin" }, h("h4", {}, "Bewerbung"),
    h("p", { class: "hinweis" }, auto ? "Die Unterlagen lädt das CRM selbst von der Plattform." :
      "Für diese Plattform den Link zur Ausschreibung auf der Vergabeplattform eintragen. Bei Vergabemarktplätzen der Länder und DTVP lädt das CRM dann alles selbst, sonst entsteht nur der Ordner."),
    auto ? null : h("div", { class: "feld" }, link),
    h("div", { class: "feld" }, kurz),
    h("div", { class: "d-aktionen" }, knopf));
}

/* ---------- Seitenfenster ---------- */
function oeffnen(inhalt) {
  $("drawerInhalt").replaceChildren(inhalt);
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
  S.offen = null;
}

async function speichern(id, feld, wert) {
  try {
    await api("/api/v1/crm", { id, [feld]: wert });
    await laden();
  } catch (e) { toast(e.message); }
}

function detail(a, still) {
  S.offen = a.id;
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
      a.link ? h("a", { class: "btn", href: a.link, target: "_blank", rel: "noopener noreferrer" }, "Ausschreibung öffnen ↗") : null,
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
        a.schnell ? h("li", { class: "chip an" }, "⚡ In 1 Woche machbar") : null,
        (a.tempo_gruende || []).map((g) => h("li", { class: "chip" + (/^Preis/.test(g) ? "" : " aus") }, g)),
        a.stichworte.map((w) => h("li", { class: "chip" }, "Treffer: " + w)),
        a.vorgaben.map((v) => h("li", { class: "chip vg" }, "🎙 " + v.text)),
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
  if (still && $("drawer").classList.contains("offen")) {
    const y = $("drawer").scrollTop;
    $("drawerInhalt").replaceChildren(inhalt);
    $("drawer").scrollTop = y;
  } else oeffnen(inhalt);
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
      S.offen = r.id;
      S.tab = "pipeline";
      await laden();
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
const CL = { z: null };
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

async function claudeAktualisieren() {
  clearTimeout(CL.z);
  const box = $("clListe");
  if (!box || !$("drawer").classList.contains("offen")) return; // Fenster geschlossen oder ein anderes offen
  let r;
  try { r = await api("/api/v1/claude"); } catch (e) { box.replaceChildren(h("li", { class: "hinweis" }, e.message)); return; }
  const alle = r.befehle || [];
  const g = alle.length ? alle[alle.length - 1].gespraech : 0;
  const jetzt = alle.filter((b) => b.gespraech === g);
  box.replaceChildren(...(jetzt.length ? jetzt.map(claudeEintrag) : [h("li", { class: "hinweis" }, "Noch kein Befehl. Sprich oder schreib, was Claude tun soll.")]));
  if (r.laeuft) CL.z = setTimeout(claudeAktualisieren, 2000);
}

async function claudeFenster() {
  const feld = h("textarea", { id: "clText", placeholder: "Nächster Befehl, Enter schickt ab", maxlength: "2000", rows: "2", "aria-label": "Nächster Befehl an Claude" });
  const senden = (neu) => { const t = feld.value; feld.value = ""; claudeSenden(t, neu); };
  feld.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); senden(false); } });
  oeffnen(h("div", { class: "claude" },
    h("div", { class: "d-kopf" }, h("h2", {}, "Claude"),
      h("p", {}, "Claude arbeitet auf Martins Mac. Es bedient das CRM und die Bewerbungsordner. Es sendet nichts und reicht nichts ein.")),
    h("ul", { class: "cl-liste", id: "clListe" }),
    h("div", { class: "feld" }, feld),
    h("div", { class: "d-aktionen" },
      h("button", { class: "btn", type: "button", onclick: () => senden(false) }, "Senden"),
      h("button", { class: "btn zweit", type: "button", title: "Claude vergisst das bisherige Gespräch", onclick: () => senden(true) }, "Als neues Gespräch senden"))));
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
  $("abrufLed").className = "led" + (laeuft ? " laeuft" : "");
  $("abrufText").textContent = laeuft ? (st.gesamt ? "Lädt " + st.fertig + " / " + st.gesamt : "Mac arbeitet") : "Aktualisieren";
  $("progress").hidden = !laeuft;
  $("progressBar").style.width = (st.gesamt ? (100 * st.fertig) / st.gesamt : 0) + "%";
  $("sync").className = "sync" + (laeuft ? " laeuft" : st.fehler ? " fehler" : "");
  const zuletzt = S.daten && S.daten.zuletzt;
  $("syncText").textContent = laeuft ? st.text : st.fehler ? st.fehler : zuletzt ? "Stand " + datum(zuletzt) + " " + zuletzt.slice(11, 16) : "noch kein Abruf";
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
konto().then((ok) => ok && laden().then(abrufStatus)).catch((e) => { $("leer").hidden = false; $("leer").textContent = "Server nicht erreichbar: " + e.message; });
setInterval(() => { if (!document.hidden && !S.offen) laden().catch(() => {}); }, 120000);
