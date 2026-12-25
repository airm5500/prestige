package rest.service.impl;

import dal.enumeration.TypeLog;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.impl.journal.HistoriqueFiche;

/**
 * Retours du 23/11 : traces d'une fiche article.
 * <ul>
 * <li>{@link #historique} : onglet « Historique » de la fiche (proposition 2) ;</li>
 * <li>{@link #fichesInactives} : a la creation, les fiches desactivees ou supprimees qui ont deja le CIP ou l'EAN
 * saisi, avec la date et l'auteur de leur desactivation ou suppression (proposition 3).</li>
 * <li>{@link #semblables} : a la creation, les articles actifs au nom ou au CIP semblable (demande du 02/12).</li>
 * </ul>
 * Lecture seule : aucune ecriture en base.
 */
@Stateless
public class TracesFicheService {

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    private static final String NOM = "NULLIF(TRIM(CONCAT(IFNULL(u.str_FIRST_NAME,''),' ',IFNULL(u.str_LAST_NAME,''))),'')";

    /** CIP tel que l'enregistrement le range : 6 chiffres recoivent leur cle (familleManagement.generateCIP). */
    public static String cipEnregistre(String cip) {
        String c = StringUtils.trimToEmpty(cip);
        if (c.length() != 6 || !c.chars().allMatch(Character::isDigit)) {
            return c;
        }
        int s = 0;
        for (int i = 1; i <= 6; i++) {
            s += (c.charAt(i - 1) - '0') * (i + 1);
        }
        return c + (s % 11);
    }

    public JSONObject historique(String id) {
        return historique(id, null, null, null);
    }

