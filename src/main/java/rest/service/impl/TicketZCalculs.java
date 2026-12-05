package rest.service.impl;

import java.util.Collection;
import rest.service.dto.TicketZDTO;

/**
 * Demande du 04/12 (ticket Z, capitale) : les montants calcules du ticket Z, au meme endroit pour le ticket imprime et
 * l'ecran « Ticket Z ». Classe pure, verifiee par un test de coherence.
 * <ul>
 * <li>par caisse : especes hors ticket monnaie, solde du ticket monnaie (monnaie gardee - monnaie remboursee) et point
 * caissiere reel = especes hors ticket monnaie + solde du ticket monnaie (l'argent qui doit etre dans le tiroir) ;</li>
 * <li>totaux : chiffre d'affaires global (net TTC des ventes de la periode, toutes caisses), total des monnaies dues
 * (gardees en ticket) et des monnaies remboursees.</li>
 * </ul>
 */
public final class TicketZCalculs {

    public static final String LIBELLE_ESPECE_VENTES = "Espèce(COMPT/CRED)";
    public static final String LIBELLE_CREDIT = "Crédit(ASS/CARN)";
    public static final String LIBELLE_TOTAL_CREDIT = "TOTAL CRÉDIT(ASS/CARN)";
    public static final String LIBELLE_ESPECE_HORS_TM = "Total espèce hors ticket monnaie";
    public static final String LIBELLE_SOLDE_TM = "Solde ticket monnaie";
    public static final String LIBELLE_POINT_REEL = "POINT CAISSIÈRE RÉEL";
    public static final String LIBELLE_CA_GLOBAL = "CHIFFRE D'AFFAIRES TOTAL GLOBAL";
    public static final String LIBELLE_HORS_CA = "VENTES HORS CHIFFRE D'AFFAIRES";
    public static final String LIBELLE_MONNAIE_DUE = "TOTAL MONNAIES DUES (TICKET)";
    public static final String LIBELLE_MONNAIE_REMBOURSEE = "TOTAL MONNAIES REMBOURSÉES";

    private TicketZCalculs() {
    }

    /** Especes de la caisse sans le ticket monnaie : ventes + entrees + reglements + sorties (negatives). */
    public static long especesHorsTicketMonnaie(TicketZDTO v) {
        return v.getTotalEsp() + v.getTotalEntreeEsp() + v.getTotalReglementEsp() + v.getTotalSortieEsp();
    }

    /** Solde du ticket monnaie de la caisse : monnaie gardee (positive) + monnaie remboursee (negative). */
    public static long soldeTicketMonnaie(TicketZDTO v) {
        return v.getTotalTicketMonnaieConserve() + v.getTotalTicketMonnaieRembourse();
    }

    /** Point caissiere reel : especes hors ticket monnaie + solde du ticket monnaie (le « Total espèce » d'avant). */
    public static long pointCaissiere(TicketZDTO v) {
        return especesHorsTicketMonnaie(v) + soldeTicketMonnaie(v);
    }

    /** Vrai si la caisse a garde ou rembourse de la monnaie : les lignes du ticket monnaie sont alors imprimees. */
    public static boolean aTicketMonnaie(TicketZDTO v) {
        return v.getTotalTicketMonnaieConserve() != 0 || v.getTotalTicketMonnaieRembourse() != 0;
    }

    /** Chiffre d'affaires global : somme des chiffres d'affaires des caisses. */
    public static long chiffreAffairesGlobal(Collection<TicketZDTO> tickets) {
        long total = 0;
        for (TicketZDTO v : tickets) {
            total += v.getChiffreAffaires();
        }
        return total;
    }

    /**
     * Retour du 05/12 : chiffre d'affaires d'une caisse = net des ventes - ventes de produits hors chiffre d'affaires
     * (meme regle que la balance).
     */
    public static long chiffreAffairesCaisse(long netVentes, long horsChiffreAffaires) {
        return netVentes - horsChiffreAffaires;
    }

    /** Ventes de produits hors chiffre d'affaires, toutes caisses. */
    public static long horsChiffreAffairesGlobal(Collection<TicketZDTO> tickets) {
        long total = 0;
        for (TicketZDTO v : tickets) {
            total += v.getHorsChiffreAffaires();
        }
        return total;
    }

    /** Total des monnaies dues : monnaie gardee en ticket monnaie, toutes caisses. */
    public static long monnaiesDues(Collection<TicketZDTO> tickets) {
        long total = 0;
        for (TicketZDTO v : tickets) {
            total += v.getTotalTicketMonnaieConserve();
        }
        return total;
    }

    /** Total des monnaies remboursees (montant positif), toutes caisses. */
    public static long monnaiesRemboursees(Collection<TicketZDTO> tickets) {
        long total = 0;
        for (TicketZDTO v : tickets) {
            total += Math.abs(v.getTotalTicketMonnaieRembourse());
        }
        return total;
    }
}
