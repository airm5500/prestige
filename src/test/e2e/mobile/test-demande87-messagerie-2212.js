/* 22/12, DEMANDE MOBILE 87 : « extrait » des conversations, « destinataires » des groupes.
 *
 * Comptes d'essai Awa, Bintou, Chantal, Dina (desactivee), lignes comparees une a une :
 *  1. extrait = debut du DERNIER message du fil (envoye ou recu, meme instant compris) : 1, 80, 81, 1000 caracteres,
 *     emojis, retour a la ligne, balises, apostrophe ; dernier = date de ce message ; les autres champs inchanges ;
 *  2. 60 messages tires au hasard (graine fixe) entre les comptes et vers un groupe : liste = fil = base ;
 *  3. destinataires = nombre rendu par envoyer = lignes ecrites ; membres inchange ; groupe sans moi, avec moi, moi seule ;
 *  4. droits : la liste d'un autre est refusee a un simple compte ; rien n'est marque lu ni signale par la lecture ;
 *  5. aucun texte dans le journal ; bilan.
 *
 * Lancement : BASE=http://localhost:PORT/prestige node src/test/e2e/mobile/test-demande87-messagerie-2212.js */
const fs = require('fs');
const C = require('./commun-8788');
const { q, exec, ok } = C;
const M = 'ZZE2E87-', A = M + 'A', B = M + 'B', D = M + 'C', X = M + 'D', IDS = [A, B, D, X].map((x) => `'${x}'`).join(',');
const MARQUE = 'ZZE2E-87 ';
const TABLES = ['t_message_interne', 't_message_interne_dest', 't_groupe_utilisateur', 't_groupe_utilisateur_membre', 't_user', 't_role_user', 't_tache_interne_signal'];
const empreinte = () => TABLES.map((t) => t + '=' + q('SELECT COUNT(*) FROM ' + t)).join(' ');
function retirer() {
  exec(`DELETE d FROM t_message_interne_dest d JOIN t_message_interne m ON m.id = d.message_id WHERE m.expediteur_id IN (${IDS});
    DELETE FROM t_message_interne WHERE expediteur_id IN (${IDS}); DELETE FROM t_message_interne_dest WHERE destinataire_id IN (${IDS});
    DELETE m FROM t_groupe_utilisateur_membre m JOIN t_groupe_utilisateur g ON g.id = m.groupe_id WHERE g.nom LIKE 'ZZE2E87%';
    DELETE FROM t_groupe_utilisateur WHERE nom LIKE 'ZZE2E87%';`);
  C.retirerComptes(M);
}
const attendu = (t) => { const c = Array.from(t); return c.length <= 80 ? t : c.slice(0, 80).join('') + '…'; };

