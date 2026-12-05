package rest.service.impl;

import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.Tuple;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import util.contreindication.ContreIndications;

/**
 * Contre-indications a la vente (demande du 05/12/2026) : le dossier du client (terrains et allergies coches,
 * t_client_terrain) croise avec les produits de la vente selon les regles de l'officine (t_contre_indication_regle).
 * <ul>
 * <li>Mode A ({@value #MODE} = A, par defaut) : alertes seulement, aucune trace.</li>
 * <li>Mode B : une contre-indication absolue non levee empeche la cloture (ecran et serveur) ; la levee, reservee au
 * droit {@value #PRIVILEGE_LEVER}, est tracee une seule fois par vente x client x produit x regle.</li>
 * <li>Vente sans client, ou client sans terrain : aucun controle.</li>
 * </ul>
 * Seuls des identifiants du client sont lus (jamais son nom) ; rien du dossier n'est journalise.
 */
@Stateless
public class ContreIndicationService {

    private static final Logger LOG = Logger.getLogger(ContreIndicationService.class.getName());
    public static final String MODE = "KEY_CONTRE_INDICATION_MODE";
    public static final String PRIVILEGE_LEVER = "P_CONTRE_INDICATION_LEVER";
    public static final String PRIVILEGE_REGLES = "P_CONTRE_INDICATION_REGLES";
    public static final String CODE_REFUS = "CONTRE_INDICATION";
    static final int MAX_LIBELLE = 80, MAX_CIBLE = 1000, MAX_EXCLURE = 500, MAX_MESSAGE = 500, MAX_SOURCE = 200;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    /* ================================================================== vente */

    /** Le client controle : celui donne par l'ecran, sinon celui de la vente. */
    @SuppressWarnings("unchecked")
    String clientDe(String venteId, String clientId) {
        if (StringUtils.isNotBlank(clientId)) {
            return clientId.trim();
        }
        if (StringUtils.isBlank(venteId)) {
            return null;
        }
        List<Object> r = em
                .createNativeQuery("SELECT lg_CLIENT_ID FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = ?1")
                .setParameter(1, venteId).getResultList();
        return r.isEmpty() || r.get(0) == null ? null : StringUtils.trimToNull(String.valueOf(r.get(0)));
    }

    /**
     * Alertes de la vente pour son client : {success, mode, alertes[] (levee, bloquante), bloquantes, peutLever}. Sans
     * client ou sans terrain : alertes vides, sans lire les regles.
     */
    public JSONObject alertesVente(String venteId, String clientId, boolean peutLever) {
        String mode = mode();
        Calcul c = calculer(venteId, clientDe(venteId, clientId), mode);
        return new JSONObject().put("success", true).put("mode", mode).put("alertes", new JSONArray(c.alertes))
                .put("bloquantes", c.bloquantes.size()).put("peutLever", peutLever && !c.bloquantes.isEmpty());
    }

    /**
     * Refus de cloture (mode B) : null si la vente peut se terminer, sinon la reponse a renvoyer a l'ecran ({codeError:
     * CONTRE_INDICATION}).
     */
    public JSONObject refusCloture(String venteId, String clientId) {
        String mode = mode();
        if (!ContreIndications.MODE_BLOQUER.equals(mode) || StringUtils.isBlank(venteId)) {
            return null;
        }
        Calcul c = calculer(venteId, clientDe(venteId, clientId), mode);
        if (c.bloquantes.isEmpty()) {
            return null;
        }
        JSONObject premiere = c.bloquantes.get(0);
        String msg = c.bloquantes.size() == 1
                ? "Contre-indication non levée : " + premiere.getString("nom") + " (" + premiere.getString("terrain")
                        + "). La vente ne peut pas se terminer."
                : c.bloquantes.size() + " contre-indications non levées. La vente ne peut pas se terminer.";
        return new JSONObject().put("success", false).put("codeError", CODE_REFUS).put("msg", msg).put("mode", mode)
                .put("alertes", new JSONArray(c.alertes)).put("bloquantes", c.bloquantes.size());
    }

