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
     * Demande du 16/12 : ligne de BL dont les codes designent des produits differents (NATUREX / PELADOL EXTRA). Le
     * code principal devient, chez ce grossiste, une correspondance a valider (PROPOSEE, motif CODES_EN_CONFLIT, source
     * BL : le recalcul par les tables ne la touche pas) dont les candidats sont les produits en cause ; elle apparait
     * dans l'ecran « Correspondance grossistes ». Une correspondance VALIDEE ou REJETEE n'est pas modifiee : c'est une
     * decision de l'officine. Rien n'est ecrit sans grossiste, ou pour un code de plus de 40 caracteres.
     */
    public static void signalerCodesContradictoires(EntityManager em, String grossisteId, String code,
            String designation, java.util.List<String> candidats) {
        String normalise = CorrespondanceRegles.normaliser(code);
        if (grossisteId == null || normalise.isEmpty() || normalise.length() > 40) {
            return;
        }
        String json = CorrespondanceRegles.candidatsJson(candidats);
        @SuppressWarnings("unchecked")
        java.util.List<Object[]> ex = em
                .createNativeQuery("SELECT id, etat, candidats FROM correspondance_grossiste WHERE cle_grossiste = ?1"
                        + " AND code_grossiste = ?2 FOR UPDATE")
                .setParameter(1, grossisteId).setParameter(2, normalise)
                .setFlushMode(javax.persistence.FlushModeType.COMMIT).getResultList();
        if (ex.isEmpty()) {
            em.createNativeQuery("INSERT INTO correspondance_grossiste (cle_grossiste, lg_GROSSISTE_ID, code_grossiste,"
                    + " designation_grossiste, lg_FAMILLE_ID, etat, source, motif, score, candidats, dt_creation, dt_maj)"
                    + " VALUES (?1, ?1, ?2, ?3, NULL, 'PROPOSEE', 'BL', ?4, ?5, ?6, NOW(3), NOW(3))")
                    .setParameter(1, grossisteId).setParameter(2, normalise).setParameter(3, couper(designation, 200))
                    .setParameter(4, CorrespondanceRegles.Motif.CODES_EN_CONFLIT.name())
                    .setParameter(5, CorrespondanceRegles.SCORE_A_VALIDER).setParameter(6, json)
                    .setFlushMode(javax.persistence.FlushModeType.COMMIT).executeUpdate();
            return;
        }
        Object[] e = ex.get(0);
        /*
         * contre-verification Codex du 16/12 (point 3) : les candidats s'ajoutent a ceux deja proposes (deux BL en
         * attente, A/B puis A/C : le choix de B reste possible sur le premier) ; une decision de l'officine (VALIDEE
         * sur une fiche devenue inactive, ou REJETEE) garde son etat, mais ses candidats suivent, pour que le choix
         * fait dans la reconciliation soit accepte.
         */
        java.util.Set<String> union = new java.util.LinkedHashSet<>();
        if (e[2] != null) {
            new org.json.JSONArray(e[2].toString()).forEach(x -> union.add(x.toString()));
        }
        union.addAll(candidats);
        String tous = CorrespondanceRegles.candidatsJson(new java.util.ArrayList<>(union));
        if ("VALIDEE".equals(e[1]) || "REJETEE".equals(e[1])) {
            em.createNativeQuery("UPDATE correspondance_grossiste SET candidats = ?1, dt_maj = NOW(3) WHERE id = ?2"
                    + " AND (candidats IS NULL OR candidats <> ?1)").setParameter(1, tous)
                    .setParameter(2, ((Number) e[0]).longValue()).setFlushMode(javax.persistence.FlushModeType.COMMIT)
                    .executeUpdate();
            return;
        }
        em.createNativeQuery("UPDATE correspondance_grossiste SET etat = 'PROPOSEE', source = 'BL', motif = ?1,"
                + " lg_FAMILLE_ID = NULL, score = ?2, candidats = ?3,"
                + " designation_grossiste = COALESCE(?4, designation_grossiste), dt_maj = NOW(3)"
                + " WHERE id = ?5 AND (etat <> 'PROPOSEE' OR motif IS NULL OR motif <> ?1 OR candidats IS NULL"
                + " OR candidats <> ?3)").setParameter(1, CorrespondanceRegles.Motif.CODES_EN_CONFLIT.name())
                .setParameter(2, CorrespondanceRegles.SCORE_A_VALIDER).setParameter(3, tous)
                .setParameter(4, couper(designation, 200)).setParameter(5, ((Number) e[0]).longValue())
                .setFlushMode(javax.persistence.FlushModeType.COMMIT).executeUpdate();
    }

    /**
     * Demande du 16/12 (contre-verification Codex) : trace d'une ligne aux codes contradictoires, sans produit, avec
     * ses UG et les produits entre lesquels choisir ; renvoie son identifiant, que la reconciliation renvoie avec le
     * choix.
     */
    public static long tracerAVerifier(EntityManager em, String commandeId, String grossisteId, String code,
            String designation, Integer quantite, Integer ug, Integer prixAchat, java.util.List<String> candidats,
            Integer tauxTva) {
        tracer(em, commandeId, grossisteId, code, designation, null, null, quantite, prixAchat, tauxTva);
        long id = ((Number) em.createNativeQuery("SELECT LAST_INSERT_ID()")
                .setFlushMode(javax.persistence.FlushModeType.COMMIT).getSingleResult()).longValue();
        em.createNativeQuery("UPDATE ligne_import_grossiste SET candidats = ?1, ug = ?2 WHERE id = ?3")
                .setParameter(1, CorrespondanceRegles.candidatsJson(candidats)).setParameter(2, ug).setParameter(3, id)
                .setFlushMode(javax.persistence.FlushModeType.COMMIT).executeUpdate();
        return id;
    }

    /**
     * @param familleId
     *            fiche retenue par l'import, ou null si la ligne n'a pas ete reconnue
     * @param detailId
     *            ligne de commande creee ou completee, ou null
     * @param tauxTva
     *            taux de TVA du fichier, ou null ({@link fileupload.TauxTvaBl})
     */
    public static void tracer(EntityManager em, String commandeId, String grossisteId, String code, String designation,
            String familleId, String detailId, Integer quantite, Integer prixAchat, Integer tauxTva) {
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
                        + " code_brut, code_normalise, designation_brute, lg_FAMILLE_ID, quantite, prix_achat, taux_tva,"
                        + " dt_import)" + " VALUES (?1, ?2, ?3, ?10, ?4, ?5, ?6, ?7, ?8, ?9, ?11, NOW(3))")
                .setParameter(1, commandeId).setParameter(10, (dernier == null ? 0 : dernier.intValue()) + 1)
                .setParameter(2, detailId).setParameter(3, grossisteId).setParameter(4, couper(code, 60))
                .setParameter(5, normalise.isEmpty() ? null : couper(normalise, 60))
                .setParameter(6, couper(designation, 200)).setParameter(7, familleId).setParameter(8, quantite)
                .setParameter(9, prixAchat).setParameter(11, tauxTva)
                /*
                 * mesure du 02/12 : la trace ne lit que ses propres lignes (inserees aussitot, sans cle etrangere vers
                 * la ligne de commande) : pas de vidage de la session avant l'insertion
                 */
                .setFlushMode(javax.persistence.FlushModeType.COMMIT).executeUpdate();
    }
}
