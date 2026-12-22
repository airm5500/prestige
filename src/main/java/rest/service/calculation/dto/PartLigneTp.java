package rest.service.calculation.dto;

/** Part d'un tiers-payant sur UNE ligne : montant demande (base x taux) et montant obtenu (borne au reste). */
public class PartLigneTp {

    private final String tiersPayantId;
    private final int demande;
    private final int part;
    /** Vrai si un plafond du tiers-payant (encours, vente, credit) reduit ensuite sa part sur la vente. */
    private boolean plafonne;

    public PartLigneTp(String tiersPayantId, int demande, int part) {
        this.tiersPayantId = tiersPayantId;
        this.demande = demande;
        this.part = part;
    }

    public String getTiersPayantId() {
        return tiersPayantId;
    }

    public int getDemande() {
        return demande;
    }

    public int getPart() {
        return part;
    }

    public boolean isPlafonne() {
        return plafonne;
    }

    public void setPlafonne(boolean plafonne) {
        this.plafonne = plafonne;
    }
}
