package rest.service.impl.grossiste;

import dal.TFamille;
import dal.TFamilleGrossiste;
import dal.TGrossiste;
import dal.TUser;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Query;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.impl.journal.TraceLot;

/**
 * Plan du 03/12, point 5 : menu Grossiste, onglet « Mise à jour grossiste ». Selection de produits (filtres famille,
 * grossiste principal actuel, emplacement, recherche), puis changement de leur grossiste principal.
 * <p>
 * Le grossiste principal est t_famille.lg_GROSSISTE_ID ; il est lu par la suggestion (un produit est suggere chez son
 * grossiste principal, et ignore si sa fiche t_famille_grossiste chez ce grossiste est desactivee), par la commande
 * (code article de la fiche chez le grossiste de la commande) et par l'export d'une suggestion (jointure sur cette
 * fiche : un produit sans fiche en est absent). La bascule met donc a jour le grossiste principal ET garantit une fiche
 * active chez le nouveau grossiste (creee avec le meme code, ou reactivee).
 * <p>
 * Regles : {@link BasculeGrossiste}. Une seule transaction : tout ce qui est decide est ecrit, ou rien. Chaque produit
 * change est trace dans son journal (onglet « Historique » de la fiche : « Modification en lot (Mise à jour grossiste)
 * », grossiste avant → apres).
 */
@Stateless
public class MiseAJourGrossisteService {

    private static final Logger LOG = Logger.getLogger(MiseAJourGrossisteService.class.getName());
    static final String OPERATION = "Mise à jour grossiste";
    private static final int PAQUET = 1000;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /** Filtres de l'ecran ; « ALL » ou vide = pas de filtre. */
    public static final class Filtres {
        public String familleId;
        public String grossisteId;
        public String rayonId;
        public String recherche;

        public Filtres(String familleId, String grossisteId, String rayonId, String recherche) {
            this.familleId = familleId;
            this.grossisteId = grossisteId;
            this.rayonId = rayonId;
            this.recherche = recherche;
        }
    }

    static boolean actif(String v) {
        return StringUtils.isNotBlank(v) && !"ALL".equalsIgnoreCase(v.trim());
    }

    /** Produits actifs, hors produits detail (ils suivent leur parent). */
    private static String where(Filtres f) {
        StringBuilder w = new StringBuilder(
                " WHERE f.str_STATUT = 'enable' AND (f.bool_DECONDITIONNE IS NULL OR f.bool_DECONDITIONNE = 0)");
        if (actif(f.familleId)) {
            w.append(" AND f.lg_FAMILLEARTICLE_ID = :fam");
        }
        if (actif(f.grossisteId)) {
            w.append(" AND f.lg_GROSSISTE_ID = :gro");
        }
        if (actif(f.rayonId)) {
            w.append(" AND f.lg_ZONE_GEO_ID = :ray");
        }
        if (StringUtils.isNotBlank(f.recherche)) {
            w.append(" AND (f.int_CIP LIKE :s OR f.str_NAME LIKE :s OR f.int_EAN13 LIKE :s)");
        }
        return w.toString();
    }

    private static void parametres(Query q, Filtres f) {
        if (actif(f.familleId)) {
            q.setParameter("fam", f.familleId.trim());
        }
        if (actif(f.grossisteId)) {
            q.setParameter("gro", f.grossisteId.trim());
        }
        if (actif(f.rayonId)) {
            q.setParameter("ray", f.rayonId.trim());
        }
        if (StringUtils.isNotBlank(f.recherche)) {
            q.setParameter("s", "%" + f.recherche.trim() + "%");
        }
    }

