/* Retire le jeu d'essai d'un scenario de reproduction interrompu.
 * AUDIT_DEBUT='AAAA-MM-JJ HH:MM:SS' : debut du lancement interrompu (journal, notifications et caisse manuelle du compte
 * de test posterieurs, sauf ceux d'une vente d'un autre test) ;
 * les clients, tiers payants, lots et groupes marques ZZAUDIT sont retires, avec leurs ventes ; AUDIT_VENTES=id1,id2 :
 * ventes du lancement interrompu a retirer en plus (au comptant, sans client marque).
 * AUDIT_COMPTE=1 : retire aussi TOUTES les ventes du compte de test posterieures a AUDIT_DEBUT (ancien comportement) ;
 * seulement quand aucun autre test ne tourne sur la meme base (12/12 : elles peuvent etre celles d'un autre domaine).
 * Les stocks et parametres modifies par le lancement interrompu ne sont PAS connus ici : les remettre a la main
 * d'apres sa sortie si besoin.
 */
if (!process.env.AUDIT_DEBUT) { console.error('AUDIT_DEBUT manquant'); process.exit(2); }
const C = require('./commun');
const lignes = (s) => s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
/* clients et tiers payants marques : leurs ventes sont du jeu d'essai (12/12 : ventesDuTest ne retient plus que les
   ventes de l'execution en cours, qui ici n'en a cree aucune) */
C.etat.clients.push(...lignes(C.q("SELECT lg_CLIENT_ID FROM t_client WHERE str_LAST_NAME LIKE '" + C.MARQUE + "%'")));
C.etat.tiersPayants.push(...lignes(C.q("SELECT lg_TIERS_PAYANT_ID FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID LIKE '" + C.MARQUE + "%'")));
if (process.env.AUDIT_COMPTE === '1') {
  C.etat.ventes.push(...lignes(C.q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE dt_CREATED >= '" + C.DEBUT
    + "' AND lg_USER_ID = '" + C.ADMIN + "'")));
}
C.etat.restaurations.push("DELETE FROM t_lot WHERE lg_LOT_ID LIKE '" + C.MARQUE + "-LOT-%'");
C.nettoyer();
process.exit(C.bilan() ? 1 : 0);
