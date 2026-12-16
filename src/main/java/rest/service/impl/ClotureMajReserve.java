package rest.service.impl;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import javax.persistence.EntityManager;

/**
 * Cahier des charges du 13/12 : a la cloture d'un inventaire du rayon, avant l'inventaire du rayon lui-meme, les MAJ
 * rapides et reserves comptees saisies sur les lignes sont appliquees, dans la transaction de la cloture :
 * <ol>
 * <li>MAJ rapide : rayon et reserve prennent la repartition saisie (meme quantite transferee), total inchange ; une
 * seule MAJ rapide « Inventaire X » (lg_INVENTAIRE_ID), une ligne par produit, un mouvement de reserve ASSORT ou
 * REASSORT d'origine MAJ_RAPIDE ;</li>
 * <li>ecart de reserve, si la reserve est comptee : la reserve prend la reserve comptee, mouvement AJUSTEMENT d'origine
 * INVENTAIRE ; l'ecart est fige sur la ligne (int_ECART_RESERVE).</li>
 * </ol>
 * Le rayon est ensuite inventorie comme avant (quantite comptee - stock de depart, deja decale de la MAJ). Une ligne
 * qui ne peut plus etre appliquee (reserve devenue insuffisante) fait refuser toute la cloture : rien n'est ecrit.
 */
public final class ClotureMajReserve {

    private ClotureMajReserve() {
    }

    /** Refus de la cloture : le message est rendu tel quel a l'utilisateur. */
    public static final class Refus extends RuntimeException {
        private static final long serialVersionUID = 1L;

        public Refus(String message) {
            super(message);
        }
    }

    /** Ce qui a ete applique : nombre de MAJ (lignes de la MAJ « Inventaire X ») et d'ecarts de reserve. */
    public static final class Bilan {
        public int maj;
        public int ecartsReserve;
        public Integer majId;
    }

