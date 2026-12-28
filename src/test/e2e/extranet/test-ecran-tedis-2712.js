/* TEDIS SUR SON NOUVEAU SITE (demande du 27/12 : « le site de tedis a changé d'aperçu »).
 * Vrai chemin de l'ecran contre un FAUX site TEDIS local (jamais le vrai) : GESTION DES COMMANDES > Extranets
 * grossistes > Sessions, identifiants saisis dans la carte TEDIS, « Enregistrer » qui connecte, puis chacune des dix
 * listes lue par « Lire sur l'extranet », et les fichiers TXT et CSV d'un bon de livraison.
 * Rapprochement : lignes du faux site = lignes en base = lignes a l'ecran, cellule par cellule ; fichier recu = fichier
 * que fabrique le programme public du site (tedis-bl-attendus-2712.json), octet pour octet.
 * Securite : mot de passe, jeton et cle absents de la base, des reponses et de l'ecran ; aucune operation d'ecriture.
 * Ergonomie : ni page, ni case, ni cookie a regler pour TEDIS ; toujours presents pour Ubipharm ; refus explique.
 * Bilan : listes gardees remises a l'identique, compte d'essai efface.
 *
 * Lancement : domaine dont toutes les sources d'extranet visent 127.0.0.1 (TEDIS : port 18799), sans compte TEDIS.
 */
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const garde = require('./garde-extranets');
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright-core');

const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '--raw', '-sN', '-e', s],
  { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).replace(/\r/g, '').trim();
const res = [];
function ok(n, c, d) {
  res.push({ n, c: !!c });
  console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined && d !== '' ? '  [' + String(d).slice(0, 500) + ']' : ''));
}
garde.verifier(q, ENV_E2E.BASE, ENV_E2E.PAYARA_DOMAINE);
if (q("SELECT COUNT(*) FROM extranet_compte WHERE source = 'TEDIS'") !== '0') {
  console.log('ARRET : un compte TEDIS existe dans cette base, le test l’effacerait.'); process.exit(2);
}
const ECRAN = 'extranetsgrossistes', PORT = 18799;
const TABLES = ['extranet_collecte', 'extranet_liste_ligne'];
const BL = JSON.parse(fs.readFileSync(path.join(__dirname, '../../resources/extranet/tedis-bl-attendus-2712.json'), 'utf8'));
const CLE = 'sb_publishable_' + crypto.randomBytes(8).toString('hex'), MDP = 'E2e ' + crypto.randomBytes(8).toString('hex') + ' é&%';
const ADRESSE = crypto.createHash('sha256').update('CI:e2epharma').digest('hex').slice(0, 32) + '@en-ligne.invalid';

/* ---- donnees du faux site : valeurs differentes d'une ligne a l'autre ---- */
const produit = (i) => ({ id: 5000 + i, cip1: i % 7 ? String(3400900000000 + i) : null, ean: String(3400900000000 + i),
  designation: 'PRODUIT ÉTÉ ' + i, famille: i % 4 ? 'MEDICAMENT' : null, laboratoire: 'LABO ' + i % 5, disponible: i % 3 !== 0,
  prix_cession_ht: i % 2 ? 1000.5 + i : (2000 + i) + '.500000', prix_public_ttc: 3000 + i, colisage: 1 + i % 60,
  date: '2026-12-' + (10 + i % 15), date_debut: '2026-12-01', date_fin: '2027-01-15' });
const doc = (i) => ({ id: 9000 + i, numero: '26296' + i + '-E2E', date: '2026-12-' + (10 + i % 15), type: i % 4 ? 'FACTURE' : 'AVOIR',
  total_ht: 1000.5 * (i + 1), total_remise: i, total_tva: 18 * i, total_ttc: 1180 * (i + 1) });
const n = (v) => String(Number(v));
const PRODUITS = Array.from({ length: 2300 }, (_, i) => produit(i));
const ligneProduit = (p, statut) => ['YOP', '', p.designation, p.cip1 || '', p.ean, statut, p.famille || '', '', p.laboratoire,
  p.disponible ? 'Oui' : 'Non', n(p.prix_cession_ht), n(p.prix_public_ttc), String(p.colisage)];