    private static String texte(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    /** Liste paginee : produit, famille, grossiste principal actuel et son code chez lui, emplacement. */
    @SuppressWarnings("unchecked")
    public JSONObject lister(Filtres filtres, int start, int limit) {
        JSONArray data = new JSONArray();
        String w = where(filtres);
        Query q = em.createNativeQuery(
                "SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_NAME, fa.str_LIBELLE AS famille, g.str_LIBELLE AS grossiste,"
                        + " f.lg_GROSSISTE_ID, z.str_LIBELLEE, (SELECT MIN(fg.str_CODE_ARTICLE) FROM t_famille_grossiste fg"
                        + " WHERE fg.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND fg.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID"
                        + " AND fg.str_STATUT = 'enable') FROM t_famille f"
                        + " LEFT JOIN t_famillearticle fa ON fa.lg_FAMILLEARTICLE_ID = f.lg_FAMILLEARTICLE_ID"
                        + " LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID"
                        + " LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID" + w
                        + " ORDER BY f.str_NAME, f.lg_FAMILLE_ID");
        parametres(q, filtres);
        if (limit > 0) {
            q.setFirstResult(Math.max(0, start));
            q.setMaxResults(limit);
        }
        for (Object[] r : (List<Object[]>) q.getResultList()) {
            data.put(new JSONObject().put("id", texte(r[0])).put("cip", texte(r[1])).put("nom", texte(r[2]))
                    .put("famille", texte(r[3])).put("grossiste", texte(r[4])).put("grossisteId", texte(r[5]))
                    .put("rayon", texte(r[6])).put("code", texte(r[7])));
        }
        Query c = em.createNativeQuery("SELECT COUNT(*) FROM t_famille f" + w);
        parametres(c, filtres);
        return new JSONObject().put("success", true).put("total", ((Number) c.getSingleResult()).longValue())
                .put("data", data);
    }

    @SuppressWarnings("unchecked")
    List<String> idsFiltres(Filtres filtres) {
        Query q = em.createNativeQuery(
                "SELECT f.lg_FAMILLE_ID FROM t_famille f" + where(filtres) + " ORDER BY f.str_NAME, f.lg_FAMILLE_ID");
        parametres(q, filtres);
        List<String> ids = new ArrayList<>();
        for (Object o : q.getResultList()) {
            ids.add(String.valueOf(o));
        }
        return ids;
    }

    private static <T> List<List<T>> paquets(List<T> l) {
        List<List<T>> p = new ArrayList<>();
        for (int i = 0; i < l.size(); i += PAQUET) {
            p.add(l.subList(i, Math.min(l.size(), i + PAQUET)));
        }
        return p;
    }

    /**
     * Change le grossiste principal des produits choisis.
     *
     * @param tous
     *            vrai : tout le resultat des filtres, sauf les produits decoches (exclus) ; faux : les produits ids
     */
    public JSONObject appliquer(String grossisteId, boolean tous, Filtres filtres, List<String> ids,
            List<String> exclus, TUser u) {
        return appliquer(grossisteId, tous, filtres, ids, exclus, u, OPERATION);
    }

    /**
     * Meme bascule, avec le libelle de l'operation inscrit dans la trace de chaque fiche (la MAJ selective de la fiche
     * article garde le sien, « Mise à jour des articles »).
     */
    @SuppressWarnings("unchecked")
    public JSONObject appliquer(String grossisteId, boolean tous, Filtres filtres, List<String> ids,
            List<String> exclus, TUser u, String operation) {
        TGrossiste cible = StringUtils.isBlank(grossisteId) ? null : em.find(TGrossiste.class, grossisteId.trim());
        if (cible == null || !BasculeGrossiste.STATUT_ACTIF.equals(cible.getStrSTATUT())) {
            return new JSONObject().put("success", false).put("msg", "Choisissez un grossiste actif.");
        }
        List<String> demandes = new ArrayList<>(tous ? idsFiltres(filtres) : (ids == null ? new ArrayList<>() : ids));
        if (tous && exclus != null) {
            demandes.removeAll(exclus);
        }
        if (demandes.isEmpty()) {
            return new JSONObject().put("success", false).put("msg", "Aucun produit choisi.");
        }
        List<String> distincts = new ArrayList<>(new java.util.LinkedHashSet<>(demandes));

        /* lecture : produits demandes, leurs details, fiches chez le nouveau grossiste, codes deja pris chez lui */
        Map<String, BasculeGrossiste.Produit> produits = new HashMap<>();
        Map<String, int[]> prix = new HashMap<>();
        Map<String, String> grossisteAvant = new HashMap<>();
        for (List<String> p : paquets(distincts)) {
            for (Object[] r : (List<Object[]>) em.createNativeQuery("SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_NAME,"
                    + " f.str_STATUT, f.lg_GROSSISTE_ID, f.int_PRICE, f.int_PAF, g.str_LIBELLE FROM t_famille f"
                    + " LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID"
                    + " WHERE f.lg_FAMILLE_ID IN ?1").setParameter(1, p).getResultList()) {
                grossisteAvant.put(texte(r[0]), texte(r[7]));
                produits.put(texte(r[0]), new BasculeGrossiste.Produit(texte(r[0]), texte(r[1]), texte(r[2]),
                        texte(r[3]), r[4] == null ? null : texte(r[4])));
                prix.put(texte(r[0]), new int[] { entier(r[5]), entier(r[6]) });
            }
            for (Object[] r : (List<Object[]>) em.createNativeQuery("SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_NAME,"
                    + " f.str_STATUT, f.lg_GROSSISTE_ID, f.int_PRICE, f.int_PAF, f.lg_FAMILLE_PARENT_ID FROM t_famille f"
                    + " WHERE f.lg_FAMILLE_PARENT_ID IN ?1 AND f.bool_DECONDITIONNE = 1 AND f.str_STATUT = 'enable'"
                    + " ORDER BY f.lg_FAMILLE_ID").setParameter(1, p).getResultList()) {
                BasculeGrossiste.Produit parent = produits.get(texte(r[7]));
                if (parent != null && !parent.id.equals(texte(r[0]))) {
                    parent.details.add(new BasculeGrossiste.Produit(texte(r[0]), texte(r[1]), texte(r[2]), texte(r[3]),
                            r[4] == null ? null : texte(r[4])));
                    prix.put(texte(r[0]), new int[] { entier(r[5]), entier(r[6]) });
                }
            }
        }
        Map<String, BasculeGrossiste.Produit> lus = new LinkedHashMap<>(produits);
        produits.values().forEach(p -> p.details.forEach(d -> lus.put(d.id, d)));
        List<String> tousIds = new ArrayList<>(lus.keySet());
        Map<String, BasculeGrossiste.Fiche> fiches = new HashMap<>();
        for (List<String> p : paquets(tousIds)) {
            /* fiche active d'abord : c'est elle qui sert (un produit peut avoir plusieurs lignes chez un grossiste) */
            for (Object[] r : (List<Object[]>) em
                    .createNativeQuery("SELECT fg.lg_FAMILLE_GROSSISTE_ID,"
                            + " fg.lg_FAMILLE_ID, fg.str_CODE_ARTICLE, fg.str_STATUT FROM t_famille_grossiste fg"
                            + " WHERE fg.lg_GROSSISTE_ID = ?1 AND fg.lg_FAMILLE_ID IN ?2"
                            + " ORDER BY (fg.str_STATUT = 'enable') DESC, fg.dt_CREATED, fg.lg_FAMILLE_GROSSISTE_ID")
                    .setParameter(1, cible.getLgGROSSISTEID()).setParameter(2, p).getResultList()) {
                fiches.putIfAbsent(texte(r[1]), new BasculeGrossiste.Fiche(texte(r[0]), texte(r[1]),
                        r[2] == null ? null : texte(r[2]), texte(r[3])));
            }
        }
        /* codes que la bascule peut utiliser : celui de la fiche existante, sinon le CIP */
        java.util.Set<String> codes = new java.util.LinkedHashSet<>();
        for (BasculeGrossiste.Produit p : lus.values()) {
            BasculeGrossiste.Fiche f = fiches.get(p.id);
            String code = f != null && StringUtils.isNotBlank(f.code) ? f.code.trim() : StringUtils.trimToEmpty(p.cip);
            if (!code.isEmpty()) {
                codes.add(code);
            }
        }
        Map<String, Map<String, String>> codesActifs = new HashMap<>();
        for (List<String> p : paquets(new ArrayList<>(codes))) {
            for (Object[] r : (List<Object[]>) em
                    .createNativeQuery("SELECT fg.str_CODE_ARTICLE, f.lg_FAMILLE_ID,"
                            + " f.int_CIP, f.str_NAME FROM t_famille_grossiste fg JOIN t_famille f"
                            + " ON f.lg_FAMILLE_ID = fg.lg_FAMILLE_ID WHERE fg.lg_GROSSISTE_ID = ?1"
                            + " AND fg.str_STATUT = 'enable' AND f.str_STATUT = 'enable' AND fg.str_CODE_ARTICLE IN ?2")
                    .setParameter(1, cible.getLgGROSSISTEID()).setParameter(2, p).getResultList()) {
                codesActifs.computeIfAbsent(texte(r[0]).trim(), k -> new LinkedHashMap<>()).put(texte(r[1]),
                        (texte(r[2]) + " " + texte(r[3])).trim());
            }
        }

        List<BasculeGrossiste.Decision> decisions = BasculeGrossiste.decider(distincts, produits,
                cible.getLgGROSSISTEID(), fiches, codesActifs, cible.getStrLIBELLE());

        /* ecriture */
        List<BasculeGrossiste.Decision> aEcrire = new ArrayList<>();
        for (BasculeGrossiste.Decision d : decisions) {
            if (d.change()) {
                aEcrire.add(d);
                aEcrire.addAll(d.details);
            }
        }
        List<String> modifies = new ArrayList<>();
        aEcrire.forEach(d -> modifies.add(d.id));
        List<TraceLot.Colonne> suivies = TraceLot.colonnes(TraceLot.GROSSISTE);
        Map<String, TraceLot.Photo> avant = TraceLot.lire(em, modifies, suivies);
        Date maintenant = new Date();
        for (BasculeGrossiste.Decision d : aEcrire) {
            if (d.issue == BasculeGrossiste.Issue.FICHE_CREEE) {
                TFamilleGrossiste fg = new TFamilleGrossiste(UUID.randomUUID().toString());
                fg.setLgFAMILLEID(em.getReference(TFamille.class, d.id));
                fg.setLgGROSSISTEID(cible);
                fg.setStrCODEARTICLE(d.code);
                int[] pv = prix.getOrDefault(d.id, new int[] { 0, 0 });
                fg.setIntPRICE(pv[0]);
                fg.setIntPAF(pv[1]);
                fg.setStrSTATUT(BasculeGrossiste.STATUT_ACTIF);
                fg.setDtCREATED(maintenant);
                fg.setDtUPDATED(maintenant);
                em.persist(fg);
            } else if (d.issue == BasculeGrossiste.Issue.FICHE_REACTIVEE) {
                em.createNativeQuery("UPDATE t_famille_grossiste SET str_STATUT = 'enable', str_CODE_ARTICLE = ?1,"
                        + " dt_UPDATED = NOW() WHERE lg_FAMILLE_GROSSISTE_ID = ?2").setParameter(1, d.code)
                        .setParameter(2, d.fiche.id).executeUpdate();
            }
        }
        em.flush();
        int changes = 0;
        for (List<String> p : paquets(modifies)) {
            changes += em
                    .createNativeQuery("UPDATE t_famille SET lg_GROSSISTE_ID = ?1, dt_UPDATED = NOW()"
                            + " WHERE lg_FAMILLE_ID IN ?2")
                    .setParameter(1, cible.getLgGROSSISTEID()).setParameter(2, p).executeUpdate();
        }
        int traces = TraceLot.ecrire(em, u, operation, avant, TraceLot.lire(em, modifies, suivies));

        BasculeGrossiste.Bilan b = BasculeGrossiste.bilan(decisions);
        JSONArray lignes = new JSONArray();
        for (BasculeGrossiste.Decision d : decisions) {
            String resultat = d.issue.succes ? "Succès" : d.issue == BasculeGrossiste.Issue.DEJA ? "Ignoré" : "Échec";
            String detail;
            switch (d.issue) {
            case FICHE_CREEE:
                detail = "Fiche créée chez " + cible.getStrLIBELLE() + " (code " + d.code + ")";
                break;
            case FICHE_REACTIVEE:
                detail = "Fiche réactivée chez " + cible.getStrLIBELLE() + " (code " + d.code + ")";
                break;
            case FICHE_EXISTANTE:
                detail = "Fiche existante chez " + cible.getStrLIBELLE() + " (code " + d.code + ")";
                break;
            default:
                detail = d.motif;
            }
            if (d.change() && !d.details.isEmpty()) {
                detail += ", " + d.details.size() + " produit(s) détail suivi(s)";
            }
            lignes.put(new JSONObject().put("id", d.id).put("cip", d.produit == null ? "" : d.produit.cip)
                    .put("nom", d.produit == null ? "" : d.produit.nom)
                    .put("avant", StringUtils.defaultString(grossisteAvant.get(d.id))).put("resultat", resultat)
                    .put("detail", StringUtils.defaultString(detail)));
        }
        LOG.log(Level.INFO, "Mise a jour grossiste : {0} demandes, {1} succes, {2} echecs, {3} ignores",
                new Object[] { b.demandes, b.succes, b.echecs, b.ignores });
        return new JSONObject().put("success", true).put("grossiste", cible.getStrLIBELLE()).put("demandes", b.demandes)
                .put("succes", b.succes).put("echecs", b.echecs).put("ignores", b.ignores)
                .put("fichesCreees", b.fichesCreees).put("fichesReactivees", b.fichesReactivees)
                .put("details", b.details).put("produitsModifies", changes).put("traces", traces).put("lignes", lignes);
    }

    private static int entier(Object o) {
        return o == null ? 0 : ((Number) o).intValue();
    }
}
