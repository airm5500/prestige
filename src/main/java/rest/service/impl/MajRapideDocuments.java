package rest.service.impl;

import dal.TUser;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.report.pdf.TableauPdf;
import rest.service.ReserveService;

/**
 * Demande du 11/12 : MAJ rapides de la reserve enregistrees, comme une commande.
 * <ul>
 * <li>« Nouvelle MAJ » cree une MAJ EN_COURS au nom de l'operateur ; chacun travaille sur la sienne, depuis son poste
 * (appaul : 550 produits a mettre en place, repartis entre plusieurs ordinateurs) ;</li>
 * <li>chaque ligne est enregistree des sa saisie : la MAJ se quitte et se reprend, meme d'un autre poste ; seul son
 * auteur la modifie, les autres la consultent ;</li>
 * <li>la validation passe par la MAJ rapide existante, ligne par ligne (un refus reste sur sa ligne) ; la ligne validee
 * garde son mouvement, l'operateur, la date et l'heure ;</li>
 * <li>liste des MAJ (periode, operateur, etat), detail, impression PDF, inventaire des produits d'une ou plusieurs MAJ
 * ; annulation avec le droit P_RESERVE_MAJ_RAPIDE_ANNULER (ReserveServiceImpl.annulerMajRapide).</li>
 * </ul>
 */
@Stateless
public class MajRapideDocuments {

    private static final Logger LOG = Logger.getLogger(MajRapideDocuments.class.getName());
    static final String EN_COURS = "EN_COURS";
    static final String VALIDEE = "VALIDEE";
    static final String ANNULEE = "ANNULEE";
    /** Demande du 13/12 : ligne refusee a la validation et gardee a la sortie de la MAJ ; puis reprise. */
    static final String ECHEC = "ECHEC";
    static final String REPRISE = "REPRISE";
    private static final int COMMENTAIRE_MAX = 255;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @EJB
    private ReserveService reserveService;

    @EJB
    private MiseEnPlaceDocuments miseEnPlace;

    private static String empl(TUser user) {
        return user.getLgEMPLACEMENTID().getLgEMPLACEMENTID();
    }

    private static JSONObject refus(String message) {
        return new JSONObject().put("success", false).put("msg", message).put("message", message);
    }

    private static int entier(Object o) {
        return o == null ? 0 : ((Number) o).intValue();
    }

    private static Integer entierOuNull(Object o) {
        return o == null ? null : ((Number) o).intValue();
    }

