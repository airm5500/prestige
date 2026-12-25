package rest.service.impl;

import dal.TSuggestionReserve;
import dal.TSuggestionReserveDetail;
import java.util.Collection;

/**
 * Plan du 20/12, point 4.b : regles de la cloture d'une suggestion de reserve traitee en partie, sans acces a la base
 * (verifiees par ClotureSuggestionReserveCoherenceTest).
 *
 * <p>
 * Une ligne est « resolue » quand plus rien ne peut lui arriver : traitee (mouvement fait), retiree, ou annulee
 * (mouvement fait puis defait). Toute autre ligne (proposee, modifiee, en echec) reste a faire. Cloturer garde les
 * mouvements deja faits et retire les lignes restant a faire, avec un motif qui dit combien.
 */
final class ClotureSuggestionReserve {

    private ClotureSuggestionReserve() {
    }

    /** Plus rien ne peut arriver a la ligne : elle n'est ni retiree ni comptee par la cloture. */
    static boolean resolue(String etat) {
        return TSuggestionReserveDetail.ETAT_TRAITEE.equals(etat)
                || TSuggestionReserveDetail.ETAT_SUPPRIMEE.equals(etat)
                || TSuggestionReserveDetail.ETAT_ANNULEE.equals(etat);
    }

    static int traitees(Collection<String> etats) {
        int n = 0;
        for (String e : etats) {
            if (TSuggestionReserveDetail.ETAT_TRAITEE.equals(e)) {
                n++;
            }
        }
        return n;
    }

    /** Lignes que la cloture retire : toutes celles qui ne sont pas resolues. */
    static int aRetirer(Collection<String> etats) {
        int n = 0;
        for (String e : etats) {
            if (!resolue(e)) {
                n++;
            }
        }
        return n;
    }

    /**
     * Le bouton « Clôturer » n'a de sens que sur une suggestion EN_COURS qui a deja au moins une ligne traitee : sans
     * mouvement, on la supprime ; a traiter, on la traite ; deja close, il n'y a rien a faire.
     */
    static boolean cloturable(String statut, Collection<String> etats) {
        return TSuggestionReserve.STATUT_EN_COURS.equals(statut) && traitees(etats) > 0;
    }

    /**
     * Apres le retrait d'une ligne : la suggestion, deja traitee en partie, n'a plus aucune ligne a faire. Elle est
     * alors terminee, comme apres un traitement complet.
     */
    static boolean termineeApresRetrait(String statut, Collection<String> etats) {
        return cloturable(statut, etats) && aRetirer(etats) == 0;
    }

    /** Motif pose sur chaque ligne retiree par la cloture (colonne de 255 caracteres). */
    static String motif(int lignesNonTraitees) {
        return "Clôturée avec " + lignesNonTraitees
                + (lignesNonTraitees > 1 ? " lignes non traitées" : " ligne non traitée");
    }
}
