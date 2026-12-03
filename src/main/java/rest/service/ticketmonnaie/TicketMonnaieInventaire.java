package rest.service.ticketmonnaie;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Ticket monnaie, lot 5b : inventaire des tickets en cours a une date (analyse du 02/12/2026, §5 bis), sans base ni
 * ecran (teste par {@code TicketMonnaieInventaireCoherenceTest}).
 * <ul>
 * <li>le solde d'un ticket a l'arrete est la somme signee de ses mouvements jusqu'a l'arrete inclus ;</li>
 * <li>l'inventaire liste les tickets crees jusqu'a l'arrete dont ce solde est positif ; l'encours est leur somme ;</li>
 * <li>l'inventaire suivant repart du precedent : encours = encours precedent + crees - utilises - rembourses ±
 * corrections - annulations, mouvements de la periode (precedent, arrete] ;</li>
 * <li>les alertes ne sont pas des preuves : ticket au-dessus du plafond, ticket approuve, rembourse peu apres sa
 * creation, vente d'origine annulee, solde du ticket different de la somme de ses mouvements, caissier dont le nombre
 * ou le montant de tickets de la periode depasse le double de la moyenne des autres.</li>
 * </ul>
 */
public final class TicketMonnaieInventaire {

    /** Rembourse moins de 30 minutes apres sa creation. */
    public static final long DELAI_REMBOURSEMENT_VITE_MS = 30L * 60 * 1000;
    /** Un caissier n'est compare aux autres qu'a partir de 5 tickets sur la periode. */
    public static final int MIN_TICKETS_CAISSIER = 5;

    public static final String ALERTE_PLAFOND = "PLAFOND";
    public static final String ALERTE_APPROUVE = "APPROUVE";
    public static final String ALERTE_REMBOURSE_VITE = "REMBOURSE_VITE";
    public static final String ALERTE_VENTE_ANNULEE = "VENTE_ANNULEE";
    public static final String ALERTE_SOLDE_INCOHERENT = "SOLDE_INCOHERENT";
    public static final String ALERTE_CAISSIER = "CAISSIER";

    /** Ticket tel qu'en base. */
    public static final class Ticket {

        final String id;
        final String numero;
        final int initial;
        /** solde courant en base, compare a la somme de tous ses mouvements */
        final int solde;
        final boolean approuve;
        final boolean venteAnnulee;
        final String createurId;
        final long creeLe;

        public Ticket(String id, String numero, int initial, int solde, boolean approuve, boolean venteAnnulee,
                String createurId, long creeLe) {
            this.id = id;
            this.numero = numero;
            this.initial = initial;
            this.solde = solde;
            this.approuve = approuve;
            this.venteAnnulee = venteAnnulee;
            this.createurId = createurId;
            this.creeLe = creeLe;
        }
    }

    /** Mouvement de ticket : type, montant positif, sens (+1 credit, -1 debit), instant. */
    public static final class Mouvement {

        final String ticketId;
        final String type;
        final int montant;
        final int sens;
        final long le;

        public Mouvement(String ticketId, String type, int montant, int sens, long le) {
            this.ticketId = ticketId;
            this.type = type;
            this.montant = montant;
            this.sens = sens;
            this.le = le;
        }
    }

    /** Ligne de l'inventaire : un ticket en cours a l'arrete. */
    public static final class Ligne {

        public final String ticketId;
        public final String numero;
        public final int initial;
        public final int solde;
        public final long creeLe;
        public final List<String> alertes = new ArrayList<>();

        Ligne(Ticket t, int solde) {
            this.ticketId = t.id;
            this.numero = t.numero;
            this.initial = t.initial;
            this.solde = solde;
            this.creeLe = t.creeLe;
        }
    }

    /** Alerte : sur un ticket (meme solde ou hors inventaire) ou sur un caissier. */
    public static final class Alerte {

        public final String type;
        /** numero du ticket ou identifiant du caissier */
        public final String sujet;
        public final String detail;

        Alerte(String type, String sujet, String detail) {
            this.type = type;
            this.sujet = sujet;
            this.detail = detail;
        }
    }

    /** Resultat : lignes, encours et decomposition depuis l'inventaire precedent. */
    public static final class Resultat {

        public final List<Ligne> lignes = new ArrayList<>();
        public final List<Alerte> alertes = new ArrayList<>();
        public long encours;
        public long encoursPrecedent;
        public long creations;
        public long utilisations;
        public long remboursements;
        /** corrections signees (+ credit, - debit) */
        public long corrections;
        public long annulations;

        /** encours precedent + mouvements de la periode, recalcule a part de la somme des lignes */
        public long encoursCalcule() {
            return encoursPrecedent + creations - utilisations - remboursements + corrections - annulations;
        }
    }

    private TicketMonnaieInventaire() {
    }