    private static String texte(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    private static String date(Object o) {
        return o == null ? "" : new SimpleDateFormat("dd/MM/yyyy HH:mm").format((Date) o);
    }

    private static Integer entierJson(JSONObject o, String cle) {
        if (o == null || !o.has(cle) || o.isNull(cle)) {
            return null;
        }
        Object v = o.get(cle);
        if (v instanceof Number) {
            double d = ((Number) v).doubleValue();
            return d == Math.floor(d) && !Double.isInfinite(d) ? (int) d : Integer.MIN_VALUE;
        }
        String t = String.valueOf(v).trim();
        if (t.isEmpty()) {
            return null;
        }
        try {
            return Integer.valueOf(t);
        } catch (NumberFormatException e) {
            return Integer.MIN_VALUE;
        }
    }

    /** En-tete d'une MAJ du magasin de l'utilisateur, ou null. [statut, auteur, type] */
    private Object[] entete(TUser user, int majId, boolean verrou) {
        @SuppressWarnings("unchecked")
        List<Object[]> r = em
                .createNativeQuery("SELECT statut, lg_USER_ID, str_TYPE FROM maj_rapide_reserve WHERE id = ?1"
                        + " AND lg_EMPLACEMENT_ID = ?2" + (verrou ? " FOR UPDATE" : ""))
                .setParameter(1, majId).setParameter(2, empl(user)).getResultList();
        return r.isEmpty() ? null : r.get(0);
    }

    /** Refus si la MAJ n'est pas modifiable par cet utilisateur (absente, pas la sienne, plus en cours). */
    private String refusModification(TUser user, Object[] e) {
        if (e == null) {
            return "MAJ rapide introuvable.";
        }
        if (!EN_COURS.equals(texte(e[0]))) {
            return "Cette MAJ rapide est " + (VALIDEE.equals(texte(e[0])) ? "validée" : "annulée")
                    + " : elle ne se modifie plus.";
        }
        if (!user.getLgUSERID().equals(texte(e[1]))) {
            return "Cette MAJ rapide appartient à un autre opérateur : vous pouvez la consulter, pas la modifier.";
        }
        return null;
    }

    /**
     * Demande du 12/12 (ferke) : une mise en place de la reserve (lignes importees, fiche R -> principal) ne se saisit
     * ni ne se valide par l'ecran des MAJ habituelles, qui ignore la fiche R.
     */
    private String refusSaisieMaj(TUser user, Object[] e) {
        String r = refusModification(user, e);
        if (r == null && e != null && e.length > 2 && TYPE_MISE_EN_PLACE.equals(texte(e[2]))) {
            return "Cette MAJ est une mise en place de la réserve : reprenez-la depuis son écran.";
        }
        return r;
    }

    static final String TYPE_MISE_EN_PLACE = "MISE_EN_PLACE";

    // ------------------------------------------------------------------ creation et liste

    public JSONObject creer(TUser user, Integer motifDefautId) {
        Date maintenant = new Date();
        em.createNativeQuery("INSERT INTO maj_rapide_reserve (lg_EMPLACEMENT_ID, lg_USER_ID, statut,"
                + " int_MOTIF_DEFAUT_ID, dt_CREATED, dt_UPDATED) VALUES (?1, ?2, 'EN_COURS', ?3, ?4, ?4)")
                .setParameter(1, empl(user)).setParameter(2, user.getLgUSERID()).setParameter(3, motifDefautId)
                .setParameter(4, maintenant).executeUpdate();
        int id = entier(em.createNativeQuery("SELECT LAST_INSERT_ID()").getSingleResult());
        LOG.log(Level.INFO, "majRapide creee n={0} user={1}", new Object[] { id, user.getLgUSERID() });
        return new JSONObject().put("success", true).put("id", id);
    }

    private static final String LISTE_FROM = " FROM maj_rapide_reserve m"
            + " LEFT JOIN t_user u ON u.lg_USER_ID = m.lg_USER_ID"
            + " LEFT JOIN t_user a ON a.lg_USER_ID = m.lg_USER_ANNULATION"
            + " LEFT JOIN motif_maj_rapide_reserve mo ON mo.id = m.int_MOTIF_DEFAUT_ID";

    private static final String OPERATEUR = "TRIM(CONCAT(COALESCE(%1$s.str_FIRST_NAME,''),' ',COALESCE(%1$s.str_LAST_NAME,'')))";

    /** Liste des MAJ : periode (date de creation), operateur, etat ; les plus recentes d'abord. */
    public JSONObject liste(TUser user, String dtStart, String dtEnd, String userId, String statut, int start,
            int limit) {
        StringBuilder w = new StringBuilder(" WHERE m.lg_EMPLACEMENT_ID = ?1");
        List<Object> p = new ArrayList<>();
        p.add(empl(user));
        if (dtStart != null && dtStart.matches("\\d{4}-\\d{2}-\\d{2}")) {
            p.add(dtStart);
            w.append(" AND m.dt_CREATED >= ?").append(p.size());
        }
        if (dtEnd != null && dtEnd.matches("\\d{4}-\\d{2}-\\d{2}")) {
            p.add(dtEnd);
            w.append(" AND m.dt_CREATED < DATE_ADD(?").append(p.size()).append(", INTERVAL 1 DAY)");
        }
        if (userId != null && !userId.trim().isEmpty()) {
            p.add(userId.trim());
            w.append(" AND m.lg_USER_ID = ?").append(p.size());
        }
        if (statut != null && (EN_COURS.equals(statut) || VALIDEE.equals(statut) || ANNULEE.equals(statut))) {
            p.add(statut);
            w.append(" AND m.statut = ?").append(p.size());
        } else if ("ECHECS".equals(statut)) {
            /* demande du 13/12 : les MAJ dont des lignes ont echoue et n'ont pas encore ete reprises */
            w.append(
                    " AND EXISTS (SELECT 1 FROM maj_rapide_reserve_ligne e WHERE e.maj_id = m.id AND e.statut = 'ECHEC')");
        }
        Query c = em.createNativeQuery("SELECT COUNT(*)" + LISTE_FROM + w);
        Query q = em.createNativeQuery("SELECT m.id, m.dt_CREATED, m.statut, m.lg_USER_ID, "
                + String.format(OPERATEUR, "u") + ", mo.libelle,"
                + " (SELECT COUNT(*) FROM maj_rapide_reserve_ligne l WHERE l.maj_id = m.id),"
                + " (SELECT COUNT(*) FROM maj_rapide_reserve_ligne l WHERE l.maj_id = m.id AND l.statut IN ('VALIDEE', 'ANNULEE')),"
                + " (SELECT MAX(l.dt_VALIDATION) FROM maj_rapide_reserve_ligne l WHERE l.maj_id = m.id),"
                + " m.dt_ANNULATION, " + String.format(OPERATEUR, "a") + ", m.str_MOTIF_ANNULATION, m.str_TYPE,"
                + " (SELECT COUNT(*) FROM maj_rapide_reserve_ligne l WHERE l.maj_id = m.id AND l.statut = 'ECHEC'),"
                + " (SELECT COUNT(*) FROM maj_rapide_reserve_ligne l WHERE l.maj_id = m.id AND l.statut = 'REPRISE'),"
                /* cahier des charges du 13/12 : MAJ ecrite par la cloture d'un inventaire (badge) */
                + " m.lg_INVENTAIRE_ID, (SELECT v.str_NAME FROM t_inventaire v WHERE v.lg_INVENTAIRE_ID = m.lg_INVENTAIRE_ID)"
                + LISTE_FROM + w + " ORDER BY m.dt_CREATED DESC, m.id DESC");
        for (int i = 0; i < p.size(); i++) {
            c.setParameter(i + 1, p.get(i));
            q.setParameter(i + 1, p.get(i));
        }
        if (limit > 0) {
            q.setFirstResult(Math.max(0, start));
            q.setMaxResults(limit);
        }
        @SuppressWarnings("unchecked")
        List<Object[]> rows = q.getResultList();
        JSONArray out = new JSONArray();
        for (Object[] r : rows) {
            out.put(new JSONObject().put("id", entier(r[0])).put("dtCreation", date(r[1])).put("statut", texte(r[2]))
                    .put("userId", texte(r[3])).put("operateur", texte(r[4])).put("motif", texte(r[5]))
                    .put("nbLignes", entier(r[6])).put("nbValidees", entier(r[7])).put("dtValidation", date(r[8]))
                    .put("dtAnnulation", date(r[9])).put("annulePar", texte(r[10])).put("motifAnnulation", texte(r[11]))
                    .put("type", texte(r[12])).put("nbEchecs", entier(r[13])).put("nbReprises", entier(r[14]))
                    .put("modifiable", EN_COURS.equals(texte(r[2])) && user.getLgUSERID().equals(texte(r[3])))
                    .put("inventaireId", texte(r[15])).put("inventaire", texte(r[16])));
        }
        return new JSONObject().put("total", ((Number) c.getSingleResult()).longValue()).put("data", out);
    }

    /** Operateurs ayant cree au moins une MAJ (filtre de la liste). */
    public JSONArray operateurs(TUser user) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("SELECT DISTINCT m.lg_USER_ID, " + String.format(OPERATEUR, "u")
                + " FROM maj_rapide_reserve m LEFT JOIN t_user u ON u.lg_USER_ID = m.lg_USER_ID"
                + " WHERE m.lg_EMPLACEMENT_ID = ?1 ORDER BY 2").setParameter(1, empl(user)).getResultList();
        JSONArray out = new JSONArray();
        for (Object[] r : rows) {
            out.put(new JSONObject().put("id", texte(r[0])).put("nom", texte(r[1])));
        }
        return out;
    }

