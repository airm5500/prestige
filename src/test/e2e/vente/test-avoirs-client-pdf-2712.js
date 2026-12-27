/* LISTE DES AVOIRS (PDF) : NOM ET NUMERO DU CLIENT (demande du 27/12 : « je ne vois pas le nom du client »).
 *
 * Jeu d'essai : six ventes en avoir clonees d'une vente cloturee, clients d'essai crees par l'application :
 *  C1 client standard avec telephone ; C2 client assure sans telephone (son adresse tient lieu de numero) ; C3 client
 *  standard sans telephone, avec adresse (aucun numero) ; C4 sans fiche, nom et numero notes sur la vente ; C5 sans client ;
 *  C6 avoir cloture (onglet « Avoir clôturé »), client C1.
 * Par les clics (menu « Liste des avoirs », bouton « Imprimer ») :
 *  - rapprochement : pour chaque vente du PDF, le client imprime = celui de la base ; aucune vente oubliee ni en double ;
 *  - meme client sur chaque page quand la vente en change ; delai de moins de 15 s ; aucune ecriture en base.
 */
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const L = require('../ligne-comptant/commun');
const V = require('../outils/vues');
const { fichierEdition } = require('../support/editions');
const { A, ok, q, exec } = L;
const PFX = 'ZZE2E-AVC', M = 'ZZAVC';
const VENTES = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6'], ID = (s) => PFX + '-' + s, REF = (s) => '991227_0' + s.slice(1).padStart(4, '0');
const LISTE = VENTES.map((v) => `'${ID(v)}'`).join();
const ATTENDU = { C1: `${M}UN ZZAUDIT Alpha - Tél. 0700000001`, C2: `${M}DEUX ZZAUDIT Beta - Tél. 0500000002`, C3: `${M}TROIS ZZAUDIT Gamma`, C4: `${M}QUATRE Delta - Tél. 0100000004`, C5: 'non renseigné', C6: `${M}UN ZZAUDIT Alpha - Tél. 0700000001` };
const clients = [];
const retirer = () => { exec(`DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID IN (${LISTE}); DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (${LISTE})`); };
const empreinte = () => q(`SELECT MD5(GROUP_CONCAT(CONCAT_WS('|', p.lg_PREENREGISTREMENT_ID, p.int_PRICE, p.b_IS_AVOIR, p.str_STATUT, d.int_AVOIR, d.int_QUANTITY_SERVED) ORDER BY 1)) FROM t_preenregistrement p JOIN t_preenregistrement_detail d USING (lg_PREENREGISTREMENT_ID) WHERE p.lg_PREENREGISTREMENT_ID IN (${LISTE})`);

