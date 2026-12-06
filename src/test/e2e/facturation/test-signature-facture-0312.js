/* PLAN DU 03/12, POINT 15 : SIGNATURE ET CACHET SUR LES FACTURES.
 *
 * Par l'ecran (compte e2e), FACTURATION > En-tete des factures, panneau « Signature et cachet (derniere page) » :
 *  - sans image : rien a retirer, hauteur par defaut 35 mm ; l'en-tete et le pied restent vides (aucune confusion
 *    entre les trois parties dans « info ») ;
 *  - image chargee (PNG 600 x 300, 30 mm) : une ligne SIGNATURE en base, image = fichier charge = apercu de l'ecran ;
 *  - aperçu PDF : la page d'essai porte la signature ;
 *  - factures imprimees par l'ecran (FACTURATION > Factures > Imprimer), modele Jasper de PLUSIEURS pages et modele
 *    dynamique : memes pages, meme texte, les memes images plus UNE seule, la signature, sur la DERNIERE page, a la
 *    taille reglee (30 mm de haut au plus) ;
 *  - avec l'en-tete et le pied en plus : en-tete et pied sur chaque page, signature sur la derniere seulement ;
 *  - retrait confirme dans le bouton (deux clics, aucune fenetre) : factures revenues a l'origine (pages, images,
 *    texte) ;
 *  - ergonomie de l'ecran complet a 1280 x 600, 1366 x 768 et 1920 x 1080 : les trois panneaux, leurs boutons et
 *    l'apercu visibles et non recouverts, molette jusqu'en bas.
 * Nettoyage : t_entete_facture remise comme avant (vide), fichiers d'images du test retires.
 *
 * node src/test/e2e/facturation/test-signature-facture-0312.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');
const crypto = require('crypto');
const editions = require('../support/editions');

const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' })
  .replace(/\r/g, '').trim();
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }

/* PNG RVB sans bibliotheque : signature, IHDR, IDAT (zlib), IEND */
const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) { c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; } t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xFFFFFFFF; for (const x of b) { c = CRC[(c ^ x) & 0xFF] ^ (c >>> 8); } return (c ^ 0xFFFFFFFF) >>> 0; };
function morceau(type, data) { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); }
function png(l, h, couleur) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(l, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const brut = Buffer.alloc((l * 3 + 1) * h);
  for (let y = 0; y < h; y++) { for (let x = 0; x < l; x++) { const o = y * (l * 3 + 1) + 1 + x * 3; brut[o] = couleur[0]; brut[o + 1] = (couleur[1] + x) & 0xFF; brut[o + 2] = (couleur[2] + y) & 0xFF; } }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), morceau('IHDR', ihdr), morceau('IDAT', zlib.deflateSync(brut)), morceau('IEND', Buffer.alloc(0))]);
}
const md5 = (b) => crypto.createHash('md5').update(b).digest('hex');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-entete-'));
const IMG_E = path.join(TMP, 'entete-pharmacie.png'), IMG_P = path.join(TMP, 'pied-pharmacie.png'), IMG_S = path.join(TMP, 'signature-cachet.png');
fs.writeFileSync(IMG_E, png(1200, 240, [20, 60, 140]));
fs.writeFileSync(IMG_P, png(1200, 120, [150, 30, 30]));
fs.writeFileSync(IMG_S, png(600, 300, [10, 120, 40]));
/* cachet propre au modele dynamique d'essai (300 x 150) : decision du 04/12, la signature le remplace */
const CACHET = png(300, 150, [90, 20, 110]);

/* texte et images d'un PDF (pdftotext, pdfimages -list) */
const texte = (f) => execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }).replace(/\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}(:\d{2})?/g, '').replace(/\s+/g, ' ').trim();
const images = (f) => execFileSync('pdfimages', ['-list', f], { encoding: 'utf8' }).replace(/\r/g, '').split('\n').slice(2).filter(Boolean)
  .map((l) => { const c = l.trim().split(/\s+/); return { page: Number(c[0]), l: Number(c[3]), h: Number(c[4]), xppi: Number(c[12]), yppi: Number(c[13]) }; });
const pages = (f) => Number((execFileSync('pdfinfo', [f], { encoding: 'utf8' }).match(/Pages:\s+(\d+)/) || [])[1]);
const reglage = () => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', partie, hauteur, type, LENGTH(image), MD5(image), lg_USER_ID) ORDER BY partie SEPARATOR ';'), '') FROM t_entete_facture")
  .split(';').filter(Boolean).map((x) => x.split('|'));

