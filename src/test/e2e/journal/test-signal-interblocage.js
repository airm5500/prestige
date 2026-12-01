/* Signal d'une vente en saisie pris dans un interblocage MariaDB (journal support du 28/11, capitale, J28-4).
 *
 * Le 28/11 a 11:54 (poste SERVEUR), POST vente-saisie/{id}/signal a recu de MariaDB « Deadlock found when trying to get
 * lock ; try restarting transaction » : l'UPDATE de saisie_signal touchait la ligne de la vente pendant qu'une autre
 * transaction la verrouillait. L'erreur remontait en 500 : evenement JAVA au journal support, et le bandeau de la vente
 * affichait « Une erreur interne est survenue » a la caissiere, alors que le signal n'est qu'un battement (30 s).
 *
 * Reproduction sur la copie : un declencheur d'essai, pose le temps du test sur t_preenregistrement, leve pour la seule
 * vente du test exactement l'erreur que MariaDB renvoie (SQLSTATE 40001, n° 1213, meme texte) a l'ecriture du signal,
 * autant de fois que le compteur d'une table MyISAM (hors transaction : le compteur baisse meme quand l'instruction
 * est annulee). Le reste est le vrai chemin : connexion, menu Ventes, nouvelle vente, article tape, battements de
 * l'ecran (saisie-vente.js).
 *  A. un interblocage : le signal est rejoue, admis ; saisie_signal avance en base ; aucun bandeau ; aucun evenement.
 *  B. deux interblocages de suite : battement saute sans erreur (success false, sans message) ; aucun bandeau ;
 *     saisie_signal inchange ; vente toujours EN_COURS ; le battement suivant (sans interblocage) est admis.
 *  C. autre erreur de la base (SQLSTATE 45000) : rien n'est cache, 500 et erreur au journal support comme avant.
 * Rapprochement : battements vus par le reseau = erreurs levees par le declencheur + ecritures en base. Bilan : journal
 * support, exactement l'evenement de C ; tout est retire a la fin (declencheur, table, vente, journal de saisie, journal
 * support).
 */
const C = require('../ligne-comptant/commun');
const JD = require('../outils/journal-deconnexion');
const { A, ok, q, exec } = C;

const CTL = 'zz_essai_j28_4';
const TRG = 'trg_zz_essai_j28_4';
const P1 = C.produitSimple(7);
const CIP1 = C.cip(P1);
const J0 = Number(q('SELECT IFNULL(MAX(id), 0) FROM vente_journal_saisie'));
const FILTRE = "e.url_ou_ecran LIKE '%vente-saisie/%'";

function retirerDeclencheur() {
  exec('DROP TRIGGER IF EXISTS ' + TRG + '; DROP TABLE IF EXISTS ' + CTL);
}
function poserDeclencheur() {
  retirerDeclencheur();
  exec('CREATE TABLE ' + CTL + " (id INT PRIMARY KEY, vente VARCHAR(40), reste INT NOT NULL, mode VARCHAR(10) NOT NULL, levees INT NOT NULL) ENGINE=MyISAM;"
    + ' INSERT INTO ' + CTL + " VALUES (1, NULL, 0, 'verrou', 0)");
  /* corps a plusieurs instructions : le client mariadb a besoin d'un autre delimiteur */
  exec('DELIMITER $$\nCREATE TRIGGER ' + TRG + ' BEFORE UPDATE ON t_preenregistrement FOR EACH ROW BEGIN'
    + ' DECLARE r INT DEFAULT 0; DECLARE m VARCHAR(10);'
    + ' IF NOT (NEW.saisie_signal <=> OLD.saisie_signal) THEN'
    + '  SELECT reste, mode INTO r, m FROM ' + CTL + ' WHERE id = 1 AND vente = NEW.lg_PREENREGISTREMENT_ID;'
    + '  IF r > 0 THEN'
    + '   UPDATE ' + CTL + ' SET reste = reste - 1, levees = levees + 1 WHERE id = 1;'
    + "   IF m = 'verrou' THEN SIGNAL SQLSTATE '40001' SET MYSQL_ERRNO = 1213, MESSAGE_TEXT = 'Deadlock found when trying to get lock; try restarting transaction';"
    + "   ELSE SIGNAL SQLSTATE '45000' SET MYSQL_ERRNO = 1644, MESSAGE_TEXT = 'Essai J28-4 : autre erreur de la base'; END IF;"
    + '  END IF;'
    + ' END IF; END$$\nDELIMITER ;');
}
const armer = (vente, n, mode) => exec('UPDATE ' + CTL + " SET vente = '" + vente + "', reste = " + n + ", mode = '" + mode + "', levees = 0 WHERE id = 1");
const controle = () => q('SELECT CONCAT_WS(\'|\', reste, levees) FROM ' + CTL + ' WHERE id = 1').split('|').map(Number);
const signalBase = (v) => q("SELECT IFNULL(DATE_FORMAT(saisie_signal, '%Y-%m-%d %H:%i:%s.%f'), '-') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'");
const etatBase = (v) => q("SELECT IFNULL(etat_saisie, '-') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'");
const bandeau = (p) => p.evaluate(() => { const b = document.getElementById('psv-bandeau'); return b && b.style.display !== 'none' ? b.textContent : ''; });