const jourFr = (d) => d.split('-').reverse().join('/');
const montants = (d) => [n(d.total_ht), n(d.total_remise), n(d.total_tva), n(d.total_ttc)];
const an = new Date().getFullYear();
const REPONSES = {
  en_ligne_catalogue_filtres: () => ({ agence_defaut: 4, agences: [{ id: 3, nom: 'BKE' }, { id: 4, nom: 'YOP' }] }),
  en_ligne_catalogue: (p) => ({ total: PRODUITS.length, lignes: PRODUITS.slice(p.p_offset, p.p_offset + Math.min(500, p.p_limite)) }),
  en_ligne_liste_produits_rubrique: (p) => ({ lignes: PRODUITS.slice(0, p.p_rubrique === 'nouveaux' ? 12 : 9) }),
  en_ligne_promotions: (p) => ({ lignes: p.p_type === 1 ? PRODUITS.slice(20, 35) : [] }),
  en_ligne_quinzaines: () => [{ id: 'Q2', libelle: 'Q2 12/2026', debut: '2026-12-16' }, { id: 'Q1', libelle: 'Q1 12/2026', debut: '2026-12-01' }],
  en_ligne_bl_quinzaine: (p) => ({ bons: (p.p_quinzaine_id === 'Q2' ? [0, 1, 2] : [3, 4]).map(doc) }),
  en_ligne_bl_detail: (p) => BL[p.p_facture_id - 9000].lignes,
  en_ligne_releves: (p) => (p.p_annee === an ? [Object.assign(doc(7), { periode: 'Q1 12/2026', protocole: 'P1' })] : []),
  en_ligne_commandes_attente_liste: () => [{ id: 1, created_at: '2026-12-26T10:05:00+00:00' }],
  en_ligne_commande_attente_detail: () => [{ designation: 'PRODUIT ÉTÉ 5', cip1: '3400900000005', qte_commandee: 30, prix_cession_ht: 1005.5, prix_public_ttc: 3005 }],
  en_ligne_historique_commandes: () => ({ commandes: [Object.assign(doc(8), { type: 2, canal: 'pharmaml', etape: 'LIVRÉE', nb_lignes: 4, nb_boites: 40 })] }),
  en_ligne_reclamations: () => ({ reclamations: undefined }),
};
REPONSES.en_ligne_reclamations = () => [Object.assign(doc(9), { statut: 'EN COURS' })];
const blv = (q15, i) => { const d = doc(i); return [q15, d.date, d.type, d.numero, ...montants(d)]; };
/* [liste, rubrique, onglet, lignes attendues] */
const LISTES = [
  ['TEDIS_CATALOGUE', 'Produits', 'Notre catalogue produits', PRODUITS.map((p) => ligneProduit(p, ''))],
  ['TEDIS_MISES_EN_PLACE', 'Produits', 'Nos mises en place', PRODUITS.slice(0, 12).map((p) => ligneProduit(p, 'MISE EN PLACE'))],
  ['TEDIS_SORTIES_RUPTURE', 'Produits', 'Nos sorties de rupture', PRODUITS.slice(0, 9).map((p) => ['YOP', p.date, p.designation, p.cip1 || '', p.ean,
    p.famille || '', '', p.laboratoire, p.disponible ? 'Oui' : 'Non', n(p.prix_cession_ht), n(p.prix_public_ttc), String(p.colisage)])],
  ['TEDIS_RECLAMATIONS', 'Réclamations', null, [[jourFr(doc(9).date), doc(9).numero, 'EN COURS', ...montants(doc(9))]]],
  ['TEDIS_BL_QUINZAINE', 'Vos documents', 'B.L.V par quinzaine', [0, 1, 2].map((i) => blv('Q2 12/2026', i)).concat([3, 4].map((i) => blv('Q1 12/2026', i)))],
  ['TEDIS_FACTURES_QUINZAINE', 'Vos documents', 'Facture de quinzaine', [[String(an), doc(7).date, 'Q1 12/2026', 'Oui', ...montants(doc(7))]]],
  ['TEDIS_COMMANDES_ATTENTE', 'Commandes', 'Commandes en attente', [['26/12/2026 10:05', 'PRODUIT ÉTÉ 5', '30', '1005.5', '3005']]],
  ['TEDIS_HISTORIQUE_COMMANDES', 'Commandes', 'Historique de vos commandes', [[jourFr(doc(8).date), doc(8).numero, 'SPÉCIALE', 'PHARMAML', 'LIVRÉE', ...montants(doc(8)), '4', '40']]],
  ['TEDIS_PROMOS_LABO', 'Commandes', 'Promotions laboratoire', PRODUITS.slice(20, 35).map((p) => [p.designation, p.cip1 || '', p.ean, p.laboratoire, p.date_debut, p.date_fin, n(p.prix_cession_ht), n(p.prix_public_ttc)])],
  ['TEDIS_PROMOS_EXCLUSIVES', 'Commandes', 'Promotions exclusives', []],
];