const choisirFacture = (dyn, min) => q("SELECT CONCAT_WS('|', f.lg_FACTURE_ID, f.str_CODE_FACTURE, DATE_FORMAT(f.dt_CREATED, '%d/%m/%Y')) FROM t_facture f JOIN t_tiers_payant t ON t.lg_TIERS_PAYANT_ID = f.str_CUSTOMER"
  + " JOIN t_model_facture m ON m.lg_MODEL_FACTURE_ID = t.lg_MODEL_FACTURE_ID WHERE m.model_facture_dynamique_id IS " + (dyn ? 'NOT ' : '') + "NULL AND f.str_STATUT = 'enable' AND f.int_NB_DOSSIER BETWEEN " + min + " AND 300"
  + " ORDER BY f.dt_DATE_FACTURE DESC LIMIT 1").split('|');
const JASPER = choisirFacture(false, 45);
/* modele dynamique d'essai (le banc n'en a aucun) : pose en base et rattache, le temps du test, au tiers payant d'une
   autre facture, comme dans test-cachet-facture.js ; retire a la fin, tiers payant remis sur son modele */
const NOM_DYN = 'ZZE2E signature 0312';
const TP_DYN = q("SELECT CONCAT_WS('|', f.str_CUSTOMER, t.lg_MODEL_FACTURE_ID) FROM t_facture f JOIN t_tiers_payant t ON t.lg_TIERS_PAYANT_ID = f.str_CUSTOMER"
  + " JOIN t_model_facture m ON m.lg_MODEL_FACTURE_ID = t.lg_MODEL_FACTURE_ID WHERE m.model_facture_dynamique_id IS NULL AND f.str_STATUT = 'enable'"
  + " AND f.int_NB_DOSSIER BETWEEN 2 AND 30 AND f.str_CUSTOMER <> (SELECT str_CUSTOMER FROM t_facture WHERE lg_FACTURE_ID = '" + JASPER[0] + "')"
  + " ORDER BY f.dt_DATE_FACTURE DESC LIMIT 1").split('|');
let MODELE_DYN = null;
function poserModeleDynamique() {
  retirerModeleDynamique();
  q("INSERT INTO model_facture_dynamique (str_NOM, str_DESCRIPTION, str_MODE_TRI, str_STATUT, dt_CREATED, dt_UPDATED, b_AFFICHER_ENTETE,"
    + ` b_AFFICHER_PIED_PAGE, b_DETAILLER_PRODUITS, int_TAILLE_POLICE, int_NB_BONS_PAR_PAGE) VALUES ('${NOM_DYN}', 'essai', 'ALPHABETIQUE', 'enable', NOW(), NOW(), 1, 1, 0, 8, 0)`);
  MODELE_DYN = q(`SELECT id FROM model_facture_dynamique WHERE str_NOM = '${NOM_DYN}'`);
  q(`INSERT INTO model_facture_dynamique_colonne (model_id, str_CHAMP, str_LIBELLE, int_ORDRE, str_NIVEAU) VALUES (${MODELE_DYN}, 'NOM_COMPLET', 'Nom', 1, 'BON');`
    + "INSERT INTO t_model_facture (lg_MODEL_FACTURE_ID, str_VALUE, str_DESCRIPTION, str_STATUT, dt_CREATED, dt_UPDATED, model_facture_dynamique_id, nomFichier, nomFichierRemiseTierspayant)"
    + ` SELECT CAST(MAX(CAST(lg_MODEL_FACTURE_ID AS UNSIGNED)) + 1 AS CHAR), 'DYN${MODELE_DYN}', 'Modèle dynamique : ${NOM_DYN}', 'enable', NOW(), NOW(), ${MODELE_DYN}, '', '' FROM t_model_facture;`
    + `INSERT INTO t_cachet_facture (cible, image, type, nom, largeur, created_at, lg_USER_ID) VALUES ('MODELE-${MODELE_DYN}', X'${CACHET.toString('hex')}', 'png', 'ZZE2E cachet', 140, NOW(), NULL);`
    + `UPDATE t_tiers_payant SET lg_MODEL_FACTURE_ID = (SELECT lg_MODEL_FACTURE_ID FROM t_model_facture WHERE model_facture_dynamique_id = ${MODELE_DYN}) WHERE lg_TIERS_PAYANT_ID = '${TP_DYN[0]}'`);
}
function retirerModeleDynamique() {
  if (TP_DYN[0]) { q(`UPDATE t_tiers_payant SET lg_MODEL_FACTURE_ID = '${TP_DYN[1]}' WHERE lg_TIERS_PAYANT_ID = '${TP_DYN[0]}'`); }
  const ids = q(`SELECT IFNULL(GROUP_CONCAT(id), '') FROM model_facture_dynamique WHERE str_NOM = '${NOM_DYN}'`);
  if (ids) { q(`DELETE FROM t_cachet_facture WHERE cible IN (${ids.split(',').map((x) => "'MODELE-" + x + "'").join(',')}); DELETE FROM t_model_facture WHERE model_facture_dynamique_id IN (${ids}); DELETE FROM model_facture_dynamique_colonne WHERE model_id IN (${ids}); DELETE FROM model_facture_dynamique WHERE id IN (${ids})`); }
}
let DYN = [];
const AVANT = reglage();
const MD5_S = md5(fs.readFileSync(IMG_S));