    // ------------------------------------------------------------------ detail

    /**
     * Une MAJ et toutes ses lignes. Pour une MAJ en cours, une ligne a valider dont le stock a bouge depuis la saisie
     * (vente, autre poste) reprend les valeurs actuelles, ses saisies sont effacees et la ligne le dit.
     */
    public JSONObject detail(TUser user, int majId) {
        @SuppressWarnings("unchecked")
        List<Object[]> en = em
                .createNativeQuery("SELECT m.id, m.dt_CREATED, m.statut, m.lg_USER_ID, " + String.format(OPERATEUR, "u")
                        + ", m.int_MOTIF_DEFAUT_ID, m.dt_ANNULATION, " + String.format(OPERATEUR, "a")
                        + ", m.str_MOTIF_ANNULATION, m.str_TYPE" + LISTE_FROM
                        + " WHERE m.id = ?1 AND m.lg_EMPLACEMENT_ID = ?2")
                .setParameter(1, majId).setParameter(2, empl(user)).getResultList();
        if (en.isEmpty()) {
            return refus("MAJ rapide introuvable.");
        }
        Object[] e = en.get(0);
        boolean modifiable = EN_COURS.equals(texte(e[2])) && user.getLgUSERID().equals(texte(e[3]));
        if (modifiable) {
            rafraichirVus(majId, empl(user));
        }
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("SELECT l.id, l.lg_FAMILLE_ID, f.int_CIP, f.str_NAME,"
                + " l.int_RAYON_VU, l.int_RESERVE_VU, l.int_RAYON, l.int_RESERVE, l.int_MOTIF_ID, mo.libelle,"
                + " l.str_COMMENTAIRE, l.statut, l.str_ETAT, l.dt_VALIDATION, " + String.format(OPERATEUR, "v")
                + ", mv.str_TYPE, mv.int_QTE, sf.int_CIP AS sourceCip, sf.str_NAME AS sourceNom, l.int_SOURCE_VU, l.lg_FAMILLE_SOURCE_ID"
                + " FROM maj_rapide_reserve_ligne l" + " JOIN t_famille f ON f.lg_FAMILLE_ID = l.lg_FAMILLE_ID"
                + " LEFT JOIN t_famille sf ON sf.lg_FAMILLE_ID = l.lg_FAMILLE_SOURCE_ID"
                + " LEFT JOIN motif_maj_rapide_reserve mo ON mo.id = l.int_MOTIF_ID"
                + " LEFT JOIN t_user v ON v.lg_USER_ID = l.lg_USER_VALIDATION"
                + " LEFT JOIN t_mouvement_reserve mv ON mv.lg_MOUVEMENT_ID = l.lg_MOUVEMENT_ID"
                + " WHERE l.maj_id = ?1 ORDER BY l.id DESC").setParameter(1, majId).getResultList();
        JSONArray lignes = new JSONArray();
        for (Object[] r : rows) {
            JSONObject l = new JSONObject().put("ligneId", ((Number) r[0]).longValue()).put("id", texte(r[1]))
                    .put("cip", texte(r[2])).put("designation", texte(r[3])).put("rayonVu", entier(r[4]))
                    .put("reserveVu", entier(r[5])).put("motifId", r[8] == null ? JSONObject.NULL : entier(r[8]))
                    .put("motif", texte(r[9])).put("commentaire", texte(r[10])).put("statut", texte(r[11]))
                    .put("etat", texte(r[12])).put("dtValidation", date(r[13])).put("validePar", texte(r[14]))
                    .put("sens", r[15] == null ? ""
                            : "REASSORT".equals(texte(r[15])) ? "Réserve → rayon"
                                    : "AJUSTEMENT".equals(texte(r[15])) ? "Fiche R → réserve" : "Rayon → réserve")
                    .put("qte", r[16] == null ? JSONObject.NULL : entier(r[16]));
            l.put("rayon", r[6] == null ? JSONObject.NULL : entier(r[6]));
            l.put("reserve", r[7] == null ? JSONObject.NULL : entier(r[7]));
            /* demande du 12/12 : ligne de mise en place, fiche R d'origine et son stock vu */
            if (r[20] != null) {
                l.put("sourceCip", texte(r[17])).put("sourceDesignation", texte(r[18])).put("sourceVu",
                        r[19] == null ? JSONObject.NULL : entier(r[19]));
            }
            lignes.put(l);
        }
        return new JSONObject().put("success", true).put("id", entier(e[0])).put("dtCreation", date(e[1]))
                .put("statut", texte(e[2])).put("userId", texte(e[3])).put("operateur", texte(e[4]))
                .put("motifDefautId", e[5] == null ? JSONObject.NULL : entier(e[5])).put("dtAnnulation", date(e[6]))
                .put("annulePar", texte(e[7])).put("motifAnnulation", texte(e[8])).put("modifiable", modifiable)
                .put("type", texte(e[9])).put("lignes", lignes);
    }