    /**
     * Demande du 02/12 : historique de la fiche sur une periode (bouton « Historique » de la liste des articles).
     *
     * @param du
     *            premier jour inclus (null : sans borne)
     * @param au
     *            dernier jour inclus (null : sans borne)
     * @param choix
     *            libelles des actions a garder (plan du 24/12, point 3) ; null ou vide : toutes
     */
    @SuppressWarnings("unchecked")
    public JSONObject historique(String id, java.time.LocalDate du, java.time.LocalDate au,
            java.util.Set<String> choix) {
        Date debut = du == null ? null : Date.from(du.atStartOfDay(java.time.ZoneId.systemDefault()).toInstant());
        Date finExclue = au == null ? null
                : Date.from(au.plusDays(1).atStartOfDay(java.time.ZoneId.systemDefault()).toInstant());
        List<Object[]> f = em
                .createNativeQuery(
                        "SELECT f.int_CIP, f.str_NAME, f.dt_CREATED FROM t_famille f WHERE f.lg_FAMILLE_ID = ?1")
                .setParameter(1, id).getResultList();
        if (f.isEmpty()) {
            return new JSONObject().put("success", false).put("msg", "Article introuvable").put("data",
                    new JSONArray());
        }
        String cip = (String) f.get(0)[0];
        String nom = (String) f.get(0)[1];
        Date creeLe = (Date) f.get(0)[2];
        List<String> cips = new ArrayList<>();
        if (StringUtils.isNotBlank(cip)) {
            cips.add(cip.trim());
        }
        for (Object c : (List<Object>) em
                .createNativeQuery("SELECT DISTINCT TRIM(g.str_CODE_ARTICLE)"
                        + " FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = ?1 AND g.str_CODE_ARTICLE IS NOT NULL")
                .setParameter(1, id).setMaxResults(20).getResultList()) {
            String s = StringUtils.trimToEmpty((String) c);
            if (!s.isEmpty() && !cips.contains(s)) {
                cips.add(s);
            }
        }
        Map<String, Integer> fichesParCip = new HashMap<>();
        if (!cips.isEmpty()) {
            for (Object[] r : (List<Object[]>) em
                    .createNativeQuery("SELECT TRIM(f.int_CIP), COUNT(*) FROM t_famille f WHERE TRIM(f.int_CIP) IN ?1"
                            + " GROUP BY TRIM(f.int_CIP)")
                    .setParameter(1, cips).getResultList()) {
                fichesParCip.put((String) r[0], ((Number) r[1]).intValue());
            }
        }
        List<String> refs = new ArrayList<>(cips);
        refs.add(0, id);
        List<HistoriqueFiche.Ligne> lignes = new ArrayList<>();
        for (Object[] r : (List<Object[]>) journal(
                em.createNativeQuery("SELECT e.dt_CREATED, e.typeLog, e.str_DESCRIPTION,"
                        + " e.str_DETAIL, e.str_TYPE_LOG, " + NOM + " FROM t_event_log e"
                        + " LEFT JOIN t_user u ON u.lg_USER_ID = e.lg_USER_ID WHERE e.str_TYPE_LOG IN ?1 AND e.typeLog IN ?2"
                        + (debut == null ? "" : " AND e.dt_CREATED >= ?3")
                        + (finExclue == null ? "" : " AND e.dt_CREATED < ?" + (debut == null ? 3 : 4))
                        + conditionLot(choix) + " ORDER BY e.dt_CREATED DESC"),
                refs, debut, finExclue, choix).setMaxResults(HistoriqueFiche.MAXI + 1).getResultList()) {
            int o = r[1] == null ? -1 : ((Number) r[1]).intValue();
            TypeLog t = o >= 0 && o < TypeLog.values().length ? TypeLog.values()[o] : null;
            lignes.add(new HistoriqueFiche.Ligne((Date) r[0], t, (String) r[2], (String) r[3], (String) r[4],
                    (String) r[5]));
        }
        boolean creationParId = false;
        for (HistoriqueFiche.Ligne l : lignes) {
            creationParId |= HistoriqueFiche.estCreation(id, l);
        }
        if (!creationParId && (debut != null || finExclue != null || choix != null && !choix.isEmpty())) {
            /*
             * creation au journal hors de la periode ou des actions choisies : ne pas la remplacer par la date de la
             * fiche
             */
            creationParId = ((Number) em
                    .createNativeQuery(
                            "SELECT COUNT(*) FROM t_event_log e WHERE e.str_TYPE_LOG = ?1" + " AND e.typeLog IN ?2")
                    .setParameter(1, id).setParameter(2, HistoriqueFiche.ordinauxCreation()).getSingleResult())
                            .intValue() > 0;
        }
        String auteur = "";
        if (!creationParId && creeLe != null) {
            auteur = StringUtils.trimToEmpty(CreateurArticle
                    .auteurs(em, Collections.singletonList(new CreateurArticle.Fiche(id, cip, nom, creeLe))).get(id));
        }
        JSONArray data = HistoriqueFiche.assembler(id, creeLe, fichesParCip, lignes, auteur, debut, finExclue,
                creationParId, choix);
        return new JSONObject().put("success", true).put("total", data.length()).put("data", data)
                .put("complet", lignes.size() <= HistoriqueFiche.MAXI).put("cip", StringUtils.trimToEmpty(cip))
                .put("nom", StringUtils.trimToEmpty(nom));
    }

    /**
     * Plan du 24/12, point 3 : une modification en lot a le type d'une modification de fiche et se reconnait a sa
     * description. Condition posee dans la requete, avant la limite du nombre de lignes. Texte constant, rien de saisi.
     */
    private static String conditionLot(java.util.Set<String> choix) {
        Boolean lot = HistoriqueFiche.enLotSeulement(choix);
        return lot == null ? ""
                : " AND (e.typeLog <> " + dal.enumeration.TypeLog.MODIFICATION_FICHE_PRODUIT.ordinal()
                        + " OR COALESCE(e.str_DESCRIPTION, '') " + (lot ? "" : "NOT ") + "LIKE '"
                        + rest.service.impl.journal.TraceLot.PREFIXE + "%')";
    }

    private static javax.persistence.Query journal(javax.persistence.Query q, List<String> refs, Date debut,
            Date finExclue, java.util.Set<String> choix) {
        q.setParameter(1, refs).setParameter(2, HistoriqueFiche.ordinaux(choix));
        if (debut != null) {
            q.setParameter(3, debut);
        }
        if (finExclue != null) {
            /* parametres numerotes sans trou (Hibernate) : la fin prend le 3 quand le debut est vide */
            q.setParameter(debut == null ? 3 : 4, finExclue);
        }
        return q;
    }