    /**
     * Levee d'une contre-indication absolue (mode B), par un utilisateur qui a le droit (verifie par la ressource).
     * L'alerte doit exister et etre bloquante pour ce client et ce produit ; une seconde levee ne cree pas de seconde
     * trace. Rend les alertes recalculees.
     */
    public JSONObject lever(String venteId, String clientId, String familleId, String regleId, String userId) {
        String mode = mode();
        if (!ContreIndications.MODE_BLOQUER.equals(mode)) {
            return refus("Les contre-indications ne bloquent pas la vente (paramètre " + MODE + " = A).");
        }
        String client = clientDe(venteId, clientId);
        Calcul c = calculer(venteId, client, mode);
        JSONObject cible = null;
        for (JSONObject a : c.alertes) {
            if (a.getString("produitId").equals(familleId) && a.getString("regleId").equals(regleId)
                    && a.getBoolean("bloquante")) {
                cible = a;
            }
        }
        if (cible == null) {
            return refus("Cette contre-indication ne concerne plus la vente.");
        }
        if (!cible.getBoolean("levee")) {
            em.createNativeQuery("INSERT IGNORE INTO t_contre_indication_levee (lg_LEVEE_ID, lg_PREENREGISTREMENT_ID,"
                    + " lg_CLIENT_ID, lg_FAMILLE_ID, lg_REGLE_ID, lg_USER_ID, dt_CREATED)"
                    + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)").setParameter(1, UUID.randomUUID().toString())
                    .setParameter(2, venteId).setParameter(3, client).setParameter(4, familleId)
                    .setParameter(5, regleId).setParameter(6, userId).setParameter(7, new Date()).executeUpdate();
            LOG.log(Level.INFO, "Contre-indication levee : vente {0}, regle {1}", new Object[] { venteId, regleId });
        }
        return alertesVente(venteId, client, true).put("message", "Contre-indication levée.");
    }

    static final class Calcul {
        final List<JSONObject> alertes;
        final List<JSONObject> bloquantes;

        Calcul(List<JSONObject> alertes, List<JSONObject> bloquantes) {
            this.alertes = alertes;
            this.bloquantes = bloquantes;
        }
    }

    @SuppressWarnings("unchecked")
    Calcul calculer(String venteId, String clientId, String mode) {
        if (StringUtils.isBlank(venteId) || StringUtils.isBlank(clientId)) {
            return new Calcul(new ArrayList<>(), new ArrayList<>());
        }
        Set<String> terrains = new HashSet<>((List<String>) em
                .createNativeQuery("SELECT ct.lg_TERRAIN_ID FROM t_client_terrain ct JOIN t_terrain_clinique t"
                        + " ON t.lg_TERRAIN_ID = ct.lg_TERRAIN_ID AND t.bool_ACTIF = 1 WHERE ct.lg_CLIENT_ID = ?1")
                .setParameter(1, clientId).getResultList());
        if (terrains.isEmpty()) {
            return new Calcul(new ArrayList<>(), new ArrayList<>());
        }
        List<ContreIndications.Regle> regles = regles(terrains);
        if (regles.isEmpty()) {
            return new Calcul(new ArrayList<>(), new ArrayList<>());
        }
        List<Tuple> lignes = em.createNativeQuery("SELECT f.lg_FAMILLE_ID AS id, f.str_NAME AS nom,"
                + " (SELECT GROUP_CONCAT(fd.lg_DCI_ID) FROM t_famille_dci fd WHERE fd.lg_FAMILLE_ID = f.lg_FAMILLE_ID) AS dcis"
                + " FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
                + " WHERE d.lg_PREENREGISTREMENT_ID = ?1 GROUP BY f.lg_FAMILLE_ID, f.str_NAME ORDER BY MIN(d.dt_CREATED)",
                Tuple.class).setParameter(1, venteId).getResultList();
        List<ContreIndications.Produit> produits = new ArrayList<>();
        for (Tuple t : lignes) {
            Object dcis = t.get("dcis");
            produits.add(new ContreIndications.Produit(t.get("id", String.class), t.get("nom", String.class),
                    ContreIndications.liste(dcis == null ? null : String.valueOf(dcis))));
        }
        List<JSONObject> alertes = ContreIndications.alertes(regles, terrains, produits, mode);
        Set<String> levees = new HashSet<>();
        if (!alertes.isEmpty()) {
            for (Object[] l : (List<Object[]>) em.createNativeQuery("SELECT lg_FAMILLE_ID, lg_REGLE_ID"
                    + " FROM t_contre_indication_levee WHERE lg_PREENREGISTREMENT_ID = ?1 AND lg_CLIENT_ID = ?2")
                    .setParameter(1, venteId).setParameter(2, clientId).getResultList()) {
                levees.add(ContreIndications.cleLevee((String) l[0], (String) l[1]));
            }
        }
        return new Calcul(alertes, ContreIndications.bloquantesNonLevees(alertes, levees));
    }

