package rest.service.calculation;

import dal.PrixReferenceType;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import rest.service.calculation.dto.CalculatedShare;
import rest.service.calculation.dto.PartLigneTp;
import rest.service.calculation.dto.SaleItemInput;
import rest.service.calculation.dto.TiersPayantInput;
import rest.service.calculation.dto.TiersPayantPrixInput;

/**
 * Demande du 22/12/2026 : ce que chaque tiers-payant demande sur une ligne (sa base x son taux) face a ce que le moteur
 * lui donne (borne a ce qui reste apres les tiers-payants qui passent avant lui). Lecture seule : aucune part n'est
 * calculee ici, elles viennent toutes du moteur ; la caisse s'en sert pour prevenir qu'une assurance depasse le reste.
 */
public final class PartsDeLaLigne {

    private PartsDeLaLigne() {
    }

    /**
     * @param ligne
     *            la ligne telle que donnee au moteur
     * @param part
     *            le resultat du moteur pour cette ligne
     * @param baseParTiersPayant
     *            valeur de KEY_PRIX_REF_BASE_PAR_TP au moment du calcul
     */
    public static List<PartLigneTp> lire(SaleItemInput ligne, List<TiersPayantInput> tiersPayants, CalculatedShare part,
            boolean baseParTiersPayant) {
        List<PartLigneTp> parts = new ArrayList<>();
        String premier = ligne.getPremierCompteTiersPayantId();
        boolean marquee = premier != null
                && tiersPayants.stream().anyMatch(t -> premier.equals(t.getClientTiersPayantId()));
        for (TiersPayantInput tp : tiersPayants) {
            TiersPayantPrixInput reference = ligne.getPrixAssurances().stream()
                    .filter(p -> tp.getClientTiersPayantId().equals(p.getCompteTiersPayantId())).findFirst()
                    .orElse(null);
            float taux = marquee && premier.equals(tp.getClientTiersPayantId()) ? 1.0f
                    : reference != null && reference.getOptionPrixType() != PrixReferenceType.PRIX_REFERENCE
                            ? reference.getRate() / 100.0f : tp.getTaux();
            BigDecimal base = ligne.getRegularUnitPrice();
            if (marquee || baseParTiersPayant) {
                if (reference != null && reference.getOptionPrixType() != PrixReferenceType.TAUX
                        && reference.getPrice() != null && reference.getPrice() > 0) {
                    base = BigDecimal.valueOf(reference.getPrice());
                }
            } else if (part.getCalculationBasePrice() != null) {
                base = BigDecimal.valueOf(part.getCalculationBasePrice());
            }
            BigDecimal demande = base.multiply(BigDecimal.valueOf(ligne.getQuantity()))
                    .multiply(BigDecimal.valueOf(taux));
            BigDecimal obtenu = part.getTiersPayants().getOrDefault(tp.getClientTiersPayantId(), BigDecimal.ZERO);
            parts.add(new PartLigneTp(tp.getTiersPayantId(), arrondi(demande), arrondi(obtenu)));
        }
        return parts;
    }

    private static int arrondi(BigDecimal montant) {
        return montant.setScale(0, RoundingMode.HALF_UP).intValue();
    }
}