(async () => {
  const releve = JD.releve(q, FILTRE);
  A.ouvrirCaisse();
  poserDeclencheur();
  let sess = null, vente = null;
  try {
    sess = await C.connecterEtOuvrirVente();
    const { p, erreurs } = sess;
    /* battements vus par le reseau : statut et reponse */
    const battements = [];
    p.on('response', async (r) => { if (r.request().method() === 'POST' && /\/vente-saisie\/[^/]+\/signal$/.test(r.url())) {
      let j = {}; try { j = await r.json(); } catch (e) { /* corps illisible */ } battements.push({ statut: r.status(), j }); } });
    const prochain = async () => { const n = battements.length; await p.waitForFunction(() => true); const fin = Date.now() + 45000;
      while (battements.length === n && Date.now() < fin) { await p.waitForTimeout(500); } await p.waitForTimeout(800); return battements[n]; };

    await C.taperArticle(p, CIP1);
    vente = await C.venteCourante(p); C.noterVente(vente);
    const fin = Date.now() + 15000; while (etatBase(vente) !== 'EN_COURS' && Date.now() < fin) { await p.waitForTimeout(500); }
    ok('Préparation : vente commencée à l\'écran, EN_COURS en base', etatBase(vente) === 'EN_COURS', etatBase(vente));

    /* ---- A : un interblocage, rejoue ---- */
    await prochain();
    const sA = signalBase(vente);
    armer(vente, 1, 'verrou');
    const bA = await prochain();
    const [resteA, leveesA] = controle();
    ok('A : interblocage réellement levé une fois par la base', resteA === 0 && leveesA === 1, resteA + '/' + leveesA);
    ok('A : signal rejoué et admis (HTTP 200, success)', bA && bA.statut === 200 && bA.j.success === true, JSON.stringify(bA));
    ok('A : saisie_signal avance en base', signalBase(vente) > sA, sA + ' -> ' + signalBase(vente));
    ok('A : aucun bandeau sur la vente', await bandeau(p) === '', await bandeau(p));

    /* ---- B : deux interblocages de suite, battement saute ---- */
    const sB = signalBase(vente);
    armer(vente, 2, 'verrou');
    const bB = await prochain();
    const [resteB, leveesB] = controle();
    ok('B : deux interblocages levés (demande puis reprise)', resteB === 0 && leveesB === 2, resteB + '/' + leveesB);
    ok('B : battement sauté sans erreur (HTTP 200, success false, sans message)', bB && bB.statut === 200 && bB.j.success === false && !bB.j.msg && bB.j.libre === false, JSON.stringify(bB));
    ok('B : aucun bandeau, saisie_signal inchangé, vente toujours EN_COURS', await bandeau(p) === '' && signalBase(vente) === sB && etatBase(vente) === 'EN_COURS',
      JSON.stringify({ bandeau: await bandeau(p), s: signalBase(vente), e: etatBase(vente) }));
    const bB2 = await prochain();
    ok('B : battement suivant admis, saisie_signal avance', bB2 && bB2.j.success === true && signalBase(vente) > sB, JSON.stringify(bB2) + ' ' + signalBase(vente));
    ok('Bilan A et B : aucun événement au journal support', JSON.stringify(JD.envoisDepuis(q, releve)) === '{}', JSON.stringify(JD.envoisDepuis(q, releve)));

    /* ---- C : autre erreur de la base : rien n'est cache ---- */
    armer(vente, 1, 'autre');
    const bC = await prochain();
    const [resteC, leveesC] = controle();
    ok('C : autre erreur levée une seule fois (pas rejouée)', resteC === 0 && leveesC === 1, resteC + '/' + leveesC);
    ok('C : erreur remontée comme avant (HTTP 500)', bC && bC.statut === 500, JSON.stringify(bC));
    const evC = JD.envoisDepuis(q, releve);
    ok('Bilan C : autre erreur au journal support comme avant, aucun interblocage', Object.keys(evC).some((m) => /Essai J28-4 : autre erreur/.test(m))
      && !Object.keys(evC).some((m) => /Deadlock/.test(m)), JSON.stringify(evC));
    await prochain();
    ok('Rapprochement : vente toujours EN_COURS, aucune erreur JavaScript', etatBase(vente) === 'EN_COURS' && erreurs.length === 0, etatBase(vente) + ' ' + erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    retirerDeclencheur();
    if (sess) { await sess.b.close().catch(() => {}); }
    /* journal retire sans rompre la chaine (01/12) */
    if (vente) { require('../outils/journal-saisie').retirer([vente]); }
    A.nettoyer();
    ok('Nettoyage : déclencheur et table d\'essai retirés', q("SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() AND TRIGGER_NAME = '" + TRG + "'") === '0'
      && q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + CTL + "'") === '0');
    ok('Nettoyage : journal support remis en état', JD.remettre(q, exec, releve));
    ok('Nettoyage : vente d\'essai retirée', !vente || q("SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + vente + "'") === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})();
