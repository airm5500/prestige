package rest.service.impl.details;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Gestion des details, lot 2 (04/12/2026) : prix d'une fiche detail a partir de sa boite.
 * <ul>
 * <li>Prix d'achat detail = partie entiere de (prix d'achat boite / contenance) : aucun arrondi (decision du 04/12,
 * Q1). 1 005 / 10 = 100,5 donne 100.</li>
 * <li>Prix de vente detail theorique = prix de vente boite / contenance, exact (4 decimales, pour l'historique).</li>
 * <li>Prix de vente propose = plafond((prix boite / contenance) / 5) x 5 : aux 5 F superieurs, un multiple de 5 reste
 * inchange (cahier, 6.2). L'arrondi est applique une seule fois, sur le quotient exact.</li>
 * <li>Prix saisi a la main : tout entier de 1 a {@link #PRIX_MAX} ; s'il n'est pas un multiple de 5, une alerte, sans
 * blocage (decision du 04/12, Q2).</li>
 * </ul>
 * Tout se calcule en {@link BigDecimal} : jamais de flottant binaire.
 */
public final class CalculPrixDetail {

    /** Contenance : entier strictement superieur a 1 (cahier, 4.2), au plus 5 000 (decision du 04/12, Q10). */
    public static final int CONTENANCE_MIN = 2;
    public static final int CONTENANCE_MAX = 5_000;
    /** Prix de vente detail : de 1 a 10 000 000 F (Q10). */
    public static final int PRIX_MAX = 10_000_000;
    private static final BigDecimal CINQ = BigDecimal.valueOf(5);

    private CalculPrixDetail() {
    }

    /** Motif du refus d'une contenance, ou {@code null} si elle est valide. */
    public static String refusContenance(Integer contenance) {
        if (contenance == null) {
            return "Contenance manquante : nombre d'unités de détail par boîte (2 à " + CONTENANCE_MAX + ").";
        }
        if (contenance < CONTENANCE_MIN) {
            return "Contenance " + contenance + " refusée : une boîte doit contenir au moins 2 unités de détail.";
        }
        if (contenance > CONTENANCE_MAX) {
            return "Contenance " + contenance + " refusée : au plus " + CONTENANCE_MAX + " unités par boîte.";
        }
        return null;
    }

    /** Motif du refus d'un prix de vente detail, ou {@code null} s'il est valide. */
    public static String refusPrix(Integer prix) {
        if (prix == null) {
            return "Prix de vente du détail manquant.";
        }
        if (prix < 1 || prix > PRIX_MAX) {
            return "Prix de vente du détail " + prix + " refusé : de 1 à " + PRIX_MAX + " F.";
        }
        return null;
    }

    /** Prix d'achat detail : partie entiere du quotient, sans arrondi. Contenance valide et prix positif attendus. */
    public static int pafDetail(int pafBoite, int contenance) {
        return BigDecimal.valueOf(pafBoite).divide(BigDecimal.valueOf(contenance), 0, RoundingMode.DOWN)
                .intValueExact();
    }

    /** Prix de vente detail theorique, exact a 4 decimales (arrondi au plus proche sur la 4e decimale). */
    public static BigDecimal prixTheorique(int prixBoite, int contenance) {
        return BigDecimal.valueOf(prixBoite).divide(BigDecimal.valueOf(contenance), 4, RoundingMode.HALF_UP);
    }

    /** Prix de vente propose : quotient exact arrondi aux 5 F superieurs. */
    public static int prixPropose(int prixBoite, int contenance) {
        BigDecimal paquetsDeCinq = BigDecimal.valueOf(prixBoite).divide(BigDecimal.valueOf(contenance).multiply(CINQ),
                0, RoundingMode.CEILING);
        return paquetsDeCinq.multiply(CINQ).intValueExact();
    }

    /** Vrai si le prix est un multiple de 5 (sinon : alerte dans la cellule, sans blocage). */
    public static boolean multipleDeCinq(int prix) {
        return prix % 5 == 0;
    }
}
