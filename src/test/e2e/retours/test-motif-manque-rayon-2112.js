/* PLAN DU 20/12, POINT 3 : MOTIF DE VENTE RATEE « MANQUE DANS NOS RAYONS », JUSTE AVANT « AUTRE ».
 * Le produit est en stock (en reserve) mais absent du rayon : simple enregistrement, aucun declencheur.
 *
 * Par l'ecran « Ventes ratées » (menu SERVICE CLIENT), compte d'essai, marque ZZE2EMR (clients « ZZE2EMR Lx ») :
 *  1. listes des motifs (fenetre « Nouvelle vente ratée » et filtre « Motif » du registre) = base, dans l'ordre de
 *     MotifVenteRatee.findActifs (actifs, priorite puis libelle) ; « Manque dans nos rayons » juste avant « Autre »,
 *     libelle entier dans la liste ;
 *  2. saisie de 7 demandes variees par « Nouvelle demande » (saisie a la chaine) :
 *       L1 saisie libre, qte 3, Manque dans nos rayons      L2 produit connu, qte 2, Manque dans nos rayons
 *       L3 saisie libre, qte 1, Rupture de stock            L4 saisie libre, qte 4, Autre -> modifiee en Manque
 *       L5 produit connu, qte 5, Prix refusé par le client (libelle accentue, table latin1)
 *       L6 saisie libre, qte 2, Manque -> supprimee par la croix
 *       L7 saisie libre, qte 1, Manque -> modifiee en Délai trop long, qte 2
 *  3. rapprochement ligne par ligne (client -> motif, quantite) : registre (colonne Motif), registre filtre sur le
 *     motif, liste du jour (bouton panier du bandeau), PDF, Excel et CSV du registre, base (lg_MOTIF_ID, str_MOTIF,
 *     octets latin1) ; analyse « Principaux motifs » (ecran, PDF, Excel) = base, motif par motif, sur la journee ;
 *  4. delai d'affichage des impressions et exports (clic -> fichier recu) plafonne ;
 *  5. bilan avant / apres : seules les 7 lignes du test (6 actives, 1 supprimee), aucun motif ajoute ni modifie par le
 *     test, aucune autre ligne du registre touchee ; tout est retire a la fin (lignes, droits poses pour le test).
 */
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu, cliquer, saisir, attendreMessage, repondre } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const MARQUE = 'ZZE2EMR';
const MANQUE = 'Manque dans nos rayons';
const PLAFOND_IMPRESSION = 10000; // ms entre le clic et le fichier recu (une journee de registre)
const TMP = fs.mkdtempSync(path.join(ENV_E2E.TMP, 'motif-manque-'));
const ADMIN = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const JOUR = q("SELECT DATE_FORMAT(CURDATE(), '%d/%m/%Y')");
const JOUR_SQL = q('SELECT CURDATE()');
const restaurations = [];

const nettoyer = () => exec(`DELETE FROM t_vente_ratee WHERE str_NOM_CLIENT LIKE '${MARQUE} L%';`);
const motifsBase = () => q("SELECT CONCAT_WS('|', lg_MOTIF_ID, str_LIBELLE) FROM t_motif_vente_ratee WHERE str_STATUT = 'enable' ORDER BY int_PRIORITY, str_LIBELLE")
  .split('\n').filter(Boolean).map((l) => { const c = l.split('|'); return { id: c[0], libelle: c[1] }; });
