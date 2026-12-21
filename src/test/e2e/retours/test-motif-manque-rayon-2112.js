/* PLAN DU 20/12, POINT 3 : MOTIF DE VENTE RATEE « MANQUE DANS NOS RAYONS », JUSTE AVANT « AUTRE ».
 * Le produit est en stock (en reserve) mais absent du rayon : simple enregistrement, aucun declencheur.
 *
 * Par l'ecran « Ventes ratées » (menu SERVICE CLIENT), compte d'essai, marque unique par lancement ZZE2EMR<n>
 * (clients « ZZE2EMR<n> Lx ») :
 *  1. migration V8.9.3 appliquee par le WAR (historique Flyway) ; listes des motifs (fenetre « Nouvelle vente ratée »
 *     et filtre « Motif » du registre) = base, dans l'ordre de MotifVenteRatee.findActifs (actifs, priorite puis
 *     libelle) ; « Manque dans nos rayons » juste avant « Autre », libelle entier dans la liste ;
 *  2. saisie de 7 demandes variees par « Nouvelle demande » (saisie a la chaine) :
 *       L1 saisie libre, qte 3, Manque dans nos rayons      L2 produit connu, qte 2, Manque dans nos rayons
 *       L3 saisie libre, qte 1, Rupture de stock            L4 saisie libre, qte 4, Autre -> modifiee en Manque
 *       L5 produit connu, qte 5, Prix refusé par le client (libelle accentue, table latin1)
 *       L6 saisie libre, qte 2, Manque -> supprimee par la croix
 *       L7 saisie libre, qte 1, Manque -> modifiee en Délai trop long, qte 2
 *  3. rapprochement ligne par ligne, par l'identifiant de chaque demande (rendu a la creation) ou son client, sans
 *     doublon : registre (colonne Motif), registre filtre sur le motif, liste du jour (bouton panier du bandeau),
 *     PDF, Excel et CSV du registre (sans filtre de motif, puis filtre « Manque dans nos rayons »), base (lg_MOTIF_ID,
 *     str_MOTIF, octets latin1) ; analyse « Principaux motifs » (ecran, PDF, Excel) = base, motif par motif, et
 *     apport exact du test (avant / apres) ;
 *  4. delai d'affichage des impressions et exports (clic -> fichier recu) plafonne ; ergonomie : libelle du motif
 *     visible en entier (liste, registre, liste du jour) ;
 *  5. bilan avant / apres : seules les 7 lignes du test (6 actives, 1 supprimee), aucune autre ligne du registre
 *     touchee (toutes colonnes), table des motifs et droits des roles inchanges ; tout est retire a la fin.
 */
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const ENV_E2E = require('../outils/poste');
const editions = require('../support/editions');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu, cliquer, saisir, attendreMessage, repondre } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const FAMILLE = 'ZZE2EMR'; // marque de ce test
/* marque de ce lancement, 6 chiffres (des lettres, plus larges, font passer le client sur deux lignes dans le PDF) :
   instant + 2 chiffres tires au hasard ; son absence de la base est verifiee au depart, le test s'arrete sinon */
const RUN = FAMILLE + String(Date.now() % 10000).padStart(4, '0') + String(Math.floor(Math.random() * 100)).padStart(2, '0');
/* forme exacte des clients poses par ce test (anciens lancements : 6 chiffres) ; seule cette forme est exclue du bilan
   et peut etre retiree comme reste d'un lancement interrompu */
const FORME_TEST = '^' + FAMILLE + '[0-9A-Z]{6,12} L[0-9]$';
const MANQUE = 'Manque dans nos rayons';
const PLAFOND_IMPRESSION = 10000; // ms entre le clic et le fichier recu (une journee de registre)
const TMP = fs.mkdtempSync(path.join(ENV_E2E.TMP, 'motif-manque-'));
const ADMIN = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const JOUR = q("SELECT DATE_FORMAT(CURDATE(), '%d/%m/%Y')");
const JOUR_SQL = q('SELECT CURDATE()');
const ROLES = q(`SELECT lg_ROLE_ID FROM t_role_user WHERE lg_USER_ID = '${ADMIN}'`).split('\n').filter(Boolean);
const privPoses = []; // lignes de t_role_privelege posees par CE lancement

const motifsBase = () => q("SELECT CONCAT_WS('|', lg_MOTIF_ID, str_LIBELLE) FROM t_motif_vente_ratee WHERE str_STATUT = 'enable' ORDER BY int_PRIORITY, str_LIBELLE")
  .split('\n').filter(Boolean).map((l) => { const c = l.split('|'); return { id: c[0], libelle: c[1] }; });
const tableMotifs = () => q("SELECT CONCAT_WS('|', lg_MOTIF_ID, HEX(str_LIBELLE), int_PRIORITY, str_STATUT, IFNULL(dt_CREATED, '-'), IFNULL(dt_UPDATED, '-')) FROM t_motif_vente_ratee ORDER BY lg_MOTIF_ID");
/* empreinte des autres lignes du registre : toutes les colonnes, une empreinte par ligne (pas de GROUP_CONCAT tronque) */
const COLONNES = q("SELECT GROUP_CONCAT(CONCAT('IFNULL(HEX(`', COLUMN_NAME, '`), ''~'')') ORDER BY ORDINAL_POSITION) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_vente_ratee'");
const autresLignes = () => q(`SELECT CONCAT(COUNT(*), ':', IFNULL(SUM(CAST(CONV(SUBSTRING(MD5(CONCAT_WS('|', ${COLONNES})), 1, 15), 16, 10) AS UNSIGNED)), 0), ':', IFNULL(BIT_XOR(CRC32(CONCAT_WS('|', ${COLONNES}))), 0))`
  + ` FROM t_vente_ratee WHERE str_NOM_CLIENT IS NULL OR str_NOM_CLIENT NOT REGEXP BINARY '${FORME_TEST}'`);
/* « simple enregistrement, aucun declencheur » : aucune commande, suggestion, mouvement ni stock touche (nombre de
   lignes des tables, et toutes les colonnes du stock des produits saisis) */
const TABLES_ANNEXES = q("SELECT GROUP_CONCAT(TABLE_NAME ORDER BY TABLE_NAME) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('t_order','t_order_detail','t_suggestion_order','t_suggestion_order_details','t_suggestion_reserve','t_suggestion_reserve_detail','t_mouvement_reserve','t_mouvement','t_mvt_produit')").split(',').filter(Boolean);
const COLONNES_STOCK = q("SELECT GROUP_CONCAT(CONCAT('IFNULL(HEX(`', COLUMN_NAME, '`), ''~'')') ORDER BY ORDINAL_POSITION) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_famille_stock'");
const effetsAnnexes = (familles) => TABLES_ANNEXES.map((t) => t + '=' + q(`SELECT COUNT(*) FROM ${t}`)).join(' ')
  + ' stock=' + q(`SELECT IFNULL(GROUP_CONCAT(MD5(CONCAT_WS('|', ${COLONNES_STOCK})) ORDER BY lg_FAMILLE_STOCK_ID), '-') FROM t_famille_stock WHERE lg_FAMILLE_ID IN ('${familles.join("','")}')`);
