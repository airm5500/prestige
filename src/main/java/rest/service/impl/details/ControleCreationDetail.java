package rest.service.impl.details;

/**
 * Gestion des details, defaut n° 4 releve par Codex le 06/12 : controles serveur de la creation INDIVIDUELLE d'un
 * detail (« Créer le détail »), que seul l'ecran appliquait ; un appel direct a {@code produit/create-detail} passait.
 * Classe pure, verifiee par {@code ControleCreationDetailCoherenceTest}.
 * <ul>
 * <li>emplacement principal seulement (Q8, comme la creation en serie) ;</li>
 * <li>prix de vente de 1 a 10 000 000 F (Q10) ;</li>
 * <li>prix d'achat detail = partie entiere du prix d'achat de la boite divise par la contenance (Q1), sauf droit
 * P_UPDATE_PAF : le champ est alors modifiable a l'ecran, comme avant (pas de regression) ; il reste positif ou
 * nul.</li>
 * </ul>
 * La contenance (2 a 5 000) est controlee avant, par {@link CalculPrixDetail#refusContenance}.
 */
public final class ControleCreationDetail {

    private ControleCreationDetail() {
    }

    /** Cause du refus, en clair, ou null si la creation peut se faire. */
    public static String refus(String emplacementId, Integer prix, Integer pafSaisi, Integer pafBoite, int contenance,
            boolean peutModifierPaf) {
        if (!CreateurMassifDetail.EMPLACEMENT_CREATION.equals(emplacementId)) {
            return "La création des fiches détail se fait uniquement depuis l'emplacement principal.";
        }
        String refusPrix = CalculPrixDetail.refusPrix(prix);
        if (refusPrix != null) {
            return refusPrix;
        }
        if (pafSaisi == null || pafSaisi < 0) {
            return "Prix d'achat du détail manquant ou négatif.";
        }
        if (!peutModifierPaf) {
            int attendu = pafAttendu(pafBoite, contenance);
            if (pafSaisi != attendu) {
                return "Prix d'achat du détail " + pafSaisi
                        + " refusé : sans le droit de modifier le prix d'achat, il vaut " + attendu
                        + " (partie entière de " + (pafBoite == null ? 0 : pafBoite) + " / " + contenance + ").";
            }
        }
        return null;
    }

    /** Prix d'achat detail impose sans le droit P_UPDATE_PAF ; un prix d'achat de boite absent vaut 0. */
    public static int pafAttendu(Integer pafBoite, int contenance) {
        return CalculPrixDetail.pafDetail(pafBoite == null || pafBoite < 0 ? 0 : pafBoite, contenance);
    }
}
