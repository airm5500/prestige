package rest.service.impl.details;

import dal.TUser;
import java.util.ArrayList;
import java.util.List;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.regex.Pattern;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.ejb.TransactionAttribute;
import javax.ejb.TransactionAttributeType;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.json.JSONArray;
import org.json.JSONObject;
import rest.service.impl.details.ControleLigneDetail.Demande;
import rest.service.impl.details.ControleLigneDetail.Etat;

/**
 * Gestion des details, lot 2 (04/12/2026) : creation des fiches detail en serie, API de l'onglet « Créateur massif ».
 * <ul>
 * <li>Controle : chaque ligne du panier recoit son etat et ses prix, rien n'est ecrit.</li>
 * <li>Creation : tout ou rien (decision du 04/12, Q3). Un lot refuse ou en echec est historise avec la cause de chaque
 * ligne ; un lot cree l'est une seule fois par cle (double clic, reprise apres coupure : la meme cle rend le meme
 * lot).</li>
 * <li>Creation reservee a l'emplacement 1 (decision du 04/12) ; le droit est verifie par la ressource.</li>
 * </ul>
 * Hors transaction : chaque ecriture a la sienne ({@link EcritureLotDetail}).
 */
@Stateless
@TransactionAttribute(TransactionAttributeType.NOT_SUPPORTED)
public class CreateurMassifDetail {

    private static final Logger LOG = Logger.getLogger(CreateurMassifDetail.class.getName());
    public static final String PRIVILEGE = "P_DETAIL_CREER_SERIE";
    public static final String LIBELLE_DROIT = "Création des fiches détail en série";
    public static final int LIGNES_MAX = 200;
    public static final String EMPLACEMENT_CREATION = "1";
    private static final Pattern CLE = Pattern.compile("[A-Za-z0-9_-]{8,64}");

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;
    @EJB
    private EcritureLotDetail ecriture;

    /** Controle du panier, sans rien ecrire. */
    public JSONObject controler(TUser user, JSONArray panier) {
        String refus = refusPanier(user, panier);
        if (refus != null) {
            return new JSONObject().put("success", false).put("msg", refus);
        }
        List<LigneLotDetail> lignes = ecriture.controler(demandes(panier), false);
        long bloquees = lignes.stream().filter(l -> !l.prete()).count();
        return new JSONObject().put("success", true).put("bloquees", bloquees).put("lignes", json(lignes)).put("msg",
                bloquees == 0 ? lignes.size() + " ligne(s) prête(s)."
                        : bloquees + " ligne(s) bloquée(s) sur " + lignes.size() + ".");
    }

    /** Creation du lot : tout ou rien, idempotente par cle. */
    public JSONObject creer(TUser user, String cle, JSONArray panier) {
        if (cle == null || !CLE.matcher(cle).matches()) {
            return new JSONObject().put("success", false).put("msg", "Clé de création absente ou invalide.");
        }
        Long deja = ecriture.lotCree(cle);
        if (deja != null) {
            /* defaut n° 3 (Codex 06/12) : le lot d'un autre utilisateur n'est ni rendu ni rejoue */
            return ecriture.lotDe(deja, user) ? lot(cle, user).put("rejoue", true) : cleAutreUtilisateur(cle);
        }
        String refus = refusPanier(user, panier);
        if (refus != null) {
            return new JSONObject().put("success", false).put("msg", refus);
        }
        List<Demande> demandes = demandes(panier);
        try {
            ecriture.creer(user, cle, demandes);
            return lot(cle, user);
        } catch (LotDetailRefuse e) {
            List<LigneLotDetail> lignes = e.getLignes();
            int bloquante = e.getLigneEnEchec() > 0 ? e.getLigneEnEchec() : premiereBloquee(lignes);
            for (LigneLotDetail l : lignes) {
                if (l.etat == Etat.PRET || l.etat == Etat.CREE) {
                    l.etat = Etat.NON_CREE;
                    l.detailId = null;
                    l.message = "Non créée : le lot est bloqué par la ligne " + bloquante + ".";
                }
            }
            String statut = e.getLigneEnEchec() > 0 ? EcritureLotDetail.ECHEC : EcritureLotDetail.REFUSE;
            return enregistrerIssue(user, cle, statut, e.getMessage(), lignes);
        } catch (RuntimeException e) {
            // ex. : la cle de succes deja prise par un lot concurrent valide entre-temps
            Long concurrent = ecriture.lotCree(cle);
            if (concurrent != null) {
                return ecriture.lotDe(concurrent, user) ? lot(cle, user).put("rejoue", true) : cleAutreUtilisateur(cle);
            }
            LOG.log(Level.SEVERE, "creation en serie des details", e);
            List<LigneLotDetail> lignes = ecriture.controler(demandes, false);
            for (LigneLotDetail l : lignes) {
                if (l.prete()) {
                    l.etat = Etat.NON_CREE;
                    l.message = "Non créée : erreur pendant la création du lot, rien n'a été écrit.";
                }
            }
            return enregistrerIssue(user, cle, EcritureLotDetail.ECHEC,
                    "Erreur pendant la création : aucune fiche n'a été créée.", lignes);
        }
    }