const droitsRoles = () => q(`SELECT CONCAT_WS('|', lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID) FROM t_role_privelege WHERE lg_ROLE_ID IN ('${ROLES.join("','")}') ORDER BY lg_ROLE_PRIVILEGE`);
/* lignes du lancement, en liste (un doublon reste visible) */
const lignesBase = () => q("SELECT CONCAT_WS('|', v.lg_VENTE_RATEE_ID, v.str_NOM_CLIENT, IFNULL(v.lg_MOTIF_ID, '-'), IFNULL(v.str_MOTIF, '-'), HEX(v.str_MOTIF), v.int_QUANTITE, v.str_STATUT, IFNULL(m.str_LIBELLE, '-'), IFNULL(v.lg_FAMILLE_ID, '-'), v.lg_USER_ID)"
  + ` FROM t_vente_ratee v LEFT JOIN t_motif_vente_ratee m ON m.lg_MOTIF_ID = v.lg_MOTIF_ID WHERE v.str_NOM_CLIENT LIKE '${RUN} L%' ORDER BY v.str_NOM_CLIENT`)
  .split('\n').filter(Boolean).map((l) => { const c = l.split('|'); return { id: c[0], client: c[1], motifId: c[2], motif: c[3], hex: c[4], qte: Number(c[5]), statut: c[6], libelleMotif: c[7], famille: c[8], user: c[9] }; });
/* analyse de la journee en base : comme le service (lignes actives du jour, motif copie, « (sans motif) » si vide) */
const analyseBase = () => {
  const o = {};
  q(`SELECT CONCAT_WS('|', IF(IFNULL(str_MOTIF, '') = '', '(sans motif)', str_MOTIF), COUNT(*), SUM(int_QUANTITE)) FROM t_vente_ratee WHERE str_STATUT = 'enable'`
    + ` AND dt_CREATED >= '${JOUR_SQL} 00:00:00' AND dt_CREATED <= '${JOUR_SQL} 23:59:59' GROUP BY BINARY IF(IFNULL(str_MOTIF, '') = '', '(sans motif)', str_MOTIF)`)
    .split('\n').filter(Boolean).forEach((l) => { const c = l.split('|'); o[c[0]] = [Number(c[1]), Number(c[2])]; });
  return o;
};

/* droits du menu et de la croix pour les roles du compte d'essai qui ne les ont pas : poses avant la connexion (le
   menu est lu a la connexion), retires a la fin ; seules les lignes posees par ce lancement sont supprimees */
function accorderDroits() {
  ['P_SM_VENTES_RATEES', 'P_BTN_SUPPRIMER_VENTE_RATEE'].forEach((nom, k) => {
    const priv = q(`SELECT IFNULL((SELECT lg_PRIVELEGE_ID FROM t_privilege WHERE str_NAME = '${nom}' LIMIT 1), '')`);
    ROLES.forEach((r, i) => {
      if (priv && q(`SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_ID = '${r}' AND lg_PRIVILEGE_ID = '${priv}'`) === '0') {
        const id = FAMILLE + '-PRIV-' + RUN.slice(-6) + '-' + k + '-' + i;
        privPoses.push(id);
        exec(`INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) VALUES ('${id}', '${r}', '${priv}', NOW(), NOW())`);
      }
    });
  });
}

/* deux produits connus, CIP a 7 chiffres que la recherche « contient » ne confond avec aucun autre */
const produits = () => q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP) FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$'"
  + " AND f.str_NAME NOT LIKE '%''%' AND f.str_NAME NOT LIKE '%;%' ORDER BY f.lg_FAMILLE_ID LIMIT 40 OFFSET 17").split('\n').filter(Boolean)
  .map((l) => l.split('|')).filter(([, cip]) => q(`SELECT COUNT(*) FROM t_famille WHERE str_STATUT = 'enable' AND (int_CIP LIKE '%${cip}%' OR str_NAME LIKE '%${cip}%' OR int_EAN13 LIKE '%${cip}%')`) === '1')
  .slice(0, 2);

const LIGNES = [
  { c: 'L1', libre: RUN + ' SIROP ESSAI A', qte: 3, motif: MANQUE, tel: '0701010101' },
  { c: 'L2', produit: 0, qte: 2, motif: MANQUE },
  { c: 'L3', libre: RUN + ' CREME ESSAI B', qte: 1, motif: 'Rupture de stock' },
  { c: 'L4', libre: RUN + ' GEL ESSAI C', qte: 4, motif: 'Autre', modif: { motif: MANQUE } },
  { c: 'L5', produit: 1, qte: 5, motif: 'Prix refusé par le client', tel: '0505050505' },
  { c: 'L6', libre: RUN + ' SPRAY ESSAI D', qte: 2, motif: MANQUE, supprimer: true },
  { c: 'L7', libre: RUN + ' COLLYRE ESSAI E', qte: 1, motif: MANQUE, modif: { motif: 'Délai trop long', qte: 2 } }
];
const client = (l) => RUN + ' ' + l.c;
const attendu = (l) => ({ motif: (l.modif && l.modif.motif) || l.motif, qte: (l.modif && l.modif.qte) || l.qte });
const ACTIVES = LIGNES.filter((l) => !l.supprimer);
const MANQUES = ACTIVES.filter((l) => attendu(l).motif === MANQUE);
/* apport attendu du test a l'analyse de la journee : motif -> [demandes, quantite] */
const APPORT = {};
ACTIVES.forEach((l) => { const a = attendu(l); APPORT[a.motif] = APPORT[a.motif] || [0, 0]; APPORT[a.motif][0]++; APPORT[a.motif][1] += a.qte; });