const appels = []; let jeton = null, jetons = 0;
const serveur = http.createServer((rq, rp) => {
  const parts = [];
  rq.on('data', (d) => parts.push(d)); rq.on('end', () => {
    const u = new URL(rq.url, 'http://x'), corps = Buffer.concat(parts).toString('utf8');
    appels.push(rq.method + ' ' + u.pathname);
    const rendre = (st, type, c) => { rp.writeHead(st, { 'Content-Type': type }); rp.end(c); };
    const json = (st, o) => rendre(st, 'application/json', JSON.stringify(o));
    if (u.pathname === '/assets/index-e2e.js') {
      return rendre(200, 'text/javascript', 'const a={VITE_GPHARMA_CLE:"' + CLE + '",VITE_GPHARMA_PAYS:"CI",VITE_GPHARMA_URL:"http://127.0.0.1:' + PORT + '"};');
    }
    if (u.pathname === '/auth/v1/token') {
      const c = JSON.parse(corps);
      if (rq.headers.apikey !== CLE || c.email !== ADRESSE || c.password !== MDP) { return json(400, { error_code: 'invalid_credentials' }); }
      jeton = 'jeton-' + crypto.randomBytes(8).toString('hex'); jetons++;
      return json(200, { access_token: jeton, expires_in: 3600 });
    }
    if (u.pathname.startsWith('/rest/v1/rpc/')) {
      if (rq.headers.authorization !== 'Bearer ' + jeton || rq.headers.apikey !== CLE) { return json(401, { code: 'PGRST301', message: 'JWT expired' }); }
      const f = REPONSES[u.pathname.slice(13)];
      return f ? json(200, f(JSON.parse(corps))) : json(404, {});
    }
    return rendre(200, 'text/html', '<!doctype html><html><head><script type="module" src="/assets/index-e2e.js"></script></head><body><div id="root"></div></body></html>');
  });
});