const tableMotifs = () => q("SELECT GROUP_CONCAT(CONCAT_WS('|', lg_MOTIF_ID, HEX(str_LIBELLE), int_PRIORITY, str_STATUT, IFNULL(dt_CREATED, '-'), IFNULL(dt_UPDATED, '-')) ORDER BY lg_MOTIF_ID SEPARATOR ';') FROM t_motif_vente_ratee");
const autresLignes = () => q(`SELECT CONCAT(COUNT(*), ':', IFNULL(MD5(GROUP_CONCAT(CONCAT_WS('|', lg_VENTE_RATEE_ID, IFNULL(lg_MOTIF_ID, '-'), IFNULL(HEX(str_MOTIF), '-'), int_QUANTITE, str_STATUT, IFNULL(dt_UPDATED, '-'), bool_COMMANDE) ORDER BY lg_VENTE_RATEE_ID)), '-')) FROM t_vente_ratee WHERE str_NOM_CLIENT IS NULL OR str_NOM_CLIENT NOT LIKE '${MARQUE} L%'`);
const lignesBase = () => {
  const o = {};
  q("SELECT CONCAT_WS('|', v.str_NOM_CLIENT, IFNULL(v.lg_MOTIF_ID, '-'), IFNULL(v.str_MOTIF, '-'), HEX(v.str_MOTIF), v.int_QUANTITE, v.str_STATUT, IFNULL(m.str_LIBELLE, '-'), IFNULL(v.lg_FAMILLE_ID, '-'), v.lg_USER_ID)"
    + ` FROM t_vente_ratee v LEFT JOIN t_motif_vente_ratee m ON m.lg_MOTIF_ID = v.lg_MOTIF_ID WHERE v.str_NOM_CLIENT LIKE '${MARQUE} L%'`)
    .split('\n').filter(Boolean).forEach((l) => { const c = l.split('|'); o[c[0]] = { motifId: c[1], motif: c[2], hex: c[3], qte: Number(c[4]), statut: c[5], libelleMotif: c[6], famille: c[7], user: c[8] }; });
  return o;
};
/* analyse de la journee en base : comme le service (lignes actives du jour, motif copie, « (sans motif) » si vide) */
const analyseBase = () => {
  const o = {};
  q(`SELECT CONCAT_WS('|', IF(IFNULL(str_MOTIF, '') = '', '(sans motif)', str_MOTIF), COUNT(*), SUM(int_QUANTITE)) FROM t_vente_ratee WHERE str_STATUT = 'enable'`
    + ` AND dt_CREATED >= '${JOUR_SQL} 00:00:00' AND dt_CREATED <= '${JOUR_SQL} 23:59:59' GROUP BY BINARY IF(IFNULL(str_MOTIF, '') = '', '(sans motif)', str_MOTIF)`)
    .split('\n').filter(Boolean).forEach((l) => { const c = l.split('|'); o[c[0]] = c[1] + '/' + c[2]; });
  return o;
};

/* droits du menu et de la croix pour les roles du compte d'essai qui ne les ont pas : poses avant la connexion (le
   menu est lu a la connexion), retires a la fin ; seules les lignes posees ici sont supprimees */
function accorderDroits() {
  const roles = q(`SELECT lg_ROLE_ID FROM t_role_user WHERE lg_USER_ID = '${ADMIN}'`).split('\n').filter(Boolean);
  ['P_SM_VENTES_RATEES', 'P_BTN_SUPPRIMER_VENTE_RATEE'].forEach((nom, k) => {
    const priv = q(`SELECT IFNULL((SELECT lg_PRIVELEGE_ID FROM t_privilege WHERE str_NAME = '${nom}' LIMIT 1), '')`);
    roles.forEach((r, i) => {
      if (priv && q(`SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_ID = '${r}' AND lg_PRIVILEGE_ID = '${priv}'`) === '0') {
        const id = MARQUE + '-PRIV-' + k + '-' + i;
        restaurations.push(`DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '${id}'`);
        exec(`INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) VALUES ('${id}', '${r}', '${priv}', NOW(), NOW())`);
      }
    });
  });
}
const retirerDroits = () => { exec(`DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE '${MARQUE}-PRIV-%';`); };

/* deux produits connus, CIP a 7 chiffres que la recherche « contient » ne confond avec aucun autre */
const produits = () => q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP) FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$'"
  + " AND f.str_NAME NOT LIKE '%''%' AND f.str_NAME NOT LIKE '%\\\\%%' ORDER BY f.lg_FAMILLE_ID LIMIT 40 OFFSET 17").split('\n').filter(Boolean)
  .map((l) => l.split('|')).filter(([, cip]) => q(`SELECT COUNT(*) FROM t_famille WHERE str_STATUT = 'enable' AND (int_CIP LIKE '%${cip}%' OR str_NAME LIKE '%${cip}%' OR int_EAN13 LIKE '%${cip}%')`) === '1')
  .slice(0, 2);