    /** Lignes a valider dont le stock a bouge : valeurs actuelles reprises, saisies effacees, ligne signalee. */
    private void rafraichirVus(int majId, String empl) {
        em.createNativeQuery("UPDATE maj_rapide_reserve_ligne l"
                + " JOIN t_famille_stock fs ON fs.lg_FAMILLE_ID = l.lg_FAMILLE_ID AND fs.lg_EMPLACEMENT_ID = ?2"
                + "  AND fs.str_STATUT = 'enable'"
                + " JOIN t_type_stock_famille t ON t.lg_FAMILLE_ID = l.lg_FAMILLE_ID AND t.lg_EMPLACEMENT_ID = ?2"
                + "  AND t.lg_TYPE_STOCK_ID = '2'"
                + " SET l.str_ETAT = CONCAT('Le stock a changé depuis la saisie (rayon ', l.int_RAYON_VU, ' → ',"
                + "  fs.int_NUMBER_AVAILABLE, ', réserve ', l.int_RESERVE_VU, ' → ', t.int_NUMBER, ') : ressaisir.'),"
                + "  l.int_RAYON_VU = fs.int_NUMBER_AVAILABLE, l.int_RESERVE_VU = t.int_NUMBER,"
                + "  l.int_RAYON = NULL, l.int_RESERVE = NULL, l.dt_UPDATED = NOW()"
                + " WHERE l.maj_id = ?1 AND l.statut = 'A_VALIDER' AND l.lg_FAMILLE_SOURCE_ID IS NULL"
                + "  AND (fs.int_NUMBER_AVAILABLE <> l.int_RAYON_VU OR t.int_NUMBER <> l.int_RESERVE_VU)")
                .setParameter(1, majId).setParameter(2, empl).executeUpdate();
    }

    // ------------------------------------------------------------------ lignes

    /**
     * Enregistre une ligne (ajout ou modification). Les valeurs vues sont celles de l'ecran ; les saisies sont
     * controlees comme a la validation (entier, jamais negatif, au plus le total). Un produit deja dans une autre MAJ
     * en cours est signale (pas bloque).
     */
    public JSONObject enregistrerLigne(TUser user, int majId, JSONObject in) {
        Object[] e = entete(user, majId, true);
        String r = refusSaisieMaj(user, e);
        if (r != null) {
            return refus(r);
        }
        String familleId = in == null ? "" : in.optString("lg_FAMILLE_ID", "").trim();
        if (familleId.isEmpty()) {
            return refus("Produit manquant.");
        }
        Integer rayonVu = entierJson(in, "rayonVu");
        Integer reserveVu = entierJson(in, "reserveVu");
        Integer rayon = entierJson(in, "rayon");
        Integer reserve = entierJson(in, "reserve");
        Integer motifId = entierJson(in, "motifId");
        String commentaire = in.optString("commentaire", "").trim();
        String saisie = refusSaisie(rayonVu, reserveVu, rayon, reserve);
        if (saisie != null) {
            return refus(saisie);
        }
        if (commentaire.length() > COMMENTAIRE_MAX) {
            return refus("Commentaire trop long (" + COMMENTAIRE_MAX + " caractères au plus).");
        }
        @SuppressWarnings("unchecked")
        List<Object> suivi = em.createNativeQuery("SELECT f.lg_FAMILLE_ID FROM t_famille f"
                + " JOIN t_type_stock_famille t ON t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2'"
                + "  AND t.lg_EMPLACEMENT_ID = ?2 AND t.str_STATUT = 'enable'"
                + " WHERE f.lg_FAMILLE_ID = ?1 AND f.bool_RESERVE = 1").setParameter(1, familleId)
                .setParameter(2, empl(user)).getResultList();
        if (suivi.isEmpty()) {
            return refus("Ce produit n'est pas suivi en réserve.");
        }
        @SuppressWarnings("unchecked")
        List<Object[]> existe = em
                .createNativeQuery(
                        "SELECT id, statut FROM maj_rapide_reserve_ligne WHERE maj_id = ?1 AND lg_FAMILLE_ID = ?2")
                .setParameter(1, majId).setParameter(2, familleId).getResultList();
        Date maintenant = new Date();
        long ligneId;
        if (existe.isEmpty()) {
            em.createNativeQuery("INSERT INTO maj_rapide_reserve_ligne (maj_id, lg_FAMILLE_ID, int_RAYON_VU,"
                    + " int_RESERVE_VU, int_RAYON, int_RESERVE, int_MOTIF_ID, str_COMMENTAIRE, statut, dt_CREATED,"
                    + " dt_UPDATED) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'A_VALIDER', ?9, ?9)")
                    .setParameter(1, majId).setParameter(2, familleId).setParameter(3, rayonVu)
                    .setParameter(4, reserveVu).setParameter(5, rayon).setParameter(6, reserve).setParameter(7, motifId)
                    .setParameter(8, commentaire.isEmpty() ? null : commentaire).setParameter(9, maintenant)
                    .executeUpdate();
            ligneId = ((Number) em.createNativeQuery("SELECT LAST_INSERT_ID()").getSingleResult()).longValue();
        } else {
            if (!"A_VALIDER".equals(texte(existe.get(0)[1]))) {
                return refus("Ce produit est déjà validé dans cette MAJ.").put("deja", true);
            }
            ligneId = ((Number) existe.get(0)[0]).longValue();
            em.createNativeQuery("UPDATE maj_rapide_reserve_ligne SET int_RAYON_VU = ?1, int_RESERVE_VU = ?2,"
                    + " int_RAYON = ?3, int_RESERVE = ?4, int_MOTIF_ID = ?5, str_COMMENTAIRE = ?6, str_ETAT = NULL,"
                    + " dt_UPDATED = ?7 WHERE id = ?8").setParameter(1, rayonVu).setParameter(2, reserveVu)
                    .setParameter(3, rayon).setParameter(4, reserve).setParameter(5, motifId)
                    .setParameter(6, commentaire.isEmpty() ? null : commentaire).setParameter(7, maintenant)
                    .setParameter(8, ligneId).executeUpdate();
        }
        em.createNativeQuery("UPDATE maj_rapide_reserve SET dt_UPDATED = ?1 WHERE id = ?2").setParameter(1, maintenant)
                .setParameter(2, majId).executeUpdate();
        @SuppressWarnings("unchecked")
        List<Object[]> ailleurs = em.createNativeQuery("SELECT m.id, " + String.format(OPERATEUR, "u")
                + " FROM maj_rapide_reserve_ligne l JOIN maj_rapide_reserve m ON m.id = l.maj_id"
                + " LEFT JOIN t_user u ON u.lg_USER_ID = m.lg_USER_ID WHERE l.lg_FAMILLE_ID = ?1 AND l.maj_id <> ?2"
                + " AND m.statut = 'EN_COURS' AND l.statut = 'A_VALIDER' AND m.lg_EMPLACEMENT_ID = ?3"
                + " ORDER BY m.id LIMIT 1").setParameter(1, familleId).setParameter(2, majId)
                .setParameter(3, empl(user)).getResultList();
        JSONObject ok = new JSONObject().put("success", true).put("ligneId", ligneId);
        if (!ailleurs.isEmpty()) {
            ok.put("ailleurs", "Aussi dans la MAJ n° " + entier(ailleurs.get(0)[0]) + " de " + texte(ailleurs.get(0)[1])
                    + " (en cours).");
        }
        return ok;
    }

