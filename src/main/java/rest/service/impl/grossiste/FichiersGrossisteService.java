package rest.service.impl.grossiste;

import dal.TGrossiste;
import dal.TUser;
import fileupload.DecoupageBl;
import fileupload.LignesCommandeImport;
import fileupload.CodesContradictoires;
import fileupload.ModeleFichier;
import fileupload.ModelesEnregistres;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.LockModeType;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONArray;
import org.json.JSONObject;
import util.Constant;

/**
 * Configuration des fichiers grossiste (demande du 23/12) : modeles d'importation d'un grossiste, regles dans le menu
 * Grossiste. Lecture et controles : {@link ModeleFichier}.
 */
@Stateless
public class FichiersGrossisteService {

    private static final int NOM_MAX = 60;
    private static final int LIGNES_ESSAI = 50;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    public JSONObject lister(String grossisteId) {
        @SuppressWarnings("unchecked")
        List<Object[]> l = em
                .createNativeQuery("SELECT id, nom, reglage FROM modele_fichier_grossiste WHERE lg_GROSSISTE_ID = ?1"
                        + " AND sens = 'IMPORT' AND statut = 'enable' ORDER BY nom, id")
                .setParameter(1, StringUtils.defaultString(grossisteId)).getResultList();
        JSONArray data = new JSONArray();
        for (Object[] x : l) {
            JSONObject o = new JSONObject().put("id", x[0]).put("nom", x[1]).put("valeur", ModeleFichier.PREFIXE + x[0])
                    .put("reglage", new JSONObject(String.valueOf(x[2])))
                    .put("version", ModelesEnregistres.version(String.valueOf(x[2])));
            boolean enMasse;
            try {
                enMasse = ModeleFichier.de(String.valueOf(x[2])).enMasse();
            } catch (IllegalArgumentException e) {
                enMasse = false;
            }
            data.put(o.put("enMasse", enMasse));
        }
        return new JSONObject().put("success", true).put("total", data.length()).put("data", data);
    }

    /** Rubriques de l'ecran, dans l'ordre d'affichage. */
    public static JSONArray rubriques() {
        JSONArray a = new JSONArray();
        for (ModeleFichier.Rubrique r : ModeleFichier.Rubrique.values()) {
            a.put(new JSONObject().put("cle", r.name()).put("libelle", r.getLibelle()));
        }
        return a;
    }

    /** Lecture d'essai avec un reglage non enregistre ; n'ecrit rien. */
    public JSONObject essayer(byte[] contenu, String reglage, String grossisteId) {
        ModeleFichier m;
        try {
            m = ModeleFichier.de(reglage);
        } catch (IllegalArgumentException e) {
            return refus(e.getMessage());
        }
        ModeleFichier.Lecture r = m.lire(contenu);
        JSONArray erreurs = new JSONArray();
        r.getErreurs().forEach(
                e -> erreurs.put(new JSONObject().put("ligne", e.getNumeroLigne()).put("msg", e.getMessage())));
        JSONArray lignes = new JSONArray();
        LignesCommandeImport import_ = new LignesCommandeImport(em);
        Map<String, Boolean> reconnus = new HashMap<>();
        Set<String> bls = new LinkedHashSet<>();
        long unites = 0;
        long gratuites = 0;
        long montant = 0;
        int inconnus = 0;
        int conflits = 0;
        for (int i = 0; i < r.getLignes().size(); i++) {
            DecoupageBl.Ligne x = r.getLignes().get(i);
            String numero = r.getNumeros().get(i);
            if (numero != null) {
                bls.add(numero);
            }
            boolean reconnu = reconnus.computeIfAbsent(x.getCode(), c -> import_.estReconnu(grossisteId, c));
            /* codes qui designent deux produits : l'import la mettra « a verifier », l'essai le dit aussi */
            boolean conflit = reconnu && m.avecPrix()
                    && import_.enConflit(grossisteId, x.getCode(),
                            CodesContradictoires.autresCodes(x.getColonnes(),
                                    CodesContradictoires.PREMIERE_COLONNE_LABOREX,
                                    CodesContradictoires.NB_COLONNES_LABOREX, x.getCode()));
            conflits += conflit ? 1 : 0;
            inconnus += reconnu ? 0 : 1;
            unites += x.getQuantite();
            gratuites += x.getUg();
            montant += x.getMontantHt();
            if (i < LIGNES_ESSAI) {
                lignes.put(new JSONObject().put("ligne", x.getNumeroLigne())
                        .put("bl", StringUtils.defaultString(numero)).put("code", x.getCode())
                        .put("designation", x.getDesignation()).put("quantite", x.getQuantite()).put("ug", x.getUg())
                        .put("prixAchat", x.getPrixAchat()).put("prixPublic", x.getPrixVente())
                        .put("tva", StringUtils.defaultString(x.getTaux()))
                        .put("lot", StringUtils.defaultString(x.getLot()))
                        .put("peremption", StringUtils.defaultString(x.getPeremption())).put("reconnu", reconnu)
                        .put("conflit", conflit));
            }
        }
        return new JSONObject().put("success", r.getNbErreurs() == 0).put("erreurs", erreurs)
                .put("nbErreurs", r.getNbErreurs()).put("lignes", lignes).put("nbLignes", r.getLignes().size())
                .put("unites", unites).put("ug", gratuites).put("montantHt", montant).put("nbBl", bls.size())
                .put("nonReconnus", inconnus).put("aVerifier", conflits).put("prixDecimaux", r.getPrixDecimaux())
                .put("absentes", new JSONArray(r.getAbsentes())).put("sansCode", r.getSansCode())
                .put("avecPrix", m.avecPrix()).put("enMasse", m.enMasse());
    }

