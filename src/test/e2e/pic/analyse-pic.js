/* ESSAI DE PIC : ANALYSE APRES LE PIC (avant le nettoyage). Ecrit les lignes PASS / FAIL des criteres et rend un resume
 * pour le compte rendu. Les requetes SQL sont synchrones : le pic est termine, plus aucun poste ne tourne.
 */
const C = require('./commun-pic');
const { resumer, quantile } = C;

function pente(pts) {
  if (pts.length < 2) { return 0; }
  const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
  const num = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0), den = pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  return den ? Math.round(100 * num / den * 100) / 100 : 0;
}
const liste = (v) => (v.length ? v.map((x) => "'" + x + "'").join(',') : "'-'");
const dans = (t, intervalles) => intervalles.some(([a, b]) => t >= a && t <= b);

function analyser(o) {
  const { q, ok, A, L, ventes, tickets, compteurs, gestes, erreurs, evenements, pannes, pdfs, bls, releves, PLAFOND } = o;
  const res = { criteres: [] };
  const crit = (nom, cond, detail) => { ok(nom, cond, detail); res.criteres.push({ nom, ok: !!cond, detail: detail === undefined ? '' : String(detail).slice(0, 600) }); };
  const caisse = ventes.filter((v) => v.genre === 'caisse');
  const term = ventes.filter((v) => v.genre === 'terminal');
  const ticketsDe = new Map();
  tickets.forEach((t) => { (ticketsDe.get(t.venteId) || ticketsDe.set(t.venteId, []).get(t.venteId)).push(t); });

  /* ---------- 1. caisses sous les plafonds ---------- */
  const frappe = [].concat(...caisse.map((v) => (v.frappe || []).map((f) => ({ t: f[0], ms: f[1], champ: f[2], poste: v.poste }))));
  const taches = [].concat(...caisse.map((v) => (v.taches || []).map((x) => ({ t: x[0], ms: x[1], poste: v.poste }))));
  const lignes = [].concat(...caisse.map((v) => v.lignes || []));
  const ok1 = caisse.filter((v) => v.succes);
  const ticketPret = ok1.map((v) => { const t = (ticketsDe.get(v.venteId) || [])[0]; return t ? { construit: t.construit - t.demande, validation: t.pret - v.tValidation - o.SPOULEUR_MS } : null; }).filter(Boolean);
  const m = {
    frappe: resumer(frappe.map((f) => f.ms)), tache: resumer(taches.map((x) => x.ms)), liste: resumer(lignes.map((l) => l.liste)), ajout: resumer(lignes.map((l) => l.ajout)),
    cloture: resumer(ok1.map((v) => v.cloture)), ticketConstruit: resumer(ticketPret.map((x) => x.construit)), validationTicket: resumer(ticketPret.map((x) => x.validation)),
  };
  res.caisses = m;
  res.parCaisse = {};
  [...new Set(caisse.map((v) => v.poste))].sort((a, b) => a - b).forEach((pc) => {
    const f = frappe.filter((x) => x.poste === pc).map((x) => x.ms);
    res.parCaisse[pc] = { ventes: caisse.filter((v) => v.poste === pc).length, frappe: resumer(f), tache: resumer(taches.filter((x) => x.poste === pc).map((x) => x.ms)) };
  });
  crit('1. Caisses : delai de frappe mediane <= ' + PLAFOND.frappeMed + ' ms, 9e decile <= ' + PLAFOND.frappeD9 + ' ms, maximum <= ' + PLAFOND.frappeMax + ' ms (' + m.frappe.n + ' touches)',
    m.frappe.n > 0 && m.frappe.med <= PLAFOND.frappeMed && m.frappe.d9 <= PLAFOND.frappeD9 && m.frappe.max <= PLAFOND.frappeMax, JSON.stringify(m.frappe) + ' ; par caisse ' + JSON.stringify(res.parCaisse));
  const perdues = caisse.reduce((n, v) => n + (v.saisiesPerdues || 0), 0);
  res.saisiesPerdues = perdues;
  /* mises en page par touche du montant recu (reference du 02/12 : 3 ; defaut du 10/12 : 9) */
  const PLAFOND_MEP = Number(process.env.PLAFOND_RUNS || 3);
  const mep = [].concat(...caisse.map((v) => (v.misesEnPage || []).filter((x) => /montantRecu/i.test(String(x[2]))).map((x) => ({ runs: x[1], poste: v.poste }))));
  res.misesEnPageMontant = resumer(mep.map((x) => x.runs));
  crit('1. Caisses : au plus ' + PLAFOND_MEP + ' mises en page de l\'ecran par touche du montant recu (' + mep.length + ' touches)', mep.length > 0 && res.misesEnPageMontant.max <= PLAFOND_MEP,
    JSON.stringify(res.misesEnPageMontant));
  crit('1. Caisses : aucune saisie perdue (CIP efface par l\'ecran apres la frappe, a retaper)', perdues === 0,
    perdues + ' : ' + JSON.stringify(caisse.filter((v) => v.saisiesPerdues).map((v) => [v.poste, v.numero, v.saisiesPerdues])));
  crit('1. Caisses : aucune tache du fil principal au-dessus de ' + PLAFOND.tache + ' ms', !taches.some((x) => x.ms > PLAFOND.tache),
    JSON.stringify(m.tache) + ' ' + JSON.stringify(taches.filter((x) => x.ms > PLAFOND.tache).slice(0, 5)));
  crit('1. Caisses : liste produit (9e decile) <= ' + PLAFOND.liste + ' ms, ajout de ligne <= ' + PLAFOND.ajout + ' ms', m.liste.d9 <= PLAFOND.liste && m.ajout.d9 <= PLAFOND.ajout,
    'liste ' + JSON.stringify(m.liste) + ' ; ajout ' + JSON.stringify(m.ajout));
  crit('1. Caisses : cloture (9e decile) <= ' + PLAFOND.cloture + ' ms', m.cloture.n > 0 && m.cloture.d9 <= PLAFOND.cloture, JSON.stringify(m.cloture));
  crit('1. Impression : ticket construit par le serveur (9e decile) <= ' + PLAFOND.ticket + ' ms ; validation -> ticket pret, spouleur deduit, <= ' + PLAFOND.validationTicket + ' ms',
    m.ticketConstruit.n > 0 && m.ticketConstruit.d9 <= PLAFOND.ticket && m.validationTicket.d9 <= PLAFOND.validationTicket,
    'construit ' + JSON.stringify(m.ticketConstruit) + ' ; validation -> pret ' + JSON.stringify(m.validationTicket));
  /* saisie pendant l'impression : touches tapees pendant qu'un ticket de la meme caisse etait en cours */
  const enImpression = {};
  tickets.forEach((t) => { (enImpression[t.poste] = enImpression[t.poste] || []).push([t.demande, t.pret]); });
  const fPendant = frappe.filter((f) => dans(f.t, enImpression[f.poste] || [])).map((f) => f.ms);
  res.saisiePendantImpression = resumer(fPendant);
  crit('1. Saisie de la vente suivante pendant l\'impression (non mesure si n = 0 : FAIL) : 9e decile de frappe <= ' + PLAFOND.frappeD9 + ' ms', fPendant.length > 0 && quantile(fPendant, 0.9) <= PLAFOND.frappeD9,
    JSON.stringify(res.saisiePendantImpression));
  /* charge des autres postes : touches pendant une entree de BL ou une edition PDF, et hors de ces moments */
  const lourds = gestes.filter((g) => /BL : entree|PDF|recap|Ticket Z/.test(g.nom)).map((g) => [g.debut, g.debut + g.ms]);
  const fLourd = frappe.filter((f) => dans(f.t, lourds)).map((f) => f.ms), fCalme = frappe.filter((f) => !dans(f.t, lourds)).map((f) => f.ms);
  res.frappeSelonCharge = { pendantGestesLourds: resumer(fLourd), horsGestesLourds: resumer(fCalme) };
  crit('1. Quelle que soit la charge des autres postes : frappe (9e decile) <= ' + PLAFOND.frappeD9 + ' ms pendant les entrees de BL, editions PDF et etats',
    (o.sansMultimedia ? true : fLourd.length > 0) && (fLourd.length === 0 || quantile(fLourd, 0.9) <= PLAFOND.frappeD9), JSON.stringify(res.frappeSelonCharge));
  /* derive au fil des ventes (le constat de sanwi) : frappe et compteurs par tranche de ventes, pente pour 100 ventes */
  res.pentes = {};
  Object.keys(res.parCaisse).forEach((pc) => {
    const vs = caisse.filter((v) => String(v.poste) === String(pc));
    const tranches = [];
    for (let i = 0; i + 5 <= vs.length; i += 5) { const f = [].concat(...vs.slice(i, i + 5).map((v) => (v.frappe || []).map((x) => x[1]))); if (f.length) { tranches.push([i + 5, quantile(f, 0.9)]); } }
    const series = compteurs.filter((x) => String(x.poste) === String(pc) && x.compteurs && !x.compteurs.erreur).map((x) => Object.assign({ vente: x.vente }, x.compteurs));
    const apres = series.filter((x) => x.vente > 0).slice(1);
    const pc2 = { frappeD9: pente(tranches.slice(1)), tranches: tranches.length };
    Object.keys(o.PENTE).forEach((k) => { if (apres.length >= 3 && apres.every((x) => typeof x[k] === 'number')) { pc2[k] = pente(apres.map((x) => [x.vente, x[k]])); } });
    res.pentes[pc] = pc2;
  });
  const derives = [];
  Object.entries(res.pentes).forEach(([pc, s]) => {
    if (s.tranches >= 4 && s.frappeD9 > o.PENTE_FRAPPE) { derives.push('caisse ' + pc + ' frappe +' + s.frappeD9 + ' ms/100 ventes'); }
    Object.keys(o.PENTE).forEach((k) => { if (s[k] !== undefined && s[k] > o.PENTE[k]) { derives.push('caisse ' + pc + ' ' + k + ' +' + s[k] + '/100 ventes'); } });
  });
  crit('1. Aucune derive au fil des ventes (frappe, composants, magasins, noeuds, ecouteurs, memoire, minuteurs)', derives.length === 0, derives.join(' ; ') + ' ' + JSON.stringify(res.pentes));

  /* ---------- 2. verrous, erreurs, tickets, doublons ---------- */
  const r0 = releves[0] || {}, rN = releves[releves.length - 1] || {};
  const attenteMax = Math.max(0, ...releves.map((r) => r.attenteVerrouMs || 0));
  res.base = { attenteVerrouMaxMs: attenteMax, interblocages: (rN.Innodb_deadlocks || 0) - (r0.Innodb_deadlocks || 0),
    attentesVerrou: (rN.Innodb_row_lock_waits || 0) - (r0.Innodb_row_lock_waits || 0), tempsVerrouMs: (rN.Innodb_row_lock_time || 0) - (r0.Innodb_row_lock_time || 0),
    connexionsMax: Math.max(0, ...releves.map((r) => r.connexionsBase || 0)), requetesLongues: Math.max(0, ...releves.map((r) => r.longues || 0)) };
  crit('2. Aucun verrou bloquant : plus longue attente de verrou <= ' + o.VERROU_MAX_S + ' s, aucun interblocage, aucune requete de plus de 5 s',
    attenteMax <= o.VERROU_MAX_S * 1000 && res.base.interblocages === 0 && res.base.requetesLongues === 0, JSON.stringify(res.base));
  const err = erreurs.filter((e) => !/vente\/ticket\/(vno|vo)$/.test(e.detail || ''));
  crit('2. Aucune erreur HTTP 5xx, requete echouee ni erreur JavaScript sur aucun poste', err.length === 0, err.length + ' : ' + JSON.stringify(err.slice(0, 8)));
  const echecs = ventes.filter((v) => v.echec || (v.succes === false));
  crit('2. Aucune vente en echec (' + ventes.length + ' ventes : ' + caisse.length + ' en caisse, ' + term.length + ' sur terminal)', echecs.length === 0 && pannes.length === 0,
    JSON.stringify(echecs.slice(0, 6).map((v) => ({ poste: v.genre + v.poste, n: v.numero, type: v.type, echec: v.echec || v.msg || v.reponseCloture, capture: v.capture }))) + ' pannes ' + JSON.stringify(pannes).slice(0, 300));
  const gEchecs = gestes.filter((g) => !g.ok);
  crit('2. Aucun geste en echec sur les postes multimedias (' + gestes.length + ' gestes)', gEchecs.length === 0, JSON.stringify(gEchecs.slice(0, 6)));
  crit('2. Journal du serveur : aucune ligne SEVERE, aucun interblocage ni depassement d\'attente de verrou', o.journal.lu && o.journal.graves.length === 0,
    o.journal.graves.length + ' : ' + o.journal.graves.slice(0, 5).join(' | '));
  const perdus = ok1.filter((v) => !(ticketsDe.get(v.venteId) || []).some((t) => t.http === 200 && t.nDocuments > 0));
  const doubles = [...ticketsDe.entries()].filter(([, l]) => l.length > 1);
  crit('2. Aucun ticket perdu ni en double : un ticket construit par vente encaissee en caisse (' + ok1.length + ')', perdus.length === 0 && doubles.length === 0,
    'perdus ' + JSON.stringify(perdus.slice(0, 5).map((v) => [v.poste, v.numero, v.venteId])) + ' ; doubles ' + JSON.stringify(doubles.slice(0, 5).map(([k, l]) => [k, l.length])));
  const termOk = term.filter((v) => v.succes);
  const termSansTicket = termOk.filter((v) => !(v.ticket && v.ticket.succes && v.ticket.nTickets > 0));
  crit('2. Terminaux : chaque vente encaissee a son ticket dessine par le serveur (' + termOk.length + ')', termSansTicket.length === 0, JSON.stringify(termSansTicket.slice(0, 5).map((v) => [v.poste, v.numero, v.ticket])));
  res.wifi = { reponsesPerdues: evenements.filter((e) => e.quoi === 'reponse perdue').length, echecsAvantEnvoi: evenements.filter((e) => e.quoi === 'echec avant envoi').length,
    rejeux: evenements.filter((e) => e.quoi === 'rejeu').length, parRequete: evenements.reduce((s, e) => { s[e.requete] = (s[e.requete] || 0) + 1; return s; }, {}) };
  /* doublons en base : ventes des comptes de l'essai, mouvements par vente, mouvements de stock par ligne */
  const ids = o.idsComptes;
  const DEBUT = o.DEBUT;
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(DEBUT || '')) { throw new Error('analyse : debut de l\'essai illisible'); }
  const ventesBase = q("SELECT p.lg_PREENREGISTREMENT_ID, p.lg_USER_ID, p.str_STATUT, IFNULL(p.b_IS_CANCEL, 0), IFNULL(p.lg_PREENGISTREMENT_ANNULE_ID, ''), p.int_PRICE FROM t_preenregistrement p"
    + ' WHERE p.lg_USER_ID IN (' + liste(ids) + ") AND p.dt_CREATED >= '" + DEBUT + "'").split(/\r?\n/).filter(Boolean).map((l) => { const [id, u, st, an, orig, prix] = l.split('\t');
    return { id, u, st, annulee: an === '1', annulation: !!orig, prix: Number(prix) }; });
  const vus = new Set(ventes.map((v) => v.venteId).filter(Boolean));
  const ouvertesIds = new Set(o.ouvertes.map((x) => x.venteId));
  const orphelines = ventesBase.filter((v) => !v.annulation && !vus.has(v.id) && !ouvertesIds.has(v.id));
  const enCoursRestantes = ventesBase.filter((v) => !v.annulation && v.st !== 'is_Closed' && v.prix !== 0 && ventes.some((x) => x.venteId === v.id && x.succes));
  const fermees = ventesBase.filter((v) => v.st === 'is_Closed' && !v.annulation);
  const reussies = ventes.filter((v) => v.succes && v.venteId);
  crit('2. Aucune vente en double : chaque vente en base des comptes de l\'essai correspond a une vente jouee ; ventes encaissees ecran = base (' + reussies.length + ')',
    orphelines.length === 0 && enCoursRestantes.length === 0 && reussies.every((v) => fermees.some((x) => x.id === v.venteId)),
    'en base sans vente jouee ' + orphelines.length + ' ' + JSON.stringify(orphelines.slice(0, 4)) + ' ; encaissees restees ouvertes ' + enCoursRestantes.length
    + ' ; base fermees ' + fermees.length + ' ; wifi ' + JSON.stringify(res.wifi));
  const fermeesIds = liste(fermees.map((v) => v.id));
  const mvtParVente = q("SELECT pkey, COUNT(*) FROM mvttransaction WHERE pkey IN (" + fermeesIds + ") GROUP BY pkey HAVING COUNT(*) <> 1").split(/\r?\n/).filter(Boolean);
  const sansMvt = fermees.length ? Number(q('SELECT COUNT(*) FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID IN (' + fermeesIds + ') AND NOT EXISTS (SELECT 1 FROM mvttransaction m WHERE m.pkey = p.lg_PREENREGISTREMENT_ID)')) : 0;
  const hmvtDouble = q('SELECT h.lg_PREENREGISTREMENT_DETAIL_ID, COUNT(*) FROM hmvtproduit h JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_DETAIL_ID = h.lg_PREENREGISTREMENT_DETAIL_ID'
    + ' WHERE d.lg_PREENREGISTREMENT_ID IN (' + fermeesIds + ') GROUP BY h.lg_PREENREGISTREMENT_DETAIL_ID, h.typeMvt HAVING COUNT(*) > 1').split(/\r?\n/).filter(Boolean);
  const reglDouble = q('SELECT vente_id, COUNT(*) FROM vente_reglement WHERE vente_id IN (' + fermeesIds + ') GROUP BY vente_id HAVING COUNT(*) > 1').split(/\r?\n/).filter(Boolean);
  const recDouble = q('SELECT str_REF_FACTURE, COUNT(*) FROM t_recettes WHERE str_REF_FACTURE IN (' + fermeesIds + ') GROUP BY str_REF_FACTURE HAVING COUNT(*) > 1').split(/\r?\n/).filter(Boolean);
  crit('4. Mouvements : une transaction de caisse par vente encaissee, au plus un mouvement de stock par ligne et par type, une recette et un reglement par vente',
    mvtParVente.length === 0 && sansMvt === 0 && hmvtDouble.length === 0 && reglDouble.length === 0 && recDouble.length === 0,
    'transactions <> 1 : ' + mvtParVente.slice(0, 4).join(' | ') + ' ; sans transaction ' + sansMvt + ' ; stock en double ' + hmvtDouble.slice(0, 4).join(' | ')
    + ' ; reglements en double ' + reglDouble.slice(0, 4).join(' | ') + ' ; recettes en double ' + recDouble.slice(0, 4).join(' | '));

  /* ---------- 3. rapprochement d'un echantillon de tickets avec la base ---------- */
  res.rapprochement = rapprocher(o, ok1, ticketsDe);
  crit('3. Rapprochement de ' + res.rapprochement.n + ' tickets (types ' + JSON.stringify(res.rapprochement.parType) + ') avec la vente en base : lignes, montants, parts des organismes, monnaie rendue',
    res.rapprochement.n >= Math.min(o.ECHANTILLON, ok1.length) && res.rapprochement.ecarts.length === 0, JSON.stringify(res.rapprochement.ecarts.slice(0, 6)));

  /* ---------- 4. bilan des stocks ---------- */
  const tous = o.etat.produits.map((x) => [x, null]).concat(o.etat.produitsAvoir.map((x) => [x, 2]));
  const stockPose = (x, avoir) => (avoir !== null ? avoir : Number(process.env.STOCK_POSE || 5000));
  const sert = {};
  q('SELECT d.lg_FAMILLE_ID, SUM(d.int_QUANTITY_SERVED) FROM t_preenregistrement_detail d JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID'
    + ' WHERE p.lg_USER_ID IN (' + liste(ids) + ") AND p.dt_CREATED >= '" + DEBUT + "' AND p.str_STATUT = 'is_Closed' AND IFNULL(p.b_IS_CANCEL, 0) = 0 AND IFNULL(p.lg_PREENGISTREMENT_ANNULE_ID, '') = ''"
    + ' GROUP BY d.lg_FAMILLE_ID').split(/\r?\n/).filter(Boolean).forEach((l) => { const [f, n] = l.split('\t'); sert[f] = Number(n); });
  const entre = {};
  q("SELECT d.lg_FAMILLE_ID, SUM(d.int_QTE_CMDE + IFNULL(d.int_QTE_UG, 0)) FROM t_bon_livraison_detail d JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = d.lg_BON_LIVRAISON_ID"
    + " WHERE b.lg_BON_LIVRAISON_ID LIKE 'ZZPIC-BL-%' AND b.str_STATUT = 'is_Closed' GROUP BY d.lg_FAMILLE_ID").split(/\r?\n/).filter(Boolean).forEach((l) => { const [f, n] = l.split('\t'); entre[f] = Number(n); });
  const mvts = {};
  q("SELECT h.lg_FAMILLE_ID, IFNULL(SUM(h.qteMvt), 0), COUNT(*), IFNULL(MAX(h.qteDebut + 0), 0) FROM hmvtproduit h WHERE h.lg_FAMILLE_ID IN (" + liste(tous.map(([x]) => x.id)) + ") AND h.createdAt >= '" + DEBUT + "' GROUP BY h.lg_FAMILLE_ID")
    .split(/\r?\n/).filter(Boolean).forEach((l) => { const [f, s, n] = l.split('\t'); mvts[f] = { somme: Number(s), n: Number(n) }; });
  const stocks = {};
  q("SELECT lg_FAMILLE_ID, int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '1' AND lg_FAMILLE_ID IN (" + liste(tous.map(([x]) => x.id)) + ')').split(/\r?\n/).filter(Boolean)
    .forEach((l) => { const [f, n] = l.split('\t'); stocks[f] = Number(n); });
  const ecartsStock = [];
  res.stocks = tous.map(([x, avoir]) => {
    const s0 = stockPose(x, avoir), servi = sert[x.id] || 0, recu = entre[x.id] || 0, actuel = stocks[x.id];
    const attendu = s0 - servi + recu;
    const l = { cip: x.cip, s0, servi, recu, attendu, actuel, mouvements: mvts[x.id] || { somme: 0, n: 0 } };
    if (actuel !== attendu) { ecartsStock.push(l); }
    return l;
  });
  crit('4. Bilan des stocks : stock de chaque produit = stock pose - quantites servies (ventes non annulees) + entrees de BL (' + tous.length + ' produits, BL entres ' + bls.filter((b) => b.entre).length + ')',
    ecartsStock.length === 0, JSON.stringify(ecartsStock.slice(0, 6)));
  res.pdf = pdfs;
  res.gestes = {};
  gestes.forEach((g) => { (res.gestes[g.nom] = res.gestes[g.nom] || []).push(g.ms); });
  Object.keys(res.gestes).forEach((k) => { res.gestes[k] = resumer(res.gestes[k]); });
  const pdfLent = Object.entries(res.gestes).filter(([k, v]) => /PDF/.test(k) && v.max > PLAFOND.pdf);
  const blLent = Object.entries(res.gestes).filter(([k, v]) => /BL : entree/.test(k) && v.max > PLAFOND.bl);
  crit('1. Editions et entrees de BL pendant le pic : PDF servi en <= ' + PLAFOND.pdf + ' ms, entree de BL en <= ' + PLAFOND.bl + ' ms',
    pdfLent.length === 0 && blLent.length === 0 && pdfs.every((x) => x.http < 400 && x.estPdf), JSON.stringify(Object.fromEntries(Object.entries(res.gestes).filter(([k]) => /PDF|BL : entree/.test(k)))));
  /* temps de reponse par type de requete (tous postes) */
  res.requetes = Object.entries(o.requetes).map(([k, v]) => Object.assign({ type: k }, resumer(v.map((x) => x[0])), { serveurD9: quantile(v.map((x) => x[1]).filter((x) => x !== null), 0.9) }))
    .sort((a, b) => (b.d9 || 0) - (a.d9 || 0));
  const lentes = res.requetes.filter((r) => r.n >= 5 && r.d9 > PLAFOND.requeteD9);
  crit('1. Temps de reponse : aucun type de requete frequent (>= 5 appels) au-dessus de ' + PLAFOND.requeteD9 + ' ms au 9e decile', lentes.length === 0, JSON.stringify(lentes.slice(0, 6)));
  return res;
}