    /**
     * Controle d'une ligne enregistree (brouillon : une saisie vide est permise) : valeurs vues presentes et positives,
     * chaque saisie entre 0 et le total, les deux saisies ensemble font le total. Toute ligne que la validation
     * accepterait passe ce controle (MajRapideDocumentsCoherenceTest).
     */
    static String refusSaisie(Integer rayonVu, Integer reserveVu, Integer rayon, Integer reserve) {
        if (rayonVu == null || reserveVu == null || rayonVu < 0 || reserveVu < 0 || rayonVu == Integer.MIN_VALUE
                || reserveVu == Integer.MIN_VALUE) {
            return "Valeurs affichées manquantes : rechargez le produit.";
        }
        long total = (long) rayonVu + reserveVu;
        for (Integer v : new Integer[] { rayon, reserve }) {
            if (v != null && (v < 0 || v > total)) {
                return "Quantité entre 0 et " + total + " (stock total) attendue.";
            }
        }
        if (rayon != null && reserve != null && (long) rayon + reserve != total) {
            return "Rayon + réserve doit faire " + total + ".";
        }
        return null;
    }

    /** Retire une ligne non validee. */
    public JSONObject retirerLigne(TUser user, int majId, String familleId) {
        String r = refusModification(user, entete(user, majId, true));
        if (r != null) {
            return refus(r);
        }
        int n = em
                .createNativeQuery("DELETE FROM maj_rapide_reserve_ligne WHERE maj_id = ?1 AND lg_FAMILLE_ID = ?2"
                        + " AND statut = 'A_VALIDER'")
                .setParameter(1, majId).setParameter(2, familleId).executeUpdate();
        return new JSONObject().put("success", true).put("retires", n);
    }

    /**
     * « Annuler » de la saisie (« Vider la liste et sortir ? » Oui) : les lignes non validees sont retirees ; une MAJ
     * sans aucune ligne validee est supprimee (elle n'a rien deplace).
     */
    public JSONObject abandonner(TUser user, int majId) {
        String r = refusModification(user, entete(user, majId, true));
        if (r != null) {
            return refus(r);
        }
        /*
         * demande du 13/12 : une ligne refusee a la validation n'est plus perdue a la sortie ; elle reste en echec,
         * consultable, et se reprend dans une nouvelle MAJ (« Reprendre les échecs »)
         */
        int echecs = em
                .createNativeQuery("UPDATE maj_rapide_reserve_ligne SET statut = 'ECHEC', dt_UPDATED = NOW()"
                        + " WHERE maj_id = ?1 AND statut = 'A_VALIDER' AND dt_ECHEC IS NOT NULL")
                .setParameter(1, majId).executeUpdate();
        em.createNativeQuery("DELETE FROM maj_rapide_reserve_ligne WHERE maj_id = ?1 AND statut = 'A_VALIDER'")
                .setParameter(1, majId).executeUpdate();
        int validees = entier(em.createNativeQuery("SELECT COUNT(*) FROM maj_rapide_reserve_ligne WHERE maj_id = ?1")
                .setParameter(1, majId).getSingleResult());
        if (validees == 0) {
            em.createNativeQuery("DELETE FROM maj_rapide_reserve WHERE id = ?1").setParameter(1, majId).executeUpdate();
            return new JSONObject().put("success", true).put("supprimee", true);
        }
        em.createNativeQuery("UPDATE maj_rapide_reserve SET statut = 'VALIDEE', dt_VALIDATION = NOW(),"
                + " dt_UPDATED = NOW() WHERE id = ?1").setParameter(1, majId).executeUpdate();
        return new JSONObject().put("success", true).put("supprimee", false).put("echecs", echecs);
    }

