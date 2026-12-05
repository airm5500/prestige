/* SYNCHRONISATIONS DES TERMINAUX (05/12/2026), routes : ce que le telephone envoie en vidant sa file hors ligne.
 * Par l'API, avec la session habituelle (cookie), comme le telephone :
 *  - capacites : synchronisation true, officine {id, nom} = KEY_OFFICINE_IDENTIFIANT de la base ;
 *  - meme officine (X-Officine = id) : vente creee, une ligne « recue » au journal ;
 *  - renvoi de la meme cle : meme vente, une ligne « deja recue », toujours une seule vente ;
 *  - autre officine : 409 AUTRE_OFFICINE, garder true, RIEN d'ecrit (vente, cle, stock), une ligne « refusee » ;
 *    puis la meme operation envoyee a la bonne officine passe ;
 *  - sans en-tete : vente creee comme avant, AUCUNE ligne au journal ;
 *  - age : KEY_SYNCHRO_AGE_MAX_HEURES a 1, saisie d'il y a 2 h : 409 TROP_ANCIENNE, rien d'ecrit ; a 0 : acceptee ;
 *    valeur livree par la migration V8.3.0 : 72 (demande du 05/12) ; a 72, saisie d'il y a 73 h refusee, 71 h acceptee ;
 *  - retour fournisseur : autre officine refuse sans rien ecrire ; meme officine cree ;
 *  - refus metier (quantite 0) : ligne « refusee », code REFUS, motif = message du serveur ;
 *  - bilan : une ligne de journal par envoi portant les en-tetes, ni plus ni moins ; champs relus (appareil tronque,
 *    poste, utilisateur, heure de saisie, type, route, officine d'origine).
 * Donnees retirees a la fin (ventes, retours, cles et lignes E2E-SYN-*, stock et parametre remis).
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r\n/g, '\n').trim();
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const USER = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const qJ0 = (s) => { try { return q(s); } catch (e) { return ''; } };
const OFFICINE = q("SELECT COALESCE((SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_OFFICINE_IDENTIFIANT'), '')");
const AGE = qJ0("SELECT COALESCE((SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_SYNCHRO_AGE_MAX_HEURES'), '')");
const [PID, PU] = q("SELECT CONCAT(f.lg_FAMILLE_ID, ':', f.int_PRICE) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_PRICE BETWEEN 500 AND 20000 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.lg_FAMILLE_PARENT_ID, '') = ''"
  + " AND f.bool_ACCOUNT = 1 AND s.int_NUMBER_AVAILABLE >= 20 ORDER BY f.str_NAME LIMIT 1").split(':');
const STOCK = () => q("SELECT CONCAT(int_NUMBER_AVAILABLE, '|', int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + PID + "' AND lg_EMPLACEMENT_ID = '1'");
const STOCK0 = STOCK().split('|');
const [BL, BLPROD] = q("SELECT CONCAT(b.str_REF_LIVRAISON, ':', d.lg_FAMILLE_ID) FROM t_bon_livraison_detail d JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = d.lg_BON_LIVRAISON_ID"
  + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE b.str_STATUT = 'is_Closed' AND d.int_QTE_RECUE >= 1 AND s.int_NUMBER_AVAILABLE >= 2 ORDER BY b.dt_UPDATED DESC LIMIT 1").split(':');
const EMPREINTE = 'e2e5c0de'.repeat(8);
const POSTE = 'E2E-SYN tel';
const ventes = new Set(), retours = new Set();
const liste = (s) => [...s].map((x) => "'" + x + "'").join(',');
/* ancien code : pas de table, donc aucun journal (les controles echouent sans arreter le test) */
const qJ = (s, vide) => { try { return q(s); } catch (e) { return vide; } };
const journal = (cle) => qJ("SELECT CONCAT_WS('|', resultat, IFNULL(code, ''), IFNULL(motif, ''), IFNULL(appareil, ''), IFNULL(poste, ''), IFNULL(utilisateur_id, ''),"
  + " IFNULL(DATE_FORMAT(saisie_le, '%Y-%m-%d %H:%i:%s'), ''), type_operation, route, IFNULL(officine_origine, ''), IFNULL(officine_origine_nom, ''), statut_http)"
  + " FROM t_synchro_terminal WHERE client_ref = '" + cle + "' ORDER BY id", '').split('\n').filter(Boolean).map((l) => l.split('|'));
