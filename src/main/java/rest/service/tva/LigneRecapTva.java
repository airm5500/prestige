package rest.service.tva;

/** Ligne de l'etat annuel des taxes : un mois, ou le total de l'annee (mois = 0). */
public class LigneRecapTva implements java.io.Serializable {

    private static final long serialVersionUID = 1L;

    private final int mois;
    private final String libelle;
    private final long ht;
    private final long exonere;
    private final long taxable;
    private final long exigible;
    private final long deductible;

    LigneRecapTva(int mois, String libelle, long exonere, long taxable, long exigible, long deductible) {
        this.mois = mois;
        this.libelle = libelle;
        this.ht = exonere + taxable;
        this.exonere = exonere;
        this.taxable = taxable;
        this.exigible = exigible;
        this.deductible = deductible;
    }

    public int getMois() {
        return mois;
    }

    public String getLibelle() {
        return libelle;
    }

    /** Chiffre d'affaires hors taxes (X). */
    public long getHt() {
        return ht;
    }

    public long getExonere() {
        return exonere;
    }

    /** Chiffre d'affaires hors taxes soumis a la TVA (Y). */
    public long getTaxable() {
        return taxable;
    }

    /** TVA des ventes, au taux de chaque produit (Z). */
    public long getExigible() {
        return exigible;
    }

    /** TVA des bons de livraison entres en stock, au mois de leur date de livraison. */
    public long getDeductible() {
        return deductible;
    }

    /** Exigible moins deductible ; negatif, il est affiche tel quel. */
    public long getTvaAPayer() {
        return exigible - deductible;
    }
}