    /**
     * Demande du 13/12 (ferke) : « Reprendre les échecs » d'une MAJ fermee. Les lignes en echec sont recopiees dans une
     * nouvelle MAJ en cours au nom de l'operateur (mise en place : nouvelle mise en place des memes fiches R, avec leur
     * stock actuel et une nouvelle recherche du principal ; MAJ : memes produits, valeurs actuelles, saisies gardees si
     * le stock n'a pas bouge) ; chaque ligne reprise passe au statut REPRISE et dit dans quelle MAJ. Rien ne bouge en
     * stock.
     */
    public JSONObject reprendreEchecs(TUser user, int majId) {
        Object[] e = entete(user, majId, true);
        if (e == null) {
            return refus("MAJ rapide introuvable.");
        }
        if (EN_COURS.equals(texte(e[0]))) {
            return refus("Cette MAJ est en cours : validez ou retirez ses lignes, ses échecs se reprennent une fois"
                    + " fermée.");
        }
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("SELECT l.id, l.lg_FAMILLE_ID, l.lg_FAMILLE_SOURCE_ID,"
                + " l.int_RAYON_VU, l.int_RESERVE_VU, l.int_RAYON, l.int_RESERVE, l.int_MOTIF_ID, l.str_COMMENTAIRE,"
                + " s.int_CIP, s.str_NAME FROM maj_rapide_reserve_ligne l"
                + " LEFT JOIN t_famille s ON s.lg_FAMILLE_ID = l.lg_FAMILLE_SOURCE_ID"
                + " WHERE l.maj_id = ?1 AND l.statut = 'ECHEC' ORDER BY l.id FOR UPDATE").setParameter(1, majId)
                .getResultList();
        if (rows.isEmpty()) {
            return refus("Aucun échec à reprendre dans cette MAJ.");
        }
        boolean mep = TYPE_MISE_EN_PLACE.equals(texte(e[2]));
        int nouvelle;
        JSONObject res;
        Set<Long> reprises = new LinkedHashSet<>();
        JSONArray ignorees = new JSONArray();
        if (mep) {
            StringBuilder csv = new StringBuilder("ID;CIP;Désignation;Stock rayon\r\n");
            for (Object[] r : rows) {
                int[] st = miseEnPlace.stockActuel(texte(r[2]), empl(user));
                csv.append(texte(r[2])).append(';').append(texte(r[9]).replace(";", " ")).append(';')
                        .append(texte(r[10]).replace(";", " ")).append(';').append(st[0]).append("\r\n");
            }
            res = miseEnPlace.importer(user, "reprise-echecs-maj-" + majId + ".csv",
                    csv.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
            if (!res.optBoolean("success", false)) {
                return res;
            }
            nouvelle = res.getInt("id");
            @SuppressWarnings("unchecked")
            List<Object> sources = em
                    .createNativeQuery(
                            "SELECT lg_FAMILLE_SOURCE_ID FROM maj_rapide_reserve_ligne" + " WHERE maj_id = ?1")
                    .setParameter(1, nouvelle).getResultList();
            Set<String> s = new LinkedHashSet<>();
            for (Object o : sources) {
                s.add(texte(o));
            }
            Set<String> attendues = new LinkedHashSet<>();
            for (Object[] r : rows) {
                attendues.add(texte(r[2]));
                if (s.contains(texte(r[2]))) {
                    reprises.add(((Number) r[0]).longValue());
                } else {
                    ignorees.put(new JSONObject().put("reference", texte(r[9])).put("raison",
                            "Fiche R introuvable ou supprimée : non reprise."));
                }
            }
            /*
             * contre-verification Codex (7) : l'import cherche aussi par CIP ; une fiche R supprimee depuis l'echec ne
             * doit pas etre remplacee par une autre fiche de meme CIP, qui n'a jamais echoue
             */
            for (String autre : s) {
                if (!attendues.contains(autre)) {
                    em.createNativeQuery(
                            "DELETE FROM maj_rapide_reserve_ligne WHERE maj_id = ?1" + " AND lg_FAMILLE_SOURCE_ID = ?2")
                            .setParameter(1, nouvelle).setParameter(2, autre).executeUpdate();
                }
            }
            if (reprises.isEmpty()) {
                em.createNativeQuery("DELETE FROM maj_rapide_reserve WHERE id = ?1").setParameter(1, nouvelle)
                        .executeUpdate();
                return refus("Aucun échec n'a pu être repris.").put("ignorees", ignorees);
            }
            JSONArray dejaIgnorees = res.optJSONArray("ignorees");
            for (int i = 0; dejaIgnorees != null && i < dejaIgnorees.length(); i++) {
                ignorees.put(dejaIgnorees.get(i));
            }
            res.put("ignorees", ignorees);
        } else {
            Object motif = em.createNativeQuery("SELECT int_MOTIF_DEFAUT_ID FROM maj_rapide_reserve WHERE id = ?1")
                    .setParameter(1, majId).getSingleResult();
            nouvelle = creer(user, motif == null ? null : entier(motif)).getInt("id");
            for (Object[] r : rows) {
                int[] st = miseEnPlace.stockActuel(texte(r[1]), empl(user));
                boolean memes = st[0] == entier(r[3]) && st[1] == entier(r[4]);
                JSONObject in = new JSONObject().put("lg_FAMILLE_ID", texte(r[1])).put("rayonVu", st[0])
                        .put("reserveVu", st[1]).put("commentaire", texte(r[8]));
                if (r[7] != null) {
                    in.put("motifId", entier(r[7]));
                }
                if (memes && r[5] != null) {
                    in.put("rayon", entier(r[5]));
                }
                if (memes && r[6] != null) {
                    in.put("reserve", entier(r[6]));
                }
                JSONObject a = enregistrerLigne(user, nouvelle, in);
                if (a.optBoolean("success", false)) {
                    reprises.add(((Number) r[0]).longValue());
                } else {
                    ignorees.put(new JSONObject().put("reference", texte(r[1])).put("raison",
                            a.optString("msg", a.optString("message", "Refusé"))));
                }
            }
            if (reprises.isEmpty()) {
                em.createNativeQuery("DELETE FROM maj_rapide_reserve WHERE id = ?1").setParameter(1, nouvelle)
                        .executeUpdate();
                return refus("Aucun échec n'a pu être repris.").put("ignorees", ignorees);
            }
            res = new JSONObject().put("ignorees", ignorees);
        }
        /*
         * contre-verification Codex (6) : les lignes recopiees sont des echecs connus ; si la nouvelle MAJ est fermee
         * sans les valider, elles y restent en echec (reprenables) au lieu d'etre supprimees
         */
        em.createNativeQuery(
                "UPDATE maj_rapide_reserve_ligne SET dt_ECHEC = NOW() WHERE maj_id = ?1" + " AND statut = 'A_VALIDER'")
                .setParameter(1, nouvelle).executeUpdate();
        for (Long id : reprises) {
            em.createNativeQuery("UPDATE maj_rapide_reserve_ligne SET statut = 'REPRISE', str_ETAT ="
                    + " LEFT(CONCAT(COALESCE(str_ETAT, ''), ' · Repris dans la MAJ n° ', ?1), 255), dt_UPDATED = NOW()"
                    + " WHERE id = ?2 AND statut = 'ECHEC'").setParameter(1, nouvelle).setParameter(2, id)
                    .executeUpdate();
        }
        LOG.log(Level.INFO, "majRapide echecs repris maj={0} nouvelle={1} lignes={2} user={3}",
                new Object[] { majId, nouvelle, reprises.size(), user.getLgUSERID() });
        return res.put("success", true).put("id", nouvelle).put("type", texte(e[2])).put("repris", reprises.size())
                .put("restants", rows.size() - reprises.size());
    }

    /** Lignes a valider de la MAJ, pretes pour ReserveService.majRapide (majLigneId compris). */
    public List<JSONObject> lignesAValider(int majId, Set<String> familles) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = em.createNativeQuery("SELECT id, lg_FAMILLE_ID, int_RAYON_VU, int_RESERVE_VU,"
                + " int_RAYON, int_RESERVE, int_MOTIF_ID, str_COMMENTAIRE FROM maj_rapide_reserve_ligne"
                + " WHERE maj_id = ?1 AND statut = 'A_VALIDER' AND lg_FAMILLE_SOURCE_ID IS NULL"
                + " ORDER BY lg_FAMILLE_ID").setParameter(1, majId).getResultList();
        List<JSONObject> out = new ArrayList<>();
        for (Object[] r : rows) {
            if (familles != null && !familles.isEmpty() && !familles.contains(texte(r[1]))) {
                continue;
            }
            JSONObject l = new JSONObject().put("majLigneId", ((Number) r[0]).longValue())
                    .put("lg_FAMILLE_ID", texte(r[1])).put("rayonVu", entier(r[2])).put("reserveVu", entier(r[3]))
                    .put("motifId", r[6] == null ? 0 : entier(r[6])).put("commentaire", texte(r[7]));
            Integer rayon = entierOuNull(r[4]);
            Integer reserve = entierOuNull(r[5]);
            /* une seule valeur suffit, l'autre se deduit : on envoie celle que le serveur controlera */
            if (rayon != null) {
                l.put("rayon", rayon.intValue());
            }
            if (reserve != null) {
                l.put("reserve", reserve.intValue());
            }
            out.add(l);
        }
        return out;
    }

