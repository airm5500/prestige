package rest.service.impl.details;

import java.math.BigDecimal;
import java.util.Objects;

/**
 * Gestion des details, lot 2 (04/12/2026) : controle d'une ligne du panier du createur massif, sans acces a la base
 * (les faits lus en base arrivent dans {@link Boite}). Une ligne est {@link Etat#PRET} ou porte la premiere cause qui
 * la bloque ; un seul blocage suffit a refuser tout le lot (decision du 04/12, Q3 : tout ou rien, en disant ce qui a
 * bloque).
 */
public final class ControleLigneDetail {

    /** Longueurs des colonnes t_famille.str_NAME et int_CIP. */
    public static final int NOM_MAX = 60;
    public static final int CIP_MAX = 20;
    /** Suffixes de la creation individuelle (ProduitServiceImpl.createProduitDetail) : on ne les reinvente pas. */
    public static final String SUFFIXE_CIP = "D";
    public static final String SUFFIXE_NOM = " DET";

    /** Etats d'une ligne : code transmis a l'ecran et libelle court. */
    public enum Etat {
        PRET("Prêt"), DOUBLON("En double dans le panier"), BOITE_INTROUVABLE("Boîte introuvable ou inactive"),
        DEJA_DETAIL("Produit déjà détail"), EXISTANT("Détail déjà existant"), DETAIL_DESACTIVE("Détail désactivé"),
        DONNEE_MANQUANTE("Donnée manquante"), CONTENANCE_INVALIDE("Contenance invalide"),
        PRIX_INVALIDE("Prix invalide"), SEUIL_INVALIDE("Seuil invalide"), PRIX_SOURCE_CHANGE("Prix boîte modifié"),
        CIP_PRIS("CIP détail déjà utilisé"), NOM_TROP_LONG("Nom trop long"), CREE("Créé"), NON_CREE("Non créé"),
        ECHEC("Échec");

        public final String libelle;

        Etat(String libelle) {
            this.libelle = libelle;
        }
    }

    /** Ce que l'ecran demande pour une boite. */
    public static final class Demande {
        public final String boiteId;
        public final Integer contenance;
        public final Integer prixVente;
        public final Integer seuil;
        public final Integer pafBoiteVu;
        public final Integer prixBoiteVu;

        public Demande(String boiteId, Integer contenance, Integer prixVente, Integer seuil, Integer pafBoiteVu,
                Integer prixBoiteVu) {
            this.boiteId = boiteId;
            this.contenance = contenance;
            this.prixVente = prixVente;
            this.seuil = seuil;
            this.pafBoiteVu = pafBoiteVu;
            this.prixBoiteVu = prixBoiteVu;
        }
    }

    /** Ce que la base dit de la boite (null : introuvable). */
    public static final class Boite {
        public final String id;
        public final String cip;
        public final String nom;
        public final boolean active;
        public final boolean estDetail;
        public final boolean marqueDetailExistant;
        public final boolean aDetailActif;
        public final Integer paf;
        public final Integer prix;

        public Boite(String id, String cip, String nom, boolean active, boolean estDetail, boolean marqueDetailExistant,
                boolean aDetailActif, Integer paf, Integer prix) {
            this.id = id;
            this.cip = cip;
            this.nom = nom;
            this.active = active;
            this.estDetail = estDetail;
            this.marqueDetailExistant = marqueDetailExistant;
            this.aDetailActif = aDetailActif;
            this.paf = paf;
            this.prix = prix;
        }

        /** CIP de la fiche detail, regle de la creation individuelle. */
        public String cipDetail() {
            return cip == null ? null : cip.trim() + SUFFIXE_CIP;
        }

        /** Nom de la fiche detail, regle de la creation individuelle. */
        public String nomDetail() {
            return util.NomSaisi.normaliser(nom == null ? "" : nom) + SUFFIXE_NOM;
        }
    }

    /** Resultat d'une ligne : etat, message, et les valeurs qui seront ecrites. */
    public static final class Resultat {
        public final Etat etat;
        public final String message;
        public final Integer pafDetail;
        public final BigDecimal prixTheorique;
        public final Integer prixPropose;
        public final Integer prixFinal;
        public final int seuil;
        public final boolean alerteMultipleDeCinq;

        Resultat(Etat etat, String message, Integer pafDetail, BigDecimal prixTheorique, Integer prixPropose,
                Integer prixFinal, int seuil, boolean alerteMultipleDeCinq) {
            this.etat = etat;
            this.message = message;
            this.pafDetail = pafDetail;
            this.prixTheorique = prixTheorique;
            this.prixPropose = prixPropose;
            this.prixFinal = prixFinal;
            this.seuil = seuil;
            this.alerteMultipleDeCinq = alerteMultipleDeCinq;
        }
    }