    /**
     * @param depuis
     *            arrete de l'inventaire precedent (exclu), ou Long.MIN_VALUE s'il n'y en a pas
     * @param arrete
     *            instant de l'arrete (inclus)
     * @param plafond
     *            plafond par ticket ; 0 ou moins : aucune alerte de plafond
     */
    public static Resultat calculer(List<Ticket> tickets, List<Mouvement> mouvements, long depuis, long arrete,
            int plafond) {
        Resultat r = new Resultat();
        Map<String, Ticket> parId = new LinkedHashMap<>();
        tickets.forEach(t -> parId.put(t.id, t));
        Map<String, Long> soldeArrete = new HashMap<>();
        Map<String, Long> soldeDepuis = new HashMap<>();
        Map<String, Long> soldeTotal = new HashMap<>();
        Map<String, Boolean> actifPeriode = new HashMap<>();
        Map<String, Boolean> rembourseVite = new HashMap<>();
        Map<String, Boolean> annule = new HashMap<>();
        for (Mouvement m : mouvements) {
            Ticket t = parId.get(m.ticketId);
            if (t == null) {
                continue;
            }
            long v = (long) m.sens * m.montant;
            soldeTotal.merge(m.ticketId, v, Long::sum);
            if (m.le > arrete) {
                continue;
            }
            soldeArrete.merge(m.ticketId, v, Long::sum);
            if (m.le <= depuis) {
                soldeDepuis.merge(m.ticketId, v, Long::sum);
                continue;
            }
            actifPeriode.put(m.ticketId, Boolean.TRUE);
            switch (m.type) {
            case "CREATION":
                r.creations += m.montant;
                break;
            case "UTILISATION":
                r.utilisations += m.montant;
                break;
            case "REMBOURSEMENT":
                r.remboursements += m.montant;
                if (m.le - t.creeLe < DELAI_REMBOURSEMENT_VITE_MS) {
                    rembourseVite.put(m.ticketId, Boolean.TRUE);
                }
                break;
            case "CORRECTION":
                r.corrections += v;
                break;
            case "ANNULATION":
                r.annulations += m.montant;
                annule.put(m.ticketId, Boolean.TRUE);
                break;
            default:
                break;
            }
        }
        for (Ticket t : tickets) {
            long s = soldeDepuis.getOrDefault(t.id, 0L);
            if (s > 0) {
                r.encoursPrecedent += s;
            }
        }
        Map<String, Ligne> lignes = new HashMap<>();
        for (Ticket t : tickets) {
            long s = soldeArrete.getOrDefault(t.id, 0L);
            if (t.creeLe <= arrete && s > 0) {
                Ligne l = new Ligne(t, (int) s);
                r.lignes.add(l);
                lignes.put(t.id, l);
                r.encours += s;
            }
        }
        r.lignes.sort(Comparator.comparing((Ligne l) -> l.numero));
        // alertes par ticket : tickets mouvementes sur la periode, plus ceux de l'inventaire
        for (Ticket t : tickets) {
            if (!actifPeriode.containsKey(t.id) && !lignes.containsKey(t.id)) {
                continue;
            }
            List<String> a = new ArrayList<>();
            if (plafond > 0 && t.initial > plafond) {
                a.add(ALERTE_PLAFOND);
                r.alertes.add(
                        new Alerte(ALERTE_PLAFOND, t.numero, t.initial + " F pour un plafond de " + plafond + " F"));
            }
            if (t.approuve) {
                a.add(ALERTE_APPROUVE);
                r.alertes.add(new Alerte(ALERTE_APPROUVE, t.numero, "création approuvée par un responsable"));
            }
            if (rembourseVite.containsKey(t.id)) {
                a.add(ALERTE_REMBOURSE_VITE);
                r.alertes.add(
                        new Alerte(ALERTE_REMBOURSE_VITE, t.numero, "remboursé moins de 30 min après sa création"));
            }
            if (t.venteAnnulee || annule.containsKey(t.id)) {
                a.add(ALERTE_VENTE_ANNULEE);
                r.alertes.add(new Alerte(ALERTE_VENTE_ANNULEE, t.numero, "vente d'origine annulée"));
            }
            long total = soldeTotal.getOrDefault(t.id, 0L);
            if (total != t.solde) {
                a.add(ALERTE_SOLDE_INCOHERENT);
                r.alertes.add(new Alerte(ALERTE_SOLDE_INCOHERENT, t.numero,
                        "solde " + t.solde + " F, mouvements " + total + " F"));
            }
            Ligne l = lignes.get(t.id);
            if (l != null) {
                l.alertes.addAll(a);
            }
        }
        r.alertes.addAll(caissiers(tickets, depuis, arrete));
        return r;
    }

    /**
     * Caissiers hors de l'ordinaire sur la periode : nombre ou montant de tickets crees superieur au double de la
     * moyenne des autres caissiers, a partir de {@link #MIN_TICKETS_CAISSIER} tickets.
     */
    static List<Alerte> caissiers(List<Ticket> tickets, long depuis, long arrete) {
        Map<String, long[]> parCaissier = new LinkedHashMap<>();
        for (Ticket t : tickets) {
            if (t.creeLe > depuis && t.creeLe <= arrete) {
                long[] c = parCaissier.computeIfAbsent(t.createurId, k -> new long[2]);
                c[0]++;
                c[1] += t.initial;
            }
        }
        List<Alerte> l = new ArrayList<>();
        int n = parCaissier.size();
        if (n < 2) {
            return l;
        }
        long totalNb = 0, totalMt = 0;
        for (long[] c : parCaissier.values()) {
            totalNb += c[0];
            totalMt += c[1];
        }
        for (Map.Entry<String, long[]> e : parCaissier.entrySet()) {
            long nb = e.getValue()[0], mt = e.getValue()[1];
            if (nb < MIN_TICKETS_CAISSIER) {
                continue;
            }
            // nb > 2 x moyenne des autres <=> nb x (n - 1) > 2 x (total - nb), en entiers
            boolean horsNb = nb * (n - 1) > 2 * (totalNb - nb);
            boolean horsMt = mt * (n - 1) > 2 * (totalMt - mt);
            if (horsNb || horsMt) {
                l.add(new Alerte(ALERTE_CAISSIER, e.getKey(), nb + " ticket(s) pour " + mt + " F sur la période"));
            }
        }
        return l;
    }
}
