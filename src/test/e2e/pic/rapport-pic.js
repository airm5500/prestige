/* ESSAI DE PIC : COMPTE RENDU HTML (un seul fichier, courbes en SVG, aucune ressource externe, aucune donnee nominative). */
const fs = require('fs');
const { quantile } = require('./commun-pic');

const COULEURS = ['#1f5f8b', '#b5651d', '#3c7d3c', '#8b1f5f', '#5f5f1f', '#1f8b8b', '#6b4fa0', '#a04f4f'];
const esc = (s) => String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = (n) => (n === null || n === undefined || Number.isNaN(n) ? '–' : (Math.round(n * 10) / 10).toLocaleString('fr-FR'));

/* courbe : series [{nom, points: [[x, y]]}], x en minutes depuis le debut ou en numero de vente */
function courbe(titre, series, o = {}) {
  const L = 560, H = 190, g = 48, d = 12, h = 14, b = 30;
  const pts = [].concat(...series.map((s) => s.points)).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (!pts.length) { return '<figure><figcaption>' + esc(titre) + '</figcaption><p class="vide">aucune mesure</p></figure>'; }
  const x0 = Math.min(...pts.map((p) => p[0])), x1 = Math.max(x0 + 1e-9, ...pts.map((p) => p[0]));
  const lignes = (o.plafonds || []).map((p) => p.valeur);
  const y1 = Math.max(1, ...pts.map((p) => p[1]), ...lignes) * 1.08, y0 = 0;
  const X = (x) => g + (L - g - d) * (x - x0) / (x1 - x0), Y = (y) => H - b - (H - b - h) * (y - y0) / (y1 - y0);
  let svg = '<svg viewBox="0 0 ' + L + ' ' + H + '" role="img" aria-label="' + esc(titre) + '">';
  for (let k = 0; k <= 4; k++) {
    const v = y0 + (y1 - y0) * k / 4;
    svg += '<line x1="' + g + '" x2="' + (L - d) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" class="grille"/><text x="' + (g - 4) + '" y="' + (Y(v) + 4) + '" class="axe" text-anchor="end">' + fmt(v) + '</text>';
  }
  for (let k = 0; k <= 5; k++) { const v = x0 + (x1 - x0) * k / 5; svg += '<text x="' + X(v) + '" y="' + (H - b + 16) + '" class="axe" text-anchor="middle">' + fmt(v) + '</text>'; }
  svg += '<text x="' + (L - d) + '" y="' + (H - 2) + '" class="axe" text-anchor="end">' + esc(o.axeX || 'minutes') + '</text>';
  (o.plafonds || []).forEach((p) => { svg += '<line x1="' + g + '" x2="' + (L - d) + '" y1="' + Y(p.valeur) + '" y2="' + Y(p.valeur) + '" class="plafond"/><text x="' + (L - d - 2) + '" y="' + (Y(p.valeur) - 3) + '" class="axe" text-anchor="end">' + esc(p.nom) + '</text>'; });
  series.forEach((s, i) => {
    const p = s.points.filter((q) => Number.isFinite(q[0]) && Number.isFinite(q[1])).sort((a, c) => a[0] - c[0]);
    if (!p.length) { return; }
    const c = COULEURS[i % COULEURS.length];
    if (o.points) { p.forEach((q) => { svg += '<circle cx="' + X(q[0]).toFixed(1) + '" cy="' + Y(q[1]).toFixed(1) + '" r="1.6" fill="' + c + '"/>'; }); } else {
      svg += '<polyline fill="none" stroke="' + c + '" stroke-width="1.6" points="' + p.map((q) => X(q[0]).toFixed(1) + ',' + Y(q[1]).toFixed(1)).join(' ') + '"/>';
    }
  });
  svg += '</svg>';
  const legende = series.length > 1 ? '<div class="legende">' + series.map((s, i) => '<span><i style="background:' + COULEURS[i % COULEURS.length] + '"></i>' + esc(s.nom) + '</span>').join('') + '</div>' : '';
  return '<figure><figcaption>' + esc(titre) + '</figcaption>' + svg + legende + '</figure>';
}

