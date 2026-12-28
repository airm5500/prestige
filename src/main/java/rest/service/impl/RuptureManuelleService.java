package rest.service.impl;

import dal.Rupture;
import dal.RuptureDetail;
import dal.TFamille;
import dal.TGrossiste;
import dal.TUser;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.List;
import javax.ejb.EJB;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;
import rest.service.SuggestionService;

/**
 * Plan du 27/12, point 8 : produits manquants chez un grossiste, notes a la main (produit, grossiste, date,
 * commentaire). Ranges dans la « Liste des ruptures », avec celles de PharmaML : impression, export, renvoi et risque
 * de rupture les lisent donc sans rien changer. Une rupture par grossiste et par jour ; un produit saisi deux fois le
 * meme jour chez le meme grossiste met sa ligne a jour.
 * <p>
 * Demande du 28/12, point 4 : la fenetre de saisie choisit sa liste : {@code ruptureId} continue une liste existante,
 * {@code nouvelleListe} en cree une autre, meme le meme jour. Sans l'un ni l'autre, la regle d'avant.
 */
@Stateless
public class RuptureManuelleService {

    public static final String MANUELLE = "MANUELLE";
    static final int COMMENTAIRE_MAX = 255;
    static final int QUANTITE_MAX = 99999;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    @EJB
    private SuggestionService suggestionService;

    /** Quantite habituelle de reapprovisionnement et grossiste principal du produit choisi. */
    public JSONObject proposition(TUser user, String produitId) {
        TFamille f = StringUtils.isBlank(produitId) ? null : em.find(TFamille.class, produitId);
        if (f == null) {
            return echec("Produit introuvable.");
        }
        TGrossiste g = f.getLgGROSSISTEID();
        return new JSONObject().put("success", true)
                .put("quantite", Math.max(1, suggestionService.quantiteProposee(produitId, user.getLgEMPLACEMENTID())))
                .put("grossisteId", g == null ? "" : g.getLgGROSSISTEID())
                .put("grossiste", g == null ? "" : g.getStrLIBELLE());
    }

    /** Refus en clair, ou null si la saisie est complete. */
    static String refus(String produitId, String grossisteId, LocalDate date, int quantite, String commentaire,
            LocalDate aujourdhui) {
        if (StringUtils.isBlank(produitId)) {
            return "Choisissez le produit dans la liste.";
        }
        if (StringUtils.isBlank(grossisteId)) {
            return "Choisissez le grossiste dans la liste.";
        }
        if (date == null) {
            return "La date de la rupture est obligatoire.";
        }
        if (date.isAfter(aujourdhui)) {
            return "La date de la rupture ne peut pas être dans le futur.";
        }
        if (quantite < 1 || quantite > QUANTITE_MAX) {
            return "La quantité doit être comprise entre 1 et " + QUANTITE_MAX + ".";
        }
        if (StringUtils.length(commentaire) > COMMENTAIRE_MAX) {
            return "Le commentaire est limité à " + COMMENTAIRE_MAX + " caractères.";
        }
        return null;
    }