    @SuppressWarnings("unchecked")
    public JSONObject fichesInactives(String cipSaisi, String eanSaisi) {
        String cip = cipEnregistre(cipSaisi);
        String ean = StringUtils.trimToEmpty(eanSaisi);
        JSONArray data = new JSONArray();
        if (cip.length() < 6 && ean.length() < 8) {
            return new JSONObject().put("success", true).put("data", data);
        }
        List<Object[]> fiches = em
                .createNativeQuery("SELECT f.lg_FAMILLE_ID, f.int_CIP, f.int_EAN13, f.str_NAME,"
                        + " f.str_STATUT FROM t_famille f WHERE f.str_STATUT IN ('delete', 'disable') AND ("
                        + " (?1 <> '' AND (TRIM(f.int_CIP) = ?1 OR EXISTS (SELECT 1 FROM t_famille_grossiste g"
                        + " WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND TRIM(g.str_CODE_ARTICLE) = ?1)))"
                        + " OR (?2 <> '' AND TRIM(f.int_EAN13) = ?2)) ORDER BY f.dt_UPDATED DESC")
                .setParameter(1, cip.length() >= 6 ? cip : "").setParameter(2, ean.length() >= 8 ? ean : "")
                .setMaxResults(10).getResultList();
        SimpleDateFormat jj = new SimpleDateFormat("dd/MM/yyyy");
        for (Object[] r : fiches) {
            String id = (String) r[0];
            String sonCip = StringUtils.trimToEmpty((String) r[1]);
            String statut = (String) r[4];
            int type = "delete".equals(statut) ? TypeLog.SUPPRESSION_DE_PRODUIT.ordinal()
                    : TypeLog.DESACTIVATION_DE_PRODUIT.ordinal();
            List<String> refs = new ArrayList<>();
            refs.add(id);
            if (!sonCip.isEmpty()) {
                refs.add(sonCip);
            }
            List<Object[]> l = em.createNativeQuery("SELECT e.dt_CREATED, " + NOM + " FROM t_event_log e"
                    + " LEFT JOIN t_user u ON u.lg_USER_ID = e.lg_USER_ID WHERE e.str_TYPE_LOG IN ?1 AND e.typeLog = ?2"
                    + " ORDER BY e.dt_CREATED DESC").setParameter(1, refs).setParameter(2, type).setMaxResults(1)
                    .getResultList();
            String trace = l.isEmpty() ? "" : jj.format((Date) l.get(0)[0])
                    + (l.get(0)[1] == null ? "" : " par " + StringUtils.trimToEmpty((String) l.get(0)[1]));
            boolean parCip = cip.length() >= 6;
            data.put(new JSONObject().put("id", id).put("cip", sonCip)
                    .put("ean", StringUtils.trimToEmpty((String) r[2]))
                    .put("nom", StringUtils.trimToEmpty((String) r[3]))
                    .put("statut", "delete".equals(statut) ? "supprimée" : "désactivée").put("trace", trace)
                    .put("par", parCip && (cip.equals(sonCip) || !ean.equals(StringUtils.trimToEmpty((String) r[2])))
                            ? "CIP" : "EAN"));
        }
        return new JSONObject().put("success", true).put("data", data);
    }

    /**
     * Demande du 02/12 : articles actifs au nom ou au CIP semblable a la saisie ({@link util.ArticleSemblable}). Les
     * candidats viennent des index de str_DESCRIPTION et de int_CIP (motifs LIKE en prefixe, moins de 2 ms sur 22 000
     * fiches) ; la regle est verifiee ici. Dix articles au plus ; nom avant CIP.
     * <p>
     * Retours du 14/12 : les articles desactives sont aussi cherches (« le produit existe probablement, mais desactive
     * ») : nom semblable, CIP semblable ou CIP identique (un CIP identique d'une fiche desactivee n'est pas refuse par
     * l'enregistrement). Les actifs passent avant les desactives ; chaque article porte son statut.
     */
    @javax.ejb.TransactionAttribute(javax.ejb.TransactionAttributeType.NOT_SUPPORTED)
    public JSONObject semblables(String cipSaisi, String nomSaisi) {
        /* reconciliation des BL : articles actifs seulement, comme avant le 14/12 */
        return semblables(cipSaisi, nomSaisi, false);
    }