    @SuppressWarnings("unchecked")
    private List<ContreIndications.Regle> regles(Set<String> terrains) {
        List<ContreIndications.Regle> out = new ArrayList<>();
        List<String> ids = new ArrayList<>(terrains);
        StringBuilder in = new StringBuilder();
        for (int i = 0; i < ids.size(); i++) {
            in.append(i == 0 ? "" : ", ").append('?').append(i + 1);
        }
        javax.persistence.Query q = em.createNativeQuery(
                SELECT_REGLE + " WHERE r.bool_ACTIF = 1 AND r.lg_TERRAIN_ID IN (" + in + ")", Tuple.class);
        for (int i = 0; i < ids.size(); i++) {
            q.setParameter(i + 1, ids.get(i));
        }
        for (Tuple t : (List<Tuple>) q.getResultList()) {
            out.add(regle(t));
        }
        return out;
    }

    private static final String SELECT_REGLE = "SELECT r.lg_REGLE_ID AS id, r.lg_TERRAIN_ID AS terrainId,"
            + " t.str_LIBELLE AS terrain, t.str_CATEGORIE AS categorie, t.bool_ACTIF AS terrainActif,"
            + " r.str_TYPE_CIBLE AS typeCible, r.str_CIBLE AS cible, r.str_EXCLURE AS exclure,"
            + " r.str_LIBELLE AS libelle, r.int_GRAVITE AS gravite, r.str_MESSAGE AS message,"
            + " r.str_CONDUITE AS conduite, r.str_SOURCE AS source, r.bool_ACTIF AS actif, r.bool_A_RELIRE AS aRelire,"
            + " r.dt_UPDATED AS modifieLe,"
            + " (SELECT COUNT(*) FROM t_contre_indication_levee l WHERE l.lg_REGLE_ID = r.lg_REGLE_ID) AS levees"
            + " FROM t_contre_indication_regle r JOIN t_terrain_clinique t ON t.lg_TERRAIN_ID = r.lg_TERRAIN_ID";

    private static ContreIndications.Regle regle(Tuple t) {
        return new ContreIndications.Regle(t.get("id", String.class), t.get("terrainId", String.class),
                t.get("terrain", String.class), t.get("typeCible", String.class), t.get("cible", String.class),
                t.get("exclure", String.class), t.get("libelle", String.class), entier(t.get("gravite")),
                t.get("message", String.class), t.get("conduite", String.class),
                TerrainCliniqueService.vrai(t.get("actif")), TerrainCliniqueService.vrai(t.get("aRelire")));
    }

    /* ================================================================== regles (menu) */

    /** Toutes les regles (actives d'abord), avec le nombre de levees tracees ; et le mode en vigueur. */
    @SuppressWarnings("unchecked")
    public JSONObject lister() {
        JSONArray data = new JSONArray();
        for (Tuple t : (List<Tuple>) em.createNativeQuery(
                SELECT_REGLE
                        + " ORDER BY r.bool_ACTIF DESC, t.int_ORDRE, t.str_LIBELLE, r.int_GRAVITE DESC, r.str_LIBELLE",
                Tuple.class).getResultList()) {
            ContreIndications.Regle r = regle(t);
            Object modifie = t.get("modifieLe");
            data.put(new JSONObject().put("id", r.id).put("terrainId", r.terrainId).put("terrain", r.terrain)
                    .put("categorie", TerrainCliniqueService.categorie(t.get("categorie", String.class)))
                    .put("typeCible", r.typeCible).put("cible", r.cible).put("exclure", r.exclure)
                    .put("libelle", r.libelle).put("gravite", r.gravite)
                    .put("niveau", ContreIndications.niveau(r.gravite)).put("message", r.message)
                    .put("conduite", StringUtils.defaultString(r.conduite))
                    .put("source", StringUtils.defaultString(t.get("source", String.class))).put("actif", r.actif)
                    .put("aRelire", r.aRelire).put("levees", entier(t.get("levees")))
                    .put("modifieLe", modifie instanceof Date ? ((Date) modifie).getTime() : JSONObject.NULL));
        }
        return new JSONObject().put("success", true).put("mode", mode()).put("total", data.length()).put("data", data);
    }