/* rapprochement : ticket capte (construit par le serveur a l'impression) = vente en base */
function rapprocher(o, reussies, ticketsDe) {
  const { q, L } = o;
  const parType = {};
  const choisis = [];
  /* echantillon reparti sur les types, puis complete */
  const types = [...new Set(reussies.map((v) => v.type))];
  for (let k = 0; choisis.length < Math.min(o.ECHANTILLON, reussies.length) && k < reussies.length; k++) {
    const t = types[k % types.length];
    const v = reussies.filter((x) => x.type === t && !choisis.includes(x))[Math.floor(k / types.length)] || reussies.find((x) => !choisis.includes(x));
    if (v && !choisis.includes(v)) { choisis.push(v); }
  }
  const ecarts = [];
  const vus = [];
  choisis.forEach((v) => {
    const t = (ticketsDe.get(v.venteId) || [])[0];
    if (!t || !t.documents || !t.documents.length) { ecarts.push({ vente: v.venteId, type: v.type, quoi: 'ticket sans document' }); return; }
    parType[v.type] = (parType[v.type] || 0) + 1;
    const docs = t.documents.map((d) => L.lireTicket(d));
    const base = q("SELECT CONCAT_WS('|', p.int_PRICE, IFNULL(p.int_PRICE_REMISE, 0), IFNULL(p.int_CUST_PART, 0), p.lg_TYPE_VENTE_ID) FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '" + v.venteId + "'").split('|').map(Number);
    const [prix, remise, partClient] = base;
    const lignesBase = q("SELECT d.int_QUANTITY, d.int_QUANTITY_SERVED, d.int_PRICE FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = '" + v.venteId + "'")
      .split(/\r?\n/).filter(Boolean).map((l) => l.split('\t').map(Number));
    const tps = q("SELECT t.int_PRICE, t.int_PERCENT FROM t_preenregistrement_compte_client_tiers_payent t WHERE t.lg_PREENREGISTREMENT_ID = '" + v.venteId + "' ORDER BY t.int_PERCENT DESC")
      .split(/\r?\n/).filter(Boolean).map((l) => l.split('\t').map(Number));
    const regl = q("SELECT IFNULL(SUM(montant), 0), IFNULL(SUM(montant_verse), 0) FROM vente_reglement WHERE vente_id = '" + v.venteId + "'").split('\t').map(Number);
    const tm = q("SELECT IFNULL(SUM(montant_initial), 0) FROM ticket_monnaie WHERE vente_origine_id = '" + v.venteId + "'");
    /* lignes : le ticket client (premier document) porte chaque ligne (quantite, montant) */
    const articles = docs[0].articles;
    const cleBase = lignesBase.map(([qd, qs, mt]) => mt).sort((a, b) => a - b).join(',');
    const cleTicket = articles.map((a) => a.montant).sort((a, b) => a - b).join(',');
    const qBase = lignesBase.map(([qd, qs]) => qd + '/' + qs).sort().join(',');
    const qTicket = articles.map((a) => a.quantite).sort().join(',');
    const e = { vente: v.venteId, type: v.type, poste: v.poste };
    if (cleBase !== cleTicket) { ecarts.push(Object.assign({ quoi: 'montants des lignes', base: cleBase, ticket: cleTicket }, e)); }
    if (!articles.every((a) => lignesBase.some(([qd, qs]) => a.quantite === qd || a.quantite === qs))) { ecarts.push(Object.assign({ quoi: 'quantites', base: qBase, ticket: qTicket }, e)); }
    /* net a payer imprime = part client en base (arrondie a 5 F au plus) */
    const netBase = v.type === 'assurance' ? partClient : prix - remise;
    if (docs[0].net === null || Math.abs(docs[0].net - netBase) > 5) { ecarts.push(Object.assign({ quoi: 'net a payer', base: netBase, ticket: docs[0].net, ecran: v.net }, e)); }
    if (v.net !== undefined && v.net !== null && Math.abs(v.net - netBase) > 5) { ecarts.push(Object.assign({ quoi: 'net ecran / base', base: netBase, ecran: v.net }, e)); }
    /* parts des organismes : chaque part en base figure sur les tickets */
    if (v.type === 'assurance') {
      const nombres = new Set([].concat(...docs.map((d) => [].concat(Object.values(d.paires).map((x) => L.chiffres(x)), ...d.articles.map((a) => a.credits.map((c) => c.part)), d.totaux.map((x) => x.valeur)))));
      const sommeCredits = (taux) => docs.reduce((s, d) => s + d.articles.reduce((s2, a) => s2 + a.credits.filter((c) => c.taux === taux).reduce((s3, c) => s3 + c.part, 0), 0), 0);
      tps.forEach(([part, taux]) => { if (!nombres.has(part) && sommeCredits(taux) !== part) { ecarts.push(Object.assign({ quoi: 'part organisme ' + taux + ' %', base: part, ticket: [...nombres].slice(0, 20) }, e)); } });
      if (tps.length < 2) { ecarts.push(Object.assign({ quoi: 'organismes en base', base: tps.length }, e)); }
    }
    /* monnaie rendue : imprimee = verse - du en base = montant tendu - net a l'ecran (moins le ticket monnaie garde) */
    const cleMonnaie = Object.keys(docs[0].paires).find((k) => /monnaie rendue|rendu/i.test(k));
    const monnaieBase = regl[1] ? regl[1] - regl[0] - Number(tm) : null;
    if (v.tendu !== undefined && v.net !== undefined && v.tendu > v.net && cleMonnaie) {
      const imprime = L.chiffres(docs[0].paires[cleMonnaie]);
      if (monnaieBase !== null && imprime !== monnaieBase) { ecarts.push(Object.assign({ quoi: 'monnaie rendue', ticket: imprime, base: monnaieBase, tendu: v.tendu, net: v.net, ticketMonnaie: Number(tm) }, e)); }
    }
    if (v.ticketMonnaie && Number(tm) <= 0) { ecarts.push(Object.assign({ quoi: 'ticket monnaie absent en base' }, e)); }
    vus.push({ vente: v.venteId, type: v.type, lignes: articles.length, net: docs[0].net, documents: docs.length });
  });
  return { n: vus.length, parType, ecarts, vus };
}

module.exports = { analyser, pente };