    static LocalDate date(String s) {
        try {
            return StringUtils.isBlank(s) ? null : LocalDate.parse(s.trim());
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    /** Reference lisible : M + jour + rang du jour (M261227-01). */
    static String reference(LocalDate date, long dernierRang) {
        return "M" + date.format(DateTimeFormatter.ofPattern("yyMMdd")) + "-" + String.format("%02d", dernierRang + 1);
    }

    /** Plus grand rang deja pris : une rupture retiree ne fait pas reprendre la reference d'une autre. */
    static long dernierRang(List<String> references) {
        long max = 0;
        for (String r : references) {
            String n = StringUtils.substringAfterLast(StringUtils.defaultString(r), "-");
            if (StringUtils.isNumeric(n) && n.length() < 10) {
                max = Math.max(max, Long.parseLong(n));
            }
        }
        return max;
    }

    public JSONObject enregistrer(TUser user, JSONObject saisie) {
        String produitId = saisie.optString("produitId"), grossisteId = saisie.optString("grossisteId");
        LocalDate date = date(saisie.optString("date"));
        int quantite = saisie.optInt("quantite", 0);
        String commentaire = StringUtils.normalizeSpace(saisie.optString("commentaire", ""));
        String refus = refus(produitId, grossisteId, date, quantite, commentaire, LocalDate.now());
        if (refus != null) {
            return echec(refus);
        }
        /*
         * deux saisies au meme moment passent l'une apres l'autre : ni ligne en double, ni reference en double (le rang
         * est commun a tous les grossistes du jour). Verrou sur une ligne fixe, pris avant toute lecture, sinon la
         * seconde lirait l'etat d'avant la premiere.
         */
        em.createNativeQuery("SELECT str_KEY FROM t_parameters WHERE str_KEY = ?1 FOR UPDATE")
                .setParameter(1, util.Constant.KEY_NOMBRE_TICKETS_AVOIR).getResultList();
        TFamille produit = em.find(TFamille.class, produitId);
        TGrossiste grossiste = em.find(TGrossiste.class, grossisteId);
        if (produit == null || grossiste == null) {
            return echec(produit == null ? "Produit introuvable." : "Grossiste introuvable.");
        }
        String ruptureId = saisie.optString("ruptureId", "");
        Rupture rupture;
        if (!ruptureId.isEmpty()) {
            rupture = em.find(Rupture.class, ruptureId);
            if (rupture == null) {
                return echec("Cette liste n'existe plus : choisissez de nouveau le grossiste.").put("listeAbsente",
                        true);
            }
            if (!MANUELLE.equals(rupture.getOrigine())
                    || !grossisteId.equals(rupture.getGrossiste().getLgGROSSISTEID())) {
                return echec("Cette liste n'est pas une saisie manuelle de ce grossiste.");
            }
        } else {
            rupture = saisie.optBoolean("nouvelleListe", false) ? null : duJour(grossisteId, date);
        }
        RuptureDetail ligne = rupture == null ? null : ligne(rupture, produitId);
        boolean nouvelle = ligne == null;
        if (rupture == null) {
            rupture = new Rupture();
            rupture.setGrossiste(grossiste);
            rupture.setDtCreated(date);
            rupture.setOrigine(MANUELLE);
            rupture.setReference(reference(date, dernierRang(referencesDuJour(date))));
            em.persist(rupture);
        } else {
            rupture.setDtUpdated(LocalDate.now());
        }
        if (nouvelle) {
            ligne = new RuptureDetail();
            ligne.setProduit(produit);
            ligne.setRupture(rupture);
            ligne.setPrixAchat(produit.getIntPAF() == null ? 0 : produit.getIntPAF());
            ligne.setPrixVente(produit.getIntPRICE() == null ? 0 : produit.getIntPRICE());
        }
        ligne.setQty(quantite);
        ligne.setMotif(commentaire.isEmpty() ? null : commentaire);
        ligne.setSaisiPar(em.getReference(TUser.class, user.getLgUSERID()));
        ligne.setDtSaisie(LocalDateTime.now());
        if (nouvelle) {
            em.persist(ligne);
        }
        return new JSONObject().put("success", true).put("ruptureId", rupture.getId()).put("ligneId", ligne.getId())
                .put("reference", rupture.getReference()).put("nouvelle", nouvelle).put("msg",
                        produit.getStrNAME()
                                + (nouvelle ? " : rupture enregistrée chez "
                                        : ruptureId.isEmpty() ? " : déjà noté ce jour-là, ligne mise à jour chez "
                                                : " : déjà dans la liste, ligne mise à jour chez ")
                                + grossiste.getStrLIBELLE() + ".");
    }

    /** Retire une ligne saisie a la main ; la rupture disparait avec sa derniere ligne. Jamais une rupture PharmaML. */
    public JSONObject retirer(String ligneId) {
        RuptureDetail l = StringUtils.isBlank(ligneId) ? null : em.find(RuptureDetail.class, ligneId);
        if (l == null) {
            return echec("Cette ligne n'existe plus.");
        }
        Rupture r = l.getRupture();
        if (r == null || !MANUELLE.equals(r.getOrigine())) {
            return echec("Seule une rupture saisie à la main peut être retirée ici.");
        }
        em.remove(l);
        em.flush();
        Long reste = em.createQuery("SELECT COUNT(o) FROM RuptureDetail o WHERE o.rupture.id = ?1", Long.class)
                .setParameter(1, r.getId()).getSingleResult();
        if (reste == 0) {
            em.remove(r);
        }
        return new JSONObject().put("success", true).put("listeVide", reste == 0).put("msg", "Rupture retirée.");
    }

    static final int LISTES_MAX = 30;

    /** Listes saisies a la main chez un grossiste, la plus recente d'abord : la fenetre propose de les continuer. */
    @SuppressWarnings("unchecked")
    public JSONObject listes(String grossisteId) {
        org.json.JSONArray a = new org.json.JSONArray();
        for (Object[] r : (List<Object[]>) em
                .createQuery("SELECT o.id, o.reference, o.dtCreated, COUNT(d) FROM RuptureDetail d JOIN d.rupture o"
                        + " WHERE o.origine = ?1 AND o.grossiste.lgGROSSISTEID = ?2"
                        + " GROUP BY o.id, o.reference, o.dtCreated ORDER BY o.dtCreated DESC, o.reference DESC")
                .setParameter(1, MANUELLE).setParameter(2, grossisteId).setMaxResults(LISTES_MAX).getResultList()) {
            a.put(new JSONObject().put("id", r[0]).put("reference", r[1]).put("date", String.valueOf(r[2]))
                    .put("produits", ((Number) r[3]).longValue()));
        }
        return new JSONObject().put("success", true).put("data", a);
    }

    private static int n(Integer v) {
        return v == null ? 0 : v;
    }

    /** Une rupture et ses produits, dans l'ordre alphabetique : contenu de la fenetre et de l'impression. */
    public JSONObject contenu(String ruptureId) {
        Rupture r = StringUtils.isBlank(ruptureId) ? null : em.find(Rupture.class, ruptureId);
        if (r == null) {
            return echec("Cette liste n'existe plus.").put("listeAbsente", true);
        }
        org.json.JSONArray a = new org.json.JSONArray();
        long quantite = 0, achat = 0;
        for (RuptureDetail d : em.createQuery(
                "SELECT o FROM RuptureDetail o WHERE o.rupture.id = ?1" + " ORDER BY o.produit.strNAME, o.id",
                RuptureDetail.class).setParameter(1, ruptureId).getResultList()) {
            TFamille f = d.getProduit();
            int qte = n(d.getQty());
            long montant = (long) qte * n(d.getPrixAchat());
            quantite += qte;
            achat += montant;
            a.put(new JSONObject().put("id", d.getId()).put("produitId", f.getLgFAMILLEID())
                    .put("cip", StringUtils.defaultString(f.getIntCIP()))
                    .put("ean13", StringUtils.defaultString(f.getIntEAN13()))
                    .put("produit", StringUtils.defaultString(f.getStrNAME())).put("quantite", qte)
                    .put("prixAchat", n(d.getPrixAchat())).put("prixVente", n(d.getPrixVente())).put("montant", montant)
                    .put("commentaire",
                            StringUtils.defaultString(d.getMotif()))
                    .put("saisiPar",
                            d.getSaisiPar() == null ? "" : (StringUtils.defaultString(d.getSaisiPar().getStrFIRSTNAME())
                                    + " " + StringUtils.defaultString(d.getSaisiPar().getStrLASTNAME())).trim()));
        }
        return new JSONObject().put("success", true).put("id", r.getId()).put("reference", r.getReference())
                .put("manuelle", MANUELLE.equals(r.getOrigine())).put("date", String.valueOf(r.getDtCreated()))
                .put("grossiste", r.getGrossiste() == null ? "" : r.getGrossiste().getStrLIBELLE())
                .put("quantite", quantite).put("montant", achat).put("data", a);
    }

    private Rupture duJour(String grossisteId, LocalDate date) {
        List<Rupture> l = em
                .createQuery("SELECT o FROM Rupture o WHERE o.origine = ?1 AND o.dtCreated = ?2"
                        + " AND o.grossiste.lgGROSSISTEID = ?3 ORDER BY o.reference", Rupture.class)
                .setParameter(1, MANUELLE).setParameter(2, date).setParameter(3, grossisteId).setMaxResults(1)
                .getResultList();
        return l.isEmpty() ? null : l.get(0);
    }

    private List<String> referencesDuJour(LocalDate date) {
        return em.createQuery("SELECT o.reference FROM Rupture o WHERE o.origine = ?1 AND o.dtCreated = ?2",
                String.class).setParameter(1, MANUELLE).setParameter(2, date).getResultList();
    }

    private RuptureDetail ligne(Rupture r, String produitId) {
        List<RuptureDetail> l = em
                .createQuery("SELECT o FROM RuptureDetail o WHERE o.rupture.id = ?1 AND o.produit.lgFAMILLEID = ?2",
                        RuptureDetail.class)
                .setParameter(1, r.getId()).setParameter(2, produitId).setMaxResults(1).getResultList();
        return l.isEmpty() ? null : l.get(0);
    }

    private static JSONObject echec(String msg) {
        return new JSONObject().put("success", false).put("msg", msg);
    }
}