    /** CIP et nom du produit, echappes : le message de refus est affiche en HTML par l'ecran. */
    static String produit(Object cip, Object nom) {
        String t = ((cip == null ? "" : cip + " ") + (nom == null ? "" : String.valueOf(nom))).trim();
        return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'",
                "&#39;");
    }

    private static int entier(Object o) {
        return o == null ? 0 : ((Number) o).intValue();
    }

    public static Bilan appliquer(EntityManager em, String inventaireId, String nomInventaire, String emplacementId,
            String userId) {
        Bilan bilan = new Bilan();
        @SuppressWarnings("unchecked")
        List<Object[]> lignes = em
                .createNativeQuery("SELECT i.lg_INVENTAIRE_FAMILLE_ID, i.lg_FAMILLE_ID, i.int_MAJ_QTE,"
                        + " i.int_RESERVE_COMPTEE, i.int_NUMBER, i.int_NUMBER_INIT, i.lg_USER_MAJ, i.dt_MAJ,"
                        + " i.lg_FAMILLE_STOCK_ID, f.int_CIP, f.str_NAME FROM t_inventaire_famille i"
                        + " JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID WHERE i.lg_INVENTAIRE_ID = ?1"
                        + " AND i.bool_INVENTAIRE = 1 AND i.int_MAJ_QTE IS NOT NULL ORDER BY i.lg_FAMILLE_ID")
                .setParameter(1, inventaireId).getResultList();
        if (lignes.isEmpty()) {
            return bilan;
        }
        String typeRayon = ClotureInventaireSql.typeStockRayon(emplacementId);
        String commentaire = ("Inventaire " + (nomInventaire == null ? "" : nomInventaire)).trim();
        if (commentaire.length() > 255) {
            commentaire = commentaire.substring(0, 255);
        }
        List<String> refus = new ArrayList<>();
        for (Object[] l : lignes) {
            long ligneId = ((Number) l[0]).longValue();
            String familleId = String.valueOf(l[1]);
            int quantite = entier(l[2]);
            Integer comptee = l[3] == null ? null : entier(l[3]);
            String auteur = l[6] == null ? userId : String.valueOf(l[6]);
            String produit = produit(l[9], l[10]);
            /* verrous dans l'ordre des mouvements de reserve : la reserve d'abord, puis le rayon */
            @SuppressWarnings("unchecked")
            List<Object[]> res = em
                    .createNativeQuery("SELECT lg_TYPE_STOCK_FAMILLE_ID, int_NUMBER"
                            + " FROM t_type_stock_famille WHERE lg_FAMILLE_ID = ?1 AND lg_TYPE_STOCK_ID = '2'"
                            + " AND lg_EMPLACEMENT_ID = ?2 AND str_STATUT = 'enable' LIMIT 1 FOR UPDATE")
                    .setParameter(1, familleId).setParameter(2, emplacementId).getResultList();
            @SuppressWarnings("unchecked")
            List<Object[]> ray = em
                    .createNativeQuery("SELECT lg_FAMILLE_STOCK_ID, int_NUMBER_AVAILABLE"
                            + " FROM t_famille_stock WHERE lg_FAMILLE_STOCK_ID = ?1 FOR UPDATE")
                    .setParameter(1, l[8]).getResultList();
            if (res.isEmpty() || ray.isEmpty()) {
                refus.add(produit + " : stock réserve ou rayon introuvable");
                continue;
            }
            int reserveMachine = entier(res.get(0)[1]);
            int rayonMachine = entier(ray.get(0)[1]);
            MajReserveInventaire.Cloture c = MajReserveInventaire.cloturer(rayonMachine, reserveMachine, quantite,
                    comptee, entier(l[4]), entier(l[5]));
            if (c.refus != null) {
                refus.add(produit + " : " + c.refus);
                continue;
            }
            String reserveId = String.valueOf(res.get(0)[0]);
            if (quantite != 0) {
                /* la version JPA avance : un ecrivain qui a lu le stock avant la cloture echoue au lieu d'ecraser */
                em.createNativeQuery("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ?1,"
                        + " int_NUMBER = IFNULL(int_NUMBER, 0) + ?2, dt_UPDATED = NOW(), VERSION = IFNULL(VERSION, 0) + 1"
                        + " WHERE lg_FAMILLE_STOCK_ID = ?3").setParameter(1, c.rayonApresMaj).setParameter(2, quantite)
                        .setParameter(3, l[8]).executeUpdate();
                em.createNativeQuery("UPDATE t_type_stock_famille SET int_NUMBER = ?1, dt_UPDATED = NOW()"
                        + " WHERE lg_FAMILLE_ID = ?2 AND lg_TYPE_STOCK_ID = ?3 AND lg_EMPLACEMENT_ID = ?4"
                        + " AND str_STATUT = 'enable'").setParameter(1, c.rayonApresMaj).setParameter(2, familleId)
                        .setParameter(3, typeRayon).setParameter(4, emplacementId).executeUpdate();
                em.createNativeQuery("UPDATE t_type_stock_famille SET int_NUMBER = ?1, dt_UPDATED = NOW()"
                        + " WHERE lg_TYPE_STOCK_FAMILLE_ID = ?2").setParameter(1, c.reserveApresMaj)
                        .setParameter(2, reserveId).executeUpdate();
                String mouvementId = UUID.randomUUID().toString();
                em.createNativeQuery("INSERT INTO t_mouvement_reserve (lg_MOUVEMENT_ID, lg_FAMILLE_ID, lg_USER_ID,"
                        + " lg_EMPLACEMENT_ID, str_TYPE, int_QTE, int_STOCK_RAYON_AVANT, int_STOCK_RESERVE_AVANT,"
                        + " int_STOCK_RAYON_APRES, int_STOCK_RESERVE_APRES, dt_CREATED, str_ORIGINE, str_MOTIF_MAJ,"
                        + " str_COMMENTAIRE) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, NOW(), ?11, ?12, ?12)")
                        .setParameter(1, mouvementId).setParameter(2, familleId).setParameter(3, auteur)
                        .setParameter(4, emplacementId).setParameter(5, quantite > 0 ? "REASSORT" : "ASSORT")
                        .setParameter(6, Math.abs(quantite)).setParameter(7, rayonMachine)
                        .setParameter(8, reserveMachine).setParameter(9, c.rayonApresMaj)
                        .setParameter(10, c.reserveApresMaj).setParameter(11, ReserveServiceImpl.ORIGINE_MAJ_RAPIDE)
                        .setParameter(12, commentaire).executeUpdate();
                if (bilan.majId == null) {
                    em.createNativeQuery("INSERT INTO maj_rapide_reserve (lg_EMPLACEMENT_ID, lg_USER_ID, statut,"
                            + " dt_CREATED, dt_UPDATED, dt_VALIDATION, lg_INVENTAIRE_ID)"
                            + " VALUES (?1, ?2, 'VALIDEE', NOW(), NOW(), NOW(), ?3)").setParameter(1, emplacementId)
                            .setParameter(2, userId).setParameter(3, inventaireId).executeUpdate();
                    bilan.majId = entier(em.createNativeQuery("SELECT LAST_INSERT_ID()").getSingleResult());
                }
                em.createNativeQuery("INSERT INTO maj_rapide_reserve_ligne (maj_id, lg_FAMILLE_ID, int_RAYON_VU,"
                        + " int_RESERVE_VU, int_RAYON, int_RESERVE, str_COMMENTAIRE, statut, lg_MOUVEMENT_ID,"
                        + " lg_USER_VALIDATION, dt_VALIDATION, dt_CREATED, dt_UPDATED, lg_INVENTAIRE_FAMILLE_ID)"
                        + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'VALIDEE', ?8, ?9, NOW(), IFNULL(?10, NOW()), NOW(), ?11)")
                        .setParameter(1, bilan.majId).setParameter(2, familleId).setParameter(3, rayonMachine)
                        .setParameter(4, reserveMachine).setParameter(5, c.rayonApresMaj)
                        .setParameter(6, c.reserveApresMaj).setParameter(7, commentaire).setParameter(8, mouvementId)
                        .setParameter(9, auteur).setParameter(10, l[7]).setParameter(11, ligneId).executeUpdate();
                bilan.maj++;
            }
            if (comptee != null) {
                if (c.ecartReserve != 0) {
                    em.createNativeQuery("UPDATE t_type_stock_famille SET int_NUMBER = ?1, dt_UPDATED = NOW()"
                            + " WHERE lg_TYPE_STOCK_FAMILLE_ID = ?2").setParameter(1, c.reserveFinale)
                            .setParameter(2, reserveId).executeUpdate();
                    em.createNativeQuery("INSERT INTO t_mouvement_reserve (lg_MOUVEMENT_ID, lg_FAMILLE_ID, lg_USER_ID,"
                            + " lg_EMPLACEMENT_ID, str_TYPE, int_QTE, int_STOCK_RAYON_AVANT, int_STOCK_RESERVE_AVANT,"
                            + " int_STOCK_RAYON_APRES, int_STOCK_RESERVE_APRES, dt_CREATED, str_ORIGINE, str_COMMENTAIRE)"
                            + " VALUES (?1, ?2, ?3, ?4, 'AJUSTEMENT', ?5, ?6, ?7, ?6, ?8, NOW(), ?9, ?10)")
                            .setParameter(1, UUID.randomUUID().toString()).setParameter(2, familleId)
                            .setParameter(3, auteur).setParameter(4, emplacementId)
                            .setParameter(5, Math.abs(c.ecartReserve)).setParameter(6, c.rayonApresMaj)
                            .setParameter(7, c.reserveApresMaj).setParameter(8, c.reserveFinale)
                            .setParameter(9, ClotureInventaireSql.ORIGINE_INVENTAIRE)
                            .setParameter(10,
                                    ("Réserve comptée, " + commentaire).length() > 255
                                            ? ("Réserve comptée, " + commentaire).substring(0, 255)
                                            : "Réserve comptée, " + commentaire)
                            .executeUpdate();
                    bilan.ecartsReserve++;
                }
                em.createNativeQuery("UPDATE t_inventaire_famille SET int_ECART_RESERVE = ?1"
                        + " WHERE lg_INVENTAIRE_FAMILLE_ID = ?2").setParameter(1, c.ecartReserve)
                        .setParameter(2, ligneId).executeUpdate();
            }
        }
        if (!refus.isEmpty()) {
            throw new Refus("Clôture refusée, rien n'a été modifié : " + String.join(" ; ", refus)
                    + ". Corrigez la MAJ de ces lignes puis clôturez de nouveau.");
        }
        return bilan;
    }
}