(async () => {
  retirer();
  const avant = empreinte();
  const journal = C.E.JOURNAL_SERVEUR, debutJournal = fs.existsSync(journal) ? fs.statSync(journal).size : 0;
  try {
    C.creerCompte(A, 'zze2e87a', 'ZZE2E', 'Awa'); C.creerCompte(B, 'zze2e87b', 'ZZE2E', 'Bintou'); C.creerCompte(D, 'zze2e87c', 'ZZE2E', 'Chantal'); C.creerCompte(X, 'zze2e87d', 'ZZE2E', 'Dina', 'disable');
    const a = await C.connexion('zze2e87a'), b = await C.connexion('zze2e87b'), d = await C.connexion('zze2e87c');
    const S = { [A]: a, [B]: b, [D]: d };
    const conv = async (s, avec) => ((await s('GET', 'v1/messages-internes/conversations')).j.data || []).find((x) => x.avec === avec) || {};
    const fil = async (s, avec) => (await s('GET', 'v1/messages-internes/fil?avec=' + avec)).j.data || [];
    /* le pilote de la base garde la date a la seconde : une seconde entre deux envois quand l'ordre compte */
    const pause = () => new Promise((r) => setTimeout(r, 1100));
    const envoyer = (s, dest, texte) => s('POST', 'v1/messages-internes/envoyer', { destinataire: dest, texte });

    /* 1 */
    const base = MARQUE + 'boîte à 20 h, c\'est prêt ';
    const cas = { 'court': MARQUE + 'x', '80 caractères': (base + 'é'.repeat(80)).slice(0, 80), '81 caractères': (base + 'é'.repeat(80)).slice(0, 81), '1000 caractères': (base + 'œ'.repeat(1000)).slice(0, 1000),
      '80 emojis': '💊'.repeat(80), '81 emojis (coupure entre deux points de code)': '💊'.repeat(81), 'retour à la ligne et balises': MARQUE + 'ligne 1\nligne 2 <b>gras</b> & "guillemets"' };
    let envoyes = 0;
    for (const [n, t] of Object.entries(cas)) {
      await pause();
      const e = await envoyer(a, 'u:' + B, t);
      if (/💊/.test(t) && !e.j.success) {
        /* base du poste en utf8mb3 : l'envoi d'un emoji est refuse, avant comme apres la demande 87 ; la coupure entre
           deux points de code est verifiee par MessagesInternesCoherenceTest */
        ok('1. (' + n + ') emoji refusé par la connexion de ce poste (défaut antérieur) : rien en base', e.j.message === 'Opération impossible : rien n\'a été modifié.' && q(`SELECT COUNT(*) FROM t_message_interne WHERE expediteur_id = '${A}' AND texte LIKE '%💊%'`) === '0');
        continue;
      }
      envoyes++;
      const [ca, cb, f] = [await conv(a, B), await conv(b, A), await fil(a, B)];
      const der = f[f.length - 1] || {};
      ok('1. Extrait (' + n + ') : 80 points de code du dernier message, chez l\'expéditeur et le destinataire', e.j.success && der.texte === t && ca.extrait === attendu(t) && cb.extrait === attendu(t), JSON.stringify([ca.extrait, attendu(t)]));
    }
    await pause();
    await envoyer(b, 'u:' + A, MARQUE + 'réponse de Bintou');
    ok('1. Dernier message reçu : c\'est lui', (await conv(a, B)).extrait === MARQUE + 'réponse de Bintou');
    exec(`UPDATE t_message_interne SET cree_le = '2026-12-22 10:00:00.123' WHERE expediteur_id IN ('${A}', '${B}')`);
    const f1 = await fil(a, B), c1 = await conv(a, B);
    ok('1. Tous au même instant : même dernier message que le fil', c1.extrait === attendu(f1[f1.length - 1].texte), c1.extrait);
    ok('1. Autres champs inchangés', c1.nom === 'ZZE2E Bintou' && c1.total === envoyes + 1 && c1.nonLus === 1 && c1.dernier === '2026-12-22 10:00:00', JSON.stringify(c1).slice(0, 200));

    /* 3 */
    const groupe = async (nom, membres) => (await a('POST', 'v1/messages-internes/groupes', { nom, membres })).j.id;
    const gAvec = await groupe('ZZE2E87 avec moi', [A, B, D]), gSans = await groupe('ZZE2E87 sans moi', [B, D]), gSeule = await groupe('ZZE2E87 moi seule', [A]);
    exec(`INSERT INTO t_groupe_utilisateur_membre (groupe_id, user_id) VALUES ('${gAvec}', '${X}')`);
    for (const [id, m, n] of [[gAvec, 3, 2], [gSans, 2, 2], [gSeule, 1, 0]]) {
      const l = ((await a('GET', 'v1/messages-internes/destinataires?query=ZZE2E87')).j.data || []).find((x) => x.cle === 'g:' + id) || {};
      const e = await envoyer(a, 'g:' + id, MARQUE + 'au groupe ' + m);
      const ecrites = e.j.id ? Number(q(`SELECT COUNT(*) FROM t_message_interne_dest WHERE message_id = '${e.j.id}'`)) : 0;
      ok('3. ' + l.nom + ' : membres ' + m + ', destinataires ' + n + ' = envoyer = lignes écrites (désactivée exclue)', l.membres === m && l.destinataires === n && (n ? e.j.destinataires === n : /aucun autre membre actif/.test(e.j.message)) && ecrites === n, JSON.stringify(l) + e.brut);
    }
    const lb = ((await b('GET', 'v1/messages-internes/destinataires?query=ZZE2E87 avec')).j.data || [])[0] || {};
    ok('3. Vu par une autre membre : même règle pour elle', lb.membres === 3 && lb.destinataires === 2, JSON.stringify(lb));
    const lc = ((await a('GET', 'v1/messages-internes/destinataires?query=ZZE2E')).j.data || []).filter((x) => x.type === 'collegue');
    ok('3. Collègues : liste inchangée, sans « destinataires », sans la désactivée', lc.length === 2 && lc.every((x) => !('destinataires' in x)), JSON.stringify(lc));

    /* 2 */
    const h = C.hasard(2212), qui = [A, B, D];
    let partis = 0;
    for (let i = 0; i < 60; i++) {
      const e = qui[h(3)], r = h(4) === 0 ? 'g:' + gAvec : 'u:' + qui.filter((x) => x !== e)[h(2)];
      const env = await envoyer(S[e], r, MARQUE + i + ' ' + ['é', 'œ', 'a b ', '\'"'][h(4)].repeat(1 + h(60)));
      if (env.j.success) { partis++; }
    }
    let ecarts = 0, compares = 0;
    for (const u of qui) {
      for (const c of (await S[u]('GET', 'v1/messages-internes/conversations')).j.data) {
        const f = await fil(S[u], c.avec), der = f[f.length - 1];
        const bd = q(`SELECT CONCAT_WS('|', COUNT(*), SUM(d.destinataire_id = '${u}' AND d.lu_le IS NULL)) FROM t_message_interne m JOIN t_message_interne_dest d ON d.message_id = m.id WHERE (m.expediteur_id = '${u}' AND d.destinataire_id = '${c.avec}') OR (m.expediteur_id = '${c.avec}' AND d.destinataire_id = '${u}')`);
        compares++;
        if (c.extrait !== attendu(der.texte) || c.dernier !== der.creeLe || c.total + '|' + c.nonLus !== bd) { ecarts++; }
      }
    }
    ok('2. 60 envois au hasard : chaque conversation = dernier message du fil = base (extrait, date, total, non lus)', partis === 60 && compares === 6 && ecarts === 0, compares + ' conversations, ' + ecarts + ' écart(s)');

    /* 4 */
    ok('4. Lire les conversations ne marque rien lu ni signalé', q(`SELECT COUNT(*) FROM t_message_interne_dest WHERE destinataire_id IN (${IDS}) AND (lu_le IS NOT NULL OR signale_le IS NOT NULL)`) === '0');
    exec(`UPDATE t_role_user SET lg_ROLE_ID = (SELECT lg_ROLE_ID FROM t_role WHERE str_NAME = 'Vendeur' AND str_STATUT = 'enable' LIMIT 1) WHERE lg_USER_ID = '${D}'`);
    const d2 = await C.connexion('zze2e87c'), refus = await d2('GET', 'v1/messages-internes/conversations?de=' + A);
    ok('4. Liste d\'un autre refusée à un simple compte, sans extrait', refus.j.interdit === true && !/extrait|ZZE2E-87/.test(refus.brut), refus.brut);
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack);
  } finally {
    retirer();
    ok('5. Bilan : base identique avant et après', empreinte() === avant, avant + ' => ' + empreinte());
    const t = fs.existsSync(journal) ? fs.readFileSync(journal).subarray(debutJournal).toString('utf8') : '';
    ok('5. Aucun texte de message dans le journal du serveur', fs.existsSync(journal) && !t.includes(MARQUE) && !t.includes('💊'), t.length + ' octets lus');
    C.fin();
  }
})();
