/* LENTEUR DE L'OUVERTURE DU « JOURNAL DES VENTES EN SAISIE » (29/11).
 *
 * Avant : chaque ouverture et chaque recherche relisait TOUT le journal et recalculait l'empreinte de chaque ligne.
 * Après : un point de contrôle (dernière ligne vérifiée, son empreinte, date du dernier contrôle complet) ;
 * l'ouverture ne vérifie que les lignes de la période affichée et celles écrites depuis le point de contrôle ;
 * le bouton « Contrôle complet » (confirmation dans le bouton) relit tout.
 *
 * Banc : 3 ans de journal (environ 600 000 lignes chaînées, 550 gestes par jour), écrits à la suite de la vraie
 * chaîne, puis retirés. Vrai chemin : connexion par le formulaire, menu du volet, boutons cliqués.
 *
 *  1. Première ouverture (aucun point de contrôle) : relit tout, sous le plafond large.
 *  2. « Contrôle complet » : 1er clic = demande de confirmation dans le bouton, rien n'est relu ; 2e clic = contrôle,
 *     sous son plafond ; l'en-tête le dit ; le point de contrôle en base = dernière ligne.
 *  3. Réouverture par le menu : sous le PLAFOND D'OUVERTURE (le test qui échoue sur l'ancien code).
 *  4. Une journée d'activité ajoutée (jusqu'à 1 300 gestes du jour) : réouverture sous le plafond ; le point de contrôle avance.
 *  5. Rapprochement : en-tête de l'écran = dernière ligne du CSV = sous-titre du PDF = base (état, nombre de lignes
 *     contrôlées, date du contrôle complet).
 *  6. Ruptures (une à la fois, remise en état après chacune) :
 *     a. ligne de la période retouchée : l'ouverture la désigne ;
 *     b. ligne écrite après le point de contrôle, hors période : l'ouverture la désigne ;
 *     c. ligne ancienne retouchée (avant le point de contrôle, hors période) : le contrôle complet la désigne ;
 *     d. ligne ancienne retirée : le contrôle complet désigne la suivante ;
 *     e. ligne du point de contrôle retouchée : l'ouverture la désigne ;
 *     après une rupture, le point de contrôle est effacé ; remise en état : intacte.
 *  7. Bilan : journal et point de contrôle comme avant le test ; aucune erreur JavaScript.
 */
const C = require('../ligne-comptant/commun');
const { chromium, A, vues } = C;
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('./journal-saisie-banc');
const ENV_E2E = A.ENV_E2E;

const PLAFOND_OUVERTURE_MS = Number(process.env.PLAFOND_OUVERTURE_MS || 2500);
const PLAFOND_COMPLET_MS = Number(process.env.PLAFOND_COMPLET_MS || 60000);
const PLAFOND_PREMIERE_MS = Number(process.env.PLAFOND_PREMIERE_MS || 120000);
const PLAFOND_PDF_MS = 5000;
const PAR_JOUR = Number(process.env.BANC_PAR_JOUR || 550);
const ANNEES = Number(process.env.BANC_ANNEES || 3);

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); return !!c; }
const mariadb = (sql) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'],
  { input: sql, encoding: 'utf8', maxBuffer: 1 << 28 }).replace(/\r\n/g, '\n').trim();
const q = mariadb;
const textePdf = (f) => execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8', maxBuffer: 1 << 26 });

const TABLE_POINT = q("SHOW TABLES LIKE 'vente_journal_controle'") !== '';
const J0 = Number(q('SELECT IFNULL(MAX(id), 0) FROM vente_journal_saisie'));
const N0 = q('SELECT COUNT(*) FROM vente_journal_saisie');
const E0 = J0 ? q('SELECT empreinte FROM vente_journal_saisie WHERE id = ' + J0) : B.ORIGINE;
const POINT0 = TABLE_POINT ? q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', cle, dernier_id, empreinte, lignes, IFNULL(complet_le, '-'))), '') FROM vente_journal_controle") : '';
const point = () => (TABLE_POINT ? q("SELECT IFNULL(MAX(CONCAT_WS('|', dernier_id, empreinte, lignes, IFNULL(DATE_FORMAT(complet_le, '%d/%m/%Y %H:%i'), '-'))), '') FROM vente_journal_controle WHERE cle = 'CHAINE'") : '');

