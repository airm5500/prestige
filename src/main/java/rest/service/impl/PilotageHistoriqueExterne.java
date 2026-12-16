package rest.service.impl;

import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import javax.persistence.EntityManager;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Plan du 14/12, point 10 (decisions du 15/12) : reprise de l'historique d'un autre logiciel. Un enregistrement par
 * mois dans t_historique_externe : CA TTC et achats TTC obligatoires, CA HT et nombre de ventes facultatifs. Les mois
 * repris s'ajoutent aux mois Prestige du pilotage (onglet Achats / Ventes), marques « repris » ; le mois du basculement
 * (premier mois de ventes Prestige) s'additionne aux ventes Prestige.
 */
public final class PilotageHistoriqueExterne {

    /** Plafond d'un montant (cent milliards de FCFA) : au-dela, c'est une faute de frappe. */
    static final long MONTANT_MAX = 100_000_000_000L;
    static final int VENTES_MAX = 10_000_000;

    private PilotageHistoriqueExterne() {
    }

    /** Mois repris : montants entiers, facultatifs a null. */
    public static final class Mois {
        public final String mois;
        public final long caTtc;
        public final long achatsTtc;
        public final Long caHt;
        public final Integer nbVentes;

        public Mois(String mois, long caTtc, long achatsTtc, Long caHt, Integer nbVentes) {
            this.mois = mois;
            this.caTtc = caTtc;
            this.achatsTtc = achatsTtc;
            this.caHt = caHt;
            this.nbVentes = nbVentes;
        }
    }

    /** Mois du pilotage apres fusion : montants, nombre de mois repris (0 ou 1) et presence de ventes Prestige. */
    public static final class Fusion {
        public double caTTC;
        public double achatTTC;
        public boolean repris;
        public boolean mixte;
    }

    /**
     * Controle d'une saisie. {@code basculement} : premier mois de ventes Prestige (null si aucune vente : tout mois
     * passe est alors accepte). Rend le message d'erreur, ou null si la saisie est valable.
     */
    /**
     * Montant saisi : null si vide ; NumberFormatException si ce n'est pas un entier ecrit en chiffres (retour Codex du
     * 15/12 : la lecture en double acceptait « 1.00000000000000001 » ou « 1e3 » en arrondissant sans le dire).
     */
    public static Long entier(String texte) {
        String t = texte == null ? "" : texte.trim().replace(" ", "").replace("\u00a0", "");
        if (t.isEmpty()) {
            return null;
        }
        if (!t.matches("-?\\d{1,15}")) {
            throw new NumberFormatException(t);
        }
        return Long.valueOf(t);
    }

    public static String controler(String mois, Long caTtc, Long achatsTtc, Long caHt, Long nbVentes, YearMonth courant,
            YearMonth basculement) {
        YearMonth m;
        String texte = mois == null ? "" : mois.trim();
        /* retour Codex du 15/12 : exactement AAAA-MM (YearMonth.parse accepte « +02025-01 », trop long pour CHAR(7)) */
        if (!texte.matches("\\d{4}-\\d{2}")) {
            return "Mois invalide.";
        }
        try {
            m = YearMonth.parse(texte);
        } catch (DateTimeParseException e) {
            return "Mois invalide.";
        }
        if (m.getYear() < 2000) {
            return "Mois invalide.";
        }
        if (m.isAfter(courant)) {
            return "Un mois futur ne peut pas être repris.";
        }
        if (basculement != null && m.isAfter(basculement)) {
            return "Ce mois est entièrement dans Prestige (premier mois de ventes : " + basculement
                    + ") : il ne se reprend pas.";
        }
        if (caTtc == null) {
            return "Le CA TTC est obligatoire.";
        }
        if (achatsTtc == null) {
            return "Les achats TTC sont obligatoires.";
        }
        String e = montant("CA TTC", caTtc);
        if (e == null) {
            e = montant("achats TTC", achatsTtc);
        }
        if (e == null && caHt != null) {
            e = montant("CA HT", caHt);
        }
        if (e == null && caHt != null && caHt > caTtc) {
            e = "Le CA HT ne peut pas dépasser le CA TTC.";
        }
        if (e == null && nbVentes != null && (nbVentes < 0 || nbVentes > VENTES_MAX)) {
            e = "Nombre de ventes invalide (négatif ou trop grand).";
        }
        return e;
    }

    private static String montant(String libelle, long v) {
        if (v < 0) {
            return "Montant " + libelle + " négatif : invalide.";
        }
        if (v > MONTANT_MAX) {
            return "Montant " + libelle + " invalide (trop grand).";
        }
        return null;
    }

    /**
     * Fusion des mois Prestige ({@code prestige} : mois -> {CA TTC, achats TTC}) et des mois repris. Un mois present
     * des deux cotes s'additionne et est marque « mixte » s'il porte des ventes ou des achats Prestige.
     */
    public static Map<String, Fusion> fusionner(Map<String, double[]> prestige, Map<String, Mois> repris) {
        Map<String, Fusion> f = new LinkedHashMap<>();
        prestige.forEach((mois, v) -> {
            Fusion x = f.computeIfAbsent(mois, k -> new Fusion());
            x.caTTC += v[0];
            x.achatTTC += v[1];
        });
        repris.forEach((mois, r) -> {
            Fusion x = f.computeIfAbsent(mois, k -> new Fusion());
            double[] p = prestige.get(mois);
            x.mixte = p != null && (p[0] != 0 || p[1] != 0);
            x.repris = true;
            x.caTTC += r.caTtc;
            x.achatTTC += r.achatsTtc;
        });
        return f;
    }