    /** Controle d'une saisie de regle ; null si elle est valable. */
    static String valider(JSONObject q) {
        String type = ContreIndications.typeCible(q.optString("typeCible", "MOT"));
        String cible = StringUtils.trimToEmpty(q.optString("cible", ""));
        if (StringUtils.isBlank(q.optString("terrainId", ""))) {
            return "Choisissez le terrain ou l'allergie.";
        }
        if (cible.isEmpty() || (ContreIndications.MOT.equals(type)
                && ContreIndications.liste(cible).stream().allMatch(m -> ContreIndications.mots(m).isEmpty()))) {
            return ContreIndications.MOT.equals(type) ? "Saisissez au moins un mot du nom des produits visés."
                    : ContreIndications.DCI.equals(type) ? "Choisissez la DCI visée." : "Choisissez l'article visé.";
        }
        if (cible.length() > MAX_CIBLE) {
            return "Les mots visés font " + MAX_CIBLE + " caractères au plus.";
        }
        if (q.optString("exclure", "").trim().length() > MAX_EXCLURE) {
            return "Les mots exclus font " + MAX_EXCLURE + " caractères au plus.";
        }
        String libelle = StringUtils.normalizeSpace(q.optString("libelle", ""));
        if (libelle.isEmpty()) {
            return "Le nom de la cible (ex. « AINS ») est obligatoire.";
        }
        if (libelle.length() > MAX_LIBELLE) {
            return "Le nom de la cible fait " + MAX_LIBELLE + " caractères au plus.";
        }
        int g = q.optInt("gravite", 0);
        if (g < ContreIndications.PRECAUTION || g > ContreIndications.ABSOLUE) {
            return "Choisissez la gravité.";
        }
        String message = StringUtils.normalizeSpace(q.optString("message", ""));
        if (message.isEmpty()) {
            return "Le message affiché à la vente est obligatoire.";
        }
        if (message.length() > MAX_MESSAGE || q.optString("conduite", "").trim().length() > MAX_MESSAGE) {
            return "Le message et la conduite à tenir font " + MAX_MESSAGE + " caractères au plus.";
        }
        if (q.optString("source", "").trim().length() > MAX_SOURCE) {
            return "La source fait " + MAX_SOURCE + " caractères au plus.";
        }
        return null;
    }

    /**
     * Cree (id vide) ou modifie une regle. Enregistrer une regle la tient pour relue (bool_A_RELIRE = 0) sauf demande
     * contraire.
     */
    @SuppressWarnings("unchecked")
    public JSONObject enregistrer(JSONObject q, String userId) {
        String motif = valider(q);
        if (motif != null) {
            return refus(motif);
        }
        String id = StringUtils.trimToNull(q.optString("id", null));
        String type = ContreIndications.typeCible(q.optString("typeCible", "MOT"));
        String cible = StringUtils.trimToEmpty(q.optString("cible", ""));
        try {
            List<Object> terrain = em
                    .createNativeQuery("SELECT lg_TERRAIN_ID FROM t_terrain_clinique WHERE lg_TERRAIN_ID = ?1")
                    .setParameter(1, q.optString("terrainId").trim()).getResultList();
            if (terrain.isEmpty()) {
                return refus("Terrain ou allergie inconnu.");
            }
            if (ContreIndications.DCI.equals(type)
                    && ((Number) em.createNativeQuery("SELECT COUNT(*) FROM t_dci WHERE lg_DCI_ID = ?1")
                            .setParameter(1, cible).getSingleResult()).intValue() == 0) {
                return refus("DCI inconnue.");
            }
            if (ContreIndications.ARTICLE.equals(type)
                    && ((Number) em.createNativeQuery("SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID = ?1")
                            .setParameter(1, cible).getSingleResult()).intValue() == 0) {
                return refus("Article inconnu.");
            }
            Object[] v = { q.optString("terrainId").trim(), type,
                    ContreIndications.MOT.equals(type) ? String.join(", ", ContreIndications.liste(cible)) : cible,
                    StringUtils.trimToNull(String.join(", ", ContreIndications.liste(q.optString("exclure", "")))),
                    StringUtils.normalizeSpace(q.optString("libelle")), q.getInt("gravite"),
                    StringUtils.normalizeSpace(q.optString("message")),
                    StringUtils.trimToNull(StringUtils.normalizeSpace(q.optString("conduite", ""))),
                    StringUtils.trimToNull(StringUtils.normalizeSpace(q.optString("source", ""))),
                    q.optBoolean("actif", true) ? 1 : 0, q.optBoolean("aRelire", false) ? 1 : 0, userId, new Date() };
            javax.persistence.Query u;
            if (id == null) {
                id = UUID.randomUUID().toString();
                u = em.createNativeQuery("INSERT INTO t_contre_indication_regle (lg_TERRAIN_ID, str_TYPE_CIBLE,"
                        + " str_CIBLE, str_EXCLURE, str_LIBELLE, int_GRAVITE, str_MESSAGE, str_CONDUITE, str_SOURCE,"
                        + " bool_ACTIF, bool_A_RELIRE, lg_USER_ID, dt_CREATED, lg_REGLE_ID)"
                        + " VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)");
            } else {
                u = em.createNativeQuery("UPDATE t_contre_indication_regle SET lg_TERRAIN_ID = ?1,"
                        + " str_TYPE_CIBLE = ?2, str_CIBLE = ?3, str_EXCLURE = ?4, str_LIBELLE = ?5, int_GRAVITE = ?6,"
                        + " str_MESSAGE = ?7, str_CONDUITE = ?8, str_SOURCE = ?9, bool_ACTIF = ?10,"
                        + " bool_A_RELIRE = ?11, lg_USER_ID = ?12, dt_UPDATED = ?13 WHERE lg_REGLE_ID = ?14");
            }
            for (int i = 0; i < v.length; i++) {
                u.setParameter(i + 1, v[i]);
            }
            u.setParameter(14, id);
            if (u.executeUpdate() == 0) {
                return refus("Règle inconnue.");
            }
            return new JSONObject().put("success", true).put("id", id).put("message", "Règle enregistrée.");
        } catch (RuntimeException e) {
            LOG.log(Level.SEVERE, "regle de contre-indication", e);
            return refus("La règle n'a pas pu être enregistrée.");
        }
    }