(async () => {
  await new Promise((r) => serveur.listen(PORT, '127.0.0.1', r));
  const navigateur = await ENV_E2E.lancer(chromium);
  const ctx = await navigateur.newContext({ viewport: { width: 1280, height: 600 }, acceptDownloads: true });
  await ctx.addInitScript(() => { Object.defineProperty(window, 'showSaveFilePicker', { configurable: true, get() { return undefined; } }); });
  const p = await ctx.newPage(), erreurs = [], recus = [];
  p.on('pageerror', (e) => erreurs.push(String(e.message)));
  p.on('response', async (r) => { if (/\/v1\/extranet\//.test(r.url())) { recus.push(await r.text().catch(() => '')); } });
  const sauve = garde.sauver(q, TABLES);
  const cmp = (r) => p.evaluate((x) => { const c = Ext.ComponentQuery.query(x)[0]; return !!c && c.isVisible(true); }, ECRAN + ' ' + r);
  const onglets = async (l) => { for (const t of l.filter(Boolean)) { await vues.cliquer(p, ECRAN + ' #exOnglets tab[text=' + t + ']'); await p.waitForTimeout(350); } };
  const enregistrer = async (id, mdp) => {
    await vues.saisir(p, ECRAN + ' #exIdentifiantTEDIS', id);
    await vues.saisir(p, ECRAN + ' #exMotDePasseTEDIS', mdp);
    const r = p.waitForResponse((x) => /comptes\/TEDIS\/connexion/.test(x.url()), { timeout: 60000 });
    await vues.cliquer(p, ECRAN + ' #exCompteEnregistrerTEDIS');
    const c = await (await r).json(); await p.waitForTimeout(1200); return c;
  };
  const captures = path.join(ENV_E2E.TMP, 'e2e-tedis-2712'); fs.mkdirSync(captures, { recursive: true });
  try {
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Extranets grossistes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('extranetsgrossistes')[0], null, { timeout: 60000 });
    await p.mouse.move(1200, 560); await p.waitForTimeout(1500);
    await onglets(['Sessions']);
    ok('Sessions : identifiant et mot de passe TEDIS, sans page, case ni cookie', await cmp('#exIdentifiantTEDIS') && await cmp('#exMotDePasseTEDIS')
      && !await cmp('#exPageTEDIS') && !await cmp('#exChampTEDIS') && !await cmp('#exCookieTEDIS'));
    ok('Sessions : réglages inchangés pour Ubipharm', await cmp('#exPageUBIPHARM') && await cmp('#exChampUBIPHARM') && await cmp('#exCookieUBIPHARM'));
    let c = await enregistrer('E2E Pharma', 'mauvais');
    ok('mauvais mot de passe : refus expliqué, une seule tentative', c.success === false && appels.filter((a) => /token/.test(a)).length === 1, c.msg);
    await p.screenshot({ path: path.join(captures, '1-refus.png') });
    c = await enregistrer('E2E Pharma', MDP);
    ok('bon mot de passe : connecté', c.success === true, c.msg);
    const bouton = await p.evaluate(() => Ext.ComponentQuery.query('extranetsgrossistes #exConnecterTEDIS')[0].getText());
    ok('bouton « ✓ Connecté »', /Connecté/.test(bouton), bouton);
    await p.screenshot({ path: path.join(captures, '2-connecte.png') });

    await onglets(['TEDIS']);
    for (const [code, rubrique, onglet, attendu] of LISTES) {
      await onglets([rubrique, onglet]);
      /* session perdue au milieu : reconnexion seule, une fois */
      if (code === 'TEDIS_SORTIES_RUPTURE') { jeton = 'perdu'; }
      const id = ECRAN + ' #exListe' + code;
      const fin = p.waitForResponse(async (x) => x.url().indexOf('/lectures/tedis/' + code) >= 0
        && (await x.json().catch(() => ({}))).lecture?.enCours === false, { timeout: 90000 });
      await vues.cliquer(p, id + 'Collecter'); await p.waitForTimeout(300);
      if (await p.evaluate((x) => /relire \?/.test(Ext.ComponentQuery.query(x)[0].getText()), id + 'Collecter')) { await vues.cliquer(p, id + 'Collecter'); }
      const lu = (await (await fin).json()).lecture.resultat;
      await p.waitForTimeout(code === 'TEDIS_CATALOGUE' ? 2500 : 1200);
      if (await p.evaluate((x) => { const b = Ext.ComponentQuery.query(x)[0]; return !!b && b.isVisible() && !b.pressed; }, id + 'Tout')) {
        await vues.cliquer(p, id + 'Tout'); await p.waitForTimeout(800);
      }
      const base = q("SELECT l.cellules FROM extranet_liste_ligne l WHERE l.liste = '" + code + "' AND l.collecte_id = (SELECT MAX(id) FROM extranet_collecte WHERE module = 'LISTE_"
        + code + "' AND statut = 'COMPLETE') ORDER BY l.position").split('\n').filter(Boolean).map((l) => JSON.parse(l));
      const ecran = await p.evaluate((x) => { const s = Ext.ComponentQuery.query(x)[0].getStore(); return s.getRange().map((r) => r.get('cellules')); }, id + 'Grille');
      const trie = (t) => t.map((l) => JSON.stringify(l)).sort();
      const eb = base.findIndex((l, i) => JSON.stringify(l) !== JSON.stringify(attendu[i]));
      ok(code + ' : ' + attendu.length + ' lignes, faux site = base', lu.success && base.length === attendu.length && eb < 0,
        eb < 0 ? (lu.msg || '') : JSON.stringify(base[eb]) + ' / ' + JSON.stringify(attendu[eb]));
      ok(code + ' : base = écran', JSON.stringify(trie(ecran)) === JSON.stringify(trie(base)), ecran.length + ' / ' + base.length);
      if (/CATALOGUE|BL_QUINZAINE|PROMOS_LABO/.test(code)) { await p.screenshot({ path: path.join(captures, '3-' + code + '.png') }); }
      if (code === 'TEDIS_BL_QUINZAINE') {
        for (const [i, lib] of [[0, 'TXT'], [0, 'CSV'], [3, 'CSV'], [4, 'TXT']]) {
          await p.mouse.move(10, 560); await p.waitForTimeout(200);
          const pos = await p.evaluate(([x, num, l]) => {
            const g = Ext.ComponentQuery.query(x)[0], col = g.headerCt.getGridColumns().filter((k) => k.text === 'Fichier')[0];
            const r = g.getStore().getRange().filter((k) => k.get('cellules')[3] === num)[0], cell = g.getView().getCell(r, col);
            cell.dom.scrollIntoView({ block: 'center' });
            const b = [...cell.dom.querySelectorAll('a.exFichier')].filter((a) => a.textContent === l)[0].getBoundingClientRect();
            return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
          }, [id + 'Grille', doc(i).numero, lib]);
          const att = p.waitForEvent('download', { timeout: 60000 });
          await p.mouse.click(pos.x, pos.y);
          const d = await att, f = await d.path();
          ok('fichier ' + lib + ' du BL ' + doc(i).numero + ' : octets du site', fs.readFileSync(f).equals(Buffer.from(BL[i][lib], 'utf8')), d.suggestedFilename());
        }
      }
    }
    ok('session perdue : reconnexion automatique, une seule', jetons === 2, jetons);
    ok('lectures seulement', appels.every((a) => /^GET |^POST \/auth\/v1\/token$/.test(a) || REPONSES[a.replace('POST /rest/v1/rpc/', '')]));
    const base = q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', c.source, c.module, c.statut)), '') FROM extranet_collecte c WHERE c.source = 'TEDIS'")
      + q("SELECT * FROM extranet_compte WHERE source = 'TEDIS'");
    const page = await p.evaluate(() => document.documentElement.innerHTML);
    const fuite = [MDP, CLE, 'jeton-'].filter((s) => base.includes(s) || recus.join('').includes(s) || page.includes(s));
    ok('mot de passe, clé et jeton : ni en base, ni dans les réponses, ni à l’écran', fuite.length === 0, fuite.length);
    await onglets(['Sessions']);
    await vues.cliquer(p, ECRAN + ' #exCompteEffacerTEDIS'); await p.waitForTimeout(400);
    await vues.cliquer(p, ECRAN + ' #exCompteEffacerTEDIS'); await p.waitForTimeout(1200);
    ok('identifiants effacés par l’écran', q("SELECT COUNT(*) FROM extranet_compte WHERE source = 'TEDIS'") === '0');
    ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('déroulement complet', false, e.stack || e);
    await p.screenshot({ path: path.join(captures, 'echec.png') }).catch(() => {});
  } finally {
    q("DELETE FROM extranet_compte WHERE source = 'TEDIS'");
    /* GARDER=1 : listes laissees pour les tests qui lisent un cache TEDIS ; copie e2e_sauve_* a remettre ensuite */
    const ecarts = process.env.GARDER === '1' ? [] : garde.restaurer(q, TABLES, sauve);
    ok('bilan : listes gardées remises à l’identique', ecarts.length === 0, ecarts.join(', '));
    await navigateur.close(); serveur.close();
  }
  const ko = res.filter((r) => !r.c).length;
  console.log('Captures : ' + captures + '\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
