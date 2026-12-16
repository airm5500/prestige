/* Controle de support/traces-essai.js, sans ecran : un passage interrompu laisse un inventaire retenu au journal ;
   le passage suivant le retire, lui seul, et un inventaire de meme libelle cree hors du test reste en place.

   Lancement : DB_TEST=<base> E2E_BASE_LIBRE=1 node src/test/e2e/support/test-traces-essai.js */
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const traces = require('./traces-essai');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-e', s], { encoding: 'utf8' });

const NOM_TEST = 'test-traces-essai';
const LIBELLE = 'INVENTAIRE ZZE2E TRACES';
let dehors = null, interrompu = null, cree = null, horsTest = null;
try {
  // un inventaire au prefixe des inventaires de ce controle, qui n'est pas l'un d'eux : il doit survivre au « finally »
  horsTest = traces.inventaires(q, exec, NOM_TEST).leurre('ZZE2E-TRACES-HORS-TEST', 'ZZE2E HORS TEST', '2020-01-15 10:00:00');
  // passage interrompu : l'inventaire « du test » apparait apres le releve, il est retenu au journal, puis plus rien
  const passage1 = traces.inventaires(q, exec, NOM_TEST);
  passage1.retirer();
  dehors = passage1.leurre('ZZE2E-TRACES-DEHORS', LIBELLE + ' DEHORS', '2020-01-15 10:00:00');
  const avant = passage1.releve(LIBELLE + '%');
  interrompu = passage1.leurre('ZZE2E-TRACES-TEST', LIBELLE + ' TEST', null);
  const retenus = passage1.retenir(LIBELLE + '%', avant);
  ok('Seul l inventaire apparu apres le releve est retenu', JSON.stringify(retenus) === '["ZZE2E-TRACES-TEST"]', JSON.stringify(retenus));
  ok('Il est ecrit au journal du poste', fs.existsSync(traces.journal(NOM_TEST).fichier));

  // passage suivant : nouvel objet, meme journal
  const passage2 = traces.inventaires(q, exec, NOM_TEST);
  ok('Le passage suivant retrouve l inventaire retenu', JSON.stringify(passage2.retenus()) === '["ZZE2E-TRACES-TEST"]', JSON.stringify(passage2.retenus()));
  const retires = passage2.retirer();
  ok('Il le retire avec sa ligne', JSON.stringify(retires) === '["ZZE2E-TRACES-TEST"]' && !interrompu.present()
    && q("SELECT COUNT(*) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID='ZZE2E-TRACES-TEST'") === '0', JSON.stringify(retires));
  ok('L inventaire de meme libelle cree hors du test reste en place, avec sa ligne', dehors.present());
  ok('Le journal est vide ensuite', !fs.existsSync(traces.journal(NOM_TEST).fichier) && passage2.retirer().length === 0);

  // le releve porte aussi sur la description (inventaire au nom generique « Inventaire reserve-TOUS »)
  const avantDescription = passage2.releve('ZZE2E description%');
  exec("INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID)"
    + " SELECT 'ZZE2E-TRACES-DESC', 'Inventaire reserve-TOUS ZZE2E', 'ZZE2E description', 'unique', 'enable', NOW(), NOW(), lg_USER_ID, '1'"
    + " FROM t_user WHERE str_LOGIN = " + traces.lit(ENV_E2E.LOGIN) + ' LIMIT 1');
  cree = passage2.retenir('ZZE2E description%', avantDescription, 1, 'str_DESCRIPTION');
  ok('Un inventaire au nom generique est retenu par sa description', JSON.stringify(cree) === '["ZZE2E-TRACES-DESC"]', JSON.stringify(cree));
  passage2.retirer();
  ok('Et retire par son identifiant', q("SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID='ZZE2E-TRACES-DESC'") === '0');

  /* Retour Codex du 15/12 (contre-verification du correctif) */
  const p3 = traces.inventaires(q, exec, NOM_TEST);
  // 1.1 : deux inventaires apparaissent alors que le test en attend un : dans le doute, aucun n'est retenu
  const avantDeux = p3.releve(LIBELLE + '%');
  const deuxA = p3.leurre('ZZE2E-TRACES-DEUXA', LIBELLE + ' DEUX A', null);
  const deuxB = p3.leurre('ZZE2E-TRACES-DEUXB', LIBELLE + ' DEUX B', null);
  const retenusDeux = p3.retenir(LIBELLE + '%', avantDeux, 1);
  p3.retirer();
  ok('Deux nouveaux inventaires pour un attendu : aucun n est retenu ni supprime', retenusDeux.length === 0 && deuxA.present() && deuxB.present(), JSON.stringify(retenusDeux));
  deuxA.retirer(); deuxB.retirer();

  // 1.2 : un inventaire ancien dont la description change apres le releve n'est pas « nouveau »
  const ancien = p3.leurre('ZZE2E-TRACES-ANCIEN', 'ZZE2E SANS LIBELLE', '2020-01-15 10:00:00');
  const avantModif = p3.releve('ZZE2E modifie%', 'str_DESCRIPTION');
  exec("UPDATE t_inventaire SET str_DESCRIPTION = 'ZZE2E modifie' WHERE lg_INVENTAIRE_ID = 'ZZE2E-TRACES-ANCIEN'");
  const retenusModif = p3.retenir('ZZE2E modifie%', avantModif, 1, 'str_DESCRIPTION');
  p3.retirer();
  ok('Un inventaire ancien dont la description change apres le releve n est ni retenu ni supprime', retenusModif.length === 0 && ancien.present(), JSON.stringify(retenusModif));
  ancien.retirer();

  // 4.1 : le releve porte sur la colonne demandee ; une description conforme ne suffit pas pour le nom
  const avantNom = p3.releve(LIBELLE + '%', 'str_NAME');
  const descSeule = p3.leurre('ZZE2E-TRACES-DESCSEULE', 'NOM INCORRECT ZZE2E', null);
  exec("UPDATE t_inventaire SET str_DESCRIPTION = " + traces.lit(LIBELLE + ' DESC') + " WHERE lg_INVENTAIRE_ID = 'ZZE2E-TRACES-DESCSEULE'");
  const retenusNom = p3.retenir(LIBELLE + '%', avantNom, 1, 'str_NAME');
  p3.retirer();
  ok('Releve sur le nom : un inventaire dont seule la description est conforme n est pas retenu', retenusNom.length === 0 && descSeule.present(), JSON.stringify(retenusNom));
  descSeule.retirer();

  // 2.2 : l'identifiant journalise est repris par une autre ligne (base restauree) : elle n'est pas supprimee
  const avantId = p3.releve(LIBELLE + '%');
  const repris = p3.leurre('ZZE2E-TRACES-REPRIS', LIBELLE + ' REPRIS', null);
  p3.retenir(LIBELLE + '%', avantId, 1);
  exec("UPDATE t_inventaire SET str_NAME = 'ZZE2E AUTRE LIGNE' WHERE lg_INVENTAIRE_ID = 'ZZE2E-TRACES-REPRIS'");
  p3.retirer();
  ok('Identifiant journalise repris par une autre ligne : elle n est pas supprimee', repris.present());
  repris.retirer();

  // 2.4 : journal illisible : signale, conserve, rien n'est supprime
  const fichierJournal = traces.journal(NOM_TEST).fichier;
  fs.mkdirSync(require('path').dirname(fichierJournal), { recursive: true });
  fs.writeFileSync(fichierJournal, '{"t_inventaire":["ZZE2E-TRAC');
  let signale = false;
  try { p3.retirer(); } catch (e) { signale = /illisible/.test(e.message); }
  ok('Journal tronque : erreur signalee, fichier conserve', signale && fs.existsSync(fichierJournal));
  fs.rmSync(fichierJournal, { force: true });

  /* 2e passe de Codex (15/12) */
  // journal a l'ancien format (liste d'identifiants sans nom d'origine) : signale et garde, rien n'est supprime
  const vieux = p3.leurre('ZZE2E-TRACES-VIEUX', LIBELLE + ' VIEUX', null);
  for (const contenu of ['{"t_inventaire":["ZZE2E-TRACES-VIEUX"]}', '{"t_inventaire":[{"id":"ZZE2E-TRACES-VIEUX","hex":"41!42"}]}',
    '{"t_inventaire":null}', '[]']) {
    fs.writeFileSync(fichierJournal, contenu);
    let refuse = false;
    try { p3.retirer(); } catch (e) { refuse = /illisible|invalide/.test(e.message); }
    ok('Journal valide en JSON mais d entrees invalides : refuse, garde, rien supprime  ' + contenu,
      refuse && fs.readFileSync(fichierJournal, 'utf8') === contenu && vieux.present());
    fs.rmSync(fichierJournal, { force: true });
  }
  vieux.retirer();

  // nom change apres la journalisation : rien n'est supprime, l'entree reste au journal et n'est pas annoncee retiree
  const avantRen = p3.releve();
  const renomme = p3.leurre('ZZE2E-TRACES-RENOMME', LIBELLE + ' RENOMME', null);
  p3.retenir(LIBELLE + '%', avantRen, 1);
  exec("UPDATE t_inventaire SET str_NAME = 'ZZE2E RENOMME AILLEURS' WHERE lg_INVENTAIRE_ID = 'ZZE2E-TRACES-RENOMME'");
  const annonces = p3.retirer();
  ok('Nom change : inventaire garde, pas annonce retire, entree gardee au journal', renomme.present() && annonces.length === 0
    && JSON.stringify(p3.retenus()) === '["ZZE2E-TRACES-RENOMME"]', JSON.stringify(annonces));
  traces.journal(NOM_TEST).oublier('t_inventaire');
  renomme.retirer();

  // identifiant avec espace et nom vide : l'identite est restituee exactement
  const avantEsp = p3.releve();
  exec("INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID)"
    + " SELECT 'ZZE2E-TRACES-ESP 4142', '', 'ZZE2E esp', 'unique', 'enable', NOW(), NOW(), lg_USER_ID, '1'"
    + " FROM t_user WHERE str_LOGIN = " + traces.lit(ENV_E2E.LOGIN) + ' LIMIT 1');
  const esp = p3.retenir('ZZE2E esp%', avantEsp, 1, 'str_DESCRIPTION');
  const espRetire = p3.retirer();
  ok('Identifiant avec espace et nom vide : retenu et retire exactement', JSON.stringify(esp) === '["ZZE2E-TRACES-ESP 4142"]'
    && JSON.stringify(espRetire) === '["ZZE2E-TRACES-ESP 4142"]'
    && q("SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID = 'ZZE2E-TRACES-ESP 4142'") === '0', JSON.stringify(esp));
} catch (e) {
  ok('Deroulement sans exception', false, e.stack);
} finally {
  if (dehors) { dehors.retirer(); }
  if (interrompu) { interrompu.retirer(); }
  // les inventaires de ce controle, par leur identifiant exact (jamais par leur prefixe)
  const NOTRES = traces.liste(['DEHORS', 'TEST', 'DESC', 'DEUXA', 'DEUXB', 'ANCIEN', 'DESCSEULE', 'REPRIS', 'VIEUX', 'RENOMME', 'ESP 4142']
    .map((x) => 'ZZE2E-TRACES-' + x));
  exec('DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID IN ' + NOTRES + '; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID IN ' + NOTRES);
  traces.journal(NOM_TEST).oublier('t_inventaire');
  ok('L inventaire au meme prefixe qui n est pas du controle survit au nettoyage final', horsTest && horsTest.present());
  if (horsTest) { horsTest.retirer(); }
  ok('Aucune trace laissee', q('SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID IN ' + NOTRES) === '0');
}
const ko = res.filter((x) => !x.c).length;
console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
process.exit(ko ? 1 : 0);