    private ControleLigneDetail() {
    }

    private static Resultat bloque(Etat etat, String message) {
        return new Resultat(etat, message, null, null, null, null, 0, false);
    }

    /**
     * Controle d'une ligne. {@code cipPris} : le CIP detail est deja porte par une autre fiche (ou un code grossiste) ;
     * {@code doublon} : la meme boite figure plus haut dans le panier.
     */
    public static Resultat controler(Demande d, Boite b, boolean cipPris, boolean doublon) {
        if (doublon) {
            return bloque(Etat.DOUBLON, "Cette boîte figure déjà plus haut dans le panier.");
        }
        if (b == null || !b.active) {
            return bloque(Etat.BOITE_INTROUVABLE, "Boîte introuvable ou désactivée : retirez-la du panier.");
        }
        if (b.estDetail) {
            return bloque(Etat.DEJA_DETAIL, "Ce produit est lui-même un détail : il ne peut pas être déconditionné.");
        }
        if (b.aDetailActif) {
            return bloque(Etat.EXISTANT, "Cette boîte a déjà un détail : rien à créer.");
        }
        if (b.marqueDetailExistant) {
            return bloque(Etat.DETAIL_DESACTIVE,
                    "Le détail de cette boîte existe mais est désactivé : réactivez-le depuis la fiche article.");
        }
        if (b.cip == null || b.cip.trim().isEmpty() || b.paf == null || b.paf < 0 || b.prix == null || b.prix < 1) {
            return bloque(Etat.DONNEE_MANQUANTE,
                    "CIP, prix d'achat ou prix de vente de la boîte manquant : complétez la fiche de la boîte.");
        }
        String refusContenance = CalculPrixDetail.refusContenance(d.contenance);
        if (refusContenance != null) {
            return bloque(Etat.CONTENANCE_INVALIDE, refusContenance);
        }
        if ((d.pafBoiteVu != null && !Objects.equals(d.pafBoiteVu, b.paf))
                || (d.prixBoiteVu != null && !Objects.equals(d.prixBoiteVu, b.prix))) {
            return bloque(Etat.PRIX_SOURCE_CHANGE, "Les prix de la boîte ont changé depuis l'ajout au panier (achat "
                    + b.paf + " F, vente " + b.prix + " F) : vérifiez la ligne et revalidez.");
        }
        if (d.seuil != null && (d.seuil < 0 || d.seuil > SeuilDetail.MAX)) {
            return bloque(Etat.SEUIL_INVALIDE, SeuilDetail.LIBELLE + " : de 0 à " + SeuilDetail.MAX + " unités.");
        }
        int pafDetail = CalculPrixDetail.pafDetail(b.paf, d.contenance);
        BigDecimal theorique = CalculPrixDetail.prixTheorique(b.prix, d.contenance);
        int propose = CalculPrixDetail.prixPropose(b.prix, d.contenance);
        Integer prixFinal = d.prixVente == null ? Integer.valueOf(propose) : d.prixVente;
        String refusPrix = CalculPrixDetail.refusPrix(prixFinal);
        if (refusPrix != null) {
            return bloque(Etat.PRIX_INVALIDE, refusPrix);
        }
        if (prixFinal < pafDetail) {
            return bloque(Etat.PRIX_INVALIDE, "Prix de vente du détail (" + prixFinal
                    + " F) inférieur à son prix d'achat (" + pafDetail + " F).");
        }
        if (b.cipDetail().length() > CIP_MAX) {
            return bloque(Etat.DONNEE_MANQUANTE, "CIP de la boîte trop long pour lui ajouter « D ».");
        }
        if (cipPris) {
            return bloque(Etat.CIP_PRIS, "Le code " + b.cipDetail() + " est déjà utilisé par un autre produit.");
        }
        if (b.nomDetail().length() > NOM_MAX) {
            return bloque(Etat.NOM_TROP_LONG,
                    "Le nom du détail dépasserait " + NOM_MAX + " caractères : raccourcissez le nom de la boîte.");
        }
        int seuil = SeuilDetail.valeur(d.seuil);
        return new Resultat(Etat.PRET, "", pafDetail, theorique, propose, prixFinal, seuil,
                !CalculPrixDetail.multipleDeCinq(prixFinal));
    }
}