const LIGNES = [
  { c: 'L1', libre: 'ZZE2EMR SIROP ESSAI A', qte: 3, motif: MANQUE, tel: '0701010101' },
  { c: 'L2', produit: 0, qte: 2, motif: MANQUE },
  { c: 'L3', libre: 'ZZE2EMR CREME ESSAI B', qte: 1, motif: 'Rupture de stock' },
  { c: 'L4', libre: 'ZZE2EMR GEL ESSAI C', qte: 4, motif: 'Autre', modif: { motif: MANQUE } },
  { c: 'L5', produit: 1, qte: 5, motif: 'Prix refusé par le client', tel: '0505050505' },
  { c: 'L6', libre: 'ZZE2EMR SPRAY ESSAI D', qte: 2, motif: MANQUE, supprimer: true },
  { c: 'L7', libre: 'ZZE2EMR COLLYRE ESSAI E', qte: 1, motif: MANQUE, modif: { motif: 'Délai trop long', qte: 2 } }
];
const client = (l) => MARQUE + ' ' + l.c;
const attendu = (l) => ({ motif: (l.modif && l.modif.motif) || l.motif, qte: (l.modif && l.modif.qte) || l.qte });
const ACTIVES = LIGNES.filter((l) => !l.supprimer);

(async () => {
  nettoyer();
  retirerDroits();
  const motifsAvant = tableMotifs();
  const autresAvant = autresLignes();
  const P = produits();
  ok('Précondition : deux produits connus dont le CIP ne désigne qu\'eux', P.length === 2, JSON.stringify(P));
  accorderDroits();
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  let ctx = null;
  try {
    ctx = await b.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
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
    ok('« ' + MANQUE + ' » présent, juste avant « Autre » (dernier)', iM >= 0 && libelles[iM + 1] === 'Autre' && iM + 2 === libelles.length,
      JSON.stringify(libelles.slice(-3)));
    const mBase = base0.find((m) => m.libelle === MANQUE);
    ok('Base : motif MVR_MANQUE_RAYON actif, libellé exact (octets latin1 = ASCII)', mBase && mBase.id === 'MVR_MANQUE_RAYON'
      && q("SELECT HEX(str_LIBELLE) FROM t_motif_vente_ratee WHERE lg_MOTIF_ID = 'MVR_MANQUE_RAYON'") === Buffer.from(MANQUE, 'latin1').toString('hex').toUpperCase(), JSON.stringify(mBase));
    ok('Ergonomie : chaque motif tient en entier dans la liste (aucun libellé coupé)', listeSaisie.length > 0 && listeSaisie.every((x) => !x.coupe), JSON.stringify(listeSaisie.filter((x) => x.coupe)));

    /* ----- 2. saisie a la chaine des 7 demandes ----- */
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
      await p.waitForFunction((id) => { const c = Ext.getCmp(id); return c && !c.getRawValue(); }, cProd.input.replace(/-inputEl$/, ''), { timeout: 10000 }).catch(() => {});
      await p.waitForTimeout(400);
    }
    await p.click('#' + await bouton('Fermer'));
    const saisies = lignesBase();
    ok('Base : 7 demandes saisies par l\'écran, motif choisi, libellé copié = libellé du motif, utilisateur = compte d\'essai',
      LIGNES.every((l) => { const x = saisies[client(l)]; return x && x.motif === l.motif && x.libelleMotif === l.motif && x.qte === l.qte && x.user === ADMIN && (l.libre ? x.famille === '-' : x.famille === P[l.produit][0]); }),
      JSON.stringify(saisies));

    /* ----- registre filtre sur les clients du test ----- */
    const grille = async () => { await p.waitForFunction(() => { const m = Ext.ComponentQuery.query('ventesrateesmanager')[0]; return !m.storeRegistre.isLoading(); }, null, { timeout: 30000 });
      await p.waitForTimeout(500);
      return p.evaluate(() => { const g = Ext.ComponentQuery.query('ventesrateesmanager #grilleRegistre')[0], v = g.getView(), o = {};
        const col = (d) => g.columns.find((c) => c.dataIndex === d);
        g.getStore().getRange().forEach((r, i) => { const n = v.getNode(i); if (!n) { return; }
          const cel = (d) => { const td = n.querySelector('.x-grid-cell-' + col(d).id); return td ? td.innerText.trim() : null; };
          o[cel('nomClient')] = { motif: cel('motif'), qte: Number(cel('quantite')), id: r.get('id') }; });
        return o; }); };
    const rechercher = async () => { await Promise.all([p.waitForResponse((r) => /ventes-ratees\/recherche\?/.test(r.url()), { timeout: 30000 }), cliquer(p, 'ventesrateesmanager #btnRechercher')]); return grille(); };
    await saisir(p, 'ventesrateesmanager #filtreDebut', JOUR);
    await saisir(p, 'ventesrateesmanager #filtreFin', JOUR);
    await saisir(p, 'ventesrateesmanager #filtreClient', MARQUE + ' L');
    let reg = await rechercher();
    ok('Registre : les 7 demandes du test, motif et quantité saisis', LIGNES.every((l) => reg[client(l)] && reg[client(l)].motif === l.motif && reg[client(l)].qte === l.qte), JSON.stringify(reg));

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
        p.waitForResponse((r) => /\/api\/v1\/ventes-ratees\/[^/?]+$/.test(r.url()) && r.request().method() === 'PUT', { timeout: 30000 }),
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
      await Promise.all([p.waitForResponse((r) => r.request().method() === 'DELETE' && /ventes-ratees\//.test(r.url()), { timeout: 30000 }), repondre(p, 'yes')]);
      await grille();
    }
    reg = await rechercher();
    const base = lignesBase();
    const ecartsReg = LIGNES.filter((l) => {
      const x = reg[client(l)], y = base[client(l)], a = attendu(l);
      if (l.supprimer) { return !!x || !y || y.statut !== 'delete'; }
      return !x || !y || x.motif !== a.motif || x.qte !== a.qte || y.motif !== a.motif || y.libelleMotif !== a.motif || y.qte !== a.qte || y.statut !== 'enable';
    });
    ok('Registre (colonne Motif, Qté) = base (str_MOTIF, libellé de lg_MOTIF_ID, quantité), ligne par ligne ; L4 et L7 modifiées, L6 retirée',
      ecartsReg.length === 0 && Object.keys(reg).length === ACTIVES.length, JSON.stringify({ ecarts: ecartsReg.map((l) => ({ l: l.c, ecran: reg[client(l)], base: base[client(l)] })), reg }));
    ok('Base : identifiants des motifs (L1, L2, L4 -> MVR_MANQUE_RAYON ; L7 -> MVR_DELAI ; L5 -> MVR_PRIX)',
      ['L1', 'L2', 'L4'].every((c) => base[MARQUE + ' ' + c].motifId === 'MVR_MANQUE_RAYON') && base[MARQUE + ' L7'].motifId === 'MVR_DELAI' && base[MARQUE + ' L5'].motifId === 'MVR_PRIX',
      JSON.stringify(Object.keys(base).map((k) => k + '=' + base[k].motifId)));
    ok('Encodage : « Prix refusé par le client » stocké en latin1 (é = E9, pas de double encodage), restitué à l\'identique à l\'écran',
      base[MARQUE + ' L5'].hex === Buffer.from('Prix refusé par le client', 'latin1').toString('hex').toUpperCase() && reg[MARQUE + ' L5'].motif === 'Prix refusé par le client', base[MARQUE + ' L5'].hex);

    /* ----- registre filtre sur le motif « Manque dans nos rayons » ----- */
    const cFiltre = await p.evaluate(() => { const f = Ext.ComponentQuery.query('ventesrateesmanager #filtreMotif')[0];
      const t = f.triggerEl.item ? f.triggerEl.item(0) : f.triggerEl.first(); return { trigger: t.dom.id, picker: f.getPicker().getId() }; });
    await ouvrirListe(cFiltre);
    const listeFiltre = (await lireListe(cFiltre)).map((x) => x.t);
    await fermerListe(cFiltre);
    ok('Filtre « Motif » du registre : même liste que la base, dans l\'ordre', JSON.stringify(listeFiltre) === JSON.stringify(base0.map((m) => m.libelle)), JSON.stringify(listeFiltre));
    await choisirDansListe(cFiltre, MANQUE);
    const regManque = await rechercher();
    const attManque = ACTIVES.filter((l) => attendu(l).motif === MANQUE).map(client).sort();
    ok('Registre filtré sur « ' + MANQUE + ' » : exactement L1, L2, L4 (base : lg_MOTIF_ID = MVR_MANQUE_RAYON, actives)',
      JSON.stringify(Object.keys(regManque).sort()) === JSON.stringify(attManque) && attManque.every((c) => regManque[c].motif === MANQUE)
      && JSON.stringify(Object.keys(base).filter((c) => base[c].motifId === 'MVR_MANQUE_RAYON' && base[c].statut === 'enable').sort()) === JSON.stringify(attManque),
      JSON.stringify(regManque));

    /* ----- impressions et exports : clic -> fichier recu, delai plafonne ----- */
    const fichier = async (requete, motifUrl) => {
      const t0 = Date.now();
      let fin = 0, resoudre = null;
      const recu = new Promise((resolve) => { resoudre = resolve; });
      const surDl = async (d) => { const f = path.join(TMP, Date.now() + '-' + d.suggestedFilename()); await d.saveAs(f); fin = fin || Date.now(); resoudre(f); };
      const surPage = (pg) => pg.on('download', surDl);
      /* PDF affiche dans l'onglet (navigateur avec visionneuse) : la reponse du fichier suffit */
      const surRep = async (r) => {
        if (!(motifUrl.test(r.url()) && /\.pdf(\?|$)/i.test(r.url()) && r.status() === 200)) { return; }
        try { const f = path.join(TMP, Date.now() + '.pdf'); fs.writeFileSync(f, await (await ctx.request.get(r.url())).body()); fin = fin || Date.now(); resoudre(f); } catch (e) { /* le telechargement prendra le relais */ }
      };
      ctx.on('page', surPage); p.on('download', surDl); ctx.on('response', surRep);
      const minuterie = setTimeout(() => resoudre(''), 60000);
      await cliquer(p, requete);
      const chemin = await recu;
      clearTimeout(minuterie);
      ctx.off('page', surPage); p.off('download', surDl); ctx.off('response', surRep);
      await p.waitForTimeout(500);
      for (const pg of ctx.pages()) { if (pg !== p) { await pg.close().catch(() => {}); } }
      return { chemin, delai: fin ? fin - t0 : null };
    };
    const pdfTexte = (f) => execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8' }).replace(/\r/g, '');
    const xls = (f) => JSON.parse(execFileSync('python', ['-X', 'utf8', path.resolve(__dirname, '../outils/lire_xls.py'), f], { encoding: 'utf8' }))[0].lignes;
    const delais = [];

    /* filtres remis a « tous les motifs » comme l'utilisateur : Vider, puis la journee et les clients du test */
    await cliquer(p, 'ventesrateesmanager #btnVider');
    await grille();
    await saisir(p, 'ventesrateesmanager #filtreDebut', JOUR);
    await saisir(p, 'ventesrateesmanager #filtreFin', JOUR);
    await saisir(p, 'ventesrateesmanager #filtreClient', MARQUE + ' L');
    reg = await rechercher();

    const pdfR = await fichier('ventesrateesmanager #btnImprimer', /reports|pdf/i);
    delais.push(['PDF du registre', pdfR.delai]);
    const txtR = pdfR.chemin ? pdfTexte(pdfR.chemin) : '';
    const ecartsPdf = ACTIVES.filter((l) => { const ligne = txtR.split('\n').find((x) => x.indexOf(client(l)) >= 0) || '';
      return ligne.indexOf(attendu(l).motif) < 0 || !new RegExp('\\s' + attendu(l).qte + '\\s').test(ligne); });
    ok('PDF du registre : chaque demande (client) porte son motif et sa quantité = base ; L6 absente', !!txtR && ecartsPdf.length === 0 && txtR.indexOf(MARQUE + ' L6') < 0,
      JSON.stringify(ecartsPdf.map((l) => l.c)) + ' ' + txtR.split('\n').filter((x) => x.indexOf(MARQUE) >= 0).join(' / '));

    const xlsR = await fichier('ventesrateesmanager #btnExcel', /recherche\/excel/);
    delais.push(['Excel du registre', xlsR.delai]);
    const fx = xlsR.chemin ? xls(xlsR.chemin) : [];
    const iEnt = fx.findIndex((r) => r.indexOf('Motif') >= 0 && r.indexOf('Client') >= 0);
    const ent = fx[iEnt] || [];
    const xlR = {}; fx.slice(iEnt + 1).forEach((r) => { if (String(r[ent.indexOf('Client')] || '').indexOf(MARQUE) === 0) { xlR[r[ent.indexOf('Client')]] = { motif: r[ent.indexOf('Motif')], qte: Number(r[ent.indexOf('Qté')]) }; } });
    const ecartsXl = ACTIVES.filter((l) => !xlR[client(l)] || xlR[client(l)].motif !== attendu(l).motif || xlR[client(l)].qte !== attendu(l).qte);
    ok('Excel du registre : motif et quantité = base, ligne par ligne ; L6 absente', iEnt >= 0 && ecartsXl.length === 0 && Object.keys(xlR).length === ACTIVES.length, JSON.stringify(xlR));

    const csvR = await fichier('ventesrateesmanager #btnCsv', /recherche\/csv/);
    delais.push(['CSV du registre', csvR.delai]);
    const lignesCsv = csvR.chemin ? fs.readFileSync(csvR.chemin, 'utf8').replace(/^\ufeff/, '').split(/\r\n/).filter(Boolean).map((l) => l.split(';')) : [];
    const ec = lignesCsv[0] || [];
    const csvL = {}; lignesCsv.slice(1).forEach((c) => { if ((c[ec.indexOf('Client')] || '').indexOf(MARQUE) === 0) { csvL[c[ec.indexOf('Client')]] = { motif: c[ec.indexOf('Motif')], qte: Number(c[ec.indexOf('Qté')]) }; } });
    const ecartsCsv = ACTIVES.filter((l) => !csvL[client(l)] || csvL[client(l)].motif !== attendu(l).motif || csvL[client(l)].qte !== attendu(l).qte);
    ok('CSV du registre (UTF-8) : motif et quantité = base, ligne par ligne, accents intacts', ecartsCsv.length === 0 && Object.keys(csvL).length === ACTIVES.length, JSON.stringify(csvL));

    /* ----- liste du jour (bouton panier du bandeau) ----- */
    await p.locator('.hdr-panier').first().click();
    await p.waitForFunction(() => Ext.getCmp('vr-modale') && Ext.ComponentQuery.query('window').some((x) => x.vrSaisie && x.isVisible()), null, { timeout: 20000 });
    await p.waitForTimeout(800);
    await p.click('#' + await bouton('Fermer'));
    await p.waitForFunction(() => { const g = Ext.getCmp('vr-modale').query('gridpanel')[0]; return g && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 20000 });
    await p.waitForTimeout(500);
    const jour = await p.evaluate(() => { const g = Ext.getCmp('vr-modale').query('gridpanel')[0], v = g.getView(), o = {};
      const col = (d) => g.columns.find((c) => c.dataIndex === d);
      g.getStore().getRange().forEach((r, i) => { const n = v.getNode(i); if (!n) { return; }
        const cel = (d) => { const td = n.querySelector('.x-grid-cell-' + col(d).id); return td ? td.innerText.trim() : null; };
        o[cel('nomClient')] = { motif: cel('motif'), qte: Number(cel('quantite')) }; });
      return o; });
    const ecartsJour = ACTIVES.filter((l) => !jour[client(l)] || jour[client(l)].motif !== attendu(l).motif || jour[client(l)].qte !== attendu(l).qte);
    ok('Liste du jour (panier du bandeau) : motif et quantité = base, ligne par ligne ; L6 absente', ecartsJour.length === 0 && !jour[MARQUE + ' L6'],
      JSON.stringify(Object.keys(jour).filter((k) => k.indexOf(MARQUE) === 0).map((k) => k + '=' + jour[k].motif + '/' + jour[k].qte)));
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
      Array.from(bloc.querySelectorAll('tr')).slice(1).forEach((tr) => { const td = tr.querySelectorAll('td'); if (td.length >= 3) { o[td[0].innerText.trim()] = td[1].innerText.trim() + '/' + td[2].innerText.trim(); } });
      return o; });
    const anaBase = analyseBase();
    const tri = (o) => JSON.stringify(Object.keys(o || {}).sort().map((k) => k + '=' + o[k]));
    ok('Analyse « Principaux motifs » (écran) = base, motif par motif (demandes/quantité de la journée)', !!anaEcran && tri(anaEcran) === tri(anaBase), JSON.stringify({ ecran: anaEcran, base: anaBase }));
    const nbManqueTest = ACTIVES.filter((l) => attendu(l).motif === MANQUE);
    ok('Analyse : « ' + MANQUE + ' » compte au moins les 3 demandes du test (L1, L2, L4 : quantité 9)', anaEcran && anaEcran[MANQUE]
      && Number(anaEcran[MANQUE].split('/')[0]) >= nbManqueTest.length && Number(anaEcran[MANQUE].split('/')[1]) >= nbManqueTest.reduce((s, l) => s + attendu(l).qte, 0), anaEcran && anaEcran[MANQUE]);

    const pdfA = await fichier('ventesrateesmanager #btnAnalysePdf', /reports|pdf/i);
    delais.push(['PDF de l\'analyse', pdfA.delai]);
    const txtA = pdfA.chemin ? pdfTexte(pdfA.chemin).split('\n') : [];
    const debut = txtA.findIndex((x) => x.trim() === 'Principaux motifs');
    const finA = txtA.findIndex((x, i) => i > debut && x.trim() === 'Demandes par jour');
    const anaPdf = {};
    txtA.slice(debut + 1, finA > 0 ? finA : undefined).forEach((x) => { const m = /^\s*(.+?)\s{2,}(\d+)\s+(\d+)\s+(\d+)\s*$/.exec(x); if (m) { anaPdf[m[1].trim()] = m[2] + '/' + m[3]; } });
    ok('PDF de l\'analyse, section « Principaux motifs » = base, motif par motif', debut >= 0 && tri(anaPdf) === tri(anaBase), JSON.stringify({ pdf: anaPdf, base: anaBase }));

    const xlsA = await fichier('ventesrateesmanager #btnAnalyseExcel', /analyse\/excel/);
    delais.push(['Excel de l\'analyse', xlsA.delai]);
    const fa = xlsA.chemin ? xls(xlsA.chemin) : [];
    const anaXl = {}; fa.filter((r) => r[0] === 'Principaux motifs').forEach((r) => { anaXl[r[1]] = r[2] + '/' + r[3]; });
    ok('Excel de l\'analyse, section « Principaux motifs » = base, motif par motif', fa.length > 0 && tri(anaXl) === tri(anaBase), JSON.stringify({ excel: anaXl, base: anaBase }));

    ok('Délai d\'affichage des impressions et exports (clic -> fichier reçu) sous ' + PLAFOND_IMPRESSION / 1000 + ' s', delais.every(([, d]) => d !== null && d <= PLAFOND_IMPRESSION),
      delais.map(([n, d]) => n + ' ' + (d === null ? 'jamais reçu' : d + ' ms')).join(', '));

    /* ----- bilan avant / apres (avant le retrait) ----- */
    const fin = lignesBase();
    ok('Bilan : exactement les 7 lignes du test (6 actives, 1 supprimée), aucune autre ligne du registre touchée',
      Object.keys(fin).length === 7 && Object.values(fin).filter((x) => x.statut === 'enable').length === 6 && Object.values(fin).filter((x) => x.statut === 'delete').length === 1 && autresLignes() === autresAvant,
      JSON.stringify({ lignes: Object.keys(fin).length, autresAvant, autresApres: autresLignes() }));
    ok('Bilan : table des motifs inchangée par le test (aucun motif ajouté, supprimé ni modifié)', tableMotifs() === motifsAvant);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
    nettoyer();
    restaurations.forEach((s) => exec(s));
    retirerDroits();
    fs.rmSync(TMP, { recursive: true, force: true });
    ok('Jeu d\'essai retiré : aucune ligne ZZE2EMR, droits posés retirés, motifs et autres lignes intacts',
      q(`SELECT COUNT(*) FROM t_vente_ratee WHERE str_NOM_CLIENT LIKE '${MARQUE} L%'`) === '0' && q(`SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE '${MARQUE}-PRIV-%'`) === '0'
      && tableMotifs() === motifsAvant && autresLignes() === autresAvant);
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
