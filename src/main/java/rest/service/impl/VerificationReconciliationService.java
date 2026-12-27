package rest.service.impl;

import fileupload.TvaImport;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import util.ArticleSemblable;
import util.ControleReconciliation;

/**
 * Plan du 03/12, point 3b : verification des lignes a reconcilier apres l'import d'un BL. Lecture seule.
 * <ul>
 * <li>sans les similarites (ouverture de l'ecran) : code TVA et informations manquantes de chaque ligne ;</li>
 * <li>avec les similarites (bouton « Vérifier les similarités ») : en plus, les produits existants de meme code (actifs
 * ou desactives, CIP, EAN13 ou code article d'un grossiste), ceux au nom ou au CIP semblable (meme detection qu'a la
 * creation d'un article, {@link TracesFicheService#semblables}), et les lignes du meme BL qui reprennent le code ou le
 * nom d'une ligne precedente.</li>
 * </ul>
 * Statut : « vert » (aucun doublon), « rouge » (a verifier) ; null tant que les similarites n'ont pas ete cherchees.
 */
@Stateless
public class VerificationReconciliationService {

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private TracesFicheService tracesFiche;

    @TransactionAttribute(TransactionAttributeType.NOT_SUPPORTED)
    public JSONObject verifier(JSONArray lignes, boolean similarites) {
        Map<Integer, String> table = TvaImport.table(em);
        Set<String> idsTva = new HashSet<>(table.values());
        List<String> codes = new ArrayList<>();
        List<String> noms = new ArrayList<>();
        for (int i = 0; i < lignes.length(); i++) {
            JSONObject l = lignes.optJSONObject(i);
            codes.add(l == null ? "" : StringUtils.trimToEmpty(l.optString("cip", "")));
            noms.add(l == null ? "" : StringUtils.trimToEmpty(l.optString("libelle", "")));
        }
        int[] doublons = ControleReconciliation.doublonsDuFichier(codes, noms);
        JSONArray data = new JSONArray();
        for (int i = 0; i < lignes.length(); i++) {
            JSONObject l = lignes.optJSONObject(i) == null ? new JSONObject() : lignes.optJSONObject(i);
            /*
             * Seule la cle codeTvaId fait foi (fichiers ecrits depuis le 03/12, ou TVA choisie a l'ecran) : les anciens
             * fichiers portaient tva = 0 pour un taux illisible, on ne la devine pas.
             */
            String codeTva = l.isNull("codeTvaId") ? null : StringUtils.trimToNull(l.optString("codeTvaId", null));
            if (codeTva != null && !idsTva.contains(codeTva)) {
                codeTva = null;
            }
            JSONObject r = new JSONObject().put("rang", i).put("codeTvaId", codeTva == null ? JSONObject.NULL : codeTva)
                    .put("anomalies", new JSONArray(ControleReconciliation.anomalies(codes.get(i), noms.get(i), codeTva,
                            l.optInt("prixAchat", 0), l.optInt("prixUn", 0))));
            if (similarites) {
                JSONArray semblables = new JSONArray();
                if (doublons[i] >= 0) {
                    semblables.put(new JSONObject().put("id", "").put("cip", codes.get(doublons[i]))
                            .put("nom", noms.get(doublons[i])).put("par", "ligne " + (doublons[i] + 1) + " du BL"));
                }
                Set<String> vus = new HashSet<>();
                /* plan du 27/12, point 5 : aussi le CIP et l'EAN 13 proposes a la creation */
                Set<String> codesLigne = new java.util.LinkedHashSet<>(java.util.Arrays.asList(codes.get(i),
                        l.optString("cipProduit", "").trim(), l.optString("eanProduit", "").trim()));
                for (String code : codesLigne) {
                    for (JSONObject s : memeCode(code)) {
                        if (vus.add(s.getString("id"))) {
                            semblables.put(s);
                        }
                    }
                }
                if (!codes.get(i).isEmpty() || !noms.get(i).isEmpty()) {
                    JSONArray sem = tracesFiche.semblables(codes.get(i), noms.get(i)).optJSONArray("data");
                    for (int k = 0; sem != null && k < sem.length(); k++) {
                        JSONObject s = sem.getJSONObject(k);
                        if (vus.add(s.optString("id"))) {
                            semblables.put(s);
                        }
                    }
                }
                r.put("semblables", semblables).put("statut", semblables.length() == 0 ? "vert" : "rouge");
            } else {
                r.put("statut", JSONObject.NULL);
            }
            data.put(r);
        }
        return new JSONObject().put("success", true).put("data", data);
    }

    /** Produits non supprimes de meme code : CIP (avec ou sans cle), EAN13, code article d'un grossiste. */
    @SuppressWarnings("unchecked")
    private List<JSONObject> memeCode(String code) {
        List<JSONObject> l = new ArrayList<>();
        if (code.isEmpty()) {
            return l;
        }
        String cle = ArticleSemblable.cipEnregistre(code);
        List<Object[]> lus = em.createNativeQuery("SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_DESCRIPTION, f.str_STATUT"
                + " FROM t_famille f WHERE f.str_STATUT <> 'delete' AND (f.int_CIP = ?1 OR f.int_CIP = ?2"
                + " OR f.int_EAN13 = ?1) UNION SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_DESCRIPTION, f.str_STATUT"
                + " FROM t_famille_grossiste g JOIN t_famille f ON f.lg_FAMILLE_ID = g.lg_FAMILLE_ID"
                + " WHERE g.str_CODE_ARTICLE = ?1 AND g.str_STATUT <> 'delete' AND f.str_STATUT <> 'delete' LIMIT 10")
                .setParameter(1, code).setParameter(2, cle).getResultList();
        for (Object[] r : lus) {
            l.add(new JSONObject().put("id", r[0]).put("cip", StringUtils.trimToEmpty((String) r[1]))
                    .put("nom", StringUtils.trimToEmpty((String) r[2]))
                    .put("par", "enable".equals(r[3]) ? "code identique" : "code identique (désactivé)"));
        }
        return l;
    }
}