/* lignes deja presentes : mises de cote le temps du test, remises a l'identique a la fin (un banc antidate ecrit
   derriere des lignes du jour ferait une periode « du jour » couvrant tout le journal, ce qui n'arrive pas en vrai :
   les identifiants suivent le temps). Une sauvegarde laissee par un lancement interrompu est gardee. */
q('CREATE TABLE IF NOT EXISTS vjs_sauve2911l AS SELECT * FROM vente_journal_saisie WHERE id <= ' + J0);

function retirerBanc(fin) {
  /* journal vide avant le test : TRUNCATE (rend la place disque, aucune annulation a garder) ; sinon par paquets
     valides un a un, pour que le journal d'annulation d'InnoDB ne grossisse pas d'un coup */
  if (J0 === 0) {
    q('TRUNCATE TABLE vente_journal_saisie');
  } else {
    while (Number(q('SELECT COUNT(*) FROM (SELECT id FROM vente_journal_saisie WHERE id > ' + J0 + ' LIMIT 1) x')) > 0) {
      q('DELETE FROM vente_journal_saisie WHERE id > ' + J0 + ' ORDER BY id DESC LIMIT 20000');
    }
    q('DELETE FROM vente_journal_saisie WHERE id <= ' + J0 + (fin ? '; INSERT INTO vente_journal_saisie SELECT * FROM vjs_sauve2911l' : ''));
    q('ALTER TABLE vente_journal_saisie AUTO_INCREMENT = ' + (J0 + 1));
  }
  if (TABLE_POINT) {
    q('DELETE FROM vente_journal_controle;');
    if (POINT0) {
      POINT0.split(',').forEach((l) => { const [cle, id, emp, n, le] = l.split('|');
        q(`INSERT INTO vente_journal_controle (cle, dernier_id, empreinte, lignes, complet_le, maj_le) VALUES ('${cle}', ${id}, '${emp}', ${n}, ${le === '-' ? 'NULL' : "'" + le + "'"}, NOW())`); });
    }
  }
}

/* lignes ajoutees a la suite de la chaine du moment */
function ajouter(debut, fin, parJour, graine) {
  const id = Number(q('SELECT IFNULL(MAX(id), 0) FROM vente_journal_saisie'));
  const prec = id ? q('SELECT empreinte FROM vente_journal_saisie WHERE id = ' + id) : B.ORIGINE;
  const g = B.generer({ debut, fin, parJour, precedente: prec, graine });
  B.inserer(ENV_E2E, ENV_E2E.BASE, g.lignes);
  return g.lignes.length;
}

async function connecter() {
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const s = { b, ctx, p, erreurs: [] };
  p.on('pageerror', (e) => s.erreurs.push(String(e.message)));
  await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
  await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
    return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
  return s;
}
const chaine = (p) => p.evaluate(() => { const c = Ext.ComponentQuery.query('journalsaisievente #jsvChaine')[0]; return c && c.getEl() ? c.getEl().dom.textContent : ''; });