    /**
     * {@code avecDesactives} : la creation d'un article (fiche, creation rapide) cherche aussi les fiches desactivees.
     */
    @SuppressWarnings("unchecked")
    @javax.ejb.TransactionAttribute(javax.ejb.TransactionAttributeType.NOT_SUPPORTED)
    public JSONObject semblables(String cipSaisi, String nomSaisi, boolean avecDesactives) {
        String statuts = avecDesactives ? "('enable', 'disable')" : "('enable')";
        List<JSONObject> actifs = new ArrayList<>();
        List<JSONObject> desactives = new ArrayList<>();
        java.util.Set<String> vus = new java.util.HashSet<>();
        List<String> motifsNom = util.ArticleSemblable.motifsNom(nomSaisi);
        if (!motifsNom.isEmpty()) {
            StringBuilder cond = new StringBuilder(" WHERE f.str_STATUT IN " + statuts + " AND (");
            for (int i = 0; i < motifsNom.size(); i++) {
                cond.append(i == 0 ? "" : " OR ").append("f.str_DESCRIPTION LIKE ?").append(i + 1);
            }
            cond.append(")");
            /*
             * sans l'index impose, l'optimiseur part du statut : 8 ms au lieu de 2 ms (mesure du 02/12, 22 000 fiches)
             */
            List<Object[]> lus;
            try {
                lus = candidats("SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_DESCRIPTION, f.str_STATUT FROM t_famille f"
                        + " FORCE INDEX (t_famille_str_Desc)" + cond, motifsNom);
            } catch (javax.persistence.PersistenceException e) {
                lus = candidats(
                        "SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_DESCRIPTION, f.str_STATUT FROM t_famille f" + cond,
                        motifsNom);
            }
            for (Object[] r : lus) {
                if (util.ArticleSemblable.nomSemblable(nomSaisi, (String) r[2]) && vus.add((String) r[0])) {
                    ranger(r, "nom", actifs, desactives);
                }
            }
        }
        List<String> motifsCip = util.ArticleSemblable.motifsCip(cipSaisi);
        if (!motifsCip.isEmpty() && StringUtils.trimToEmpty(cipSaisi).length() >= 6) {
            StringBuilder sql = new StringBuilder(
                    "SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_DESCRIPTION, f.str_STATUT FROM t_famille f"
                            + " WHERE f.str_STATUT IN " + statuts + " AND (");
            for (int i = 0; i < motifsCip.size(); i++) {
                sql.append(i == 0 ? "" : " OR ").append("f.int_CIP LIKE ?").append(i + 1);
            }
            for (Object[] r : candidats(sql.append(")").toString(), motifsCip)) {
                boolean actif = "enable".equals(r[3]);
                if (util.ArticleSemblable.cipSemblable(cipSaisi, (String) r[1]) && vus.add((String) r[0])) {
                    ranger(r, "CIP", actifs, desactives);
                } else if (!actif && util.ArticleSemblable.cipIdentique(cipSaisi, (String) r[1])
                        && vus.add((String) r[0])) {
                    ranger(r, "CIP identique", actifs, desactives);
                }
            }
        }
        JSONArray data = new JSONArray();
        for (JSONObject o : actifs) {
            if (data.length() < 10) {
                data.put(o);
            }
        }
        for (JSONObject o : desactives) {
            if (data.length() < 10) {
                data.put(o);
            }
        }
        return new JSONObject().put("success", true).put("data", data);
    }

    private static void ranger(Object[] r, String par, List<JSONObject> actifs, List<JSONObject> desactives) {
        boolean actif = "enable".equals(r[3]);
        (actif ? actifs : desactives).add(semblable(r, par).put("statut", actif ? "actif" : "désactivé"));
    }

    @SuppressWarnings("unchecked")
    private List<Object[]> candidats(String sql, List<String> motifs) {
        javax.persistence.Query q = em.createNativeQuery(sql);
        for (int i = 0; i < motifs.size(); i++) {
            q.setParameter(i + 1, motifs.get(i));
        }
        return q.getResultList();
    }

    private static JSONObject semblable(Object[] r, String par) {
        return new JSONObject().put("id", r[0]).put("cip", StringUtils.trimToEmpty((String) r[1]))
                .put("nom", StringUtils.trimToEmpty((String) r[2])).put("par", par);
    }
}