    /** Cree ou modifie un modele. Verrou sur le grossiste : deux postes ne creent pas deux modeles du meme nom. */
    public JSONObject enregistrer(String id, String version, String grossisteId, String nom, String reglage, TUser u) {
        TGrossiste g = StringUtils.isBlank(grossisteId) ? null
                : em.find(TGrossiste.class, grossisteId, LockModeType.PESSIMISTIC_WRITE);
        if (g == null || !Constant.STATUT_ENABLE.equals(g.getStrSTATUT())) {
            return refus("Choisissez un grossiste actif.");
        }
        String n = StringUtils.normalizeSpace(StringUtils.defaultString(nom));
        if (n.isEmpty() || n.length() > NOM_MAX) {
            return refus("Donnez un nom au modèle (" + NOM_MAX + " caractères au plus).");
        }
        if (!StringUtils.containsNone(n, '<', '>', '&', '"')) {
            return refus("Le nom ne peut pas contenir < > & ni de guillemets.");
        }
        try {
            ModeleFichier.de(reglage);
        } catch (IllegalArgumentException e) {
            return refus(e.getMessage());
        }
        Number memes = (Number) em
                .createNativeQuery("SELECT COUNT(*) FROM modele_fichier_grossiste WHERE lg_GROSSISTE_ID = ?1"
                        + " AND sens = 'IMPORT' AND statut = 'enable' AND nom = ?2 AND id <> ?3")
                .setParameter(1, grossisteId).setParameter(2, n).setParameter(3, StringUtils.defaultString(id))
                .getSingleResult();
        if (memes.intValue() > 0) {
            return refus("Ce grossiste a déjà un modèle « " + n + " » : donnez un autre nom.");
        }
        if (StringUtils.isNotBlank(id)) {
            /* le verrou du grossiste est tenu : la version relue ici est celle qui sera remplacee */
            try {
                if (!ModelesEnregistres.version(ModelesEnregistres.reglage(em, ModeleFichier.PREFIXE + id, grossisteId))
                        .equals(version)) {
                    return refus("Ce modèle a été modifié depuis un autre poste : choisissez-le de nouveau"
                            + " pour voir son réglage actuel.");
                }
            } catch (IllegalArgumentException e) {
                return refus("Ce modèle a été supprimé depuis un autre poste.");
            }
        }
        Date maintenant = new Date();
        String cle = id;
        if (StringUtils.isBlank(id)) {
            cle = UUID.randomUUID().toString();
            em.createNativeQuery("INSERT INTO modele_fichier_grossiste (id, lg_GROSSISTE_ID, sens, nom, reglage,"
                    + " statut, lg_USER_ID, created_at, updated_at) VALUES (?1, ?2, 'IMPORT', ?3, ?4, 'enable', ?5, ?6, ?6)")
                    .setParameter(1, cle).setParameter(2, grossisteId).setParameter(3, n).setParameter(4, reglage)
                    .setParameter(5, u.getLgUSERID()).setParameter(6, maintenant).executeUpdate();
        } else if (em
                .createNativeQuery("UPDATE modele_fichier_grossiste SET nom = ?1, reglage = ?2, lg_USER_ID = ?3,"
                        + " updated_at = ?4 WHERE id = ?5 AND lg_GROSSISTE_ID = ?6 AND statut = 'enable'")
                .setParameter(1, n).setParameter(2, reglage).setParameter(3, u.getLgUSERID())
                .setParameter(4, maintenant).setParameter(5, id).setParameter(6, grossisteId).executeUpdate() == 0) {
            return refus("Ce modèle a été supprimé depuis un autre poste.");
        }
        return new JSONObject().put("success", true).put("id", cle).put("nom", n);
    }

    public JSONObject supprimer(String id, TUser u) {
        int n = em
                .createNativeQuery("UPDATE modele_fichier_grossiste SET statut = 'delete', lg_USER_ID = ?1,"
                        + " updated_at = ?2 WHERE id = ?3 AND statut = 'enable'")
                .setParameter(1, u.getLgUSERID()).setParameter(2, new Date())
                .setParameter(3, StringUtils.defaultString(id)).executeUpdate();
        return n > 0 ? new JSONObject().put("success", true) : refus("Ce modèle était déjà supprimé.");
    }

    private static JSONObject refus(String msg) {
        return new JSONObject().put("success", false).put("msg", msg);
    }
}