(async () => {
  let sess = null;
  retirer();
  try {
    sess = await A.connecter(); const { p, api, erreurs } = sess;
    const creer = async (prenom, nom, tel, type, adresse) => { const r = await api('POST', '../api/v1/client/add/lambda', { strFIRSTNAME: prenom, strLASTNAME: nom, strADRESSE: '', lgTYPECLIENTID: '6', consentSms: 'false' }); const id = r.data && r.data.lgCLIENTID; if (id) { clients.push(id); A.etat.clients.push(id);
      exec(`UPDATE t_client SET str_FIRST_NAME = '${prenom}', str_LAST_NAME = '${nom}', str_TELEPHONE = ${tel ? `'${tel}'` : 'NULL'}, str_ADRESSE = '${adresse}', lg_TYPE_CLIENT_ID = '${type}' WHERE lg_CLIENT_ID = '${id}'`); } return id; };
    const c1 = await creer(M + 'UN', 'ZZAUDIT Alpha', '0700000001', '6', ''), c2 = await creer(M + 'DEUX', 'ZZAUDIT Beta', '', '1', '0500000002'), c3 = await creer(M + 'TROIS', 'ZZAUDIT Gamma', '', '6', 'Quartier E2E');
    const modele = q("SELECT MIN(p.lg_PREENREGISTREMENT_ID) FROM t_preenregistrement p WHERE p.str_STATUT = 'is_Closed' AND COALESCE(p.b_IS_CANCEL, 0) = 0 AND p.int_PRICE > 0 AND p.lg_TYPE_VENTE_ID = '1' AND p.lg_USER_CAISSIER_ID IS NOT NULL AND EXISTS (SELECT 1 FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID) AND p.dt_UPDATED >= (SELECT MAX(dt_UPDATED) - INTERVAL 30 DAY FROM t_preenregistrement)");
    ok('Préalable : trois clients d\'essai, une vente modèle', !!(c1 && c2 && c3) && modele !== 'NULL');
    const detail = q(`SELECT MIN(lg_PREENREGISTREMENT_DETAIL_ID) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${modele}'`);
    VENTES.forEach((s, i) => { const id = ID(s), clos = s === 'C6', cl = { C1: c1, C2: c2, C3: c3, C6: c1 }[s], note = s === 'C4' ? `'${M}QUATRE', str_LAST_NAME_CUSTOMER = 'Delta', str_PHONE_CUSTOME = '0100000004'` : "NULL, str_LAST_NAME_CUSTOMER = NULL, str_PHONE_CUSTOME = NULL";
      exec(`CREATE TEMPORARY TABLE tp AS SELECT * FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${modele}'; UPDATE tp SET lg_PREENREGISTREMENT_ID = '${id}', lg_CLIENT_ID = ${cl ? `'${cl}'` : 'NULL'}, str_FIRST_NAME_CUSTOMER = ${note}, str_REF = '${REF(s)}', str_REF_TICKET = 'ZZAVC${i}', lg_USER_ID = '${A.ADMIN}', int_PRICE = ${1000 * (i + 1)}, b_HAS_AVOIR = ${clos ? 1 : 0}, dt_CLOTURE_AVOIR = ${clos ? 'NOW()' : 'NULL'}, dt_UPDATED = NOW() - INTERVAL ${i} SECOND; INSERT INTO t_preenregistrement SELECT * FROM tp; DROP TEMPORARY TABLE tp; `
        + `CREATE TEMPORARY TABLE td AS SELECT * FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_DETAIL_ID = '${detail}'; UPDATE td SET lg_PREENREGISTREMENT_DETAIL_ID = '${id}-D0', lg_PREENREGISTREMENT_ID = '${id}', int_QUANTITY = ${i + 2}, int_QUANTITY_SERVED = 1, int_AVOIR = ${i + 1}, int_AVOIR_SERVED = 0, str_STATUT = 'is_Closed'; INSERT INTO t_preenregistrement_detail SELECT * FROM td; DROP TEMPORARY TABLE td; `
        + `UPDATE t_preenregistrement SET b_IS_AVOIR = ${clos ? 0 : 1} WHERE lg_PREENREGISTREMENT_ID = '${id}'; UPDATE t_preenregistrement_detail SET b_IS_AVOIR = ${clos ? 0 : 1} WHERE lg_PREENREGISTREMENT_DETAIL_ID = '${id}-D0'`); });
    const e0 = empreinte();
    await L.ouvrirEcran(p, 'venteavoirmanager'); await p.waitForFunction(() => Ext.ComponentQuery.query('venteavoirmanager #rechercher').some((x) => x.isVisible(true)), null, { timeout: 60000 }); await p.waitForTimeout(1500);
    const imprimer = async () => { let u = null; const note = (r) => { if (/pdf/i.test(r.url()) && !/\.js/.test(r.url())) { u = r.url(); } }; p.context().on('response', note); const t0 = Date.now();
      await V.cliquer(p, 'venteavoirmanager #printPdf'); let corps = null;
      for (let i = 0; i < 150 && !corps; i++) { await p.waitForTimeout(100); if (u) { const f = fichierEdition(u.split('?')[0]); const r = await p.context().request.get(u); corps = r.ok() ? await r.body() : (fs.existsSync(f) ? fs.readFileSync(f) : null); } }
      p.context().off('response', note); const ms = Date.now() - t0; if (!corps) { return { ms, t: '' }; }
      const f = path.join(os.tmpdir(), 'avc-' + process.pid + '.pdf'); fs.writeFileSync(f, corps); try { return { ms, t: execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', f, '-'], { encoding: 'utf8', maxBuffer: 1 << 27 }) }; } finally { fs.unlinkSync(f); } };
    /* client imprime sous chaque vente */
    const lire = (t) => { const m = {}; let v = null; t.split(/\r?\n/).forEach((l) => { const r = /Vente\s+(\S+)/.exec(l); if (r) { v = r[1]; m[v] = m[v] || []; } const c = /^\s*Client : (.*\S)/.exec(l); if (c && v) { m[v].push(c[1].replace(/\s+/g, ' ')); } }); return m; };
    const controler = async (nom, attendues, absentes) => { const r = await imprimer(), m = lire(r.t); if (nom === 'En cours' && process.env.GARDER) { fs.writeFileSync(process.env.GARDER, r.t); }
      ok(`${nom} : PDF en moins de 15 s`, r.t.length > 0 && r.ms < 15000, r.ms + ' ms');
      attendues.forEach((s) => ok(`${nom}, ${s} : client imprimé = base`, (m[REF(s)] || []).length >= 1 && m[REF(s)].every((x) => x === ATTENDU[s]), JSON.stringify(m[REF(s)] || null)));
      ok(`${nom} : les ventes de l'autre onglet n'y sont pas`, absentes.every((s) => !m[REF(s)]));
      ok(`${nom} : chaque vente du PDF porte une ligne « Client »`, Object.keys(m).length > 0 && Object.values(m).every((x) => x.length >= 1), Object.keys(m).length + ' vente(s)'); };
    await controler('En cours', ['C1', 'C2', 'C3', 'C4', 'C5'], ['C6']);
    await p.locator('.x-tab').filter({ hasText: /clôturé/i, visible: true }).first().click(); await p.waitForTimeout(1500);
    await controler('Clôturé', ['C6'], ['C1', 'C2', 'C3', 'C4', 'C5']);
    ok('Bilan : ventes inchangées par les impressions', empreinte() === e0); ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); } finally { retirer(); if (sess) { await sess.b.close(); } A.nettoyer();
    ok('Jeu d\'essai retiré', q(`SELECT (SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '${PFX}%') + (SELECT COUNT(*) FROM t_client WHERE str_FIRST_NAME LIKE '${M}%')`) === '0'); }
  process.exit(A.bilan() ? 1 : 0);
})();
