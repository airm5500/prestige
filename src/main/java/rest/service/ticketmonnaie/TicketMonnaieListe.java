package rest.service.ticketmonnaie;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Ticket monnaie, lot 5 : agregation de la liste du menu « Tickets monnaie », sans base ni ecran (testee par
 * {@code TicketMonnaieListeCoherenceTest}).
 * <p>
 * Les filtres portent sur les MOUVEMENTS (analyse du 02/12/2026) :
 * <ul>
 * <li>TOUS : tout ticket qui a un mouvement retenu ;</li>
 * <li>REGLEMENT : les utilisations en reglement de vente (UTILISATION) ;</li>
 * <li>HORS_REGLEMENT : les remboursements et les corrections.</li>
 * </ul>
 * Un ticket utilise 800 et rembourse 500 figure dans les deux filtres, avec 800 et 500 ; son montant initial n'est
 * compte qu'une fois par liste.
 */
public final class TicketMonnaieListe {

    public enum Filtre {
        TOUS, REGLEMENT, HORS_REGLEMENT;

        /** Filtre lu strictement : inconnu ou absent = TOUS. */
        public static Filtre lire(String v) {
            for (Filtre f : values()) {
                if (f.name().equalsIgnoreCase(v == null ? "" : v.trim())) {
                    return f;
                }
            }
            return TOUS;
        }

        boolean retient(String type) {
            switch (this) {
            case REGLEMENT:
                return "UTILISATION".equals(type);
            case HORS_REGLEMENT:
                return "REMBOURSEMENT".equals(type) || "CORRECTION".equals(type);
            default:
                return true;
            }
        }
    }

    /** Mouvement d'un ticket : type, montant positif et sens (+1 credit, -1 debit). */
    public static final class Mouvement {

        final String ticketId;
        final String type;
        final int montant;
        final int sens;

        public Mouvement(String ticketId, String type, int montant, int sens) {
            this.ticketId = ticketId;
            this.type = type;
            this.montant = montant;
            this.sens = sens;
        }
    }

    /** Ligne de la liste : un ticket et ses mouvements de la periode, par nature. */
    public static final class Ligne {

        public final String ticketId;
        public final int initial;
        public final int solde;
        public int utilise;
        public int rembourse;
        /** corrections signees (+ credit, - debit) */
        public int corrige;
        public int annule;
        /** somme des mouvements retenus par le filtre (utilisations, remboursements et corrections en valeur) */
        public int montantFiltre;
        public int nbMouvements;

        Ligne(String ticketId, int initial, int solde) {
            this.ticketId = ticketId;
            this.initial = initial;
            this.solde = solde;
        }
    }

    /** Totaux de la liste filtree : chaque ticket compte une fois pour l'initial et le solde. */
    public static final class Totaux {

        public int nombre;
        public long initial;
        public long solde;
        public long utilise;
        public long rembourse;
        public long corrige;
        public long montantFiltre;
    }

    private TicketMonnaieListe() {
    }

    /**
     * Lignes retenues, dans l'ordre des tickets donnes.
     *
     * @param tickets
     *            id du ticket -> {initial, solde}, dans l'ordre d'affichage
     * @param mouvements
     *            mouvements de la periode (ou de tout temps, en recherche par date de creation)
     * @param parMouvement
     *            vrai : seuls les tickets qui ont un mouvement retenu par le filtre figurent ; faux (recherche par date
     *            de creation) : tous les tickets donnes figurent, en TOUS, ou ceux qui ont un mouvement retenu sinon
     */
    public static List<Ligne> lignes(Map<String, int[]> tickets, List<Mouvement> mouvements, Filtre filtre,
            boolean parMouvement) {
        Map<String, Ligne> parTicket = new LinkedHashMap<>();
        tickets.forEach((id, v) -> parTicket.put(id, new Ligne(id, v[0], v[1])));
        Map<String, Boolean> retenu = new LinkedHashMap<>();
        for (Mouvement m : mouvements) {
            Ligne l = parTicket.get(m.ticketId);
            if (l == null) {
                continue;
            }
            switch (m.type) {
            case "UTILISATION":
                l.utilise += m.montant;
                break;
            case "REMBOURSEMENT":
                l.rembourse += m.montant;
                break;
            case "CORRECTION":
                l.corrige += m.sens * m.montant;
                break;
            case "ANNULATION":
                l.annule += m.montant;
                break;
            default:
                break;
            }
            l.nbMouvements++;
            if (filtre.retient(m.type)) {
                retenu.put(m.ticketId, Boolean.TRUE);
                if (filtre != Filtre.TOUS) {
                    l.montantFiltre += "CORRECTION".equals(m.type) ? m.sens * m.montant : m.montant;
                }
            }
        }
        List<Ligne> r = new ArrayList<>();
        for (Ligne l : parTicket.values()) {
            boolean garde = filtre == Filtre.TOUS ? (!parMouvement || retenu.containsKey(l.ticketId))
                    : retenu.containsKey(l.ticketId);
            if (garde) {
                if (filtre == Filtre.TOUS) {
                    l.montantFiltre = l.utilise + l.rembourse - l.corrige;
                }
                r.add(l);
            }
        }
        return r;
    }

    public static Totaux totaux(List<Ligne> lignes) {
        Totaux t = new Totaux();
        for (Ligne l : lignes) {
            t.nombre++;
            t.initial += l.initial;
            t.solde += l.solde;
            t.utilise += l.utilise;
            t.rembourse += l.rembourse;
            t.corrige += l.corrige;
            t.montantFiltre += l.montantFiltre;
        }
        return t;
    }
}