(async () => {
  if (AVANT.length) { ok('Préparation : aucun réglage en place', false, AVANT.length); console.log('ARRET : un réglage est déjà en place, le test ne le remplace pas.'); process.exit(1); }
  if (TP_DYN[0]) { poserModeleDynamique(); DYN = choisirFacture(true, 2); }
  ok('Préparation : aucun réglage en place, une facture Jasper longue et une facture de modèle dynamique (modèle d’essai rattaché)', AVANT.length === 0 && !!JASPER[0] && !!DYN[0] && !!MODELE_DYN, 'Jasper ' + JASPER[1] + ', dynamique ' + DYN[1]);
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  const p = await ctx.newPage();
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(e.message));
  await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
  const fermerVolet = () => p.mouse.click(p.viewportSize().width - 50, p.viewportSize().height - 30);
  const fenetres = () => p.evaluate(() => Ext.ComponentQuery.query('messagebox, window').filter((w) => w.isVisible(true)).length);
  const etat = (partie) => p.evaluate((x) => Ext.ComponentQuery.query('entetefacture')[0].down('#etat' + x).el.dom.textContent, partie);
  const attendreEtat = async (partie, re) => { await p.waitForFunction(([x, r]) => new RegExp(r).test(Ext.ComponentQuery.query('entetefacture')[0].down('#etat' + x).el.dom.textContent), [partie, re.source], { timeout: 30000 }).catch(() => {}); return etat(partie); };
  const ecran = () => p.evaluate(() => { const e = Ext.ComponentQuery.query('entetefacture')[0];
    const im = (x) => { const i = e.down('#apercu' + x).el.dom.querySelector('img'); return i ? { l: i.naturalWidth, h: i.naturalHeight, ok: i.complete } : null; };
    return { hS: e.down('#hauteurSIGNATURE').getValue(), imE: im('ENTETE'), imP: im('PIED'), imS: im('SIGNATURE'), texteS: e.down('#apercuSIGNATURE').el.dom.textContent,
      retirerS: { texte: e.down('#retirerSIGNATURE').getText(), off: e.down('#retirerSIGNATURE').isDisabled() }, info: Object.keys(e.info || {}).sort().join(',') }; });
  const bouton = (itemId) => p.evaluate((i) => Ext.ComponentQuery.query('entetefacture')[0].down('#' + i).getId(), itemId).then((id) => p.locator('#' + id));
  const choisirFichier = async (partie, fichier) => {
    const id = await p.evaluate((x) => Ext.ComponentQuery.query('entetefacture')[0].down('#fichier' + x).getId(), partie);
    await p.locator('#' + id + ' input[type=file]').setInputFiles(fichier);
  };
  const hauteur = async (partie, v) => vues.saisir(p, 'entetefacture #hauteur' + partie, String(v)).catch(async () => {
    const id = await p.evaluate((x) => Ext.ComponentQuery.query('entetefacture')[0].down('#hauteur' + x).inputEl.id, partie);
    await p.fill('#' + id, String(v));
  });
  const ouvrirEcran = async () => {
    await vues.ouvrirMenu(p, 'FACTURATION', 'En-tête des factures');
    await fermerVolet();
    await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('entetefacture')[0]; return e && e.info && e.isVisible(true); }, null, { timeout: 60000 });
    await p.waitForTimeout(800);
  };
  /* impression par la liste des factures (icone de la ligne) : PDF Jasper relu sur le disque, PDF dynamique relu par son adresse */
  const imprimer = async (facture, nom) => {
    const [, code, cree] = facture;
    await vues.ouvrirMenu(p, 'FACTURATION', 'Factures');
    await fermerVolet();
    await p.waitForFunction(() => Ext.getCmp('facturemanagerID') && Ext.getCmp('rechecherFacture') && Ext.getCmp('rechecherFacture').isVisible(true), null, { timeout: 60000 });
    await vues.saisir(p, '#datedebut', cree);
    await vues.saisir(p, '#datefin', cree);
    await vues.saisir(p, '#rechecherFacture', '');
    await p.locator('.x-btn').filter({ visible: true }).filter({ hasText: /^\s*rechercher\s*$/ }).first().click();
    await p.waitForFunction((c) => { const s = Ext.getCmp('facturemanagerID').getStore(); return !s.isLoading() && !!s.findRecord('str_CODE_FACTURE', c, 0, false, true, true); }, code, { timeout: 30000 });
    const noeud = await p.evaluate((c) => { const g = Ext.getCmp('facturemanagerID'); return g.getView().getNode(g.getStore().indexOf(g.getStore().findRecord('str_CODE_FACTURE', c, 0, false, true, true))).id; }, code);
    const redirige = ctx.waitForEvent('response', { predicate: (r) => /ws_rp_facture_tiers_payant\.jsp/.test(r.url()) && r.status() === 302, timeout: 120000 });
    const ouvertes = [];
    const compter = (pg) => ouvertes.push(pg);
    ctx.on('page', compter);
    await Promise.all([ctx.waitForEvent('page'), p.locator('#' + noeud + ' [data-qtip^="Imprimer Bordereau"]').first().click()]);
    const r = await redirige;
    const loc = r.headers().location || '';
    await p.waitForTimeout(1500);
    ctx.off('page', compter);
    for (const pg of ouvertes) { await pg.close().catch(() => {}); }
    const copie = path.join(TMP, nom + '.pdf');
    if (/model-facture-dynamique\/pdf\//.test(loc)) {
      const rep = await ctx.request.get(new URL(loc, vues.BASE + '/').toString());
      fs.writeFileSync(copie, await rep.body());
    } else {
      const fichier = editions.fichierEdition(loc);
      if (fs.existsSync(fichier)) { fs.copyFileSync(fichier, copie); }
    }
    return fs.existsSync(copie) && fs.statSync(copie).size > 0 ? copie : null;
  };
  /* bilan d'une facture : pages, texte, images ; la signature = l'image 600 x 300 */
  const lire = (f) => (f ? { n: pages(f), t: texte(f), i: images(f) } : null);
  const sig = (x) => x.l === 600 && x.h === 300;
  const autres = (liste) => JSON.stringify(liste.filter((x) => !sig(x)).map((x) => [x.page, x.l, x.h]));
  const hauteurPt = (x) => x.h / x.yppi * 72;
  /* ecran « Modeles de facture » (createur de modeles) : modele d'essai choisi par un clic sur sa ligne, cible « Le modele »
     cochee par un clic ; renvoie le texte du panneau du cachet et la note « remplace » si elle est affichee */
  const ecranModeles = async () => {
    await vues.ouvrirEcran(p, 'FACTURATION', 'Createur de modeles de facture', 'modelfacturedynamique');
    await fermerVolet();
    await p.waitForFunction((n) => { const g = Ext.ComponentQuery.query('modelfacturedynamique #grilleModeles')[0];
      return g && g.isVisible(true) && !g.getStore().isLoading() && !!g.getStore().findRecord('nom', n, 0, false, true, true); }, NOM_DYN, { timeout: 60000 });
    const grille = await p.evaluate(() => Ext.ComponentQuery.query('modelfacturedynamique #grilleModeles')[0].getId());
    await p.locator('#' + grille + ' tr').filter({ hasText: NOM_DYN }).first().click();
    const radio = await p.evaluate(() => Ext.ComponentQuery.query('modelfacturedynamique #cibleModele')[0].getId());
    await p.waitForFunction((r) => !Ext.getCmp(r).isDisabled(), radio, { timeout: 15000 });
    await p.locator('#' + radio + ' input').first().click();
    await p.waitForFunction(() => /Imprimé en bas à droite/.test(Ext.ComponentQuery.query('modelfacturedynamique #apercuCachet')[0].getEl().dom.textContent), null, { timeout: 20000 }).catch(() => {});
    return p.evaluate(() => { const a = Ext.ComponentQuery.query('modelfacturedynamique #apercuCachet')[0].getEl().dom; const n = a.querySelector('.remplace-par-signature');
      return { texte: a.textContent, note: n ? n.textContent : null }; });
  };

  try {
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    /* 0. factures d'origine */
    const oJ = lire(await imprimer(JASPER, '0-jasper')), oD = lire(await imprimer(DYN, '0-dynamique'));
    ok('Factures d\'origine imprimées par l\'écran (Jasper de plusieurs pages, modèle dynamique)', oJ && oJ.n >= 2 && oD && oD.n >= 1, JSON.stringify([oJ && oJ.n, oD && oD.n]));

    /* 1. ecran : panneau signature vide */
    await ouvrirEcran();
    const e0 = await ecran();
    ok('Écran : panneau « Signature et cachet », sans image, rien à retirer, 35 mm par défaut', !e0.imS && e0.retirerS.off && e0.hS === 35 && /ni signature ni cachet/.test(e0.texteS), JSON.stringify(e0));
    await choisirFichier('SIGNATURE', IMG_S);
    await hauteur('SIGNATURE', 30);
    await (await bouton('enregistrerSIGNATURE')).click();
    const m1 = await attendreEtat('SIGNATURE', /enregistr|impossible|Refus/i);
    await p.waitForFunction(() => { const i = Ext.ComponentQuery.query('entetefacture')[0].down('#apercuSIGNATURE').el.dom.querySelector('img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 15000 }).catch(() => {});
    const r1 = reglage(), e1 = await ecran();
    ok('Signature enregistrée : une seule ligne SIGNATURE (30 mm, png), image en base = fichier chargé = aperçu de l\'écran', /Signature et cachet enregistrés/.test(m1)
      && r1.length === 1 && r1[0][0] === 'SIGNATURE' && r1[0][1] === '30' && r1[0][2] === 'png' && r1[0][4] === MD5_S && e1.imS && e1.imS.l === 600 && e1.imS.h === 300, m1 + ' | ' + JSON.stringify(r1.map((x) => x.slice(0, 3))) + ' ' + JSON.stringify(e1.imS));
    ok('Écran : l\'en-tête et le pied restent vides (la signature n\'est pas prise pour le pied)', !e1.imE && !e1.imP && /signature/.test(e1.info) && !/pied/.test(e1.info) && !e1.retirerS.off, e1.info);

    /* 2. apercu */
    const [demande] = await Promise.all([ctx.waitForEvent('request', { predicate: (r) => /entete-facture\/apercu/.test(r.url()), timeout: 60000 }), (await bouton('apercu')).click()]);
    const fa = path.join(TMP, 'apercu.pdf'); fs.writeFileSync(fa, await (await ctx.request.get(demande.url())).body());
    for (const pg of ctx.pages()) { if (pg !== p) { await pg.close().catch(() => {}); } }
    const ia = images(fa);
    ok('Aperçu : la page d\'essai porte la signature (600 x 300), seule image', ia.length === 1 && sig(ia[0]), JSON.stringify(ia));

    /* 3. factures avec la signature ; modele dynamique : la signature remplace son cachet (decision du 04/12) */
    const cachet = (x) => x.l === 300 && x.h === 150;
    ok('Facture modèle dynamique d’origine : porte le cachet du modèle (300 x 150), une fois, sur la dernière page', !!oD && oD.i.filter(cachet).length === 1 && oD.i.filter(cachet)[0].page === oD.n,
      oD ? JSON.stringify(oD.i.map((x) => [x.page, x.l, x.h])) : '');
    for (const [nom, fac, o] of [['Jasper', JASPER, oJ], ['modèle dynamique', DYN, oD]]) {
      const s = lire(await imprimer(fac, '1-' + nom.replace(/\W/g, '')));
      const ajout = s ? s.i.filter(sig) : [];
      const attendu = fac === DYN ? o.i.filter((x) => !cachet(x)) : o.i;
      ok(`Facture ${nom} avec signature : mêmes pages, même texte, ${fac === DYN ? 'le cachet du modèle remplacé par' : 'les mêmes images plus'} UNE signature, sur la dernière page (${o ? o.n : '?'})`, !!s && s.n === o.n && s.t === o.t
        && ajout.length === 1 && ajout[0].page === o.n && autres(s.i) === autres(attendu) && s.i.filter(cachet).length === 0,
      s ? s.n + ' page(s), signatures sur ' + ajout.map((x) => x.page).join(',') + ' ; images ' + JSON.stringify(s.i.map((x) => [x.page, x.l, x.h])) : 'aucun PDF');
      ok(`Facture ${nom} : signature à la taille réglée (30 mm de haut au plus)`, ajout.length === 1 && hauteurPt(ajout[0]) <= 30 * 72 / 25.4 + 0.5 && hauteurPt(ajout[0]) > 20, ajout.length ? hauteurPt(ajout[0]).toFixed(1) + ' pt' : '');
    }

    /* 3 bis. ecran des modeles : la note dit que la signature remplace le cachet ; ergonomie de l'ecran complet */
    const em = await ecranModeles();
    ok('Créateur de modèles, cachet du modèle : aperçu du cachet et note « la signature est imprimée à la place de ce cachet »', /Imprimé en bas à droite/.test(em.texte)
      && !!em.note && /à la place de ce cachet/.test(em.note), JSON.stringify(em));
    for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(1200);
      const vus = [];
      for (const sel of ['#apercuCachet .remplace-par-signature', '#enregistrerCachet', '#supprimerCachet', '#fichierCachet']) {
        const id = await p.evaluate((x) => { const [c, sous] = x.split(' '); const k = Ext.ComponentQuery.query('modelfacturedynamique ' + c)[0];
          const e = sous ? k.getEl().dom.querySelector(sous) : k.getEl().dom; if (!e.id) { e.id = 'zz-e2e-' + Math.random().toString(36).slice(2); } return e.id; }, sel);
        for (let k = 0; k < 12 && !(await p.evaluate((x) => { const r = document.getElementById(x).getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }, id)); k++) {
          const box = await p.evaluate((x) => { const r = document.getElementById(x).getBoundingClientRect(); return { x: Math.min(Math.max(r.left + 10, 10), window.innerWidth - 10), y: window.innerHeight / 2 }; }, id);
          await p.mouse.move(box.x, box.y); await p.mouse.wheel(0, 250); await p.waitForTimeout(200);
        }
        vus.push(await p.evaluate((x) => { const e = document.getElementById(x), r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + Math.min(r.width / 2, 20), r.top + r.height / 2);
          return r.width > 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight && !!t && (e === t || e.contains(t)); }, id) ? sel : '!' + sel);
      }
      ok(`Ergonomie ${l} x ${h}, créateur de modèles : note, champ et boutons du cachet visibles et non recouverts`, vus.every((x) => !x.startsWith('!')), vus.join(' '));
    }
    await p.setViewportSize({ width: 1600, height: 900 });

    /* 4. avec l'en-tete et le pied (retour a l'ecran apres les impressions) */
    await ouvrirEcran();
    await choisirFichier('ENTETE', IMG_E); await hauteur('ENTETE', 35); await (await bouton('enregistrerENTETE')).click(); await attendreEtat('ENTETE', /enregistr|impossible/i);
    await choisirFichier('PIED', IMG_P); await hauteur('PIED', 15); await (await bouton('enregistrerPIED')).click(); await attendreEtat('PIED', /enregistr|impossible/i);
    const tout = lire(await imprimer(JASPER, '2-tout'));
    const parPage = (l, h) => Array.from({ length: oJ.n }, (x, k) => tout.i.filter((im) => im.page === k + 1 && im.l === l && im.h === h).length);
    ok('En-tête, pied et signature : en-tête et pied sur chaque page, signature sur la dernière seulement, texte identique', !!tout && tout.n === oJ.n && tout.t === oJ.t
      && parPage(1200, 240).every((x) => x === 1) && parPage(1200, 120).every((x) => x === 1) && JSON.stringify(parPage(600, 300)) === JSON.stringify(Array.from({ length: oJ.n }, (x, k) => (k + 1 === oJ.n ? 1 : 0))),
    tout ? JSON.stringify([parPage(1200, 240), parPage(1200, 120), parPage(600, 300)]) : 'aucun PDF');

    /* 5. ergonomie de l'ecran complet */
    await ouvrirEcran();
    for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(1200);
      const ids = ['fichierSIGNATURE', 'hauteurSIGNATURE', 'enregistrerSIGNATURE', 'retirerSIGNATURE', 'enregistrerENTETE', 'enregistrerPIED', 'apercu'];
      const vus = [];
      for (const i of ids) {
        const id = await p.evaluate((x) => Ext.ComponentQuery.query('entetefacture')[0].down('#' + x).getId(), i);
        /* molette jusqu'au composant, comme l'utilisateur */
        for (let k = 0; k < 12 && !(await p.evaluate((x) => { const r = document.getElementById(x).getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }, id)); k++) {
          const box = await p.evaluate(() => { const r = Ext.ComponentQuery.query('entetefacture')[0].body.dom.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(r.height, 200) / 2 }; });
          await p.mouse.move(box.x, box.y); await p.mouse.wheel(0, 250); await p.waitForTimeout(200);
        }
        vus.push(await p.evaluate((x) => { const e = document.getElementById(x), r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + Math.min(r.width / 2, 20), r.top + r.height / 2);
          return r.width > 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight && !!t && (e === t || e.contains(t)); }, id) ? i : '!' + i);
      }
      ok(`Ergonomie ${l} x ${h} : trois panneaux, champs et boutons de la signature, de l'en-tête, du pied et l'aperçu visibles et non recouverts`, vus.every((x) => !x.startsWith('!')), vus.join(' '));
    }
    await p.setViewportSize({ width: 1600, height: 900 });

    /* 6. retraits confirmes dans le bouton : retour a l'origine */
    for (const partie of ['ENTETE', 'PIED']) {
      const bt = await bouton('retirer' + partie); await bt.click(); await p.waitForTimeout(300); await bt.click(); await attendreEtat(partie, /retirée|Aucune|impossible/i);
    }
    const ret = await bouton('retirerSIGNATURE');
    await ret.click(); await p.waitForTimeout(400);
    const c1 = await ecran();
    ok('Premier clic sur « Retirer » (signature) : confirmation dans le bouton, aucune fenêtre, rien n\'est retiré', /Confirmer le retrait/.test(c1.retirerS.texte) && (await fenetres()) === 0 && reglage().length === 1, c1.retirerS.texte);
    await ret.click();
    const m6 = await attendreEtat('SIGNATURE', /retirée|Aucune|impossible/i);
    ok('Second clic : signature retirée, table vide', /ne portent plus la signature/.test(m6) && reglage().length === 0, m6);
    const fJ = lire(await imprimer(JASPER, '3-jasper')), fD = lire(await imprimer(DYN, '3-dynamique'));
    ok('Sans image : factures revenues à l\'origine (pages, images, texte), Jasper et modèle dynamique', fJ && fD && fJ.n === oJ.n && fJ.t === oJ.t && JSON.stringify(fJ.i) === JSON.stringify(oJ.i)
      && fD.n === oD.n && fD.t === oD.t && JSON.stringify(fD.i) === JSON.stringify(oD.i));
    const em2 = await ecranModeles();
    ok('Signature retirée : le créateur de modèles n’affiche plus la note, le cachet du modèle revient sur la facture', !em2.note && /Imprimé en bas à droite/.test(em2.texte)
      && !!fD && fD.i.filter((x) => x.l === 300 && x.h === 150).length === 1, JSON.stringify(em2));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (AVANT.length === 0) { q('DELETE FROM t_entete_facture'); }
    retirerModeleDynamique();
    ok('Nettoyage : t_entete_facture remise comme avant ; modèle d’essai retiré, tiers payant remis sur son modèle', reglage().length === AVANT.length
      && q(`SELECT COUNT(*) FROM model_facture_dynamique WHERE str_NOM = '${NOM_DYN}'`) === '0'
      && (!TP_DYN[0] || q(`SELECT lg_MODEL_FACTURE_ID FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID = '${TP_DYN[0]}'`) === TP_DYN[1]), reglage().length);
    fs.rmSync(TMP, { recursive: true, force: true });
    await b.close();
    const n = res.filter(Boolean).length;
    console.log(n + '/' + res.length + (n === res.length ? ' OK' : ' ECHEC'));
    process.exit(n === res.length ? 0 : 1);
  }
})();