const lignesJournal = () => Number(qJ("SELECT COUNT(*) FROM t_synchro_terminal WHERE poste = '" + POSTE + "'", '-1'));
const nettoyer = () => {
  if (ventes.size) { q('DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID IN (' + liste(ventes) + '); DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (' + liste(ventes) + ')'); }
  if (retours.size) { q('DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (' + liste(retours) + '); DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (' + liste(retours) + ')'); }
  q("DELETE FROM mobile_client_ref WHERE ref LIKE 'E2E-SYN-%'");
  try { q("DELETE FROM t_synchro_terminal WHERE client_ref LIKE 'E2E-SYN-%' OR poste = '" + POSTE + "'"); } catch (e) { /* table absente (ancien code) */ }
  q('UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ' + STOCK0[0] + ', int_NUMBER = ' + STOCK0[1] + " WHERE lg_FAMILLE_ID = '" + PID + "' AND lg_EMPLACEMENT_ID = '1'");
  if (AGE !== '') { q("UPDATE t_parameters SET str_VALUE = '" + AGE + "' WHERE str_KEY = 'KEY_SYNCHRO_AGE_MAX_HEURES'"); }
};
const deuxChiffres = (n) => String(n).padStart(2, '0');
const local = (d) => d.getFullYear() + '-' + deuxChiffres(d.getMonth() + 1) + '-' + deuxChiffres(d.getDate()) + 'T' + deuxChiffres(d.getHours()) + ':' + deuxChiffres(d.getMinutes()) + ':' + deuxChiffres(d.getSeconds());