/* ouverture par le menu : temps du clic a l'en-tete de la chaine rempli */
async function ouvrir(s) {
  await s.p.evaluate(() => Ext.ComponentQuery.query('journalsaisievente').forEach((x) => x.up('tabpanel') ? x.up('tabpanel').remove(x) : x.destroy()));
  const t0 = Date.now();
  await C.ouvrirEcran(s.p, 'journalsaisievente');
  await s.p.waitForFunction(() => { const c = Ext.ComponentQuery.query('journalsaisievente #jsvChaine')[0];
    return c && c.getEl() && /intacte|ROMPUE/.test(c.getEl().dom.textContent); }, null, { timeout: PLAFOND_PREMIERE_MS + 60000 });
  return { ms: Date.now() - t0, texte: await chaine(s.p) };
}
/* « Rechercher » (meme periode) : temps du clic a l'en-tete mis a jour */
async function rechercher(s) {
  await s.p.evaluate(() => { Ext.ComponentQuery.query('journalsaisievente #jsvChaine')[0].update(''); });
  const t0 = Date.now();
  await vues.cliquer(s.p, 'journalsaisievente #jsvChercher');
  await s.p.waitForFunction(() => /intacte|ROMPUE/.test(Ext.ComponentQuery.query('journalsaisievente #jsvChaine')[0].getEl().dom.textContent), null, { timeout: PLAFOND_PREMIERE_MS + 60000 });
  return { ms: Date.now() - t0, texte: await chaine(s.p) };
}
/* « Controle complet » : deux clics ; rend le texte apres le 1er clic, la duree du 2e et l'en-tete */
async function controleComplet(s) {
  const existe = await s.p.evaluate(() => !!Ext.ComponentQuery.query('journalsaisievente #jsvControle')[0]);
  if (!existe) { return { absent: true }; }
  const lu0 = await s.p.evaluate(() => performance.getEntriesByType('resource').filter((e) => /controle-complet/.test(e.name)).length);
  await vues.cliquer(s.p, 'journalsaisievente #jsvControle');
  await s.p.waitForTimeout(400);
  const arme = await s.p.evaluate(() => Ext.ComponentQuery.query('journalsaisievente #jsvControle')[0].getText());
  const lu1 = await s.p.evaluate(() => performance.getEntriesByType('resource').filter((e) => /controle-complet/.test(e.name)).length);
  await s.p.evaluate(() => { Ext.ComponentQuery.query('journalsaisievente #jsvChaine')[0].update(''); });
  const t0 = Date.now();
  await vues.cliquer(s.p, 'journalsaisievente #jsvControle');
  await s.p.waitForFunction(() => /intacte|ROMPUE/.test(Ext.ComponentQuery.query('journalsaisievente #jsvChaine')[0].getEl().dom.textContent), null, { timeout: PLAFOND_COMPLET_MS + 60000 });
  return { arme, rienAuPremier: lu1 === lu0, ms: Date.now() - t0, texte: await chaine(s.p) };
}
const rompueA = (t) => (((t || '').match(/ROMPUE à la ligne n° (\d+)/) || [])[1] || '');
const nbControlees = (t) => ((t.replace(/[\s  ]/g, '').match(/\((\d+)lignescontr/) || [])[1] || '');
const dateComplet = (t) => ((t.match(/contrôle complet (?:du|le) (\d\d\/\d\d\/\d{4} (?:à )?\d\d[:h]\d\d)/) || [])[1] || '').replace(' à ', ' ').replace('h', ':');

(async () => {
  retirerBanc();
  let s = null;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-journal-lenteur-'));
  const mesures = {};
  try {
    /* banc : 3 ans jusqu'a hier, puis la journee en cours jusqu'a maintenant */
    const aujourdhui = new Date(); aujourdhui.setHours(0, 0, 0, 0);
    const debut = new Date(aujourdhui); debut.setFullYear(debut.getFullYear() - ANNEES);
    const t0 = Date.now();
    const nBanc = ajouter(debut, aujourdhui, PAR_JOUR, 2911) + ajouter(aujourdhui, new Date(Date.now() - 60000), 40, 2912);
    console.log('banc : ' + nBanc + ' lignes écrites en ' + Math.round((Date.now() - t0) / 1000) + ' s');
    if (TABLE_POINT) { q('DELETE FROM vente_journal_controle'); }

    s = await connecter();

    /* 1. premiere ouverture */
    const o1 = await ouvrir(s);
    mesures.premiere = o1.ms;
    ok('1. Première ouverture (aucun point de contrôle) : chaîne intacte, sous ' + PLAFOND_PREMIERE_MS + ' ms', /intacte/.test(o1.texte) && o1.ms < PLAFOND_PREMIERE_MS, o1.ms + ' ms ; ' + o1.texte);

    /* 2. controle complet */
    const c2 = await controleComplet(s);
    mesures.complet = c2.ms;
    ok('2. Bouton « Contrôle complet » présent', !c2.absent);
    if (!c2.absent) {
      ok('2. 1er clic : confirmation demandée dans le bouton, rien n\'est relu', /Confirmer/.test(c2.arme) && c2.rienAuPremier, c2.arme);
      const maxId = q('SELECT MAX(id) FROM vente_journal_saisie');
      ok('2. 2e clic : contrôle complet sous ' + PLAFOND_COMPLET_MS + ' ms ; en-tête « intacte », toutes les lignes contrôlées ; point de contrôle = dernière ligne',
        c2.ms < PLAFOND_COMPLET_MS && /intacte/.test(c2.texte) && /contrôle complet/.test(c2.texte) && nbControlees(c2.texte) === q('SELECT COUNT(*) FROM vente_journal_saisie')
        && point().split('|')[0] === maxId, c2.ms + ' ms ; ' + c2.texte + ' ; point ' + point());
    }

    /* 3. reouverture */
    const o3 = await ouvrir(s);
    mesures.ouverture = o3.ms;
    ok('3. Réouverture par le menu : chaîne intacte, sous ' + PLAFOND_OUVERTURE_MS + ' ms', /intacte/.test(o3.texte) && o3.ms < PLAFOND_OUVERTURE_MS, o3.ms + ' ms ; ' + o3.texte);
    const r3 = await rechercher(s);
    mesures.recherche = r3.ms;
    ok('3. « Rechercher » : sous ' + PLAFOND_OUVERTURE_MS + ' ms', /intacte/.test(r3.texte) && r3.ms < PLAFOND_OUVERTURE_MS, r3.ms + ' ms ; ' + r3.texte);

    /* 4. une journee d'activite de plus (lignes du jour) */
    /* gestes du jour, jamais dans le futur */
    const nJour = ajouter(aujourdhui, new Date(Date.now() - 30000), 1300, 2913);
    const o4 = await ouvrir(s);
    mesures.apresJournee = o4.ms;
    const maxId4 = q('SELECT MAX(id) FROM vente_journal_saisie');
    ok('4. ' + nJour + ' gestes ajoutés : réouverture intacte sous ' + PLAFOND_OUVERTURE_MS + ' ms ; le point de contrôle avance à la dernière ligne',
      /intacte/.test(o4.texte) && o4.ms < PLAFOND_OUVERTURE_MS && (!TABLE_POINT || point().split('|')[0] === maxId4), o4.ms + ' ms ; ' + o4.texte + ' ; point ' + point());

    /* 5. rapprochement ecran = CSV = PDF = base */
    const o5 = await ouvrir(s);
    const csv = await s.p.evaluate(async () => (await fetch('../api/v1/vente-saisie/journal/export')).text());
    const derniereCsv = csv.trim().split(/\r?\n/).pop();
    const attendrePdf = s.ctx.waitForEvent('response', { predicate: (r) => /journal\/pdf/.test(r.url()), timeout: 120000 }).catch(() => null);
    const tPdf0 = Date.now();
    await vues.cliquer(s.p, 'journalsaisievente #jsvImprimer');
    const repPdf = await attendrePdf;
    let corps = repPdf ? await repPdf.body().catch(() => Buffer.alloc(0)) : Buffer.alloc(0);
    const tPdf = Date.now() - tPdf0;
    /* PDF ouvert dans un onglet : le corps n'est pas toujours lisible par l'evenement ; meme adresse relue */
    if (repPdf && !corps.length) { corps = await (await s.ctx.request.get(repPdf.url())).body(); }
    const pagePdf = s.ctx.pages().find((x) => x !== s.p);
    const fPdf = path.join(dossier, 'journal.pdf'); fs.writeFileSync(fPdf, corps);
    const pdf = corps.length ? textePdf(fPdf).replace(/\s+/g, ' ') : '';
    if (pagePdf) { await pagePdf.close(); }
    const pt = point().split('|');
    /* lignes controlees attendues : la periode (du jour) avant le point de controle, plus la ligne du point et
       celles ecrites depuis (aucune ici) */
    const attenduN = q('SELECT (SELECT COUNT(*) FROM vente_journal_saisie WHERE id >= ' + pt[0] + ') + (SELECT COUNT(*) FROM vente_journal_saisie'
      + ' WHERE id < ' + pt[0] + ' AND id >= (SELECT IFNULL(MIN(id), ' + pt[0] + ') FROM vente_journal_saisie WHERE cree_le >= CURDATE() AND cree_le < CURDATE() + INTERVAL 1 DAY)'
      + ' AND id <= (SELECT IFNULL(MAX(id), 0) FROM vente_journal_saisie WHERE cree_le >= CURDATE() AND cree_le < CURDATE() + INTERVAL 1 DAY))');
    const etats = [o5.texte, derniereCsv, pdf].map((t) => ({ intact: /intacte/i.test(t), n: nbControlees(t), complet: dateComplet(t) }));
    ok('5. Rapprochement : écran = CSV = PDF = base (intacte, ' + attenduN + ' lignes contrôlées, contrôle complet du ' + pt[3] + ')',
      etats.every((e) => e.intact && e.n === attenduN && e.complet === pt[3]), JSON.stringify(etats) + ' ; base ' + attenduN + ' / ' + pt[3]);
    ok('5. PDF affiché sous ' + PLAFOND_PDF_MS + ' ms', corps.length > 0 && tPdf < PLAFOND_PDF_MS, tPdf + ' ms');

    /* 6. ruptures */
    const essai = async (nom, alterer, reparer, parComplet, attendu) => {
      alterer();
      const r = parComplet ? await controleComplet(s) : await rechercher(s);
      const pointApres = point();
      reparer();
      const rr = parComplet ? await controleComplet(s) : await rechercher(s);
      ok('6' + nom + ' : ligne ' + attendu + ' désignée ; point de contrôle effacé ; remise en état : intacte',
        rompueA(r.texte) === String(attendu) && (!TABLE_POINT || pointApres === '') && /intacte/.test(rr.texte),
        r.texte + ' | point après : ' + (pointApres || 'effacé') + ' | ' + rr.texte);
      return r;
    };
    const duJour = q("SELECT MIN(id) + 3 FROM vente_journal_saisie WHERE cree_le >= CURDATE() AND montant IS NOT NULL AND id > " + J0);
    await essai('a. Ligne de la période retouchée (montant + 1), ouverture', () => q('UPDATE vente_journal_saisie SET montant = montant + 1 WHERE id = ' + duJour),
      () => q('UPDATE vente_journal_saisie SET montant = montant - 1 WHERE id = ' + duJour), false, duJour);

    /* b : lignes ajoutees apres le point de controle mais datees d'hier (hors periode) */
    const hier = new Date(aujourdhui); hier.setDate(hier.getDate() - 1); hier.setHours(23, 0, 0, 0);
    await rechercher(s);
    const avantB = Number(q('SELECT MAX(id) FROM vente_journal_saisie'));
    const nB = ajouter(hier, new Date(hier.getTime() + 3000000), 30, 2914);
    const cibleB = avantB + Math.ceil(nB / 2);
    await essai('b. Ligne écrite après le point de contrôle, hors période (motif retouché), ouverture',
      () => q("UPDATE vente_journal_saisie SET motif = CONCAT(IFNULL(motif, ''), ' ') WHERE id = " + cibleB),
      () => q("UPDATE vente_journal_saisie SET motif = IF(motif = ' ', NULL, LEFT(motif, CHAR_LENGTH(motif) - 1)) WHERE id = " + cibleB), false, cibleB);

    const ancienne = q("SELECT MIN(id) FROM vente_journal_saisie WHERE id > " + J0 + " AND cree_le < CURDATE() - INTERVAL 400 DAY AND montant IS NOT NULL");
    if (TABLE_POINT) {
      await rechercher(s);
      q('UPDATE vente_journal_saisie SET montant = montant + 1 WHERE id = ' + ancienne);
      const r6 = await rechercher(s);
      q('UPDATE vente_journal_saisie SET montant = montant - 1 WHERE id = ' + ancienne);
      ok('6c. Ligne ancienne retouchée : l\'ouverture rapide ne relit pas l\'historique et le dit (date du contrôle complet en tête)',
        /intacte/.test(r6.texte) && /contrôle complet/.test(r6.texte) && r6.ms < PLAFOND_OUVERTURE_MS, r6.ms + ' ms ; ' + r6.texte);
    }
    await essai('c. Ligne ancienne retouchée (montant + 1), contrôle complet', () => q('UPDATE vente_journal_saisie SET montant = montant + 1 WHERE id = ' + ancienne),
      () => q('UPDATE vente_journal_saisie SET montant = montant - 1 WHERE id = ' + ancienne), true, ancienne);

    const retiree = Number(ancienne) + 7;
    const sauve = q('SELECT CONCAT_WS(\'\\t\', id, cree_le) FROM vente_journal_saisie WHERE id = ' + retiree);
    await essai('d. Ligne ancienne retirée, contrôle complet', () => q('DROP TABLE IF EXISTS vjs_essai2911; CREATE TABLE vjs_essai2911 SELECT * FROM vente_journal_saisie WHERE id = ' + retiree + '; DELETE FROM vente_journal_saisie WHERE id = ' + retiree),
      () => q('INSERT INTO vente_journal_saisie SELECT * FROM vjs_essai2911; DROP TABLE vjs_essai2911'), true, retiree + 1);
    ok('6d. Ligne retirée remise à l\'identique', q('SELECT CONCAT_WS(\'\\t\', id, cree_le) FROM vente_journal_saisie WHERE id = ' + retiree) === sauve);

    if (TABLE_POINT) {
      await rechercher(s);
      const pc = q("SELECT dernier_id FROM vente_journal_controle WHERE cle = 'CHAINE'");
      await essai('e. Ligne du point de contrôle retouchée (poste), ouverture', () => q("UPDATE vente_journal_saisie SET poste = CONCAT(poste, 'x') WHERE id = " + pc),
        () => q("UPDATE vente_journal_saisie SET poste = LEFT(poste, CHAR_LENGTH(poste) - 1) WHERE id = " + pc), false, pc);
    }

    ok('7. Aucune erreur JavaScript', s.erreurs.length === 0, s.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (s) { await Promise.race([s.b.close().catch(() => {}), new Promise((r) => setTimeout(r, 15000))]); }
    q('DROP TABLE IF EXISTS vjs_essai2911');
    retirerBanc(true);
    q('DROP TABLE IF EXISTS vjs_sauve2911l');
    fs.rmSync(dossier, { recursive: true, force: true });
    ok('7. Bilan : journal et point de contrôle comme avant le test', q('SELECT COUNT(*) FROM vente_journal_saisie') === N0
      && q('SELECT IFNULL(MAX(id), 0) FROM vente_journal_saisie') === String(J0) && (J0 === 0 || q('SELECT empreinte FROM vente_journal_saisie WHERE id = ' + J0) === E0)
      && (!TABLE_POINT || q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', cle, dernier_id, empreinte, lignes, IFNULL(complet_le, '-'))), '') FROM vente_journal_controle") === POINT0));
    console.log('MESURES ' + JSON.stringify(mesures));
    const n = res.filter(Boolean).length;
    console.log(n + '/' + res.length + (n === res.length ? ' OK' : ' ÉCHEC'));
    process.exit(n === res.length ? 0 : 1);
  }
})();
