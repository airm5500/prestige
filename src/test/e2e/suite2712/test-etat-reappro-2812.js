/* 28/12, point 1 : ETAT DE REAPPRO d'un bon entre en stock, et delai d'affichage des anciennes impressions.
 *
 * Bon reel de la base, avec UG si possible (lecture seule, rien n'est ecrit). Rapprochement ligne par ligne :
 * base = ancien etat = feuille de rangement par emplacement (modele retenu le 28/12) ; totaux HT, TVA, TTC.
 * Cas : bon avec UG et ecart, gros bon (plusieurs pages), bon inconnu.
 * 30/12 : une ligne par produit, polices reduites ; second classement « par ordre alphabetique » (?tri=alphabetique) :
 * memes lignes et memes montants, code emplacement sur la ligne, aucun titre d'emplacement, moins de pages.
 * Delai : le modele des anciennes impressions n'est plus recompile a chaque clic (plafond DELAI_MAX, 1500 ms, sur la
 * mediane de cinq impressions a la suite).
 */
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const A = require('../audits/commun');
const { ok, q } = A;
const { fichierEdition } = require('../support/editions');
const SORTIE = process.env.PDF_SORTIE || '';
/* le poste d'essai ecrit les PDF de tous les domaines dans un seul dossier : c'est le fichier qui fait foi */
const existe = (r) => /\.pdf$/.test(r.u) && fs.existsSync(fichierEdition(r.u)) && fs.statSync(fichierEdition(r.u)).size > 1500;
const brut = (f) => execFileSync('pdftotext', ['-enc', 'UTF-8', '-raw', f, '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).replace(/[\u00a0\u202f]/g, ' ');
/* repere « CIP » devant le code de chaque ligne ; en ordre alphabetique le code emplacement ouvre la ligne : note « code » */
const marquer = (t, L) => { const c = new Set(L.map((l) => l.cip)); return t.split(/\r?\n/).map((li) => { const m = li.split(' '); return c.has(m[0]) ? 'CIP ' + li : c.has(m[1]) ? 'CIP ' + m[1] + ' «' + m[0] + '» ' + m.slice(2).join(' ') : li; }).join('\n'); };
/* une ligne : nom (sur une ou deux lignes de texte), commande / recu, UG, stock avant / apres, prix et montant */
const ligne = (l, empl) => new RegExp('CIP ' + l.cip + (empl ? ' «' + (l.empl || 'Sans') + '»' : '') + '\\s[\\s\\S]{0,75}?\\s' + l.v[0] + ' / ' + l.v[1] + (l.v[2] ? '\\s+' + l.v[2] : '') + '\\s+' + l.v[3] + ' / ' + l.v[4] + '\\s+' + l.v.slice(5).map(nb).join('\\s+') + '\\s');
const n = (s) => Number(String(s).replace(/[^\d-]/g, ''));
const nb = (v) => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '[ .,]?');
const BON = "SELECT b.lg_BON_LIVRAISON_ID FROM t_bon_livraison b JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID WHERE b.str_STATUT = 'is_Closed' AND d.str_STATUT = 'is_Closed' AND b.lg_USER_ID IS NOT NULL AND d.dt_CREATED >= NOW() - INTERVAL 24 MONTH GROUP BY b.lg_BON_LIVRAISON_ID HAVING ";
const lignesBase = (id) => q("SELECT CONCAT_WS('|', f.int_CIP, d.int_QTE_CMDE, d.int_QTE_RECUE - IFNULL(d.int_QTE_UG, 0), IFNULL(d.int_QTE_UG, 0), IFNULL(m.qteDebut, d.int_INITSTOCK), IFNULL(m.qteFinale, d.int_INITSTOCK + d.int_QTE_RECUE), d.int_PAF, d.int_PRIX_VENTE, (d.int_QTE_RECUE - IFNULL(d.int_QTE_UG, 0)) * d.int_PAF, IFNULL(z.str_CODE, ''))"
  + " FROM t_bon_livraison_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID LEFT JOIN hmvtproduit m ON m.pkey = d.lg_BON_LIVRAISON_DETAIL AND m.typeMvt = '01'" + ' LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID'
  + " WHERE d.lg_BON_LIVRAISON_ID = '" + id + "'").split(/\r?\n/).filter(Boolean).map((l) => { const c = l.split('|'); return { cip: c[0], v: c.slice(1, 9).map(Number), empl: c[9] }; });
(async () => {
  const { b, p } = await A.connecter();
  try {
    const ouvrir = async (u) => { const t = Date.now(); const r = await p.evaluate(async (x) => { const f = await fetch(x); return { s: f.status, u: f.url, t: f.headers.get('content-type') || '', c: (await f.arrayBuffer()).byteLength }; }, u); r.ms = Date.now() - t; return r; };
    const petit = q(BON + 'COUNT(*) BETWEEN 25 AND 70 ORDER BY SUM(IFNULL(d.int_QTE_UG, 0) > 0) DESC, COUNT(*) DESC, b.lg_BON_LIVRAISON_ID LIMIT 1');
    const gros = q(BON + 'COUNT(*) > 150 ORDER BY COUNT(*) DESC LIMIT 1');
    for (const [nom, id] of [['bon avec UG', petit], ['gros bon', gros]]) {
      if (!id) { ok(nom + ' : trouvé dans la base', false); continue; }
      const L = lignesBase(id), tot = q("SELECT CONCAT_WS('|', int_MHT, int_TVA, int_HTTC, str_REF_LIVRAISON) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '" + id + "'").split('|');
      const vieux = '../webservices/commandemanagement/bonlivraison/ws_generate_pdf.jsp?lg_BON_LIVRAISON_ID=' + id, t = [];
      let r; for (let i = 0; i < 6; i++) { r = await ouvrir(vieux); t.push(r.ms); }
      const med = t.slice(1).sort((x, y) => x - y)[2];
      const max = Number(process.env.DELAI_MAX || 1500);
      ok(nom + ' (' + L.length + ' lignes) : ancienne impression, délai médian ' + med + ' ms (plafond ' + max + ')', existe(r) && med <= max, t.join(', '));
      if (process.env.MESURE) { continue; }
      const pdf = {};
      for (const [m, u] of [['B', ''], ['A', '?tri=alphabetique']]) {
        const x = [await ouvrir('../api/v1/editions/entree-stock/' + id + u), await ouvrir('../api/v1/editions/entree-stock/' + id + u)];
        ok(nom + (m === 'A' ? ', ordre alphabétique' : ', feuille de rangement') + ' : PDF ouvert, délai ' + x[1].ms + ' ms (plafond ' + max + ')', existe(x[1]) && x[1].ms <= max, x.map((y) => y.ms + ' ' + y.t + ' ' + y.s).join(' / '));
        const f = fichierEdition(x[1].u); pdf[m] = marquer(brut(f), L); if (SORTIE) { fs.copyFileSync(f, path.join(SORTIE, 'reappro-' + m + '-' + (id === petit ? 'petit' : 'gros') + '.pdf')); }
      }
      const compter = (txt, motif) => L.filter((l) => motif(l).test(txt)).length;
      /* ce que l'ancien etat imprime : sa vue. Lu ici et non dans son PDF, car sur le poste d'essai les anciennes pages
         ouvrent la base de la configuration, pas celle du domaine */
      const vue = q("SELECT CONCAT_WS('|', int_CIP, int_QTE_CMDE, int_QTE_RECUE - int_QTE_UG, int_QTE_UG, int_PAF, int_PRIX_VENTE, int_VALEUR_ACHAT) FROM v_entree_stock WHERE lg_BON_LIVRAISON_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '1'").split(/\r?\n/).filter(Boolean).sort();
      const nouv = L.map((l) => [l.cip, ...l.v.slice(0, 3), ...l.v.slice(5)].join('|')).sort();
      ok(nom + ' : mêmes lignes, quantités, prix et montants que l\'ancien état', JSON.stringify(vue) === JSON.stringify(nouv), vue.length + ' / ' + nouv.length);
      const bCip = compter(pdf.B, (l) => new RegExp('CIP ' + l.cip + '\\b'));
      const bVal = L.filter((l) => ligne(l, false).test(pdf.B)).length;
      ok(nom + ', feuille de rangement : chaque produit et ses quantités = base', bCip === L.length && bVal === L.length, bCip + ' et ' + bVal + '/' + L.length);
      const empl = new Set(L.map((l) => l.empl)).size, entetes = (pdf.B.match(/produit\(s\)\s+·/g) || []).length;
      ok(nom + ', feuille de rangement : un titre par emplacement', entetes === empl, entetes + ' / ' + empl);
      /* ordre de rangement : titres et produits lus dans l'ordre de la feuille = classement de la base */
      const ordre = q("SELECT CONCAT_WS('|', f.int_CIP, IFNULL(z.str_CODE, '')) FROM t_bon_livraison_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID WHERE d.lg_BON_LIVRAISON_ID = '" + id + "' ORDER BY IFNULL(z.str_CODE, '') = '', z.str_CODE, f.str_DESCRIPTION, f.int_CIP").split(/\r?\n/);
      let titre = ''; const lus = [];
      for (const li of pdf.B.split(/\r?\n/)) { if (/produit\(s\)\s+·/.test(li)) { titre = li; } const c = li.match(/^CIP (?!Produit)(\S+)/); if (c) { lus.push([c[1], titre]); } }
      const mal = ordre.filter((o, i) => { const [cip, z] = o.split('|'); return !lus[i] || lus[i][0] !== cip || (z && !lus[i][1].includes(z)); });
      ok(nom + ', feuille de rangement : chaque produit sous son emplacement, dans l\'ordre', lus.length === ordre.length && !mal.length, lus.length + '/' + ordre.length + ' ' + mal.slice(0, 3).join(' ; ') + ' ' + titre);
      const boites = [...pdf.B.matchAll(/([\d ]+) boîte\(s\)/g)].reduce((s, x) => s + n(x[1]), 0), recu = L.reduce((s, l) => s + l.v[1] + l.v[2], 0);
      ok(nom + ', feuille de rangement : somme des boîtes à ranger = reçu + UG', boites === recu, boites + ' / ' + recu);
      const nPages = (t) => Math.max(...[...t.matchAll(/Page (\d+)/g)].map((x) => Number(x[1])));
      const aVal = L.filter((l) => ligne(l, true).test(pdf.A)).length;
      ok(nom + ', ordre alphabétique : chaque produit, son emplacement et ses quantités = base', aVal === L.length, aVal + '/' + L.length);
      const alpha = q("SELECT f.int_CIP FROM t_bon_livraison_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_BON_LIVRAISON_ID = '" + id + "' ORDER BY f.str_DESCRIPTION, f.int_CIP").split(/\r?\n/);
      const luA = [...pdf.A.matchAll(/^CIP (?!Produit)(\S+)/gm)].map((x) => x[1]);
      ok(nom + ', ordre alphabétique : ordre des noms, aucun titre d\'emplacement', JSON.stringify(alpha) === JSON.stringify(luA) && !/produit\(s\)\s+·/.test(pdf.A), luA.length + '/' + alpha.length);
      ok(nom + ', ordre alphabétique : au moins 50 produits par page pleine, jamais plus de pages que par emplacement', nPages(pdf.A) >= 1 && nPages(pdf.A) <= Math.ceil((L.length + 16) / 50) && nPages(pdf.A) <= nPages(pdf.B), nPages(pdf.A) + ' page(s), par emplacement ' + nPages(pdf.B));
      /* noms entiers : un nom long passe a la ligne, il n'est jamais coupe */
      const noms = q("SELECT DISTINCT f.str_DESCRIPTION FROM t_bon_livraison_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_BON_LIVRAISON_ID = '" + id + "'").split(/\r?\n/);
      const serre = (t) => t.replace(/\s+/g, '');
      for (const m of ['B', 'A']) { const x = serre(pdf[m]), coupes = noms.filter((v) => !x.includes(serre(v)));
        ok(nom + (m === 'A' ? ', ordre alphabétique' : ', feuille de rangement') + ' : aucun nom de produit coupé', !coupes.length, coupes.length + ' coupé(s) : ' + coupes.slice(0, 4).join(' ; ')); }
      ok(nom + ' : colonnes demandées le 30/12, « Pointage » après le stock, ni « À ranger » ni « Écart »', ['A', 'B'].every((m) => /Stock av\.\/ap\.\s+Pointage\s+Achat/.test(pdf[m]) && !/ranger|Écart/.test(pdf[m])) && /Empl\.\s+CIP\s+Produit/.test(pdf.A));
      ok(nom + ' : ligne de signature imprimée, dernière page numérotée', ['A', 'B'].every((m) => /Rangé par : [\s\S]*Contrôlé par : /.test(pdf[m]) && nPages(pdf[m]) === Number((pdf[m].match(/Page 1 ?\/ ?(\d+)/) || [])[1])), nPages(pdf.A) + ' / ' + nPages(pdf.B));
      const dateDe = (t) => (t.match(/ENTRÉE EN STOCK LE\s+(\S+ \S+)/) || [])[1];
      ok(nom + ' : même date d\'entrée dans les deux classements', !!dateDe(pdf.A) && dateDe(pdf.A) === dateDe(pdf.B), dateDe(pdf.A) + ' / ' + dateDe(pdf.B));
      const somme = L.reduce((s, l) => s + l.v[7], 0);
      for (const m of ['B', 'A']) {
        const manque = [['Montant HT (F CFA)', tot[0]], ['TVA (F CFA)', tot[1]], ['Montant TTC (F CFA)', tot[2]], ['Total des lignes', somme]].filter(([k, v]) => !new RegExp(k.replace(/[()]/g, '\\$&') + '\\s+' + nb(v) + '(\\s|$)', 'm').test(pdf[m])).map((x) => x.join(' '));
        ok(nom + (m === 'A' ? ', ordre alphabétique' : ', feuille de rangement') + ' : HT, TVA, TTC, total des lignes et n° du bon = base', !manque.length && pdf[m].includes(tot[3]), manque.join(', '));
      }
    }
    /* bon dont les lignes n'ont pas toutes la meme minute d'entree : la date ne depend pas de la premiere ligne imprimee */
    const deuxDates = q("SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison_detail WHERE str_STATUT = 'is_Closed' GROUP BY 1 HAVING DATE_FORMAT(MIN(dt_UPDATED), '%Y%m%d%H%i') <> DATE_FORMAT(MAX(dt_UPDATED), '%Y%m%d%H%i') ORDER BY MAX(dt_UPDATED) DESC LIMIT 60").split(/\r?\n/).filter(Boolean);
    const faux = [];
    for (const id of deuxDates) { const lue = [];
      for (const t of ['', '?tri=alphabetique']) { const x = await ouvrir('../api/v1/editions/entree-stock/' + id + t); lue.push((brut(fichierEdition(x.u)).match(/ENTRÉE EN STOCK LE\s+(\S+ \S+)/) || [])[1]); }
      const attendue = q("SELECT DATE_FORMAT(MAX(dt_UPDATED), '%d/%m/%Y %H:%i') FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '" + id + "'");
      if (lue.some((v) => v !== attendue)) { faux.push(lue.join(' et ') + ', base ' + attendue); } }
    ok('Date d\'entrée = dernière ligne entrée du bon, dans les deux classements', deuxDates.length > 0 && !faux.length, deuxDates.length + ' bon(s) ; faux : ' + faux.length + ' ' + faux.slice(0, 2).join(' ; '));
    if (!process.env.MESURE) {
      const x = await ouvrir('../api/v1/editions/entree-stock/ZZE2E-INCONNU');
      ok('Bon inconnu : message, pas de PDF', !/\.pdf$/.test(x.u) && x.s === 404, JSON.stringify(x));
    }
  } catch (e) { ok('Parcours sans exception', false, e.stack); } finally { await b.close(); process.exit(A.bilan() ? 1 : 0); }
})();
