/* IMPORT DE BL EN MASSE PENDANT D'AUTRES CREATIONS DE COMMANDE CHEZ LE MEME GROSSISTE : PAS D'INTERBLOCAGE
 *
 * Retour de Codex du 09/12 (point 8) : depuis que le compteur de commandes est verrouille, l'import en masse prenait le
 * verrou exclusif du grossiste puis le compteur ; une creation chez le meme grossiste (ajout, duplication) prend le
 * compteur puis, a l'ecriture de sa commande, le controle de cle etrangere attend le grossiste : cycle, MariaDB annule
 * l'une des deux (1213).
 *
 * Deux postes (compte de support, 1280 x 600, ecran Commandes) :
 *  - poste A : « IMPORTER DES BL » DPCI, 24 BL de 60 lignes (route de creation de l'ecran, import-bl/creation) ;
 *  - poste B : pendant tout l'import, par vagues de 4, « Ajouter » d'une nouvelle commande DPCI (item/add) et
 *    « Dupliquer » d'une commande DPCI (clone-commande).
 * Attendu : les 24 BL importes, aucun en echec ; toutes les creations de B reussies ; chaque commande avec son numero,
 * aucun en double ; precondition : B a bien cree pendant l'import.
 * Tout est retire a la fin (commandes, lignes, traces, compteur rendu).
 * Lancement seul : node src/test/e2e/import-bl/test-masse-et-creations-0912.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 64 << 20 }).replace(/\r\n/g, '\n').trim();
const lignes = (s) => { const t = q(s); return t ? t.split('\n') : []; };

const NB_BL = Number(process.env.NB_BL || 24);
const PAR_BL = 60;
const T = String(Date.now()).slice(-6);
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const ID_SA = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
const DPCI = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = 'DPCI' AND str_STATUT = 'enable' LIMIT 1");
const PRODUITS = lignes("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, REPLACE(f.str_NAME, ';', ' '), f.int_PAF, f.int_PRICE) FROM t_famille f"
  + " WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND f.int_PAF > 0 AND f.int_PRICE > 0 AND f.int_CIP REGEXP '^[0-9]{7}$'"
  + " AND (SELECT COUNT(*) FROM t_famille y WHERE y.int_CIP = f.int_CIP) = 1 AND f.str_NAME NOT LIKE '%\"%' ORDER BY RAND(91209) LIMIT 60")
  .map((l) => { const [id, cip, nom, paf, prix] = l.split('|'); return { id, cip, nom, paf: Number(paf), prix: Number(prix) }; });
const nbCommandes = () => Number(q(`SELECT COUNT(*) FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}'`));
const compteur = () => q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");

/* fichier DPCI : n° ; designation ; code ; PA ; PV ; TVA ; quantite ; UG ; n° de BL ; */
const contenu = [];
for (let b = 0; b < NB_BL; b++) {
  for (let i = 0; i < PAR_BL; i++) {
    const p = PRODUITS[(b * 7 + i) % PRODUITS.length];
    contenu.push([contenu.length + 1, p.nom, p.cip, (p.paf + 3).toFixed(1), p.prix.toFixed(1), '0.0', 1 + ((b + i) % 4), 0, 'RM' + T + String(b).padStart(2, '0')].join(';') + ';');
  }
}
const TEXTE = contenu.join('\r\n') + '\r\n';
const NUMEROS = [...Array(NB_BL).keys()].map((b) => 'RM' + T + String(b).padStart(2, '0'));