    /**
     * Apres une validation : refus notes sur leurs lignes. La MAJ reste en cours (on continue de scanner) : elle se
     * ferme par « Terminer la MAJ » ou « Annuler ».
     */
    public void apresValidation(int majId, JSONArray details) {
        for (int i = 0; details != null && i < details.length(); i++) {
            JSONObject d = details.getJSONObject(i);
            if (!d.optBoolean("success", false)) {
                String raison = d.optString("message", d.optString("msg", "Refusé"));
                /* une ligne sans saisie n'est pas un echec (rien a reprendre) : elle reste retiree a la sortie */
                em.createNativeQuery("UPDATE maj_rapide_reserve_ligne SET str_ETAT = ?1, dt_ECHEC = CASE WHEN"
                        + " int_RAYON IS NOT NULL OR int_RESERVE IS NOT NULL THEN NOW() ELSE dt_ECHEC END,"
                        + " dt_UPDATED = NOW() WHERE maj_id = ?2 AND lg_FAMILLE_ID = ?3 AND statut = 'A_VALIDER'")
                        .setParameter(1, raison.length() > 255 ? raison.substring(0, 255) : raison)
                        .setParameter(2, majId).setParameter(3, d.optString("lg_FAMILLE_ID", "")).executeUpdate();
            }
        }
    }

