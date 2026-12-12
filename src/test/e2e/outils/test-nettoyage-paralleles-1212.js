/* NETTOYAGE DE DEUX TESTS D'ECRAN SIMULTANES SUR LA MEME BASE (12/12).
 *
 * Constat : audits/commun.js retenait au nettoyage « les ventes du compte e2e creees depuis le debut du test ». Deux
 * tests lances en meme temps sur deux domaines Payara branches sur la meme base (domain8 et domain10 sur laborex_v1_db)
 * se supprimaient donc leurs ventes : des ventes en attente disparaissaient en cours de test, sans trace.
 *
 * Scenario (deux processus, comme deux tests reels ; meme compte, meme base ; un domaine chacun si E2E_BASE_B est donne) :
 *  1. A demarre (son DEBUT est pris) ;
 *  2. B demarre APRES et cree par l'ecran : une vente en attente notee par l'outil (venteComptant.ajouter), une vente en
 *     attente creee par l'API brute de l'ecran (deux lignes, quantite 3 et 1), non notee ;
 *  3. A cree les memes, plus une vente cloturee puis annulee (copie d'annulation) ;
 *  4. A se nettoie : ses ventes, leurs copies, lignes et mouvements disparaissent toutes (rien de moins) ; celles de B et
 *     toute autre vente du compte presente juste avant restent intactes, lignes comprises (rien de plus) ;
 *  5. B se nettoie : ses ventes disparaissent a leur tour ; bilan final : aucune trace de A ni de B.
 *
 * Lancement : BASE=http://localhost:<port>/prestige [E2E_BASE_B=http://localhost:<port2>/prestige]
 *             node src/test/e2e/outils/test-nettoyage-paralleles-1212.js
 * Verrou du domaine (D:/projet/p3/verrou-tests-ecran-<domaine>) pose par l'appelant.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROLE = process.env.NETTOYAGE_ROLE;
let DOSSIER = process.env.NETTOYAGE_DOSSIER;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const fichier = (f) => path.join(DOSSIER, f);
const ecrire = (f, o) => fs.writeFileSync(fichier(f), JSON.stringify(o || {}));
const lire = (f) => JSON.parse(fs.readFileSync(fichier(f), 'utf8'));
async function attendre(f, delai) {
  const fin = Date.now() + (delai || 240000);
  while (!fs.existsSync(fichier(f))) {
    if (Date.now() > fin) { throw new Error('attente trop longue : ' + f); }
    await pause(200);
  }
}

/* ---------------- processus enfant : un « test » A ou B ---------------- */
async function enfant() {
  const C = require('../audits/commun');
  ecrire('pret-' + ROLE, { debut: C.DEBUT });
  await attendre('go-' + ROLE);
  /* produits loin du debut de la liste : les autres tests prennent les premiers rangs */
  const prod = C.produit(ROLE === 'A' ? 37 : 41, 60);
  const prod2 = C.produit(ROLE === 'A' ? 38 : 42, 60);
  const { b, api } = await C.connecter();
  const ids = [];
  try {
    const vc = C.venteComptant(api);
    /* 1. vente en attente notee par l'outil */
    ids.push(await vc.ajouter(prod, 2));
    /* 2. vente en attente creee par l'API de l'ecran, sans passer par l'outil (comme un test qui clique) */
    const corps = (p, qte, venteId) => ({ typeVenteId: '1', natureVenteId: '1', produitId: p.id, itemPu: p.pu, qte, qteServie: qte,
      devis: false, prevente: false, remiseId: '', userVendeurId: C.ADMIN, venteId: venteId || null });
    const r = await api('POST', '../api/v1/vente/add/vno', corps(prod, 3));
    const v2 = r.data && r.data.lgPREENREGISTREMENTID;
    if (!v2) { throw new Error('add/vno : ' + JSON.stringify(r).slice(0, 300)); }
    await api('POST', '../api/v1/vente/add/item', corps(prod2, 1, v2));
    ids.push(v2);
    if (ROLE === 'A') {
      /* 3. vente cloturee puis annulee : la copie d'annulation doit partir avec elle */
      C.ouvrirCaisse();
      const v3 = await vc.vendre(prod2, 1);
      if (!v3) { throw new Error('cloture refusee'); }
      const an = await api('POST', '../api/v1/vente/' + v3 + '/annuler');
      if (!an.success) { throw new Error('annulation : ' + JSON.stringify(an).slice(0, 300)); }
      ids.push(v3);
    }
  } finally {
    await b.close();
  }
  ecrire('ventes-' + ROLE, { ids, produits: C.etat.produits.map((p) => p.id) });
  await attendre('nettoie-' + ROLE, 600000);
  C.nettoyer();
  ecrire('fini-' + ROLE, { ko: C.bilan() });
}

