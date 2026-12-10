package rest.service.correspondance;

import javax.persistence.EntityManager;

/**
 * Lot 2 : trace d'une ligne de fichier grossiste importee (servlet d'import des commandes et BL). Ecrite dans la
 * transaction de l'import : la ligne de commande et sa trace sont enregistrees ensemble ou pas du tout. Le rang est
 * l'ordre de la ligne dans le fichier, pour cette commande. Relue par {@link CorrespondanceGrossisteService} (clotures
 * de BL, API).
 */
public final class TraceImportGrossiste {

    private TraceImportGrossiste() {
    }

    private static String couper(String s, int n) {
        if (s == null) {
            return null;
        }
        String t = s.trim();
        return t.length() > n ? t.substring(0, n) : t;
    }

    /**
     * Fiche d'une correspondance VALIDEE par l'officine (ecran « Correspondance grossistes ») pour ce code chez ce
     * grossiste, si elle est active et non deconditionnee ; sinon null. Code compare normalise (blancs retires, casse
     * ignoree). Une correspondance rejetee, proposee ou automatique n'est pas prise : seule une decision humaine change
     * le resultat de l'import.
     */
    public static String familleValidee(EntityManager em, String grossisteId, String code) {
        String normalise = CorrespondanceRegles.normaliser(code);
        if (grossisteId == null || normalise.isEmpty()) {
            return null;
        }
        @SuppressWarnings("unchecked")
        java.util.List<Object> l = em
                .createNativeQuery("SELECT c.lg_FAMILLE_ID FROM correspondance_grossiste c"
                        + " JOIN t_famille f ON f.lg_FAMILLE_ID = c.lg_FAMILLE_ID WHERE c.cle_grossiste = ?1"
                        + " AND c.code_grossiste = ?2 AND c.etat = 'VALIDEE' AND f.str_STATUT = 'enable'"
                        + " AND COALESCE(f.bool_DECONDITIONNE, 0) = 0")
                .setParameter(1, grossisteId).setParameter(2, normalise)
                /*
                 * mesure du 02/12 : correspondances seules, que l'import ne modifie pas : pas de vidage de la session
                 */
                .setFlushMode(javax.persistence.FlushModeType.COMMIT).getResultList();
        return l.isEmpty() ? null : (String) l.get(0);
    }

    /**
     * @param familleId
     *            fiche retenue par l'import, ou null si la ligne n'a pas ete reconnue
     * @param detailId
     *            ligne de commande creee ou completee, ou null
     */
    public static void tracer(EntityManager em, String commandeId, String grossisteId, String code, String designation,
            String familleId, String detailId, Integer quantite, Integer prixAchat) {
        String normalise = CorrespondanceRegles.normaliser(code);
        /*
         * imports simultanes du 09/12 : « INSERT ... SELECT MAX(rang) » posait des verrous de lecture sur l'index des
         * commandes ; deux imports en meme temps s'interbloquaient et MariaDB annulait l'un des deux (« Deadlock found
         * »), avec toutes ses lignes. Le rang est lu sans verrou (lecture coherente : la transaction voit ses propres
         * traces, et elle seule trace cette commande), puis la ligne est inseree seule.
         */
        Number dernier = (Number) em
                .createNativeQuery("SELECT COALESCE(MAX(rang), 0) FROM ligne_import_grossiste WHERE lg_ORDER_ID = ?1")
                .setParameter(1, commandeId).setFlushMode(javax.persistence.FlushModeType.COMMIT).getSingleResult();
        em.createNativeQuery(
                "INSERT INTO ligne_import_grossiste (lg_ORDER_ID, lg_ORDERDETAIL_ID, lg_GROSSISTE_ID, rang,"
                        + " code_brut, code_normalise, designation_brute, lg_FAMILLE_ID, quantite, prix_achat, dt_import)"
                        + " VALUES (?1, ?2, ?3, ?10, ?4, ?5, ?6, ?7, ?8, ?9, NOW(3))")
                .setParameter(1, commandeId).setParameter(10, (dernier == null ? 0 : dernier.intValue()) + 1)
                .setParameter(2, detailId).setParameter(3, grossisteId).setParameter(4, couper(code, 60))
                .setParameter(5, normalise.isEmpty() ? null : couper(normalise, 60))
                .setParameter(6, couper(designation, 200)).setParameter(7, familleId).setParameter(8, quantite)
                .setParameter(9, prixAchat)
                /*
                 * mesure du 02/12 : la trace ne lit que ses propres lignes (inserees aussitot, sans cle etrangere vers
                 * la ligne de commande) : pas de vidage de la session avant l'insertion
                 */
                .setFlushMode(javax.persistence.FlushModeType.COMMIT).executeUpdate();
    }
}