async function poste(b, err) {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
  p.on('pageerror', (e) => err.push(e.message));
  await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
  await p.fill('#str_login', ENV_E2E.LOGIN_SUPPORT); await p.fill('#str_password', 'e2etest'); await p.click('#login');
  await p.waitForURL('**/general/**', { timeout: 60000 });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
  await p.waitForTimeout(1200);
  await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
  await p.waitForFunction(() => Ext.getCmp('OderGrid') && Ext.getCmp('OderGrid').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
  return p;
}

(async () => {
  ok('Précondition : grossiste DPCI et 60 produits', !!ID_SA && !!DPCI && PRODUITS.length === 60, `${PRODUITS.length}`);
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const pa = await poste(b, err);
    const pb = await poste(b, err);
    const ajout = (prod, qte) => pb.evaluate(async (x) => {
      try {
        const r = await fetch('../api/v1/commande/item/add', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ familleId: x.prod, orderId: '0', grossisteId: x.g, statut: 'is_Process', qte: x.qte }) });
        const t = await r.text();
        try { const j = JSON.parse(t); return { id: j.orderId || null, brut: r.status + ' ' + t.slice(0, 160) }; } catch (e) { return { id: null, brut: r.status + ' ' + t.slice(0, 160) }; }
      } catch (e) { return { id: null, brut: String(e) }; }
    }, { prod, qte, g: DPCI });
    const dupliquer = (id) => pb.evaluate(async (x) => {
      try {
        const r = await fetch('../api/v1/commande/clone-commande/' + x, { method: 'PUT' });
        const t = await r.text();
        try { const j = JSON.parse(t); return { id: (j.data && j.data.lg_ORDER_ID) || null, brut: r.status + ' ' + t.slice(0, 160) }; } catch (e) { return { id: null, brut: r.status + ' ' + t.slice(0, 160) }; }
      } catch (e) { return { id: null, brut: String(e) }; }
    }, id);
    const source = await ajout(PRODUITS[0].id, 2);
    ok('Commande DPCI à dupliquer créée', !!source.id, source.brut);

    let fini = false;
    const t0 = Date.now();
    const importA = pa.evaluate(async (x) => {
      const d = new FormData();
      d.append('fichier', new Blob([x.texte]), 'masse.csv'); d.append('modele', 'DPCI'); d.append('grossiste', x.g); d.append('numeros', JSON.stringify(x.numeros));
      const r = await fetch('../api/v1/commande/import-bl/creation', { method: 'POST', body: d });
      const t = await r.text();
      try { return JSON.parse(t); } catch (e) { return { brut: r.status + ' ' + t.slice(0, 300) }; }
    }, { texte: TEXTE, g: DPCI, numeros: NUMEROS }).then((o) => { fini = true; return o; });
    const creationsB = [];
    let k = 1;
    while (!fini && Date.now() - t0 < 600000) {
      const vague = [ajout(PRODUITS[k % 60].id, 1 + (k % 3)), dupliquer(source.id), ajout(PRODUITS[(k + 1) % 60].id, 2), dupliquer(source.id)];
      k += 2;
      const r = await Promise.all(vague);
      r.forEach((x) => creationsB.push({ ...x, pendant: !fini }));
    }
    const o = await importA;
    const ms = Date.now() - t0;
    ok(`Précondition : le poste B a créé pendant l'import (${ms} ms)`, creationsB.filter((x) => x.pendant).length >= 4, `${creationsB.filter((x) => x.pendant).length} créations pendant l'import`);
    ok(`Import en masse : ${NB_BL} BL importés, aucun en échec`, o.importes === NB_BL && !o.echecs, JSON.stringify({ importes: o.importes, echecs: o.echecs, ignores: o.ignores, brut: o.brut }).slice(0, 300));
    const echecsB = creationsB.filter((x) => !x.id);
    ok(`Poste B : les ${creationsB.length} créations ont réussi`, echecsB.length === 0, echecsB.slice(0, 3).map((x) => x.brut).join(' | '));
    const refs = lignes(`SELECT IFNULL(str_REF_ORDER, '') FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}'`);
    const doublons = refs.filter((r, i) => refs.indexOf(r) !== i);
    ok(`Chaque commande a son numéro, aucun en double (${refs.length} commandes)`, refs.every(Boolean) && doublons.length === 0, doublons.join(', ') || refs.filter((r) => !r).length + ' sans numéro');
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    const cmd = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_ORDER_ID, "'")), "''") FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}'`);
    for (const o of [`DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${cmd})`,
      `DELETE FROM notification WHERE created_at >= '${DEBUT}' AND entity_ref IN (${cmd})`, `DELETE FROM t_order WHERE lg_ORDER_ID IN (${cmd})`,
      `UPDATE t_parameters SET str_VALUE = '${COMPTEUR.replace(/'/g, "''")}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'`]) {
      try { q(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); }
    }
    ok('Données retirées : aucune commande du test, compteur rendu', nbCommandes() === 0 && compteur() === COMPTEUR);
    const nOk = res.filter((r) => r.c).length;
    console.log(`\n${nOk}/${res.length} contrôles réussis`);
    process.exit(nOk === res.length ? 0 : 1);
  }
})();