/* rapprochement d'une sortie (liste de { client, motif, qte }) avec l'attendu : chaque demande une seule fois, rien d'autre */
function ecarts(lignes, attendues) {
  const parClient = {};
  lignes.forEach((x) => { (parClient[x.client] = parClient[x.client] || []).push(x); });
  const fautes = [];
  attendues.forEach((l) => {
    const t = parClient[client(l)] || [];
    if (t.length !== 1) { fautes.push(l.c + ' vue ' + t.length + ' fois'); return; }
    if (t[0].motif !== attendu(l).motif || Number(t[0].qte) !== attendu(l).qte) { fautes.push(l.c + ' ' + JSON.stringify(t[0])); }
  });
  const etrangeres = lignes.filter((x) => !attendues.some((l) => client(l) === x.client));
  if (etrangeres.length) { fautes.push('lignes en trop : ' + JSON.stringify(etrangeres.slice(0, 3))); }
  return fautes;
}
/* CSV de Prestige : « ; », champs entre guillemets si besoin (guillemets doubles), lignes CRLF */
function lireCsv(texte) {
  const lignes = []; let ligne = [], champ = '', guillemets = false;
  for (let i = 0; i < texte.length; i++) {
    const ch = texte[i];
    if (guillemets) {
      if (ch === '"' && texte[i + 1] === '"') { champ += '"'; i++; } else if (ch === '"') { guillemets = false; } else { champ += ch; }
    } else if (ch === '"') { guillemets = true; } else if (ch === ';') { ligne.push(champ); champ = ''; } else if (ch === '\r' && texte[i + 1] === '\n') {
      ligne.push(champ); lignes.push(ligne); ligne = []; champ = ''; i++;
    } else { champ += ch; }
  }
  if (champ || ligne.length) { ligne.push(champ); lignes.push(ligne); }
  return lignes;
}