/* regroupe des valeurs [t, v] par minute et applique f (quantile, somme, nombre) */
function parMinute(valeurs, debut, f) {
  const m = new Map();
  valeurs.forEach(([t, v]) => { const k = Math.floor((t - debut) / 60000); (m.get(k) || m.set(k, []).get(k)).push(v); });
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([k, l]) => [k + 0.5, f(l)]);
}
const d9 = (l) => quantile(l, 0.9);

function tableau(entetes, lignes) {
  return '<table><thead><tr>' + entetes.map((e) => '<th>' + esc(e) + '</th>').join('') + '</tr></thead><tbody>'
    + lignes.map((l) => '<tr>' + l.map((c, i) => '<td' + (i ? ' class="n"' : '') + '>' + (typeof c === 'number' ? fmt(c) : esc(c)) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
}

function ecrire(fichier, o) {
  const a = o.analyse, debut = o.debut || Math.min(...o.ventes.map((v) => v.debut || Infinity)), P = o.plafonds;
  const caisses = [...new Set(o.ventes.filter((v) => v.genre === 'caisse').map((v) => v.poste))].sort((x, y) => x - y);
  const html = [];
  const reussis = a.criteres.filter((c) => c.ok).length;
  html.push('<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Essai de pic : ' + esc(o.forme) + '</title><style>'
    + 'body{font:13px/1.45 "Segoe UI",Tahoma,sans-serif;color:#222;margin:24px auto;max-width:1180px;padding:0 16px;background:#fafaf7}'
    + 'h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:28px 0 8px;padding-bottom:3px;border-bottom:1px solid #c9c4b5}'
    + '.meta{color:#555}.bilan{font-size:15px;margin:12px 0}.ko{color:#a3261b;font-weight:600}.ok{color:#2c6b2c;font-weight:600}'
    + 'table{border-collapse:collapse;width:100%;margin:6px 0 14px;background:#fff}th,td{border:1px solid #ddd8ca;padding:3px 7px;text-align:left;vertical-align:top}'
    + 'th{background:#efece3;font-weight:600}td.n{text-align:right;white-space:nowrap}td.detail{font-size:11px;color:#555;max-width:560px;word-break:break-word}'
    + '.grilles{display:grid;grid-template-columns:repeat(auto-fill,minmax(540px,1fr));gap:10px}figure{margin:0;background:#fff;border:1px solid #ddd8ca;padding:8px}'
    + 'figcaption{font-weight:600;margin-bottom:4px}svg{width:100%;height:auto}.grille{stroke:#ece8dd}.plafond{stroke:#a3261b;stroke-dasharray:4 3}'
    + '.axe{font-size:10px;fill:#666}.legende span{margin-right:12px;font-size:11px}.legende i{display:inline-block;width:10px;height:3px;margin-right:4px;vertical-align:middle}.vide{color:#888}'
    + '</style></head><body>');
  html.push('<h1>Essai de pic de l\'officine : ' + esc(o.forme === 'journee' ? 'journée complète' : 'heure de pointe') + '</h1>');
  html.push('<p class="meta">' + esc(o.ventesDemandees) + ' ventes demandées · base ' + esc(o.base) + ' · ' + esc(o.serveur) + ' · du '
    + esc(new Date(debut).toLocaleString('fr-FR')) + ' au ' + esc(new Date(o.fin || Date.now()).toLocaleString('fr-FR')) + ' · ' + caisses.length + ' caisses</p>');
  html.push('<p class="bilan">' + reussis + ' critères tenus sur ' + a.criteres.length + ' : '
    + (reussis === a.criteres.length ? '<span class="ok">tous tenus</span>' : '<span class="ko">' + (a.criteres.length - reussis) + ' non tenus</span>') + '</p>');
  html.push('<h2>Critères</h2>' + '<table><thead><tr><th>Critère</th><th>Résultat</th><th>Mesures</th></tr></thead><tbody>'
    + a.criteres.map((c) => '<tr><td>' + esc(c.nom) + '</td><td class="' + (c.ok ? 'ok' : 'ko') + '">' + (c.ok ? 'tenu' : 'non tenu') + '</td><td class="detail">' + esc(c.detail) + '</td></tr>').join('') + '</tbody></table>');

  /* ---- caisses ---- */
  html.push('<h2>Caisses</h2><div class="grilles">');
  const serieFrappe = caisses.map((pc) => ({ nom: 'caisse ' + pc,
    points: parMinute([].concat(...o.ventes.filter((v) => v.genre === 'caisse' && v.poste === pc).map((v) => (v.frappe || []).map((f) => [f[0], f[1]]))), debut, d9) }));
  html.push(courbe('Délai de frappe, 9e décile par minute (ms)', serieFrappe, { plafonds: [{ nom: 'plafond 9e décile', valeur: P.frappeD9 }] }));
  const taches = [].concat(...o.ventes.filter((v) => v.genre === 'caisse').map((v) => (v.taches || []).map((x) => [(x[0] - debut) / 60000, x[1]])));
  html.push(courbe('Tâches longues du fil principal des caisses (ms)', [{ nom: 'tâche', points: taches }], { points: true, plafonds: [{ nom: 'plafond', valeur: P.tache }] }));
  html.push(courbe('Clôture d\'une vente (ms)', caisses.map((pc) => ({ nom: 'caisse ' + pc,
    points: o.ventes.filter((v) => v.genre === 'caisse' && v.poste === pc && v.tValidation).map((v) => [(v.tValidation - debut) / 60000, v.cloture]) })), { points: true, plafonds: [{ nom: 'plafond', valeur: P.cloture }] }));
  const arrivees = o.ventes.filter((v) => v.debut).map((v) => [v.debut, 1]), servies = o.ventes.filter((v) => v.fin).map((v) => [v.fin, 1]);
  html.push(courbe('Débit : ventes commencées et terminées par minute', [{ nom: 'commencées', points: parMinute(arrivees, debut, (l) => l.length) },
    { nom: 'terminées', points: parMinute(servies, debut, (l) => l.length) }]));
  html.push('</div>');
  html.push(tableau(['Caisse', 'Ventes', 'Frappe médiane', 'Frappe 9e décile', 'Frappe max', 'Tâche max'],
    Object.entries(a.parCaisse).map(([pc, x]) => ['caisse ' + pc, x.ventes, x.frappe.med, x.frappe.d9, x.frappe.max, x.tache.max])));

  /* ---- compteurs du navigateur au fil des ventes ---- */
  const cles = [...new Set([].concat(...o.compteurs.filter((c) => c.compteurs && !c.compteurs.erreur).map((c) => Object.keys(c.compteurs).filter((k) => typeof c.compteurs[k] === 'number'))))];
  if (cles.length) {
    html.push('<h2>Compteurs du navigateur au fil des ventes</h2><div class="grilles">');
    cles.forEach((k) => {
      html.push(courbe(k, caisses.map((pc) => ({ nom: 'caisse ' + pc, points: o.compteurs.filter((c) => c.poste === pc && c.compteurs && typeof c.compteurs[k] === 'number').map((c) => [c.vente, c.compteurs[k]]) })), { axeX: 'ventes' }));
    });
    html.push('</div>');
    html.push(tableau(['Caisse', 'Frappe (ms / 100 ventes)'].concat(cles.filter((k) => Object.values(a.pentes).some((s) => s[k] !== undefined)).map((k) => k + ' / 100 ventes')),
      Object.entries(a.pentes).map(([pc, s]) => ['caisse ' + pc, s.frappeD9].concat(cles.filter((k) => Object.values(a.pentes).some((x) => x[k] !== undefined)).map((k) => (s[k] === undefined ? '' : s[k]))))));
  }

  /* ---- serveur ---- */
  const r = o.releves, t = (x) => (x.t - debut) / 60000;
  html.push('<h2>Serveur et base</h2><div class="grilles">');
  html.push(courbe('Processeur (%)', [{ nom: 'JVM', points: r.filter((x) => x.jvm).map((x) => [t(x), x.jvm.cpu]) }, { nom: 'poste entier', points: r.map((x) => [t(x), x.cpuPoste]) }]));
  html.push(courbe('Mémoire de la JVM (Mo)', [{ nom: 'tas occupé', points: r.map((x) => [t(x), x.tasMo]) }, { nom: 'ancienne génération', points: r.map((x) => [t(x), x.vieuxMo]) },
    { nom: 'mémoire du processus', points: r.filter((x) => x.jvm).map((x) => [t(x), x.jvm.memMo]) }]));
  html.push(courbe('Fils de la JVM', [{ nom: 'fils', points: r.filter((x) => x.jvm).map((x) => [t(x), x.jvm.fils]) }]));
  html.push(courbe('Connexions à la base', [{ nom: 'connexions', points: r.map((x) => [t(x), x.connexionsBase]) }, { nom: 'requêtes en cours', points: r.map((x) => [t(x), x.enCours]) }]));
  html.push(courbe('Plus longue attente de verrou (ms)', [{ nom: 'attente', points: r.map((x) => [t(x), x.attenteVerrouMs]) }], { plafonds: [{ nom: 'plafond', valeur: 1000 * (o.verrouMaxS || 2) }] }));
  html.push('</div>');
  html.push(tableau(['Mesure', 'Valeur'], Object.entries(a.base).map(([k, v]) => [k, v])));

  /* ---- requetes, gestes, tickets ---- */
  html.push('<h2>Temps de réponse par type de requête (tous postes, ms)</h2>');
  html.push(tableau(['Requête', 'Nombre', 'Médiane', '9e décile', 'Max', 'Serveur 9e décile'], a.requetes.slice(0, 40).map((x) => [x.type, x.n, x.med, x.d9, x.max, x.serveurD9])));
  html.push('<h2>Gestes des postes multimédias (ms)</h2>');
  html.push(tableau(['Geste', 'Nombre', 'Médiane', '9e décile', 'Max'], Object.entries(a.gestes).map(([k, v]) => [k, v.n, v.med, v.d9, v.max])));
  html.push('<h2>Impression et rapprochement</h2>');
  html.push(tableau(['Mesure', 'Nombre', 'Médiane', '9e décile', 'Max'], [['ticket construit par le serveur', a.caisses.ticketConstruit],
    ['validation → ticket prêt (spouleur déduit)', a.caisses.validationTicket], ['frappe pendant une impression', a.saisiePendantImpression],
    ['frappe pendant BL, PDF, états', a.frappeSelonCharge.pendantGestesLourds], ['frappe hors de ces gestes', a.frappeSelonCharge.horsGestesLourds]].map(([k, v]) => [k, v.n, v.med, v.d9, v.max])));
  html.push('<p>' + a.rapprochement.n + ' tickets rapprochés de la base (' + esc(JSON.stringify(a.rapprochement.parType)) + '), ' + a.rapprochement.ecarts.length + ' écarts. '
    + 'Terminaux : ' + a.wifi.reponsesPerdues + ' réponses perdues, ' + a.wifi.echecsAvantEnvoi + ' échecs avant envoi, ' + a.wifi.rejeux + ' rejeux.</p>');
  html.push('<p class="meta">L\'impression est captée sur le chemin réel (requête d\'impression de l\'écran) et le ticket construit par le serveur sur son chemin d\'aperçu ; '
    + 'le temps du spouleur Windows est simulé (' + esc(o.spouleurMs || '') + ' ms) : aucune imprimante réelle n\'est utilisée.</p>');
  html.push('<h2>Bilan des stocks</h2>');
  html.push(tableau(['CIP', 'Stock posé', 'Servi', 'Entré par BL', 'Attendu', 'Constaté', 'Mouvements'], a.stocks.map((s) => [s.cip, s.s0, s.servi, s.recu, s.attendu, s.actuel, s.mouvements.n])));
  html.push('</body></html>');
  fs.writeFileSync(fichier, html.join('\n'), 'utf8');
}

module.exports = { ecrire, courbe, parMinute };