    /**
     * « Terminer la MAJ » : refusee tant qu'un produit reste a valider (le valider ou le retirer) ; une MAJ sans ligne
     * est supprimee, sinon elle passe a VALIDEE et ne se modifie plus.
     */
    public JSONObject terminer(TUser user, int majId) {
        String r = refusModification(user, entete(user, majId, true));
        if (r != null) {
            return refus(r);
        }
        int reste = entier(em
                .createNativeQuery(
                        "SELECT COUNT(*) FROM maj_rapide_reserve_ligne WHERE maj_id = ?1" + " AND statut = 'A_VALIDER'")
                .setParameter(1, majId).getSingleResult());
        if (reste > 0) {
            return refus(reste + " produit" + (reste > 1 ? "s restent" : " reste") + " à valider : validez-le"
                    + (reste > 1 ? "s" : "") + " ou retirez-le" + (reste > 1 ? "s" : "") + " avant de terminer.");
        }
        return abandonner(user, majId);
    }

    /** Controle avant validation (hors transaction des lignes). */
    public String refusValidation(TUser user, int majId) {
        return refusSaisieMaj(user, entete(user, majId, false));
    }

    // ------------------------------------------------------------------ inventaire et impression

    /** Produits distincts d'une ou plusieurs MAJ (toutes leurs lignes), dans l'ordre des MAJ. */
    public Set<String> produits(TUser user, List<Integer> majIds) {
        Set<String> ids = new LinkedHashSet<>();
        if (majIds == null || majIds.isEmpty()) {
            return ids;
        }
        @SuppressWarnings("unchecked")
        List<Object> rows = em.createNativeQuery("SELECT l.lg_FAMILLE_ID FROM maj_rapide_reserve_ligne l"
                + " JOIN maj_rapide_reserve m ON m.id = l.maj_id WHERE m.lg_EMPLACEMENT_ID = ?1 AND m.id IN ?2"
                + " ORDER BY m.id, l.id").setParameter(1, empl(user)).setParameter(2, majIds).getResultList();
        for (Object o : rows) {
            ids.add(texte(o));
        }
        return ids;
    }

    /** PDF d'une ou plusieurs MAJ : une section par MAJ, toutes ses lignes avec operateur, date et heure. */
    public byte[] pdf(TUser user, List<Integer> majIds, String officine) {
        List<TableauPdf.Section> sections = new ArrayList<>();
        for (Integer id : majIds) {
            JSONObject d = detail(user, id);
            if (!d.optBoolean("success", false)) {
                continue;
            }
            TableauPdf.Section s = new TableauPdf.Section();
            s.titre = "MAJ rapide n° " + id + " — " + libelleStatut(d.optString("statut")) + " — créée le "
                    + d.optString("dtCreation") + " par " + d.optString("operateur")
                    + (ANNULEE.equals(d.optString("statut"))
                            ? " — annulée le " + d.optString("dtAnnulation") + " par " + d.optString("annulePar") : "");
            s.entetes = new String[] { "CIP", "Désignation", "Rayon avant", "Réserve avant", "Rayon après",
                    "Réserve après", "Mouvement", "Qté", "Motif", "Commentaire", "État", "Opérateur", "Date et heure" };
            s.largeurs = new float[] { 6f, 20f, 5f, 5f, 5f, 5f, 8f, 4f, 11f, 11f, 7f, 9f, 8f };
            s.droite = new boolean[] { false, false, true, true, true, true, false, true, false, false, false, false,
                    false };
            s.lignes = new ArrayList<>();
            JSONArray lignes = d.getJSONArray("lignes");
            for (int i = lignes.length() - 1; i >= 0; i--) {
                JSONObject l = lignes.getJSONObject(i);
                s.lignes.add(new String[] { l.optString("cip"), l.optString("designation"),
                        String.valueOf(l.optInt("rayonVu")), String.valueOf(l.optInt("reserveVu")),
                        l.isNull("rayon") ? "" : String.valueOf(l.optInt("rayon")),
                        l.isNull("reserve") ? "" : String.valueOf(l.optInt("reserve")), l.optString("sens"),
                        l.isNull("qte") ? "" : String.valueOf(l.optInt("qte")), l.optString("motif"),
                        l.optString("commentaire"), libelleLigne(l.optString("statut")), l.optString("validePar"),
                        l.optString("dtValidation") });
            }
            sections.add(s);
        }
        TableauPdf.Edition e = new TableauPdf.Edition();
        e.officine = officine;
        e.titre = majIds.size() == 1 ? "MAJ rapide de la réserve n° " + majIds.get(0) : "MAJ rapides de la réserve";
        e.sousTitre = sections.size() + " MAJ";
        e.imprimePar = (user.getStrFIRSTNAME() == null ? "" : user.getStrFIRSTNAME()) + " "
                + (user.getStrLASTNAME() == null ? "" : user.getStrLASTNAME());
        return TableauPdf.genererSections(e, sections);
    }

    static String libelleStatut(String s) {
        return EN_COURS.equals(s) ? "en cours" : VALIDEE.equals(s) ? "validée" : ANNULEE.equals(s) ? "annulée" : s;
    }

    static String libelleLigne(String s) {
        return "A_VALIDER".equals(s) ? "à valider" : VALIDEE.equals(s) ? "validée"
                : ANNULEE.equals(s) ? "annulée" : ECHEC.equals(s) ? "échec" : REPRISE.equals(s) ? "échec repris" : s;
    }

    /** Nom de l'officine pour l'en-tete des editions. */
    public String officine() {
        try {
            dal.TOfficine o = em.find(dal.TOfficine.class, "1");
            return o == null ? "" : o.getStrNOMABREGE();
        } catch (Exception ex) {
            return "";
        }
    }
}