    private static JSONObject cleAutreUtilisateur(String cle) {
        return new JSONObject().put("success", false).put("cle", cle).put("msg",
                "Cette clé de création a déjà servi à un autre utilisateur : aucune fiche n'a été créée.");
    }

    /**
     * Relecture d'un lot depuis l'historique : le dernier enregistre avec cette cle PAR CET UTILISATEUR (defaut n° 3,
     * Codex 06/12 : la cle seule rendait le lot d'un autre).
     */
    public JSONObject lot(String cle, TUser user) {
        List<?> lots = em.createNativeQuery("SELECT l.id, l.statut, l.nb_lignes, l.message, l.dt_CREATED, "
                + "l.lg_USER_ID, l.lg_EMPLACEMENT_ID FROM t_detail_creation_lot l WHERE l.cle = ?1 AND l.lg_USER_ID = ?2 "
                + "ORDER BY (l.cle_succes IS NULL), l.id DESC LIMIT 1").setParameter(1, cle)
                .setParameter(2, user == null ? "" : user.getLgUSERID()).getResultList();
        if (lots.isEmpty()) {
            return new JSONObject().put("success", false).put("msg", "Aucun lot pour cette clé.");
        }
        Object[] t = (Object[]) lots.get(0);
        long id = ((Number) t[0]).longValue();
        List<?> lignes = em.createNativeQuery("SELECT g.rang, g.lg_FAMILLE_BOITE_ID, g.lg_FAMILLE_DETAIL_ID, "
                + "g.cip_boite, g.cip_detail, g.contenance, g.paf_boite, g.prix_boite, g.paf_detail, g.prix_theorique, "
                + "g.prix_propose, g.prix_final, g.prix_saisi, g.seuil, g.etat, g.message, b.str_NAME AS nom_boite, d.str_NAME AS nom_detail "
                + "FROM t_detail_creation_ligne g LEFT JOIN t_famille b ON b.lg_FAMILLE_ID = g.lg_FAMILLE_BOITE_ID "
                + "LEFT JOIN t_famille d ON d.lg_FAMILLE_ID = g.lg_FAMILLE_DETAIL_ID WHERE g.lot_id = ?1 "
                + "ORDER BY g.rang").setParameter(1, id).getResultList();
        JSONArray data = new JSONArray();
        for (Object o : lignes) {
            Object[] r = (Object[]) o;
            Etat etat = Etat.valueOf((String) r[14]);
            data.put(new JSONObject().put("rang", r[0]).put("boiteId", r[1]).put("detailId", nul(r[2]))
                    .put("cipBoite", nul(r[3])).put("cipDetail", nul(r[4])).put("contenance", nul(r[5]))
                    .put("pafBoite", nul(r[6])).put("prixBoite", nul(r[7])).put("pafDetail", nul(r[8]))
                    .put("prixTheorique",
                            r[9] == null ? JSONObject.NULL
                                    : new java.math.BigDecimal(r[9].toString()).setScale(4).toPlainString())
                    .put("prixPropose", nul(r[10])).put("prixFinal", nul(r[11]))
                    .put("prixSaisi",
                            Boolean.TRUE.equals(r[12]) || (r[12] instanceof Number && ((Number) r[12]).intValue() == 1))
                    .put("seuil", nul(r[13])).put("etat", etat.name()).put("libelle", etat.libelle)
                    .put("message", r[15] == null ? "" : r[15]).put("nomBoite", nul(r[16])).put("nomDetail", nul(r[17]))
                    .put("alerteMultipleDeCinq", r[11] != null && ((Number) r[11]).intValue() % 5 != 0));
        }
        String statut = (String) t[1];
        return new JSONObject().put("success", EcritureLotDetail.CREE.equals(statut)).put("cle", cle).put("lot", id)
                .put("statut", statut).put("nbLignes", t[2]).put("msg", t[3] == null ? "" : t[3])
                .put("date", t[4] == null ? JSONObject.NULL : t[4].toString()).put("utilisateur", t[5])
                .put("emplacement", t[6]).put("lignes", data);
    }