(async () => {
  let b = null;
  const err = [];
  let motifsAvant = null, autresAvant = null, droitsAvant = null;
  const ids = {}; // identifiants des demandes creees par ce lancement (reponses du POST)
  try {
    /* photographies du bilan AVANT tout retrait : seules les lignes de la forme exacte du test en sont exclues */
    motifsAvant = tableMotifs();
    autresAvant = autresLignes();
    if (q(`SELECT COUNT(*) FROM t_vente_ratee WHERE str_NOM_CLIENT LIKE '${RUN}%'`) !== '0') { throw new Error('marque ' + RUN + ' déjà présente en base'); }
    /* restes d'un lancement interrompu : forme exacte du test et plus d'une heure (un lancement en cours n'est pas
       touche : le test s'arrete) ; droits poses par le test, meme regle */
    const recents = q(`SELECT COUNT(*) FROM t_vente_ratee WHERE str_NOM_CLIENT REGEXP BINARY '${FORME_TEST}' AND dt_CREATED >= NOW() - INTERVAL 1 HOUR`);
    if (recents !== '0') { throw new Error(recents + ' ligne(s) d\'un autre lancement de ce test de moins d\'une heure : lancement concurrent ?'); }
    const restes = q(`SELECT COUNT(*) FROM t_vente_ratee WHERE str_NOM_CLIENT REGEXP BINARY '${FORME_TEST}'`);
    const restesDroits = q(`SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE '${FAMILLE}-PRIV-%' AND dt_CREATED < NOW() - INTERVAL 1 HOUR`);
    if (restes !== '0' || restesDroits !== '0') {
      console.log('restes d\'un lancement interrompu retirés : ' + restes + ' ligne(s), ' + restesDroits + ' droit(s)');
      exec(`DELETE FROM t_vente_ratee WHERE str_NOM_CLIENT REGEXP BINARY '${FORME_TEST}'; DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE '${FAMILLE}-PRIV-%' AND dt_CREATED < NOW() - INTERVAL 1 HOUR;`);
    }
    droitsAvant = droitsRoles();
    const anaAvant = analyseBase();
    const P = produits();
    const annexesAvant = effetsAnnexes(P.map((x) => x[0]));
    ok('Précondition : deux produits connus dont le CIP ne désigne qu\'eux', P.length === 2, JSON.stringify(P));
    const flyway = q("SELECT IFNULL((SELECT CONCAT(success, '') FROM flyway_schema_history WHERE version = '8.9.3' LIMIT 1), 'absente')");
    ok('Migration V8.9.3 appliquée par le WAR (historique Flyway, succès)', flyway === '1', flyway);
    accorderDroits();
    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');

    /* ----- menu « Ventes ratées » par le volet, libelles lus dans l'arbre ----- */
    const menu = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => {
      if (n.get('id') === 'ventesrateesmanager') { r = { entree: n.get('text'), parent: n.parentNode.get('text') }; } }); return r; });
    if (!menu) { throw new Error('Menu « Ventes ratées » absent des droits du compte d\'essai'); }
    await ouvrirMenu(p, menu.parent.replace(/<[^>]*>/g, '').trim(), menu.entree.replace(/<[^>]*>/g, '').trim());
    await p.waitForFunction(() => { const m = Ext.ComponentQuery.query('ventesrateesmanager')[0]; return m && m.down('#grilleRegistre') && !m.storeRegistre.isLoading() && m.storeMotifs.getCount() > 0; }, null, { timeout: 60000 });
    await p.waitForTimeout(800);

    /* ----- aides de la fenetre de saisie ----- */
    const champ = (label) => p.evaluate((l) => {
      const w = Ext.ComponentQuery.query('window').filter((x) => x.vrSaisie && x.isVisible())[0];
      const f = w && w.query('field').filter((x) => (x.fieldLabel || '') === l)[0];
      if (!f) { return null; }
      const t = f.triggerEl ? (f.triggerEl.item ? f.triggerEl.item(0) : f.triggerEl.first()) : null;
      return { input: f.inputEl.dom.id, trigger: t ? t.dom.id : null, picker: f.getPicker ? f.getPicker().getId() : null };
    }, label);
    const bouton = (texte) => p.evaluate((t) => { const w = Ext.ComponentQuery.query('window').filter((x) => x.vrSaisie && x.isVisible())[0];
      const bt = w && w.query('button').filter((x) => x.getText && x.getText() === t)[0]; return bt ? bt.getId() : null; }, texte);
    const taper = async (label, texte) => { const c = await champ(label); await p.click('#' + c.input); await p.keyboard.press('Control+A'); await p.keyboard.type(String(texte), { delay: 15 }); };
    /* liste deroulante : ouverte par sa fleche ; rend les libelles affiches, dans l'ordre, et clique celui demande */
    const ouvrirListe = async (c) => {
      await p.click('#' + c.trigger);
      const items = p.locator('#' + c.picker + ' .x-boundlist-item');
      await items.first().waitFor({ timeout: 15000 });
      await p.waitForTimeout(300);
      return items;
    };
    /* la liste se referme par sa fleche, comme a la souris (Echap fermerait aussi la fenetre de saisie) */
    const fermerListe = async (c) => { await p.click('#' + c.trigger); await p.waitForTimeout(200); };
    const lireListe = (c) => p.evaluate((id) => Array.from(document.querySelectorAll('#' + id + ' .x-boundlist-item')).map((e) => ({ t: e.innerText.trim(), coupe: e.scrollWidth > e.clientWidth + 1 })), c.picker);
    const choisirDansListe = async (c, libelle) => {
      const items = await ouvrirListe(c);
      const n = await items.count();
      for (let i = 0; i < n; i++) { if ((await items.nth(i).innerText()).trim() === libelle) { await items.nth(i).click(); return true; } }
      await fermerListe(c);
      throw new Error('Motif absent de la liste : ' + libelle);
    };

    /* ----- 1. liste des motifs de la fenetre « Nouvelle vente ratée » ----- */
    const base0 = motifsBase();
    await cliquer(p, 'ventesrateesmanager #btnNouvelle');
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((x) => x.vrSaisie && x.isVisible()), null, { timeout: 15000 });
    await p.waitForTimeout(600);
    const cMotif = await champ('Motif *');
    await ouvrirListe(cMotif);
    const listeSaisie = await lireListe(cMotif);
    await fermerListe(cMotif);
    const libelles = listeSaisie.map((x) => x.t);
    ok('Liste des motifs de la saisie = base, dans l\'ordre (priorité puis libellé)', JSON.stringify(libelles) === JSON.stringify(base0.map((m) => m.libelle)), JSON.stringify({ ecran: libelles, base: base0.map((m) => m.libelle) }));
    const iM = libelles.indexOf(MANQUE);
    ok('« ' + MANQUE + ' » présent, juste avant « Autre »', iM >= 0 && libelles[iM + 1] === 'Autre', JSON.stringify(libelles.slice(-3)));
    const mBase = base0.find((m) => m.libelle === MANQUE);
    ok('Base : motif MVR_MANQUE_RAYON actif, libellé exact (octets latin1 = ASCII)', mBase && mBase.id === 'MVR_MANQUE_RAYON'
      && q("SELECT HEX(str_LIBELLE) FROM t_motif_vente_ratee WHERE lg_MOTIF_ID = 'MVR_MANQUE_RAYON'") === Buffer.from(MANQUE, 'latin1').toString('hex').toUpperCase(), JSON.stringify(mBase));
    ok('Ergonomie : chaque motif tient en entier dans la liste de saisie (aucun libellé coupé)', listeSaisie.length > 0 && listeSaisie.every((x) => !x.coupe), JSON.stringify(listeSaisie.filter((x) => x.coupe)));

    /* ----- 2. saisie a la chaine des 7 demandes ----- */
    // ids : declare hors du try (retrait final par identifiant)
    for (const l of LIGNES) {
      const cProd = await champ('Produit demandé');
      if (l.libre) {
        await taper('Produit demandé', l.libre);
        await p.waitForTimeout(900); // recherche distante : aucun produit, le texte reste en saisie libre
      } else {
        const cip = P[l.produit][1];
        await taper('Produit demandé', cip);
        const item = p.locator('#' + cProd.picker + ' .x-boundlist-item').filter({ hasText: cip }).first();
        await item.waitFor({ timeout: 20000 });
        await item.click();
      }
      await taper('Quantité', l.qte);
      await taper('Client', client(l));
      if (l.tel) { await taper('Téléphone', l.tel); }
      await choisirDansListe(await champ('Motif *'), l.motif);
      const [rep] = await Promise.all([
        p.waitForResponse((r) => /\/api\/v1\/ventes-ratees$/.test(r.url()) && r.request().method() === 'POST', { timeout: 30000 }),
        p.click('#' + await bouton('Ajouter'))]);
      const j = await rep.json();
      if (!j.success) { throw new Error('Ajout refusé pour ' + l.c + ' : ' + j.msg); }
      ids[l.c] = j.id;
      await p.waitForFunction((id) => { const c = Ext.getCmp(id); return c && !c.getRawValue(); }, cProd.input.replace(/-inputEl$/, ''), { timeout: 10000 }).catch(() => {});
      await p.waitForTimeout(400);
    }
    await p.click('#' + await bouton('Fermer'));
    const saisies = lignesBase();
    const parId = (liste) => { const o = {}; liste.forEach((x) => { o[x.id] = x; }); return o; };
    const s = parId(saisies);
    ok('Base : exactement 7 demandes, une par saisie (identifiant rendu à la création), motif choisi, libellé copié = libellé du motif, utilisateur = compte d\'essai',
      saisies.length === 7 && LIGNES.every((l) => { const x = s[ids[l.c]]; return x && x.client === client(l) && x.motif === l.motif && x.libelleMotif === l.motif && x.qte === l.qte && x.user === ADMIN && (l.libre ? x.famille === '-' : x.famille === P[l.produit][0]); }),
      JSON.stringify(saisies));

    /* ----- registre filtre sur les clients du lancement ----- */
    const grille = async () => { await p.waitForFunction(() => { const m = Ext.ComponentQuery.query('ventesrateesmanager')[0]; return !m.storeRegistre.isLoading(); }, null, { timeout: 30000 });
      await p.waitForTimeout(500);
      return p.evaluate(() => { const g = Ext.ComponentQuery.query('ventesrateesmanager #grilleRegistre')[0], v = g.getView(), o = [];
        const col = (d) => g.columns.find((c) => c.dataIndex === d);
        g.getStore().getRange().forEach((r, i) => { const n = v.getNode(i); if (!n) { return; }
          const td = (d) => n.querySelector('.x-grid-cell-' + col(d).id);
          const cel = (d) => { const x = td(d); return x ? x.innerText.trim() : null; };
          const inner = td('motif') && td('motif').querySelector('.x-grid-cell-inner');
          o.push({ id: r.get('id'), client: cel('nomClient'), motif: cel('motif'), qte: Number(cel('quantite')), coupe: inner ? inner.scrollWidth > inner.clientWidth + 1 : null }); });
        return o; }); };
    const rechercher = async () => { await Promise.all([p.waitForResponse((r) => /ventes-ratees\/recherche\?/.test(r.url()), { timeout: 30000 }), cliquer(p, 'ventesrateesmanager #btnRechercher')]); return grille(); };
    await saisir(p, 'ventesrateesmanager #filtreDebut', JOUR);
    await saisir(p, 'ventesrateesmanager #filtreFin', JOUR);
    await saisir(p, 'ventesrateesmanager #filtreClient', RUN + ' L');
    let reg = await rechercher();
    ok('Registre : les 7 demandes du test, une fois chacune, motif et quantité saisis', ecarts(reg, LIGNES.map((l) => Object.assign({}, l, { modif: null }))).length === 0,
      JSON.stringify(ecarts(reg, LIGNES.map((l) => Object.assign({}, l, { modif: null })))));

    /* ----- modifications (L4, L7) par « Modifier », suppression (L6) par la croix ----- */
    const ligneGrille = async (cl) => {
      const sel = await p.evaluate((c) => { const g = Ext.ComponentQuery.query('ventesrateesmanager #grilleRegistre')[0], v = g.getView();
        const i = g.getStore().findBy((r) => r.get('nomClient') === c); const n = i >= 0 ? v.getNode(i) : null;
        if (!n) { return null; } n.setAttribute('data-e2e', c); return true; }, cl);
      if (!sel) { throw new Error('Ligne absente du registre : ' + cl); }
      return p.locator('[data-e2e="' + cl + '"]');
    };
    for (const l of LIGNES.filter((x) => x.modif)) {
      const ligne = await ligneGrille(client(l));
      await ligne.locator('td').nth(1).click();
      await cliquer(p, 'ventesrateesmanager #btnModifier');
      await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((x) => x.vrSaisie && x.isVisible() && x.title === 'Modifier la demande'), null, { timeout: 15000 });
      await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('window').filter((x) => x.vrSaisie && x.isVisible())[0];
        const f = w.query('combobox').filter((x) => x.fieldLabel === 'Motif *')[0]; return f && f.getValue(); }, null, { timeout: 15000 });
      const motifPresente = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => x.vrSaisie && x.isVisible())[0];
        return w.query('combobox').filter((x) => x.fieldLabel === 'Motif *')[0].getRawValue(); });
      ok('Modifier ' + l.c + ' : la fenêtre présente le motif saisi « ' + l.motif + ' »', motifPresente === l.motif, motifPresente);
      await choisirDansListe(await champ('Motif *'), l.modif.motif);
      if (l.modif.qte) { await taper('Quantité', l.modif.qte); }
      const [rep] = await Promise.all([
        p.waitForResponse((r) => r.url().indexOf('/api/v1/ventes-ratees/' + ids[l.c]) >= 0 && r.request().method() === 'PUT', { timeout: 30000 }),
        p.click('#' + await bouton('Enregistrer'))]);
      const j = await rep.json();
      if (!j.success) { throw new Error('Modification refusée pour ' + l.c + ' : ' + j.msg); }
      await grille();
    }
    for (const l of LIGNES.filter((x) => x.supprimer)) {
      await p.waitForFunction(() => { const c = Ext.ComponentQuery.query('ventesrateesmanager #colonneSupprimer')[0]; return c && c.isVisible(); }, null, { timeout: 15000 });
      const ligne = await ligneGrille(client(l));
      await ligne.locator('.x-action-col-icon').first().click();
      const m = await attendreMessage(p, 'Retirer', 10000);
      if (!m) { throw new Error('Confirmation de suppression absente'); }
      await Promise.all([p.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().indexOf('/api/v1/ventes-ratees/' + ids[l.c]) >= 0, { timeout: 30000 }), repondre(p, 'yes')]);
      await grille();
    }
    reg = await rechercher();
    const base = lignesBase();
    const b2 = parId(base);
    const ecartsBase = LIGNES.filter((l) => { const y = b2[ids[l.c]], a = attendu(l);
      if (!y || y.client !== client(l)) { return true; }
      if (l.supprimer) { return y.statut !== 'delete' || y.motif !== l.motif || y.qte !== l.qte; }
      return y.motif !== a.motif || y.libelleMotif !== a.motif || y.qte !== a.qte || y.statut !== 'enable'; });
    ok('Base après modifications : 7 lignes ; L4 et L7 modifiées (motif copié = libellé du motif) ; L6 supprimée (statut delete, motif et quantité gardés)',
      base.length === 7 && ecartsBase.length === 0, JSON.stringify(base));
    const eReg = ecarts(reg, ACTIVES);
    ok('Registre (colonne Motif, Qté) = base, ligne par ligne ; L6 retirée', eReg.length === 0 && reg.every((x) => b2[x.id] && b2[x.id].client === x.client), JSON.stringify(eReg));
    ok('Base : identifiants des motifs (L1, L2, L4 -> MVR_MANQUE_RAYON ; L3 -> MVR_RUPTURE ; L5 -> MVR_PRIX ; L7 -> MVR_DELAI)',
      MANQUES.every((l) => b2[ids[l.c]].motifId === 'MVR_MANQUE_RAYON') && b2[ids.L3].motifId === 'MVR_RUPTURE' && b2[ids.L5].motifId === 'MVR_PRIX' && b2[ids.L7].motifId === 'MVR_DELAI',
      JSON.stringify(base.map((x) => x.client + '=' + x.motifId)));
    ok('Encodage : « Prix refusé par le client » stocké en latin1 (é = E9, pas de double encodage), restitué à l\'identique à l\'écran',
      b2[ids.L5].hex === Buffer.from('Prix refusé par le client', 'latin1').toString('hex').toUpperCase() && (reg.find((x) => x.client === client(LIGNES[4])) || {}).motif === 'Prix refusé par le client', b2[ids.L5].hex);
    const coupeReg = reg.filter((x) => x.coupe);
    ok('Ergonomie : le motif tient en entier dans la colonne Motif du registre (1600 px)', coupeReg.length === 0, JSON.stringify(coupeReg));

    /* ----- impressions et exports : clic -> fichier recu, delai plafonne ----- */
    const fichier = async (requete, motifUrl) => {
      const t0 = Date.now();
      let fin = 0, resoudre = null;
      const recu = new Promise((resolve) => { resoudre = resolve; });
      const surDl = async (d) => {
        if (!motifUrl.test(d.url()) && !(adressePdf && d.url().indexOf(adressePdf) >= 0)) { return; } // telechargement d'une autre action
        const f = path.join(TMP, Date.now() + '-' + d.suggestedFilename()); await d.saveAs(f); fin = fin || Date.now(); resoudre(f);
      };
      /* Chromium sans fenetre ne rend ni la reponse ni le telechargement du PDF ouvert dans un onglet : l'onglet
         donne l'adresse demandee (outils/poste.js), le fichier y est relu avec la session des qu'elle apparait */
      let actif = true, adressePdf = ''; // adresse du PDF annoncee par la reponse du bouton (cle « msg »)
      const surAjax = async (r) => { if (motifUrl.test(r.url()) && /\/print\?/.test(r.url())) { try { adressePdf = (await r.json()).msg || ''; } catch (e) { /* pas de JSON */ } } };
      p.on('response', surAjax);
      const surPage = (pg) => {
        pg.on('download', surDl);
        (async () => {
          while (actif && !fin) {
            const u = pg.url();
            if (adressePdf && u.indexOf(adressePdf) >= 0) {
              const t = Date.now();
              try {
                let corps = await (await ctx.request.get(u)).body();
                /* domaine d'essai : le serveur ecrit ses PDF dans le dossier des editions du poste (support/editions.js),
                   que seul le domaine principal sert ; le fichier y est lu s'il n'est pas servi ici */
                if (corps.slice(0, 4).toString() !== '%PDF') { const disque = editions.fichierEdition(u); corps = fs.existsSync(disque) ? fs.readFileSync(disque) : null; }
                if (corps && corps.slice(0, 4).toString() === '%PDF' && !fin) { const f = path.join(TMP, t + '-onglet.pdf'); fs.writeFileSync(f, corps); fin = Date.now(); resoudre(f); }
              } catch (e) { /* nouvel essai */ }
            }
            await new Promise((r) => setTimeout(r, 100));
          }
        })();
      };
      /* PDF affiche dans l'onglet (navigateur avec visionneuse) : la reponse du fichier marque l'arrivee */
      const surRep = async (r) => {
        if (!(adressePdf && r.url().indexOf(adressePdf) >= 0 && r.status() === 200)) { return; }
        const t = Date.now();
        /* corps de la reponse de l'onglet ; s'il n'est pas lisible (PDF de navigation), meme adresse relue avec la session */
        let corps = null;
        try { corps = await r.body(); } catch (e) { try { corps = await (await ctx.request.get(r.url())).body(); } catch (e2) { corps = null; } }
        if (corps && corps.slice(0, 4).toString() === '%PDF') { const f = path.join(TMP, t + '.pdf'); fs.writeFileSync(f, corps); fin = fin || t; resoudre(f); }
      };
      ctx.on('page', surPage); p.on('download', surDl); ctx.on('response', surRep);
      const minuterie = setTimeout(() => resoudre(''), 60000);
      await cliquer(p, requete);
      const chemin = await recu;
      clearTimeout(minuterie);
      actif = false;
      p.off('response', surAjax);
      ctx.off('page', surPage); p.off('download', surDl); ctx.off('response', surRep);
      await p.waitForTimeout(500);
      for (const pg of ctx.pages()) { if (pg !== p) { await pg.close().catch(() => {}); } }
      return { chemin, delai: fin ? fin - t0 : null };
    };
    const pdfTexte = (f) => execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8' }).replace(/\r/g, '');
    const xls = (f) => JSON.parse(execFileSync('python', ['-X', 'utf8', path.resolve(__dirname, '../outils/lire_xls.py'), f], { encoding: 'utf8' }))[0].lignes;
    const delais = [];
    const echap = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    /* PDF du registre : une ligne par demande (client du lancement), motif et quantite sur la meme ligne */
    const lignesPdfRegistre = (txt) => txt.split('\n').filter((x) => x.indexOf(RUN + ' L') >= 0).map((x) => {
      const cl = new RegExp('(' + echap(RUN) + ' L\\d+)(?!\\d)').exec(x)[1];
      const motif = base0.map((m) => m.libelle).filter((lib) => x.indexOf(lib) >= 0).sort((a, z) => z.length - a.length)[0] || null;
      /* quantite : colonne « Qté », juste avant le client */
      const qm = new RegExp('\\s(\\d+)\\s+' + echap(cl) + '(?!\\d)').exec(x);
      return { client: cl, motif, qte: qm ? Number(qm[1]) : null };
    });
    const lignesTableur = (rows) => {
      const iEnt = rows.findIndex((r) => r.indexOf('Motif') >= 0 && r.indexOf('Client') >= 0);
      if (iEnt < 0) { return null; }
      const ent = rows[iEnt];
      return rows.slice(iEnt + 1).filter((r) => r.some((v) => String(v).trim() !== '')).map((r) => ({ client: String(r[ent.indexOf('Client')]), motif: String(r[ent.indexOf('Motif')]), qte: Number(r[ent.indexOf('Qté')]) }));
    };
    const exports = async (titre, attendues) => {
      const pdf = await fichier('ventesrateesmanager #btnImprimer', /recherche\/print/);
      delais.push(['PDF du registre' + titre, pdf.delai]);
      const tp = pdf.chemin ? pdfTexte(pdf.chemin) : '';
      const lp = pdf.chemin ? lignesPdfRegistre(tp) : null;
      /* « aucune autre ligne » : le sous-titre donne le nombre de demandes exportees (VentesRateesRessource.sousTitre) */
      const nbPdf = (/(\d+) demande\(s\)/.exec(tp) || [])[1];
      ok('PDF du registre' + titre + ' : chaque demande une fois, motif et quantité = base, aucune autre ligne (' + nbPdf + ' demande(s) annoncées)', lp && ecarts(lp, attendues).length === 0 && Number(nbPdf) === attendues.length, JSON.stringify(lp ? ecarts(lp, attendues) : 'pas de PDF'));
      const xl = await fichier('ventesrateesmanager #btnExcel', /recherche\/excel/);
      delais.push(['Excel du registre' + titre, xl.delai]);
      const lx = xl.chemin ? lignesTableur(xls(xl.chemin)) : null;
      ok('Excel du registre' + titre + ' : chaque demande une fois, motif et quantité = base, aucune autre ligne', lx && ecarts(lx, attendues).length === 0, JSON.stringify(lx ? ecarts(lx, attendues) : 'pas d\'Excel'));
      const csv = await fichier('ventesrateesmanager #btnCsv', /recherche\/csv/);
      delais.push(['CSV du registre' + titre, csv.delai]);
      const lc = csv.chemin ? lignesTableur(lireCsv(fs.readFileSync(csv.chemin, 'utf8').replace(/^\ufeff/, ''))) : null;
      ok('CSV du registre' + titre + ' (UTF-8) : chaque demande une fois, motif et quantité = base, accents intacts, aucune autre ligne', lc && ecarts(lc, attendues).length === 0, JSON.stringify(lc ? ecarts(lc, attendues) : 'pas de CSV'));
    };
    await exports('', ACTIVES);

    /* ----- registre filtre sur le motif « Manque dans nos rayons », puis memes exports ----- */
    const cFiltre = await p.evaluate(() => { const f = Ext.ComponentQuery.query('ventesrateesmanager #filtreMotif')[0];
      const t = f.triggerEl.item ? f.triggerEl.item(0) : f.triggerEl.first(); return { trigger: t.dom.id, picker: f.getPicker().getId() }; });
    await ouvrirListe(cFiltre);
    const listeFiltre = await lireListe(cFiltre);
    await fermerListe(cFiltre);
    ok('Filtre « Motif » du registre : même liste que la base, dans l\'ordre, aucun libellé coupé', JSON.stringify(listeFiltre.map((x) => x.t)) === JSON.stringify(base0.map((m) => m.libelle)) && listeFiltre.every((x) => !x.coupe), JSON.stringify(listeFiltre));
    await choisirDansListe(cFiltre, MANQUE);
    const regManque = await rechercher();
    const enBase = base.filter((x) => x.motifId === 'MVR_MANQUE_RAYON' && x.statut === 'enable').map((x) => x.client).sort();
    ok('Registre filtré sur « ' + MANQUE + ' » : exactement L1, L2, L4, une fois chacune (base : lg_MOTIF_ID = MVR_MANQUE_RAYON, actives)',
      ecarts(regManque, MANQUES).length === 0 && JSON.stringify(enBase) === JSON.stringify(MANQUES.map(client).sort()), JSON.stringify({ ecarts: ecarts(regManque, MANQUES), enBase }));
    await exports(' filtré sur « ' + MANQUE + ' »', MANQUES);

    /* ----- liste du jour (bouton panier du bandeau) ----- */
    await p.locator('.hdr-panier').first().click();
    await p.waitForFunction(() => Ext.getCmp('vr-modale') && Ext.ComponentQuery.query('window').some((x) => x.vrSaisie && x.isVisible()), null, { timeout: 20000 });
    await p.waitForTimeout(800);
    await p.click('#' + await bouton('Fermer'));
    await p.waitForFunction(() => { const g = Ext.getCmp('vr-modale').query('gridpanel')[0]; return g && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 20000 });
    await p.waitForTimeout(500);
    const jour = await p.evaluate(() => { const g = Ext.getCmp('vr-modale').query('gridpanel')[0], v = g.getView(), o = [];
      const col = (d) => g.columns.find((c) => c.dataIndex === d);
      g.getStore().getRange().forEach((r, i) => { const n = v.getNode(i); if (!n) { return; }
        const td = (d) => n.querySelector('.x-grid-cell-' + col(d).id);
        const cel = (d) => { const x = td(d); return x ? x.innerText.trim() : null; };
        const inner = td('motif') && td('motif').querySelector('.x-grid-cell-inner');
        o.push({ id: r.get('id'), client: cel('nomClient'), motif: cel('motif'), qte: Number(cel('quantite')), coupe: inner ? inner.scrollWidth > inner.clientWidth + 1 : null }); });
      return o; });
    const jourTest = jour.filter((x) => String(x.client).indexOf(RUN) === 0);
    ok('Liste du jour (panier du bandeau) : motif et quantité = base, une fois chacune ; L6 absente', ecarts(jourTest, ACTIVES).length === 0, JSON.stringify(ecarts(jourTest, ACTIVES)));
    const coupeJour = jourTest.filter((x) => x.coupe).map((x) => x.client + ' : ' + x.motif);
    ok('Ergonomie : le motif tient en entier dans la colonne Motif de la liste du jour', coupeJour.length === 0, JSON.stringify(coupeJour));
    await p.locator('#vr-modale .x-tool-close').first().click();
    await p.waitForTimeout(500);

    /* ----- analyse « Principaux motifs » de la journee ----- */
    const ongletAnalyse = await p.evaluate(() => { const m = Ext.ComponentQuery.query('ventesrateesmanager')[0];
      const t = m.getTabBar().items.findBy((x) => x.card && x.card.getItemId() === 'ongletAnalyse'); return t.getId(); });
    await Promise.all([p.waitForResponse((r) => /ventes-ratees\/analyse\?/.test(r.url()), { timeout: 30000 }), p.click('#' + ongletAnalyse)]);
    await p.waitForFunction(() => { const d = document.getElementById('vr-analyse'); return d && d.querySelector('table'); }, null, { timeout: 30000 });
    await p.waitForTimeout(500);
    const anaEcran = await p.evaluate(() => { const o = {};
      const bloc = Array.from(document.querySelectorAll('#vr-analyse > div')).find((d) => d.firstChild && d.firstChild.innerText === 'Principaux motifs');
      if (!bloc) { return null; }
      Array.from(bloc.querySelectorAll('tr')).slice(1).forEach((tr) => { const td = tr.querySelectorAll('td'); if (td.length >= 3) { o[td[0].innerText.trim()] = [Number(td[1].innerText), Number(td[2].innerText)]; } });
      return o; });
    const anaBase = analyseBase();
    const tri = (o) => JSON.stringify(Object.keys(o || {}).sort().map((k) => k + '=' + (o[k] || []).join('/')));
    ok('Analyse « Principaux motifs » (écran) = base, motif par motif (demandes/quantité de la journée)', !!anaEcran && tri(anaEcran) === tri(anaBase), JSON.stringify({ ecran: anaEcran, base: anaBase }));
    const apport = {};
    new Set(Object.keys(anaBase).concat(Object.keys(anaAvant))).forEach((k) => { const a = anaBase[k] || [0, 0], v = anaAvant[k] || [0, 0]; if (a[0] !== v[0] || a[1] !== v[1]) { apport[k] = [a[0] - v[0], a[1] - v[1]]; } });
    ok('Analyse : apport exact du test (après - avant) = Manque 3/9, Rupture 1/1, Prix refusé 1/5, Délai 1/2 ; rien d\'autre', tri(apport) === tri(APPORT), JSON.stringify({ apport, attendu: APPORT }));

    const pdfA = await fichier('ventesrateesmanager #btnAnalysePdf', /analyse\/print/);
    delais.push(['PDF de l\'analyse', pdfA.delai]);
    const txtA = pdfA.chemin ? pdfTexte(pdfA.chemin).split('\n') : [];
    const debut = txtA.findIndex((x) => x.trim() === 'Principaux motifs');
    const finA = txtA.findIndex((x, i) => i > debut && x.trim() === 'Demandes par jour');
    const anaPdf = {};
    txtA.slice(debut + 1, finA > 0 ? finA : undefined).forEach((x) => { const m = /^\s*(.+?)\s{2,}(\d+)\s+(\d+)\s+(\d+)\s*$/.exec(x); if (m) { anaPdf[m[1].trim()] = [Number(m[2]), Number(m[3])]; } });
    ok('PDF de l\'analyse, section « Principaux motifs » = base, motif par motif', debut >= 0 && tri(anaPdf) === tri(anaBase), JSON.stringify({ pdf: anaPdf, base: anaBase }));

    const xlsA = await fichier('ventesrateesmanager #btnAnalyseExcel', /analyse\/excel/);
    delais.push(['Excel de l\'analyse', xlsA.delai]);
    const fa = xlsA.chemin ? xls(xlsA.chemin) : [];
    const anaXl = {}; fa.filter((r) => r[0] === 'Principaux motifs').forEach((r) => { anaXl[r[1]] = [Number(r[2]), Number(r[3])]; });
    ok('Excel de l\'analyse, section « Principaux motifs » = base, motif par motif', fa.length > 0 && tri(anaXl) === tri(anaBase), JSON.stringify({ excel: anaXl, base: anaBase }));

    ok('Délai d\'affichage des impressions et exports (clic -> fichier reçu) sous ' + PLAFOND_IMPRESSION / 1000 + ' s', delais.length === 8 && delais.every(([, d]) => d !== null && d <= PLAFOND_IMPRESSION),
      delais.map(([n, d]) => n + ' ' + (d === null ? 'jamais reçu' : d + ' ms')).join(', '));

    /* ----- petit ecran 1280 x 600 : motif entier dans le registre, defilement jusqu'a la derniere ligne, pagination visible ----- */
    const ctx2 = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p2 = await ctx2.newPage();
    p2.on('pageerror', (e) => err.push(e.message));
    await connexion(p2, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(p2, menu.parent.replace(/<[^>]*>/g, '').trim(), menu.entree.replace(/<[^>]*>/g, '').trim());
    await p2.waitForFunction(() => { const m = Ext.ComponentQuery.query('ventesrateesmanager')[0]; return m && m.down('#grilleRegistre') && !m.storeRegistre.isLoading(); }, null, { timeout: 60000 });
    /* la marque du lancement suffit a isoler les demandes du test : pas de dates a saisir sur ce petit ecran. Le champ
       produit prend la main a l'ouverture de l'ecran (focus differe) : les filtres sont relus et ressaisis au besoin */
    await p2.waitForTimeout(1000);
    for (let essai = 0; essai < 3; essai++) {
      await saisir(p2, 'ventesrateesmanager #filtreClient', RUN + ' L');
      const f = await p2.evaluate(() => { const m = Ext.ComponentQuery.query('ventesrateesmanager')[0]; return { produit: m.down('#filtreProduit').getValue() || '', client: m.down('#filtreClient').getValue() || '' }; });
      if (f.client === RUN + ' L' && !f.produit) { break; }
      if (f.produit) { await cliquer(p2, 'ventesrateesmanager #filtreProduit'); await p2.keyboard.press('Control+A'); await p2.keyboard.press('Delete'); await p2.keyboard.press('Tab'); }
    }
    for (let essai = 0; essai < 3; essai++) {
      await Promise.all([p2.waitForResponse((r) => /ventes-ratees\/recherche\?/.test(r.url()), { timeout: 30000 }), cliquer(p2, 'ventesrateesmanager #btnRechercher')]);
      const vu = await p2.waitForFunction((n) => { const m = Ext.ComponentQuery.query('ventesrateesmanager')[0]; return !m.storeRegistre.isLoading() && m.storeRegistre.getCount() === n; }, ACTIVES.length, { timeout: 10000 }).then(() => true).catch(() => false);
      if (vu) { break; }
    }
    const filtres2 = await p2.evaluate(() => Ext.ComponentQuery.query('ventesrateesmanager')[0].parametresRegistre());
    await p2.waitForTimeout(800);
    const petit = await p2.evaluate(() => { const g = Ext.ComponentQuery.query('ventesrateesmanager #grilleRegistre')[0], v = g.getView();
      const col = g.columns.find((c) => c.dataIndex === 'motif'), o = { coupes: [], n: g.getStore().getCount() };
      g.getStore().getRange().forEach((r, i) => { const n = v.getNode(i), inner = n && n.querySelector('.x-grid-cell-' + col.id + ' .x-grid-cell-inner');
        if (!inner || inner.scrollWidth > inner.clientWidth + 1 || inner.scrollHeight > inner.clientHeight + 1) { o.coupes.push(r.get('motif')); } });
      const el = v.getEl().dom; el.scrollTop = el.scrollHeight;
      return o; });
    await p2.waitForTimeout(400);
    const bas = await p2.evaluate(() => { const g = Ext.ComponentQuery.query('ventesrateesmanager #grilleRegistre')[0], v = g.getView();
      const der = v.getNode(g.getStore().getCount() - 1), vr = v.getEl().dom.getBoundingClientRect(), dr = der ? der.getBoundingClientRect() : null;
      const barre = g.down('pagingtoolbar').getEl().dom.getBoundingClientRect();
      return { derniere: !!dr && dr.bottom <= vr.bottom + 1 && dr.top >= vr.top - 1, barre: barre.bottom <= window.innerHeight + 1 && barre.height > 0, colonne: g.columns.find((c) => c.dataIndex === 'motif').getWidth() }; });
    ok('Ergonomie 1280 x 600 : motif entier dans le registre (retour à la ligne), dernière ligne atteinte au défilement, barre de pagination visible',
      petit.n === ACTIVES.length && petit.coupes.length === 0 && bas.derniere && bas.barre, JSON.stringify({ petit, bas, filtres2 }));
    await ctx2.close();

    /* ----- bilan avant / apres (avant le retrait) ----- */
    const fin = lignesBase();
    ok('Bilan : exactement les 7 lignes du test (6 actives, 1 supprimée), aucune autre ligne du registre touchée (toutes colonnes)',
      fin.length === 7 && fin.filter((x) => x.statut === 'enable').length === 6 && fin.filter((x) => x.statut === 'delete').length === 1 && autresLignes() === autresAvant,
      JSON.stringify({ lignes: fin.length, autresAvant, autresApres: autresLignes() }));
    const annexesApres = effetsAnnexes(P.map((x) => x[0]));
    ok('Bilan : aucun effet annexe (commandes, suggestions de réappro et de réserve, mouvements, stock des produits saisis inchangés)', annexesApres === annexesAvant, annexesAvant + ' -> ' + annexesApres);
    ok('Bilan : table des motifs inchangée par le test (aucun motif ajouté, supprimé ni modifié)', tableMotifs() === motifsAvant);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    /* chaque retrait est tente meme si le precedent echoue */
    const tenter = async (f) => { try { await f(); } catch (e) { console.log('retrait en échec : ' + e.message); } };
    await tenter(async () => { if (b) { await b.close(); } });
    /* lignes de ce lancement : par identifiant, et par la marque du lancement (absente de la base au depart) pour une
       saisie dont la reponse n'aurait pas ete lue */
    await tenter(() => { const cr = Object.values(ids); exec(`DELETE FROM t_vente_ratee WHERE ${cr.length ? `lg_VENTE_RATEE_ID IN ('${cr.join("','")}') OR ` : ''}str_NOM_CLIENT LIKE '${RUN} L%';`); });
    await tenter(() => { if (privPoses.length) { exec(`DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE IN ('${privPoses.join("','")}');`); } });
    await tenter(() => fs.rmSync(TMP, { recursive: true, force: true }));
    let propre = false;
    try {
      propre = q(`SELECT COUNT(*) FROM t_vente_ratee WHERE str_NOM_CLIENT LIKE '${RUN}%'`) === '0' && (!privPoses.length || q(`SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE IN ('${privPoses.join("','")}')`) === '0')
        && (motifsAvant === null || tableMotifs() === motifsAvant) && (autresAvant === null || autresLignes() === autresAvant) && (droitsAvant === null || droitsRoles() === droitsAvant);
    } catch (e) { console.log(e.message); }
    ok('Jeu d\'essai retiré : aucune ligne du lancement, droits des rôles revenus à l\'identique, motifs et autres lignes intacts', propre);
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
