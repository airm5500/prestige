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
        /**
         * Demande du 28/12, saisie detaillee : comptant, credit, marge, TVA (chacun facultatif). null : saisie simple,
         * les colonnes detaillees ne sont pas saisies (gardees si le CA TTC ne change pas, videes sinon).
         */
        public final Long[] detail;

        public Mois(String mois, long caTtc, long achatsTtc, Long caHt, Integer nbVentes) {
            this(mois, caTtc, achatsTtc, caHt, nbVentes, null);
        }

        public Mois(String mois, long caTtc, long achatsTtc, Long caHt, Integer nbVentes, Long[] detail) {
            this.mois = mois;
            this.caTtc = caTtc;
            this.achatsTtc = achatsTtc;
            this.caHt = caHt;
            this.nbVentes = nbVentes;
            this.detail = detail;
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

    /**
     * Demande du 28/12 : controle de la saisie detaillee ({@code detail} : comptant, credit, marge, TVA ; chacun
     * facultatif). Comptant, credit et TVA entre 0 et le CA TTC ; comptant + credit = CA TTC s'ils sont saisis tous les
     * deux ; la marge ne depasse pas le CA TTC (elle peut etre negative : vente a perte). Rend le message, ou null.
     */
    public static String controlerDetail(long caTtc, Long[] detail) {
        if (detail == null) {
            return null;
        }
        String[] noms = { "comptant", "crédit", "marge", "TVA" };
        for (int i = 0; i < 4; i++) {
            Long v = detail[i];
            if (v == null) {
                continue;
            }
            if (i != 2 && v < 0) {
                return "Montant " + noms[i] + " négatif : invalide.";
            }
            if (v > caTtc) {
                return "Le montant " + noms[i] + " ne peut pas dépasser le CA TTC.";
            }
            if (v < -MONTANT_MAX) {
                return "Montant " + noms[i] + " invalide (trop grand).";
            }
        }
        if (detail[0] != null && detail[1] != null && detail[0] + detail[1] != caTtc) {
            return "Comptant + crédit doit égaler le CA TTC (" + caTtc + ").";
        }
        return null;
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
                        + " CONCAT_WS(' ', m.str_FIRST_NAME, m.str_LAST_NAME), DATE_FORMAT(h.modifie_le, '%d/%m/%Y %H:%i'),"
                        + " h.comptant_ttc, h.credit_ttc, h.marge, h.tva"
                        + " FROM t_historique_externe h LEFT JOIN t_user a ON a.lg_USER_ID = h.lg_USER_ID"
                        + " LEFT JOIN t_user m ON m.lg_USER_ID = h.modifie_par ORDER BY h.mois DESC")
                .getResultList()) {
            data.put(new JSONObject().put("mois", o[0]).put("caTtc", ((Number) o[1]).longValue())
                    .put("achatsTtc", ((Number) o[2]).longValue())
                    .put("caHt", o[3] == null ? JSONObject.NULL : ((Number) o[3]).longValue())
                    .put("nbVentes", o[4] == null ? JSONObject.NULL : ((Number) o[4]).intValue()).put("source", o[5])
                    .put("auteur", o[6] == null ? "" : o[6]).put("creeLe", o[7] == null ? "" : o[7])
                    .put("modifiePar", o[8] == null ? "" : o[8]).put("modifieLe", o[9] == null ? "" : o[9])
                    .put("comptant", nul(o[10])).put("credit", nul(o[11])).put("marge", nul(o[12]))
                    .put("tva", nul(o[13])));
        }
        YearMonth b = basculement(em);
        return new JSONObject().put("success", true).put("data", data).put("total", data.length())
                .put("basculement", b == null ? JSONObject.NULL : b.toString()).put("saisie", saisie(em))
                .put("periodePartielle", periodePartielle(em));
    }

    private static Object nul(Object o) {
        return o == null ? JSONObject.NULL : ((Number) o).longValue();
    }

    /**
     * Enregistre un mois (deja controle) : creation, ou modification qui garde l'auteur et la date de la premiere
     * saisie et pose l'auteur et la date de la modification. A appeler en transaction.
     */
    public static void enregistrer(EntityManager em, Mois m, String userId) {
        enregistrer(em, m, userId, "SAISIE");
    }

    /** {@code source} : SAISIE, ou IMPORT (fichier, 29/12) ; affichee dans la colonne « Origine » de l'ecran. */
    static void enregistrer(EntityManager em, Mois m, String userId, String source) {
        /*
         * Demande du 28/12 : en saisie simple, les colonnes detaillees ne sont pas saisies ; elles restent si le CA TTC
         * ne change pas, et sont videes sinon (un comptant + credit d'un ancien CA serait faux). Elles sont placees
         * avant ca_ttc dans le SET : MariaDB applique les affectations dans l'ordre, ca_ttc y vaut encore l'ancien CA.
         */
        /*
         * parametres sans trou (?1 a ?7, puis ?8 a ?11 en saisie detaillee) : Hibernate refuse une numerotation a trous
         */
        String detail = m.detail == null
                ? " comptant_ttc = IF(ca_ttc = ?2, comptant_ttc, NULL), credit_ttc = IF(ca_ttc = ?2, credit_ttc, NULL),"
                        + " marge = IF(ca_ttc = ?2, marge, NULL), tva = IF(ca_ttc = ?2, tva, NULL),"
                : " comptant_ttc = ?8, credit_ttc = ?9, marge = ?10, tva = ?11,";
        javax.persistence.Query u = em
                .createNativeQuery("UPDATE t_historique_externe SET" + detail
                        + " ca_ttc = ?2, achats_ttc = ?3, ca_ht = ?4, nb_ventes = ?5, source = ?7, modifie_par = ?6,"
                        + " modifie_le = NOW() WHERE mois = ?1")
                .setParameter(1, m.mois).setParameter(2, m.caTtc).setParameter(3, m.achatsTtc).setParameter(4, m.caHt)
                .setParameter(5, m.nbVentes).setParameter(6, userId).setParameter(7, source);
        Long[] d = m.detail == null ? new Long[4] : m.detail;
        if (m.detail != null) {
            for (int i = 0; i < 4; i++) {
                u.setParameter(8 + i, d[i]);
            }
        }
        if (u.executeUpdate() == 0) {
            creer(em, m, userId, source);
        }
    }

    /** Mois jamais repris : creation seule. S'il vient d'etre repris par un autre, l'ecriture echoue (cle unique). */
    static void creer(EntityManager em, Mois m, String userId, String source) {
        Long[] d = m.detail == null ? new Long[4] : m.detail;
        em.createNativeQuery("INSERT INTO t_historique_externe (mois, ca_ttc, achats_ttc, ca_ht, nb_ventes, source,"
                + " lg_USER_ID, cree_le, comptant_ttc, credit_ttc, marge, tva)"
                + " VALUES (?1, ?2, ?3, ?4, ?5, ?11, ?6, NOW(), ?7, ?8, ?9, ?10)").setParameter(1, m.mois)
                .setParameter(2, m.caTtc).setParameter(3, m.achatsTtc).setParameter(4, m.caHt)
                .setParameter(5, m.nbVentes).setParameter(6, userId).setParameter(7, d[0]).setParameter(8, d[1])
                .setParameter(9, d[2]).setParameter(10, d[3]).setParameter(11, source).executeUpdate();
    }

    /** Les huit montants deja repris, par mois (import, 29/12) ; ordre de {@link RepriseImport#CLES}. */
    @SuppressWarnings("unchecked")
    static Map<String, Long[]> montants(EntityManager em) {
        Map<String, Long[]> m = new LinkedHashMap<>();
        ((List<Object[]>) em.createNativeQuery(MONTANTS).getResultList())
                .forEach(o -> m.put(String.valueOf(o[0]), huit(o)));
        return m;
    }

    /**
     * Relit les mois a remplacer et les garde jusqu'a la fin de la transaction : l'apercu confirme est compare a la
     * derniere valeur ecrite. Ces mois seulement, toujours dans le meme ordre : la saisie des autres n'attend pas.
     */
    @SuppressWarnings("unchecked")
    static void verrouiller(EntityManager em, Map<String, Long[]> montants, Collection<String> mois) {
        for (String x : new java.util.TreeSet<>(mois)) {
            List<Object[]> l = em.createNativeQuery(MONTANTS + " WHERE mois = ?1 FOR UPDATE").setParameter(1, x)
                    .getResultList();
            if (l.isEmpty()) {
                montants.remove(x);
            } else {
                montants.put(x, huit(l.get(0)));
            }
        }
    }

    private static final String MONTANTS = "SELECT mois, ca_ttc, achats_ttc, ca_ht, nb_ventes, comptant_ttc, credit_ttc,"
            + " marge, tva FROM t_historique_externe";

    private static Long[] huit(Object[] o) {
        Long[] v = new Long[8];
        for (int k = 0; k < 8; k++) {
            v[k] = o[k + 1] == null ? null : ((Number) o[k + 1]).longValue();
        }
        return v;
    }

    /** Demande du 28/12 : change un reglage de la reprise (valeur deja controlee). A appeler en transaction. */
    public static void changerReglage(EntityManager em, String cle, String valeur) {
        em.createNativeQuery("UPDATE t_parameters SET str_VALUE = ?2, dt_UPDATED = NOW() WHERE str_KEY = ?1")
                .setParameter(1, cle).setParameter(2, valeur).executeUpdate();
    }

    /*
     * ======================================= demande du 28/12 : la reprise dans la balance, le recap et les tableaux
     */

    /** Valeur d'un reglage de la reprise ; {@code defaut} si absent, vide ou hors des valeurs permises. */
    static String reglage(EntityManager em, String cle, String defaut, String... permis) {
        @SuppressWarnings("unchecked")
        List<Object> v = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1")
                .setParameter(1, cle).getResultList();
        String t = v.isEmpty() || v.get(0) == null ? "" : String.valueOf(v.get(0)).trim().toUpperCase();
        for (String p : permis) {
            if (p.equals(t)) {
                return p;
            }
        }
        return defaut;
    }

    public static String saisie(EntityManager em) {
        return reglage(em, "KEY_REPRISE_SAISIE", RepriseSurPeriode.SIMPLE, RepriseSurPeriode.SIMPLE,
                RepriseSurPeriode.DETAILLEE);
    }

    public static String periodePartielle(EntityManager em) {
        return reglage(em, "KEY_REPRISE_PERIODE_PARTIELLE", RepriseSurPeriode.NON_COMPTE, RepriseSurPeriode.NON_COMPTE,
                RepriseSurPeriode.PRORATA);
    }

    /** Mois repris de {@code du} a {@code au} (mois compris), avec leurs champs facultatifs. */
    @SuppressWarnings("unchecked")
    static List<RepriseSurPeriode.Ligne> lignes(EntityManager em, YearMonth du, YearMonth au) {
        List<RepriseSurPeriode.Ligne> l = new java.util.ArrayList<>();
        for (Object[] o : (List<Object[]>) em.createNativeQuery("SELECT mois, ca_ttc, achats_ttc, ca_ht, nb_ventes,"
                + " comptant_ttc, credit_ttc, marge, tva FROM t_historique_externe WHERE mois BETWEEN ?1 AND ?2")
                .setParameter(1, du.toString()).setParameter(2, au.toString()).getResultList()) {
            Long[] f = new Long[RepriseSurPeriode.FACULTATIFS.length];
            for (int i = 0; i < f.length; i++) {
                f[i] = o[3 + i] == null ? null : ((Number) o[3 + i]).longValue();
            }
            l.add(new RepriseSurPeriode.Ligne(String.valueOf(o[0]), ((Number) o[1]).longValue(),
                    ((Number) o[2]).longValue(), f));
        }
        return l;
    }

    /**
     * Bloc « reprise » d'un ecran pour la periode {@code du} - {@code au} (jours AAAA-MM-JJ). Ne fait jamais echouer
     * l'ecran : en cas d'erreur, le bloc le dit ({@code erreur}) et l'ecran garde ses chiffres Prestige.
     */
    public static JSONObject reprise(EntityManager em, java.time.LocalDate du, java.time.LocalDate au, long prestigeCa,
            long prestigeAchats) {
        try {
            if (du == null || au == null) {
                return new JSONObject().put("present", false);
            }
            java.time.LocalDate a = au.isBefore(du) ? au : du, b = au.isBefore(du) ? du : au;
            String partielle = periodePartielle(em);
            RepriseSurPeriode.Resultat r = RepriseSurPeriode.calculer(a, b,
                    lignes(em, YearMonth.from(a), YearMonth.from(b)), RepriseSurPeriode.PRORATA.equals(partielle));
            return RepriseSurPeriode.json(r, saisie(em), partielle, prestigeCa, prestigeAchats);
        } catch (RuntimeException e) {
            java.util.logging.Logger.getLogger(PilotageHistoriqueExterne.class.getName())
                    .log(java.util.logging.Level.WARNING, "reprise de l'historique : lecture en echec", e);
            return new JSONObject().put("present", false).put("erreur", true);
        }
    }

    /** CA TTC repris mois par mois d'une annee (12 valeurs, 0 si non repris). */
    public static long[] caParMois(EntityManager em, int annee) {
        long[] m = new long[12];
        for (RepriseSurPeriode.Ligne l : lignes(em, YearMonth.of(annee, 1), YearMonth.of(annee, 12))) {
            m[YearMonth.parse(l.mois).getMonthValue() - 1] = l.caTtc;
        }
        return m;
    }

    /** Retire un mois repris ; rend vrai s'il existait. A appeler en transaction. */
    public static boolean retirer(EntityManager em, String mois) {
        return em.createNativeQuery("DELETE FROM t_historique_externe WHERE mois = ?1").setParameter(1, mois)
                .executeUpdate() > 0;
    }
}