    /** Premier mois de ventes Prestige (vente close la plus ancienne), ou null. Lu par l'index statut / date. */
    static YearMonth basculement(EntityManager em) {
        Object o = em.createNativeQuery("SELECT DATE_FORMAT(MIN(dt_UPDATED), '%Y-%m') FROM t_preenregistrement"
                + " WHERE str_STATUT = 'is_Closed'").getSingleResult();
        return o == null ? null : YearMonth.parse(String.valueOf(o));
    }

    /** Mois repris parmi ceux demandes. */
    @SuppressWarnings("unchecked")
    static Map<String, Mois> parMois(EntityManager em, Collection<String> mois) {
        Map<String, Mois> m = new LinkedHashMap<>();
        if (mois.isEmpty()) {
            return m;
        }
        for (Object[] o : (List<Object[]>) em.createNativeQuery(
                "SELECT mois, ca_ttc, achats_ttc, ca_ht, nb_ventes FROM t_historique_externe" + " WHERE mois IN ?1")
                .setParameter(1, mois).getResultList()) {
            m.put(String.valueOf(o[0]), ligne(o));
        }
        return m;
    }

    private static Mois ligne(Object[] o) {
        return new Mois(String.valueOf(o[0]), ((Number) o[1]).longValue(), ((Number) o[2]).longValue(),
                o[3] == null ? null : ((Number) o[3]).longValue(), o[4] == null ? null : ((Number) o[4]).intValue());
    }

    /** Liste des mois repris, du plus recent au plus ancien, avec auteurs et dates. */
    @SuppressWarnings("unchecked")
    public static JSONObject liste(EntityManager em) {
        JSONArray data = new JSONArray();
        for (Object[] o : (List<Object[]>) em
                .createNativeQuery("SELECT h.mois, h.ca_ttc, h.achats_ttc, h.ca_ht, h.nb_ventes, h.source,"
                        + " CONCAT_WS(' ', a.str_FIRST_NAME, a.str_LAST_NAME), DATE_FORMAT(h.cree_le, '%d/%m/%Y %H:%i'),"
                        + " CONCAT_WS(' ', m.str_FIRST_NAME, m.str_LAST_NAME), DATE_FORMAT(h.modifie_le, '%d/%m/%Y %H:%i')"
                        + " FROM t_historique_externe h LEFT JOIN t_user a ON a.lg_USER_ID = h.lg_USER_ID"
                        + " LEFT JOIN t_user m ON m.lg_USER_ID = h.modifie_par ORDER BY h.mois DESC")
                .getResultList()) {
            data.put(new JSONObject().put("mois", o[0]).put("caTtc", ((Number) o[1]).longValue())
                    .put("achatsTtc", ((Number) o[2]).longValue())
                    .put("caHt", o[3] == null ? JSONObject.NULL : ((Number) o[3]).longValue())
                    .put("nbVentes", o[4] == null ? JSONObject.NULL : ((Number) o[4]).intValue()).put("source", o[5])
                    .put("auteur", o[6] == null ? "" : o[6]).put("creeLe", o[7] == null ? "" : o[7])
                    .put("modifiePar", o[8] == null ? "" : o[8]).put("modifieLe", o[9] == null ? "" : o[9]));
        }
        YearMonth b = basculement(em);
        return new JSONObject().put("success", true).put("data", data).put("total", data.length()).put("basculement",
                b == null ? JSONObject.NULL : b.toString());
    }

    /**
     * Enregistre un mois (deja controle) : creation, ou modification qui garde l'auteur et la date de la premiere
     * saisie et pose l'auteur et la date de la modification. A appeler en transaction.
     */
    public static void enregistrer(EntityManager em, Mois m, String userId) {
        int n = em
                .createNativeQuery("UPDATE t_historique_externe SET ca_ttc = ?2, achats_ttc = ?3, ca_ht = ?4,"
                        + " nb_ventes = ?5, source = 'SAISIE', modifie_par = ?6, modifie_le = NOW() WHERE mois = ?1")
                .setParameter(1, m.mois).setParameter(2, m.caTtc).setParameter(3, m.achatsTtc).setParameter(4, m.caHt)
                .setParameter(5, m.nbVentes).setParameter(6, userId).executeUpdate();
        if (n == 0) {
            em.createNativeQuery("INSERT INTO t_historique_externe (mois, ca_ttc, achats_ttc, ca_ht, nb_ventes, source,"
                    + " lg_USER_ID, cree_le) VALUES (?1, ?2, ?3, ?4, ?5, 'SAISIE', ?6, NOW())").setParameter(1, m.mois)
                    .setParameter(2, m.caTtc).setParameter(3, m.achatsTtc).setParameter(4, m.caHt)
                    .setParameter(5, m.nbVentes).setParameter(6, userId).executeUpdate();
        }
    }

    /** Retire un mois repris ; rend vrai s'il existait. A appeler en transaction. */
    public static boolean retirer(EntityManager em, String mois) {
        return em.createNativeQuery("DELETE FROM t_historique_externe WHERE mois = ?1").setParameter(1, mois)
                .executeUpdate() > 0;
    }
}
