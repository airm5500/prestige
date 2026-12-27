package rest.service.vente;

import commonTasks.dto.ClotureVenteParams;
import commonTasks.dto.VenteReglementDTO;
import java.util.Locale;
import util.MobileMoney;

/**
 * Suite du plan du 27/12, point 3 : les 4 derniers caracteres du numero de transaction mobile money, saisis a la vente
 * pour retrouver plus tard le paiement dans le releve de l'operateur.
 */
public final class CodeTransactionMobile {

    /** A 1, la saisie est obligatoire a l'ecran de vente. */
    public static final String KEY = "KEY_CODE_TRANSACTION_MOBILE";
    public static final int TAILLE = 4;

    private CodeTransactionMobile() {
    }

    /**
     * Les 4 derniers caracteres (chiffres et lettres sans accent, en majuscules) d'une saisie ou d'un numero complet ;
     * null s'il y en a moins de 4.
     */
    public static String normaliser(String saisie) {
        if (saisie == null) {
            return null;
        }
        String s = saisie.replaceAll("[^0-9A-Za-z]", "").toUpperCase(Locale.ROOT);
        return s.length() < TAILLE ? null : s.substring(s.length() - TAILLE);
    }

    /** Une part effectivement payee par mobile money. */
    static boolean concerne(VenteReglementDTO r) {
        return r != null && r.getMontant() > 0 && MobileMoney.est(r.getTypeReglement());
    }

    /**
     * Motif du refus d'une cloture, null si elle est bonne. Seul l'ecran de vente ({@code essaiCloture} present) est
     * tenu de saisir le code : l'application mobile et la cloture automatique d'un paiement deja recu passent sans lui.
     * Un code fourni mais trop court est refuse dans tous les cas, s'il est obligatoire.
     */
    public static String refus(ClotureVenteParams p, boolean obligatoire) {
        if (p == null || !obligatoire || p.getReglements() == null) {
            return null;
        }
        for (VenteReglementDTO r : p.getReglements()) {
            boolean fourni = r != null && r.getCodeTransaction() != null && !r.getCodeTransaction().isBlank();
            if (concerne(r) && normaliser(r.getCodeTransaction()) == null && (fourni || p.getEssaiCloture() != null)) {
                return "Saisissez les " + TAILLE + " derniers caractères du numéro de transaction mobile money.";
            }
        }
        return null;
    }

    /** Parametre a 0 : aucun code n'est enregistre, meme s'il est fourni (borne, application mobile). */
    public static void oublier(ClotureVenteParams p) {
        if (p != null && p.getReglements() != null) {
            p.getReglements().stream().filter(java.util.Objects::nonNull).forEach(r -> r.setCodeTransaction(null));
        }
    }

    /** Code a enregistrer pour ce reglement : jamais sur un mode qui n'est pas du mobile money. */
    public static String aEnregistrer(VenteReglementDTO r) {
        return concerne(r) ? normaliser(r.getCodeTransaction()) : null;
    }
}
