/* MENU « SYNCHRONISATIONS DES TERMINAUX » (MENU PHARMACIEN, 05/12/2026) : l'écran entier, joué comme l'utilisateur.
 *
 * Jeu d'essai produit par le vrai chemin du téléphone (routes appelées avec la session et les en-têtes de la file) :
 * 2 ventes reçues (quantités 1 et 3), 1 renvoi (déjà reçue), 1 refus métier (quantité 0), 53 opérations d'une autre
 * officine refusées, toutes du même appareil d'essai ; puis l'annonce de deux terminaux (4 opérations en attente dont
 * 3 ventes et 1 retour ; 2 en attente d'une autre officine). Total : 57 envois, deux pages de 50.
 * Vrai chemin de l'écran : connexion, volet du menu, MENU PHARMACIEN > « Synchronisations des terminaux ».
 * Contrôles :
 *  - en-tête : identifiant de l'officine = KEY_OFFICINE_IDENTIFIANT, opérations en attente = somme en base ;
 *    âge maximal affiché = KEY_SYNCHRO_AGE_MAX_HEURES (72 h par défaut depuis V8.3.0) ;
 *  - filtre « Appareil » choisi dans la liste : total de la pagination = lignes en base pour cet appareil ;
 *    compteurs Reçues / Déjà reçues / Refusées = base ;
 *  - rapprochement ligne par ligne : page 1 = 50 premières lignes en base (plus récentes d'abord), page 2 = les 7
 *    suivantes, réunies = toutes les lignes de l'appareil, sans doublon ; résultat, code et clé identiques ;
 *  - filtre « Résultat : Refusée » : total = refus en base ;
 *  - onglet « Terminaux » : en attente, détail, plus ancienne et « Autre officine » = base ;
 *  - ergonomie à 1280 × 600, 1366 × 768 et 1920 × 1080 : molette jusqu'à la dernière ligne, page suivante et
 *    précédente visibles, non recouvertes et qui répondent ;
 *  - aucune erreur JavaScript ; bilan : l'écran n'écrit rien (journal inchangé après la consultation).
 * Données retirées à la fin. Lancement seul : node src/test/e2e/synchro/test-synchro-terminaux-ecran.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r\n/g, '\n').trim();
const qs = (s, d) => { try { return q(s); } catch (e) { return d; } };
const USER = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const OFFICINE = qs("SELECT COALESCE((SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_OFFICINE_IDENTIFIANT'), '')", '');
const AGE_MAX = qs("SELECT COALESCE((SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_SYNCHRO_AGE_MAX_HEURES'), '')", '');
const [PID, PU] = q("SELECT CONCAT(f.lg_FAMILLE_ID, ':', f.int_PRICE) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_PRICE BETWEEN 500 AND 20000 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.lg_FAMILLE_PARENT_ID, '') = ''"
  + " AND f.bool_ACCOUNT = 1 AND s.int_NUMBER_AVAILABLE >= 20 ORDER BY f.str_NAME LIMIT 1").split(':');
const STOCK0 = q("SELECT CONCAT(int_NUMBER_AVAILABLE, '|', int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + PID + "' AND lg_EMPLACEMENT_ID = '1'").split('|');
const EMPREINTE = 'e2ec4a11'.repeat(8), APPAREIL = EMPREINTE.slice(0, 12), POSTE = 'E2E-SYN ecran';
const EMPREINTE2 = 'e2ec4a22'.repeat(8), POSTE2 = 'E2E-SYN ecran 2';
const AUTRE = 'abcdefabcdefabcdefabcdefabcdef12';
const ventes = new Set();
const liste = (s) => [...s].map((x) => "'" + x + "'").join(',');
const nettoyer = () => {
  if (ventes.size) { q('DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID IN (' + liste(ventes) + '); DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (' + liste(ventes) + ')'); }
  q("DELETE FROM mobile_client_ref WHERE ref LIKE 'E2E-SYE-%'");
  qs("DELETE FROM t_synchro_terminal WHERE client_ref LIKE 'E2E-SYE-%' OR poste LIKE 'E2E-SYN ecran%'", '');
  qs("DELETE FROM t_synchro_terminal_etat WHERE poste LIKE 'E2E-SYN ecran%'", '');
  q('UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ' + STOCK0[0] + ', int_NUMBER = ' + STOCK0[1] + " WHERE lg_FAMILLE_ID = '" + PID + "' AND lg_EMPLACEMENT_ID = '1'");
};
const deux = (n) => String(n).padStart(2, '0');
const local = (d) => d.getFullYear() + '-' + deux(d.getMonth() + 1) + '-' + deux(d.getDate()) + 'T' + deux(d.getHours()) + ':' + deux(d.getMinutes()) + ':' + deux(d.getSeconds());
const dbLignes = (filtre) => qs("SELECT CONCAT_WS('|', id, resultat, IFNULL(code, ''), IFNULL(client_ref, '')) FROM t_synchro_terminal WHERE appareil = '" + APPAREIL
  + "' AND recu_le >= CURDATE()" + (filtre || '') + ' ORDER BY id DESC', '').split('\n').filter(Boolean);

(async () => {
  nettoyer();
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
  const p = await ctx.newPage();
  const erreurs = [];
  p.on('pageerror', (e) => erreurs.push(String(e.message).slice(0, 200)));
  const appel = (methode, url, corps, h) => p.evaluate(async ([methode, url, corps, h]) => {
    const r = await fetch(url, { method: methode, headers: Object.assign({ 'Content-Type': 'application/json' }, h || {}), body: corps ? JSON.stringify(corps) : undefined });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { j = null; }
    return { s: r.status, t, j };
  }, [methode, url, corps, h]);
  const file = (cle, officine, minutes) => ({ 'X-Client-Ref': cle, 'X-Appareil': EMPREINTE, 'X-Poste': POSTE, 'X-Officine': officine,
    'X-Saisie-Le': local(new Date(Date.now() - minutes * 60000)) });
  const vente = (qte) => ({ typeVenteId: '1', natureVenteId: '1', produitId: PID, itemPu: Number(PU), qte, qteServie: qte, devis: false, venteId: null, prevente: true, remiseId: null, userVendeurId: USER });
  const garder = (r) => { const id = r.j && r.j.data ? r.j.data.lgPREENREGISTREMENTID : null; if (id) { ventes.add(id); } return r; };
  try {
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    /* 1. le telephone vide sa file (jeu d'essai par les routes du terminal) */
    garder(await appel('POST', '../api/v1/vente/add/vno', vente(1), file('E2E-SYE-V1', OFFICINE, 50)));
    garder(await appel('POST', '../api/v1/vente/add/vno', vente(3), file('E2E-SYE-V2', OFFICINE, 40)));
    garder(await appel('POST', '../api/v1/vente/add/vno', vente(3), file('E2E-SYE-V2', OFFICINE, 40)));
    garder(await appel('POST', '../api/v1/vente/add/vno', vente(0), file('E2E-SYE-V3', OFFICINE, 30)));
    for (let i = 0; i < 53; i++) {
      garder(await appel('POST', '../api/v1/vente/add/vno', vente(1 + i % 4), file('E2E-SYE-A' + deux(i), AUTRE, 200 - i)));
    }
    const an1 = await appel('POST', '../api/v1/app-vente/synchronisation/etat', { enAttente: 4, plusAncienne: local(new Date(Date.now() - 125 * 60000)), parType: { VENTE: 3, RETOUR_FRS: 1 } },
      { 'X-Appareil': EMPREINTE, 'X-Poste': POSTE, 'X-Officine': OFFICINE });
    const an2 = await appel('POST', '../api/v1/app-vente/synchronisation/etat', { enAttente: 2, parType: { VENTE: 2 } },
      { 'X-Appareil': EMPREINTE2, 'X-Poste': POSTE2, 'X-Officine': AUTRE });
    const enBase = dbLignes();
    ok('Jeu d\'essai par les routes du terminal : 57 envois journalisés, 2 annonces', enBase.length === 57 && an1.s === 200 && an2.s === 200 && an2.j.memeOfficine === false,
      enBase.length + ' ' + an1.t.slice(0, 80) + ' ' + an2.t.slice(0, 80));
    const journalAvant = qs('SELECT COUNT(*) FROM t_synchro_terminal', '?');

    /* 2. le menu, par le vrai chemin */
    await vues.ouvrirMenu(p, 'MENU PHARMACIEN', 'Synchronisations des terminaux');
    await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('synchroterminaux')[0]; return e && e.isVisible(true) && !e.envois.isLoading() && !e.terminaux.isLoading(); }, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    const entete = await p.evaluate(() => Ext.ComponentQuery.query('synchroterminaux #sytEntete')[0].getEl().dom.innerText);
    const attenteBase = qs('SELECT COALESCE(SUM(en_attente), 0) FROM t_synchro_terminal_etat', '?');
    ok('En-tête : identifiant de l\'officine = base, en attente = somme en base (' + attenteBase + ')', entete.indexOf(OFFICINE) >= 0 && OFFICINE.length === 32
      && new RegExp('en attente annoncées : ' + attenteBase + '\\b').test(entete), entete);
    ok('En-tête : âge maximal affiché = base (' + AGE_MAX + ' h), 72 h livré par défaut', AGE_MAX === '72'
      && new RegExp('opération en file : ' + (Number(AGE_MAX) > 0 ? AGE_MAX + ' h' : 'aucune limite')).test(entete), entete);

    await vues.choisir(p, 'synchroterminaux #sytAppareil', POSTE + ' (' + APPAREIL + ')');
    await p.waitForTimeout(300);
    await p.waitForFunction(() => !Ext.ComponentQuery.query('synchroterminaux')[0].envois.isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(500);
    const ecran = () => p.evaluate(() => {
      const e = Ext.ComponentQuery.query('synchroterminaux')[0], g = e.down('#sytGrille'), v = g.getView(), s = e.envois, pt = g.down('pagingtoolbar');
      const nodes = v.getNodes(), dern = nodes[nodes.length - 1], rv = v.getEl().dom.getBoundingClientRect(), rd = dern ? dern.getBoundingClientRect() : null;
      const bouton = (id) => { const b = pt.down('#' + id), r = b.getEl().dom.getBoundingClientRect(), cible = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { id: b.getId(), visible: r.width > 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth, atteint: !!cible && b.getEl().dom.contains(cible), actif: !b.disabled }; };
      return { page: s.currentPage, total: s.getTotalCount(), lignes: s.getRange().map((r) => [r.get('id'), r.get('resultat'), r.get('code') || '', r.get('cle') || ''].join('|')),
        affichees: nodes.length, derniereVisible: !!rd && rd.height > 0 && rd.top >= rv.top - 1 && rd.bottom <= rv.bottom + 1 && rd.bottom <= window.innerHeight,
        vue: { haut: Math.round(rv.top), bas: Math.round(rv.bottom), h: Math.round(rv.height) }, compteurs: e.down('#sytCompteurs').getEl().dom.innerText,
        suivant: bouton('next'), precedent: bouton('prev') };
    });
    const attendre = () => p.waitForFunction(() => !Ext.ComponentQuery.query('synchroterminaux')[0].envois.isLoading(), null, { timeout: 30000 }).then(() => p.waitForTimeout(500));
    const e1 = await ecran();
    ok('Filtre Appareil : total de la pagination = lignes en base (57)', e1.total === enBase.length && e1.page === 1, e1.total + ' / ' + enBase.length);
    const nb = (r) => dbLignes(" AND resultat = '" + r + "'").length;
    ok('Compteurs Reçues / Déjà reçues / Refusées = base', e1.compteurs.indexOf('Reçues ' + nb('RECUE')) >= 0 && e1.compteurs.indexOf('Déjà reçues ' + nb('DEJA_RECUE')) >= 0
      && e1.compteurs.indexOf('Refusées ' + nb('REFUSEE')) >= 0 && nb('RECUE') === 2 && nb('DEJA_RECUE') === 1 && nb('REFUSEE') === 54, e1.compteurs);
    ok('Rapprochement page 1 : 50 lignes = 50 premières en base, ligne par ligne (résultat, code, clé)', JSON.stringify(e1.lignes) === JSON.stringify(enBase.slice(0, 50)),
      e1.lignes.slice(0, 3).join(' ; ') + ' / ' + enBase.slice(0, 3).join(' ; '));

    /* 3. ergonomie aux trois tailles, avec pages suivante et precedente */
    let vues2 = [];
    for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(700);
      const a = await ecran();
      await p.mouse.move(Math.round(l / 2), Math.round((a.vue.haut + Math.min(a.vue.bas, h)) / 2));
      for (let i = 0; i < 12; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(120); }
      await p.waitForTimeout(400);
      const c = await ecran();
      ok(`${l}×${h} : molette : la dernière ligne de la page est visible, entière, dans l'écran`, c.derniereVisible && c.vue.h > 60 && c.affichees === 50, JSON.stringify(c.vue));
      ok(`${l}×${h} : « page suivante » visible, non recouvert, actif`, c.suivant.visible && c.suivant.atteint && c.suivant.actif, JSON.stringify(c.suivant));
      if (c.suivant.atteint) { await p.click('#' + c.suivant.id); await attendre(); }
      const d = await ecran();
      ok(`${l}×${h} : page 2 = les 7 lignes suivantes en base`, d.page === 2 && JSON.stringify(d.lignes) === JSON.stringify(enBase.slice(50)), d.page + ' ' + d.lignes.length);
      vues2 = d.lignes;
      ok(`${l}×${h} : « page précédente » visible, non recouvert`, d.precedent.visible && d.precedent.atteint && d.precedent.actif, JSON.stringify(d.precedent));
      if (d.precedent.atteint) { await p.click('#' + d.precedent.id); await attendre(); }
      const f = await ecran();
      ok(`${l}×${h} : retour en page 1`, f.page === 1 && JSON.stringify(f.lignes) === JSON.stringify(enBase.slice(0, 50)), String(f.page));
    }
    const tout = e1.lignes.concat(vues2);
    ok('Rapprochement : les deux pages réunies = toutes les lignes en base, sans doublon', tout.length === 57 && new Set(tout).size === 57 && JSON.stringify(tout) === JSON.stringify(enBase));

    /* 4. filtre Resultat */
    await vues.choisir(p, 'synchroterminaux #sytResultat', 'Refusée');
    await p.waitForTimeout(300); await attendre();
    const r = await ecran();
    ok('Filtre Résultat « Refusée » : total = refus en base (54), toutes refusées', r.total === nb('REFUSEE') && r.lignes.every((x) => x.split('|')[1] === 'REFUSEE'), r.total + ' ' + r.compteurs);
    const texteGrille = () => p.evaluate(() => Ext.ComponentQuery.query('synchroterminaux #sytGrille')[0].getView().getNodes().map((n) => n.innerText.replace(/\s+/g, ' ')).join('\n'));
    let motif = await texteGrille();
    if (r.suivant.atteint) { await p.click('#' + r.suivant.id); await attendre(); motif += '\n' + await texteGrille(); }
    const msgRefus = qs("SELECT motif FROM t_synchro_terminal WHERE client_ref = 'E2E-SYE-V3'", '?');
    ok('Motif affiché (deux pages) : « Saisie dans une autre officine : <officine> » sans répéter le message, et refus du serveur avec son message',
      /Saisie dans une autre officine : abcdefabcdefabcdefabcdefabcdef12/.test(motif) && !/officine : abcdef\S+ — /.test(motif)
      && motif.indexOf('Refusée par le serveur — ' + msgRefus) >= 0, motif.split('\n').slice(-2).join(' / ').slice(0, 300));

    /* 5. onglet Terminaux */
    await p.locator('.x-tab').filter({ hasText: /^\s*Terminaux\s*$/ }).first().click();
    await p.waitForTimeout(800);
    const t = await p.evaluate(([a, b]) => { const s = Ext.ComponentQuery.query('synchroterminaux')[0].terminaux, g = Ext.ComponentQuery.query('synchroterminaux #sytGrilleTerminaux')[0];
      const r = (poste) => { const x = s.findRecord('poste', poste, 0, false, true, true); return x ? [x.get('enAttente'), JSON.stringify(x.get('parType')), x.get('plusAncienne') || '', x.get('autreOfficine')].join('|') : null; };
      return { visible: g.isVisible(true), un: r(a), deux: r(b), texte: g.getView().getEl().dom.innerText }; }, [POSTE, POSTE2]);
    const etat = (poste) => qs("SELECT CONCAT_WS('|', en_attente, par_type, IFNULL(DATE_FORMAT(plus_ancienne, '%d/%m/%Y %H:%i'), ''), IF(officine_annoncee <> '" + OFFICINE + "', 'true', 'false')) FROM t_synchro_terminal_etat WHERE poste = '" + poste + "'", '');
    ok('Onglet Terminaux : en attente, détail, plus ancienne, autre officine = base (terminal 1)', t.visible && t.un === etat(POSTE), t.un + ' / ' + etat(POSTE));
    ok('… terminal 2, file d\'une autre officine signalée', t.deux === etat(POSTE2) && /Autre officine/.test(t.texte), t.deux + ' / ' + etat(POSTE2));

    ok('Bilan : la consultation n\'écrit rien (journal inchangé)', qs('SELECT COUNT(*) FROM t_synchro_terminal', '!') === journalAvant);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + erreurs.join(' | '));
    await ENV_E2E.capture(p, 'synchro-ecran-echec').catch(() => {});
  } finally {
    await b.close();
    nettoyer();
    ok('Données d\'essai retirées', qs("SELECT COUNT(*) FROM t_synchro_terminal WHERE poste LIKE 'E2E-SYN ecran%'", '0') === '0' && q("SELECT COUNT(*) FROM mobile_client_ref WHERE ref LIKE 'E2E-SYE-%'") === '0'
      && (ventes.size === 0 || q('SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (' + liste(ventes) + ')') === '0'));
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
