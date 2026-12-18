package rest.service.impl;

import dal.TGrossiste;
import dal.TUser;
import java.util.Date;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import javax.persistence.TypedQuery;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.GrossisteService;
import toolkits.parameters.commonparameter;
import toolkits.utils.date;

/**
 * Consultation des grossistes en REST. Reprend a l'identique les cles JSON et les filtres de la JSP historique
 * (grossisteManagement.getListeGrossiste) avec une vraie pagination SQL au lieu du chargement complet en memoire.
 */
@Stateless
public class GrossisteServiceImpl implements GrossisteService {

    private static final Logger LOG = Logger.getLogger(GrossisteServiceImpl.class.getName());
    private static final String SUCCESS = commonparameter.PROCESS_SUCCESS;
    private static final String FAILED = commonparameter.PROCESS_FAILED;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @Override
    public JSONObject list(TUser user, String search, boolean actifs, int start, int limit) {
        JSONObject json = new JSONObject();
        JSONArray results = new JSONArray();
        try {
            String like = (StringUtils.isBlank(search) ? "" : search.trim()) + "%";
            String statut = actifs ? commonparameter.statut_enable : commonparameter.statut_disable;
            String where = " FROM TGrossiste t WHERE (t.strLIBELLE LIKE ?1 OR t.strCODE LIKE ?1)"
                    + " AND t.strSTATUT = ?2";
            long total = em.createQuery("SELECT COUNT(t)" + where, Long.class).setParameter(1, like)
                    .setParameter(2, statut).getSingleResult();
            TypedQuery<TGrossiste> q = em
                    .createQuery("SELECT t" + where + " ORDER BY t.strDESCRIPTION ASC", TGrossiste.class)
                    .setParameter(1, like).setParameter(2, statut);
            if (limit > 0) {
                q.setFirstResult(Math.max(0, start)).setMaxResults(limit);
            }
            List<TGrossiste> page = q.getResultList();
            /* Versions PharmaML (plan d'octobre 1.2) : colonnes hors entite, lues en une requete pour la page. */
            java.util.Map<String, Object[]> versions = new java.util.HashMap<>();
            if (!page.isEmpty()) {
                List<String> ids = new java.util.ArrayList<>();
                page.forEach(g -> ids.add(g.getLgGROSSISTEID()));
                for (Object o : em.createNativeQuery("SELECT lg_GROSSISTE_ID, str_PHARMAML_VERSION_INFO,"
                        + " str_PHARMAML_VERSION_CMDE, str_URL_PHARMAML_SECOURS, str_PHARMAML_CONTROLE,"
                        + " int_PHARMAML_DISPO, IF(COALESCE(str_CLE_RECEPTEUR, '') = '', 0, 1),"
                        + " CHAR_LENGTH(COALESCE(str_CLE_RECEPTEUR, '')), bool_FRAIS_EXPEDITION, str_CODE_FRAIS_EXPEDITION"
                        + " FROM t_grossiste" + " WHERE lg_GROSSISTE_ID IN (:ids)").setParameter("ids", ids)
                        .getResultList()) {
                    Object[] r = (Object[]) o;
                    versions.put((String) r[0], r);
                }
            }
            for (TGrossiste g : page) {
                JSONObject row = new JSONObject();
                Object[] v = versions.get(g.getLgGROSSISTEID());
                row.put("str_PHARMAML_VERSION_INFO", v == null || v[1] == null ? "1.0.0.0" : v[1]);
                row.put("str_PHARMAML_VERSION_CMDE", v == null || v[2] == null ? "1.0.0.0" : v[2]);
                row.put("str_PHARMAML_CONTROLE", v == null || v[4] == null ? "" : v[4]);
                row.put("str_URL_PHARMAML_SECOURS", v == null || v[3] == null ? "" : v[3]);
                row.put("int_PHARMAML_DISPO", v == null || EnvoiPharmaMl.disponibiliteActive(v[5]));
                /* la cle elle-meme ne quitte jamais le serveur */
                row.put("cle_definie", v != null && v[6] != null && ((Number) v[6]).intValue() == 1);
                row.put("cle_longueur", v == null || v[7] == null ? 0 : ((Number) v[7]).intValue());
                /* plan du 17/12, point 7 : frais d'expedition */
                row.put("bool_FRAIS_EXPEDITION", v != null && v[8] != null
                        && (v[8] instanceof Boolean ? (Boolean) v[8] : ((Number) v[8]).intValue() == 1));
                row.put("str_CODE_FRAIS_EXPEDITION",
                        v == null || v[9] == null ? fileupload.FraisExpedition.CODE_DEFAUT : v[9]);
                row.put("lg_GROSSISTE_ID", g.getLgGROSSISTEID());
                row.put("str_LIBELLE", g.getStrLIBELLE());
                row.put("str_DESCRIPTION", g.getStrDESCRIPTION());
                row.put("str_ADRESSE_RUE_1", g.getStrADRESSERUE1());
                row.put("str_ADRESSE_RUE_2", g.getStrADRESSERUE2());
                row.put("str_CODE_POSTAL", g.getStrCODEPOSTAL());
                row.put("str_BUREAU_DISTRIBUTEUR", g.getStrBUREAUDISTRIBUTEUR());
                row.put("str_MOBILE", g.getStrMOBILE());
                row.put("str_TELEPHONE", g.getStrTELEPHONE());
                row.put("int_DELAI_REGLEMENT_AUTORISE", g.getIntDELAIREGLEMENTAUTORISE());
                row.put("str_CODE", g.getStrCODE());
                if (g.getGroupeId() != null) {
                    row.put("groupeId", g.getGroupeId().getId() + "");
                }
                row.put("idrepartiteur", g.getIdRepartiteur());
                row.put("str_URL_PHARMAML", g.getStrURLPHARMAML());
                row.put("str_CODE_RECEPTEUR_PHARMA", g.getStrCODERECEPTEURPHARMA());
                row.put("str_ID_RECEPTEUR_PHARMA", g.getStrIDRECEPTEURPHARMA());
                row.put("str_OFFICINE_ID", g.getStrOFFICINEID());
                row.put("dbl_CHIFFRE_DAFFAIRE", g.getDblCHIFFREDAFFAIRE());
                row.put("lg_CUSTOMER_ID", g.getLgGROSSISTEID());
                if (g.getLgTYPEREGLEMENTID() != null) {
                    row.put("lg_TYPE_REGLEMENT_ID", g.getLgTYPEREGLEMENTID().getStrNAME());
                }
                if (g.getLgVILLEID() != null) {
                    row.put("lg_VILLE_ID", g.getLgVILLEID().getStrName());
                }
                row.put("str_STATUT", g.getStrSTATUT());
                row.put("int_DELAI_REAPPROVISIONNEMENT", g.getIntDELAIREAPPROVISIONNEMENT());
                row.put("int_COEF_SECURITY", g.getIntCOEFSECURITY());
                row.put("int_DATE_BUTOIR_ARTICLE", g.getIntDATEBUTOIRARTICLE());
                if (g.getDtCREATED() != null) {
                    row.put("dt_CREATED", date.DateToString(g.getDtCREATED(), date.formatterShort));
                }
                if (g.getDtUPDATED() != null) {
                    row.put("dt_UPDATED", date.DateToString(g.getDtUPDATED(), date.formatterShort));
                }
                results.put(row);
            }
            return json.put("total", total).put("results", results);
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "list grossistes", e);
            return json.put("total", 0).put("results", results);
        }
    }

    /** Plan du 17/12, point 7 : « Ajout frais d'expédition » et code de la ligne de frais. */
    @Override
    public JSONObject fraisExpedition(String grossisteId, boolean actif, String code) {
        String c = fileupload.FraisExpedition.codeValide(code);
        if (c == null) {
            return new JSONObject().put("success", false).put("msg",
                    "Code des frais d'expédition : lettres et chiffres seulement, 20 caractères au plus.");
        }
        int n = em
                .createNativeQuery("UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = ?1, str_CODE_FRAIS_EXPEDITION = ?2"
                        + " WHERE lg_GROSSISTE_ID = ?3")
                .setParameter(1, actif ? 1 : 0).setParameter(2, c).setParameter(3, grossisteId).executeUpdate();
        return new JSONObject().put("success", n == 1).put("actif", actif).put("code", c);
    }

    @Override
    public JSONObject versionsPharmaMl(String grossisteId, String versionInfo, String versionCommande,
            String urlSecours, String controle, Boolean disponibilite, String cle) {
        String vi = rest.service.impl.PharmaMlMessages.version(versionInfo);
        String vc = rest.service.impl.PharmaMlMessages.version(versionCommande);
        String secours = urlSecours == null ? null : StringUtils.trimToEmpty(urlSecours);
        if (secours != null && !secours.isEmpty()
                && (!secours.matches("(?i)https?://\\S+") || secours.length() > 255)) {
            return new JSONObject().put("success", false).put("msg",
                    "L'adresse PharmaML de secours doit commencer par http:// ou https:// (255 caractères au plus).");
        }
        String ctl = controle == null ? null : StringUtils.upperCase(StringUtils.trimToEmpty(controle));
        if (ctl != null && !ctl.isEmpty() && !java.util.Arrays
                .asList("CSRP", "AUCUN", "HMAC_MD5", "MD5_CLE_FIN", "MD5_CLE_DEBUT").contains(ctl)) {
            return new JSONObject().put("success", false).put("msg", "Contrôle PharmaML inconnu.");
        }
        String nouvelleCle = StringUtils.trimToNull(cle);
        if (nouvelleCle != null && !nouvelleCle.matches("[A-Za-z0-9]{1,10}")) {
            return new JSONObject().put("success", false).put("msg",
                    "La clé PharmaML : lettres et chiffres seulement, 10 caractères au plus.");
        }
        int n = em
                .createNativeQuery("UPDATE t_grossiste SET str_PHARMAML_VERSION_INFO = :vi,"
                        + " str_CLE_RECEPTEUR = COALESCE(:cle, str_CLE_RECEPTEUR),"
                        + " str_PHARMAML_VERSION_CMDE = :vc,"
                        + " str_URL_PHARMAML_SECOURS = CASE WHEN :maj = 1 THEN :s ELSE str_URL_PHARMAML_SECOURS END,"
                        + " str_PHARMAML_CONTROLE = CASE WHEN :majc = 1 THEN :c ELSE str_PHARMAML_CONTROLE END,"
                        + " int_PHARMAML_DISPO = CASE WHEN :majd = 1 THEN :d ELSE int_PHARMAML_DISPO END"
                        + " WHERE lg_GROSSISTE_ID = :g")
                .setParameter("vi", vi).setParameter("vc", vc).setParameter("maj", secours == null ? 0 : 1)
                .setParameter("majc", ctl == null ? 0 : 1).setParameter("majd", disponibilite == null ? 0 : 1)
                .setParameter("cle", nouvelleCle).setParameter("d", Boolean.FALSE.equals(disponibilite) ? 0 : 1)
                .setParameter("c", ctl == null || ctl.isEmpty() ? null : ctl)
                .setParameter("s", secours == null || secours.isEmpty() ? null : secours).setParameter("g", grossisteId)
                .executeUpdate();
        return new JSONObject().put("success", n == 1).put("versionInfo", vi).put("versionCommande", vc)
                .put("urlSecours", secours == null ? JSONObject.NULL : secours)
                .put("disponibilite", disponibilite == null ? JSONObject.NULL : disponibilite)
                .put("cleModifiee", nouvelleCle != null);
    }

    @Override
    @SuppressWarnings("unchecked")
    public JSONObject clePharmaMl(String grossisteId, String cleAVerifier) {
        java.util.List<Object> r = em
                .createNativeQuery("SELECT COALESCE(str_CLE_RECEPTEUR, '') FROM t_grossiste WHERE lg_GROSSISTE_ID = ?1")
                .setParameter(1, grossisteId).getResultList();
        if (r.isEmpty()) {
            return new JSONObject().put("success", false).put("msg", "Grossiste introuvable.");
        }
        String cle = String.valueOf(r.get(0));
        JSONObject out = new JSONObject().put("success", true).put("definie", !cle.isEmpty()).put("longueur",
                cle.length());
        String essai = StringUtils.trimToNull(cleAVerifier);
        if (essai != null) {
            out.put("identique",
                    java.security.MessageDigest.isEqual(essai.getBytes(java.nio.charset.StandardCharsets.UTF_8),
                            cle.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        }
        return out;
    }

    @Override
    public JSONObject toggleStatus(TUser user, String grossisteId, boolean actif) {
        JSONObject json = new JSONObject();
        try {
            TGrossiste grossiste = em.find(TGrossiste.class, grossisteId);
            if (grossiste == null) {
                return json.put("success", FAILED).put("errors", "Grossiste introuvable");
            }
            grossiste.setStrSTATUT(actif ? commonparameter.statut_enable : commonparameter.statut_disable);
            grossiste.setDtUPDATED(new Date());
            em.merge(grossiste);
            return json.put("success", SUCCESS).put("errors",
                    actif ? "Grossiste réactivé avec succès" : "Grossiste désactivé avec succès");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "toggleStatus grossiste", e);
            return json.put("success", FAILED).put("errors", "Impossible de changer le statut de ce grossiste");
        }
    }
}