    /** Active ou desactive une regle (jamais supprimee : les levees tracees la gardent). */
    public JSONObject activer(String id, boolean actif, String userId) {
        int n = em
                .createNativeQuery("UPDATE t_contre_indication_regle SET bool_ACTIF = ?1, lg_USER_ID = ?2,"
                        + " dt_UPDATED = ?3 WHERE lg_REGLE_ID = ?4")
                .setParameter(1, actif ? 1 : 0).setParameter(2, userId).setParameter(3, new Date()).setParameter(4, id)
                .executeUpdate();
        return n == 0 ? refus("Règle inconnue.")
                : new JSONObject().put("success", true).put("message", actif ? "Règle activée." : "Règle désactivée.");
    }

    /** Produits du rayon que vise une saisie de regle (aide de l'ecran de gestion) : 30 au plus. */
    @SuppressWarnings("unchecked")
    public JSONObject apercu(JSONObject q) {
        String type = ContreIndications.typeCible(q.optString("typeCible", "MOT"));
        ContreIndications.Regle r = new ContreIndications.Regle("apercu", "", "", type, q.optString("cible", ""),
                q.optString("exclure", ""), "", 1, "", "", true, false);
        List<String> mots = ContreIndications.MOT.equals(type)
                ? new ArrayList<>(new LinkedHashSet<>(ContreIndications.liste(q.optString("cible", ""))))
                : new ArrayList<>();
        JSONArray data = new JSONArray();
        int total = 0;
        if (ContreIndications.MOT.equals(type) && !mots.isEmpty()) {
            StringBuilder w = new StringBuilder();
            Map<Integer, String> p = new HashMap<>();
            for (int i = 0; i < mots.size() && i < 40; i++) {
                List<String> m = ContreIndications.mots(mots.get(i));
                if (m.isEmpty()) {
                    continue;
                }
                p.put(p.size() + 1, "%" + m.get(0) + "%");
                w.append(w.length() == 0 ? "" : " OR ").append("f.str_NAME LIKE ?").append(p.size());
            }
            if (w.length() == 0) {
                return new JSONObject().put("success", true).put("total", 0).put("data", data);
            }
            javax.persistence.Query qq = em.createNativeQuery("SELECT f.lg_FAMILLE_ID, f.str_NAME FROM t_famille f"
                    + " WHERE f.str_STATUT = 'enable' AND (" + w + ") ORDER BY f.str_NAME LIMIT 2000");
            p.forEach(qq::setParameter);
            for (Object[] l : (List<Object[]>) qq.getResultList()) {
                if (ContreIndications.vise(r, new ContreIndications.Produit((String) l[0], (String) l[1], null))) {
                    if (total++ < 30) {
                        data.put(new JSONObject().put("id", l[0]).put("nom", l[1]));
                    }
                }
            }
        }
        return new JSONObject().put("success", true).put("total", total).put("data", data);
    }

    /* ================================================================== outils */

    @SuppressWarnings("unchecked")
    public String mode() {
        List<Object> r = em.createNativeQuery("SELECT str_VALUE FROM t_parameters WHERE str_KEY = ?1")
                .setParameter(1, MODE).getResultList();
        return ContreIndications.mode(r.isEmpty() || r.get(0) == null ? null : String.valueOf(r.get(0)));
    }

    private static JSONObject refus(String message) {
        return new JSONObject().put("success", false).put("msg", message).put("message", message);
    }

    private static int entier(Object v) {
        return v instanceof Number ? ((Number) v).intValue() : 0;
    }
}