    private JSONObject enregistrerIssue(TUser user, String cle, String statut, String message,
            List<LigneLotDetail> lignes) {
        try {
            ecriture.enregistrerIssue(user, cle, statut, message, lignes);
        } catch (RuntimeException e) {
            LOG.log(Level.SEVERE, "historique d'un lot de details non cree", e);
        }
        return new JSONObject().put("success", false).put("cle", cle).put("statut", statut).put("msg", message)
                .put("lignes", json(lignes));
    }

    private static int premiereBloquee(List<LigneLotDetail> lignes) {
        for (LigneLotDetail l : lignes) {
            if (!l.prete()) {
                return l.rang;
            }
        }
        return 0;
    }

    /** Refus commun au controle et a la creation : emplacement, taille du panier. */
    static String refusPanier(TUser user, JSONArray panier) {
        if (user == null || user.getLgEMPLACEMENTID() == null
                || !EMPLACEMENT_CREATION.equals(user.getLgEMPLACEMENTID().getLgEMPLACEMENTID())) {
            return "La création des fiches détail se fait uniquement depuis l'emplacement principal.";
        }
        if (panier == null || panier.length() == 0) {
            return "Le panier est vide.";
        }
        if (panier.length() > LIGNES_MAX) {
            return "Au plus " + LIGNES_MAX + " lignes par création (" + panier.length() + " dans le panier).";
        }
        return null;
    }

    /** Lignes du panier : boiteId, contenance, prixVente (vide = prix propose), seuil, pafBoiteVu, prixBoiteVu. */
    static List<Demande> demandes(JSONArray panier) {
        List<Demande> l = new ArrayList<>();
        for (int i = 0; i < panier.length(); i++) {
            JSONObject o = panier.optJSONObject(i);
            if (o == null) {
                o = new JSONObject();
            }
            String boite = o.optString("boiteId", "").trim();
            l.add(new Demande(boite.isEmpty() ? null : boite, entier(o, "contenance"), entier(o, "prixVente"),
                    entier(o, "seuil"), entier(o, "pafBoiteVu"), entier(o, "prixBoiteVu")));
        }
        return l;
    }

    /**
     * Entier lu tel quel : absent, vide ou null donne null ; une valeur non entiere (decimale, texte, hors des bornes
     * d'un int) donne Integer.MIN_VALUE, que les controles refusent.
     */
    public static Integer entier(JSONObject o, String cle) {
        if (!o.has(cle) || o.isNull(cle)) {
            return null;
        }
        String s = o.get(cle).toString().trim();
        if (s.isEmpty()) {
            return null;
        }
        if (!s.matches("-?[0-9]{1,10}")) {
            return Integer.MIN_VALUE;
        }
        long v = Long.parseLong(s);
        return v < Integer.MIN_VALUE || v > Integer.MAX_VALUE ? Integer.MIN_VALUE : (int) v;
    }

    private static JSONArray json(List<LigneLotDetail> lignes) {
        JSONArray a = new JSONArray();
        for (LigneLotDetail l : lignes) {
            a.put(l.json());
        }
        return a;
    }

    private static Object nul(Object o) {
        return o == null ? JSONObject.NULL : o;
    }
}