(async () => {
  try { q("DELETE FROM t_synchro_terminal WHERE client_ref LIKE 'E2E-SYN-%' OR poste = '" + POSTE + "'"); } catch (e) { /* ancien code */ }
  q("DELETE FROM mobile_client_ref WHERE ref LIKE 'E2E-SYN-%'");
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext()).newPage();
  /* en-tetes du telephone qui vide sa file : X-Officine, X-Saisie-Le, X-Appareil, X-Poste, X-Client-Ref */
  const appel = (methode, url, corps, h) => p.evaluate(async ([methode, url, corps, h]) => {
    const r = await fetch(url, { method: methode, headers: Object.assign({ 'Content-Type': 'application/json' }, h || {}), body: corps ? JSON.stringify(corps) : undefined });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { j = null; }
    return { s: r.status, t, j };
  }, [methode, url, corps, h]);
  const file = (cle, officine, saisie) => {
    const h = { 'X-Client-Ref': cle, 'X-Appareil': EMPREINTE, 'X-Poste': POSTE, 'X-Saisie-Le': saisie || local(new Date(Date.now() - 20 * 60000)) };
    if (officine !== undefined) { h['X-Officine'] = officine; h['X-Officine-Nom'] = 'Officine A e2e'; }
    return h;
  };
  const vente = (qte) => ({ typeVenteId: '1', natureVenteId: '1', produitId: PID, itemPu: Number(PU), qte, qteServie: qte, devis: false, venteId: null, prevente: true, remiseId: null, userVendeurId: USER });
  const id = (r) => r.j && r.j.data ? r.j.data.lgPREENREGISTREMENTID : null;
  const garder = (r) => { if (id(r)) { ventes.add(id(r)); } return r; };
  const nbVentes = () => Number(q("SELECT COUNT(*) FROM t_preenregistrement WHERE lg_USER_ID = '" + USER + "' AND dt_CREATED >= NOW() - INTERVAL 1 HOUR"));
  let envois = 0;
  try {
    await p.goto(URL + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 }); await p.waitForLoadState('networkidle'); await p.waitForTimeout(1500);

    ok('Identifiant de l\'officine posé par la migration (32 caractères)', /^[0-9a-f]{32}$/.test(OFFICINE), OFFICINE);
    const cap = await appel('GET', '../api/v1/app-vente/capacites');
    ok('Capacités : synchronisation true, officine.id = identifiant de la base, nom présent', cap.s === 200 && cap.j.synchronisation === true && cap.j.synchronisationVersion === 1
      && cap.j.officine && cap.j.officine.id === OFFICINE && !!cap.j.officine.nom, cap.t.slice(0, 300));
    ok('Capacités : les annonces existantes sont inchangées', cap.j && cap.j.clientRef === true && cap.j.catalogueDelta === true, cap.t.slice(0, 200));

    /* 1. meme officine : recue */
    const saisie = local(new Date(Date.now() - 35 * 60000));
    const av1 = nbVentes();
    const a1 = garder(await appel('POST', '../api/v1/vente/add/vno', vente(2), file('E2E-SYN-V1', OFFICINE, saisie))); envois++;
    ok('Même officine : vente créée', a1.s === 200 && !!id(a1) && nbVentes() === av1 + 1, a1.t.slice(0, 160));
    const j1 = journal('E2E-SYN-V1');
    ok('… une ligne « reçue » au journal', j1.length === 1 && j1[0][0] === 'RECUE' && j1[0][1] === '', JSON.stringify(j1));
    ok('… champs relus : appareil tronqué à 12, poste, utilisateur, heure de saisie, type, route, officine, 200',
      j1.length === 1 && j1[0][3] === EMPREINTE.slice(0, 12) && j1[0][4] === POSTE && j1[0][5] === USER && j1[0][6] === saisie.replace('T', ' ')
      && j1[0][7] === 'VENTE' && j1[0][8] === 'POST v1/vente/add/vno' && j1[0][9] === OFFICINE && j1[0][10] === 'Officine A e2e' && j1[0][11] === '200', JSON.stringify(j1));

    /* 2. renvoi : deja recue */
    const a2 = garder(await appel('POST', '../api/v1/vente/add/vno', vente(2), file('E2E-SYN-V1', OFFICINE, saisie))); envois++;
    const j2 = journal('E2E-SYN-V1');
    ok('Renvoi de la même clé : même vente, toujours une seule', id(a2) === id(a1) && nbVentes() === av1 + 1, id(a1) + ' / ' + id(a2));
    ok('… deuxième ligne « déjà reçue »', j2.length === 2 && j2[1][0] === 'DEJA_RECUE', JSON.stringify(j2.map((l) => l[0])));

    /* 3. autre officine : refus sans rien ecrire */
    const st3 = STOCK(), av3 = nbVentes(), cles3 = q("SELECT COUNT(*) FROM mobile_client_ref WHERE ref = 'E2E-SYN-V2'");
    const a3 = garder(await appel('POST', '../api/v1/vente/add/vno', vente(3), file('E2E-SYN-V2', 'ffffffffffffffffffffffffffffffff'))); envois++;
    ok('Autre officine : 409 AUTRE_OFFICINE, garder true, message lisible', a3.s === 409 && a3.j && a3.j.success === false && a3.j.code === 'AUTRE_OFFICINE'
      && a3.j.garder === true && /autre officine/.test(a3.j.msgAppli || ''), a3.s + ' ' + a3.t.slice(0, 200));
    ok('… rien d\'écrit : aucune vente, aucune clé, stock inchangé', nbVentes() === av3 && !id(a3) && cles3 === '0'
      && q("SELECT COUNT(*) FROM mobile_client_ref WHERE ref = 'E2E-SYN-V2'") === '0' && STOCK() === st3, nbVentes() + ' / ' + av3 + ' ' + STOCK() + ' / ' + st3);
    const j3 = journal('E2E-SYN-V2');
    ok('… une ligne « refusée », code AUTRE_OFFICINE, officine d\'origine gardée, 409', j3.length === 1 && j3[0][0] === 'REFUSEE' && j3[0][1] === 'AUTRE_OFFICINE'
      && j3[0][9] === 'ffffffffffffffffffffffffffffffff' && j3[0][11] === '409', JSON.stringify(j3));
    const a3b = garder(await appel('POST', '../api/v1/vente/add/vno', vente(3), file('E2E-SYN-V2', OFFICINE))); envois++;
    ok('… la même opération envoyée ensuite à la bonne officine passe (« reçue »)', a3b.s === 200 && !!id(a3b) && journal('E2E-SYN-V2').length === 2
      && (journal('E2E-SYN-V2')[1] || [])[0] === 'RECUE', a3b.t.slice(0, 120));
    const a3c = garder(await appel('POST', '../api/v1/vente/add/vno', vente(1), file('E2E-SYN-V3', 'pas/valide'))); envois++;
    ok('X-Officine illisible : refusé aussi (on ne peut pas prouver que c\'est la même officine), rien d\'écrit', a3c.s === 409 && !id(a3c)
      && (journal('E2E-SYN-V3')[0] || [])[9] === '(invalide)', a3c.s + ' ' + JSON.stringify(journal('E2E-SYN-V3')));

    /* 4. sans en-tete : comportement d'origine, aucune ligne */
    const lj4 = Number(qJ('SELECT COUNT(*) FROM t_synchro_terminal', '-1'));
    const a4 = garder(await appel('POST', '../api/v1/vente/add/vno', vente(1), { 'X-Client-Ref': 'E2E-SYN-V4', 'X-Poste': POSTE }));
    const a4b = garder(await appel('POST', '../api/v1/vente/add/vno', vente(1), {}));
    ok('Sans X-Officine ni X-Saisie-Le : ventes créées comme avant', a4.s === 200 && !!id(a4) && a4b.s === 200 && !!id(a4b) && id(a4) !== id(a4b), a4.t.slice(0, 100));
    ok('… aucune ligne au journal', lj4 >= 0 && Number(qJ('SELECT COUNT(*) FROM t_synchro_terminal', '-2')) === lj4, qJ('SELECT COUNT(*) FROM t_synchro_terminal', 'absente') + ' / ' + lj4);

    /* 5. age : valeur livree (72 h), puis 1, puis 0 */
    ok('Migration : âge maximal à 72 h par défaut en base', AGE === '72', 'valeur en base : « ' + AGE + ' »');
    qJ0("UPDATE t_parameters SET str_VALUE = '1' WHERE str_KEY = 'KEY_SYNCHRO_AGE_MAX_HEURES'");
    const vieille = local(new Date(Date.now() - 2 * 3600000)), av5 = nbVentes(), st5 = STOCK();
    const a5 = garder(await appel('POST', '../api/v1/vente/add/vno', vente(1), file('E2E-SYN-V5', OFFICINE, vieille))); envois++;
    ok('Âge maximal 1 h, saisie d\'il y a 2 h : 409 TROP_ANCIENNE, garder false, rien d\'écrit', a5.s === 409 && a5.j && a5.j.code === 'TROP_ANCIENNE' && a5.j.garder === false
      && nbVentes() === av5 && STOCK() === st5 && q("SELECT COUNT(*) FROM mobile_client_ref WHERE ref = 'E2E-SYN-V5'") === '0', a5.s + ' ' + a5.t.slice(0, 200));
    ok('… ligne « refusée » TROP_ANCIENNE', journal('E2E-SYN-V5').length === 1 && (journal('E2E-SYN-V5')[0] || [])[1] === 'TROP_ANCIENNE', JSON.stringify(journal('E2E-SYN-V5')));
    const a5b = garder(await appel('POST', '../api/v1/vente/add/vno', vente(1), file('E2E-SYN-V6', OFFICINE, local(new Date(Date.now() - 30 * 60000))))); envois++;
    ok('… saisie d\'il y a 30 min avec la limite à 1 h : acceptée', a5b.s === 200 && !!id(a5b), a5b.t.slice(0, 120));
    qJ0("UPDATE t_parameters SET str_VALUE = '0' WHERE str_KEY = 'KEY_SYNCHRO_AGE_MAX_HEURES'");
    const a5c = garder(await appel('POST', '../api/v1/vente/add/vno', vente(1), file('E2E-SYN-V5', OFFICINE, vieille))); envois++;
    ok('Âge maximal 0 : la même saisie d\'il y a 2 h est acceptée', a5c.s === 200 && !!id(a5c) && (journal('E2E-SYN-V5')[1] || [])[0] === 'RECUE', a5c.t.slice(0, 120));
    qJ0("UPDATE t_parameters SET str_VALUE = '72' WHERE str_KEY = 'KEY_SYNCHRO_AGE_MAX_HEURES'");
    const av5d = nbVentes(), st5d = STOCK();
    const a5d = garder(await appel('POST', '../api/v1/vente/add/vno', vente(1), file('E2E-SYN-V8', OFFICINE, local(new Date(Date.now() - 73 * 3600000))))); envois++;
    ok('Âge maximal 72 h, saisie d’il y a 73 h : 409 TROP_ANCIENNE, « 72 heures » dans le message, rien d’écrit', a5d.s === 409 && a5d.j && a5d.j.code === 'TROP_ANCIENNE'
      && /72 heures/.test(a5d.j.msg || '') && nbVentes() === av5d && STOCK() === st5d && q("SELECT COUNT(*) FROM mobile_client_ref WHERE ref = 'E2E-SYN-V8'") === '0', a5d.s + ' ' + a5d.t.slice(0, 200));
    const a5e = garder(await appel('POST', '../api/v1/vente/add/vno', vente(1), file('E2E-SYN-V9', OFFICINE, local(new Date(Date.now() - 71 * 3600000))))); envois++;
    ok('… saisie d’il y a 71 h : acceptée, une ligne « reçue »', a5e.s === 200 && !!id(a5e) && (journal('E2E-SYN-V9')[0] || [])[0] === 'RECUE', a5e.s + ' ' + a5e.t.slice(0, 120));
    qJ0("UPDATE t_parameters SET str_VALUE = '0' WHERE str_KEY = 'KEY_SYNCHRO_AGE_MAX_HEURES'");

    /* 6. retour fournisseur */
    const ret = { lgBONLIVRAISONID: BL, strCOMMENTAIRE: 'E2E SYN', strREPONSEFRS: '', items: [{ produitId: BLPROD, intNUMBERRETURN: 1, lgMOTIFRETOUR: '' }] };
    const rid = (r) => r.j && r.j.data ? (r.j.data.lgRETOURFRSID || (r.j.data[0] || {}).lgRETOURFRSID) : null;
    const nbRet = () => q("SELECT COUNT(*) FROM t_retour_fournisseur WHERE str_COMMENTAIRE = 'E2E SYN'");
    const r0 = nbRet();
    const r1 = await appel('POST', '../api/v1/retourfournisseur/new', ret, file('E2E-SYN-R1', '0000000000000000000000000000000a')); envois++;
    if (rid(r1)) { retours.add(rid(r1)); }
    ok('Retour fournisseur, autre officine : 409, aucun retour créé', r1.s === 409 && !rid(r1) && nbRet() === r0 && (journal('E2E-SYN-R1')[0] || [])[7] === 'RETOUR_FRS', r1.s + ' ' + r1.t.slice(0, 120));
    const r2 = await appel('POST', '../api/v1/retourfournisseur/new', ret, file('E2E-SYN-R1', OFFICINE)); envois++;
    if (rid(r2)) { retours.add(rid(r2)); }
    ok('… même officine : retour créé, ligne « reçue »', r2.s === 200 && !!rid(r2) && (journal('E2E-SYN-R1')[1] || [])[0] === 'RECUE', r2.t.slice(0, 160));

    /* 7. refus metier */
    const a7 = garder(await appel('POST', '../api/v1/vente/add/vno', vente(0), file('E2E-SYN-V7', OFFICINE))); envois++;
    const j7 = journal('E2E-SYN-V7');
    ok('Refus métier (quantité 0) : ligne « refusée », code REFUS, motif = message du serveur', a7.j && a7.j.success === false && j7.length === 1 && j7[0][0] === 'REFUSEE'
      && j7[0][1] === 'REFUS' && j7[0][2] === String(a7.j.msg || '').slice(0, 255), JSON.stringify(j7) + ' ' + a7.t.slice(0, 120));

    /* 8. bilan : une ligne par envoi portant les en-tetes */
    ok('Bilan : ' + envois + ' envois depuis la file = ' + envois + ' lignes au journal, ni plus ni moins', lignesJournal() === envois, lignesJournal() + ' / ' + envois);
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    await b.close();
    nettoyer();
    ok('Données d\'essai retirées (ventes, retours, clés, journal, stock, paramètre)', q("SELECT COUNT(*) FROM mobile_client_ref WHERE ref LIKE 'E2E-SYN-%'") === '0'
      && (ventes.size === 0 || q('SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (' + liste(ventes) + ')') === '0')
      && STOCK() === STOCK0.join('|'));
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