/* ---------------- processus parent : orchestration et controles ---------------- */
async function parent() {
  const C = require('../audits/commun');
  const { q, ok, liste, ADMIN } = C;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'nettoyage-paralleles-'));
  DOSSIER = dossier;
  const lancerEnfant = (role, base) => {
    const env = Object.assign({}, process.env, { NETTOYAGE_ROLE: role, NETTOYAGE_DOSSIER: dossier, BASE: base });
    delete env.AUDIT_DEBUT; delete env.AUDIT_VENTES;
    const c = spawn(process.execPath, [__filename], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    c.stdout.on('data', (d) => String(d).split(/\r?\n/).filter(Boolean).forEach((l) => console.log('  [' + role + '] ' + l)));
    c.stderr.on('data', (d) => String(d).split(/\r?\n/).filter(Boolean).forEach((l) => console.log('  [' + role + ' err] ' + l)));
    c.fin = new Promise((r) => c.on('exit', r));
    return c;
  };
  const baseA = process.env.BASE || 'http://localhost:8080/prestige';
  const baseB = process.env.E2E_BASE_B || baseA;
  /* famille d'une vente : elle, ses copies (modification, annulation), sur deux generations */
  const famille = (ids) => {
    const l = liste(ids);
    return q("SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID IN (" + l + ")"
      + " OR p.lg_PARENT_ID IN (" + l + ") OR p.lg_PREENGISTREMENT_ANNULE_ID IN (" + l + ")"
      + " OR p.lg_PARENT_ID IN (SELECT x.lg_PREENREGISTREMENT_ID FROM t_preenregistrement x WHERE x.lg_PARENT_ID IN (" + l + ") OR x.lg_PREENGISTREMENT_ANNULE_ID IN (" + l + "))"
      + " OR p.lg_PREENGISTREMENT_ANNULE_ID IN (SELECT x.lg_PREENREGISTREMENT_ID FROM t_preenregistrement x WHERE x.lg_PARENT_ID IN (" + l + "))")
      .split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  };
  /* empreinte d'une vente : statut, montant, lignes (produit, quantite) */
  const empreinte = (ids) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', p.lg_PREENREGISTREMENT_ID, p.str_STATUT, p.int_PRICE,"
    + " (SELECT GROUP_CONCAT(CONCAT(d.lg_FAMILLE_ID, 'x', d.int_QUANTITY) ORDER BY d.lg_FAMILLE_ID) FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID))"
    + " ORDER BY p.lg_PREENREGISTREMENT_ID SEPARATOR ' ; '), '')"
    + " FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID IN (" + liste(ids) + ")");
  /* traces rattachees a un ensemble de ventes : ventes, lignes, mouvements de stock et de caisse */
  const traces = (ids, lignes) => q("SELECT CONCAT_WS('|',"
    + " (SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (" + liste(ids) + ")),"
    + " (SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID IN (" + liste(ids) + ")),"
    + " (SELECT COUNT(*) FROM hmvtproduit WHERE pkey IN (" + liste(lignes) + ") OR lg_PREENREGISTREMENT_DETAIL_ID IN (" + liste(lignes) + ")),"
    + " (SELECT COUNT(*) FROM mvttransaction WHERE pkey IN (" + liste(ids) + ") OR vente_id IN (" + liste(ids) + ")))");
  const lignesDe = (ids) => q("SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID IN (" + liste(ids) + ")")
    .split(/\r?\n/).map((x) => x.trim()).filter(Boolean);

  const A = lancerEnfant('A', baseA);
  try {
    await attendre('pret-A');
    const debutA = lire('pret-A').debut;
    await pause(1500); // B demarre nettement apres A : ses ventes sont posterieures au DEBUT de A
    const B = lancerEnfant('B', baseB);
    await attendre('pret-B');
    ok('B démarre après A (même base, même compte)', lire('pret-B').debut > debutA, debutA + ' < ' + lire('pret-B').debut);
    ecrire('go-B'); await attendre('ventes-B');
    ecrire('go-A'); await attendre('ventes-A');
    const vA = lire('ventes-A'), vB = lire('ventes-B');
    const famA = famille(vA.ids), famB = famille(vB.ids);
    const lignesA = lignesDe(famA), lignesB = lignesDe(famB);
    ok('Jeu d\'essai : A a 3 ventes et une copie d\'annulation, B 2 ventes en attente, lignes de quantités variées',
      vA.ids.length === 3 && famA.length === 4 && vB.ids.length === 2 && famB.length === 2 && lignesA.length >= 4 && lignesB.length === 3,
      'A ' + famA.length + ' (' + lignesA.length + ' lignes), B ' + famB.length + ' (' + lignesB.length + ' lignes)');
    /* toutes les autres ventes du compte creees depuis le debut de A (B, et tout autre test en cours) */
    const autres = q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE dt_CREATED >= '" + debutA + "' AND lg_USER_ID = '" + ADMIN + "'"
      + " AND lg_PREENREGISTREMENT_ID NOT IN (" + liste(famA) + ")").split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    const empB = empreinte(famB), empAutres = empreinte(autres);

    ecrire('nettoie-A'); await attendre('fini-A', 300000);
    ok('Nettoyage de A : ses ventes, copie d\'annulation, lignes et mouvements retirés (rien de moins)',
      traces(famA, lignesA) === '0|0|0|0', traces(famA, lignesA));
    ok('Nettoyage de A : les 2 ventes en attente de B intactes, lignes comprises (rien de plus)',
      empreinte(famB) === empB && traces(famB, lignesB).startsWith('2|3|'), empreinte(famB) + ' / avant ' + empB);
    ok('Nettoyage de A : aucune autre vente du compte e2e touchée (' + autres.length + ' présentes avant)',
      empreinte(autres) === empAutres, autres.length + ' ventes');
    ok('Nettoyage de A : son propre contrôle de fin au vert', lire('fini-A').ko === 0, 'ko ' + lire('fini-A').ko);

    ecrire('nettoie-B'); await attendre('fini-B', 300000);
    ok('Nettoyage de B : ses ventes, lignes et mouvements retirés', traces(famB, lignesB) === '0|0|0|0', traces(famB, lignesB));
    ok('Nettoyage de B : son propre contrôle de fin au vert', lire('fini-B').ko === 0, 'ko ' + lire('fini-B').ko);
    ok('Bilan final : aucune vente ni ligne de A ou de B en base', traces(famA.concat(famB), lignesA.concat(lignesB)) === '0|0|0|0');
    await Promise.all([A.fin, B.fin]);
  } finally {
    /* arret sur erreur : les enfants sont liberes et se nettoient quand meme */
    ['go-A', 'go-B', 'nettoie-A', 'nettoie-B'].forEach((f) => { if (!fs.existsSync(fichier(f))) { ecrire(f); } });
  }
  process.exitCode = C.bilan() ? 1 : 0;
}

(ROLE ? enfant() : parent()).catch((e) => { console.log('FAIL  exception : ' + (e && e.stack || e)); process.exitCode = 1; });
