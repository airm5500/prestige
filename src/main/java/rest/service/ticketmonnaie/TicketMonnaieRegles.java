package rest.service.ticketmonnaie;

/**
 * Regles de calcul du ticket monnaie (analyse du 02/12/2026, lots 1, 3, 4 et 6), sans ecran ni base : la meme fonction
 * sert au serveur et, recopiee a l'identique, a l'affichage de l'ecran de vente.
 * <p>
 * Montants en FCFA entiers. Vocabulaire :
 * <ul>
 * <li>monnaie due : recu - part client (ce que la caisse doit rendre) ;</li>
 * <li>monnaie remise : ce que la caissiere rend vraiment ;</li>
 * <li>ticket : monnaie due - monnaie remise, la dette de la pharmacie envers le client.</li>
 * </ul>
 * Le ticket n'est cree que sur une vente reglee exclusivement en especes (decision du 02/12), jamais au-dela du plafond
 * sans l'approbation d'un responsable (1 000 F par ticket, 5 000 F par session de caisse, 02/12 et 03/12).
 */
public final class TicketMonnaieRegles {

    /** Type de mouvement de caisse : la monnaie gardee entre en caisse (V8.0.4). */
    public static final String TYPE_MVT_CONSERVE = "11";
    /** Type de mouvement de caisse : le remboursement d'un ticket sort de la caisse (V8.0.4). */
    public static final String TYPE_MVT_REMBOURSE = "12";
    /** Type et mode de reglement « Ticket monnaie » (V8.0.4, lot 6). */
    public static final String MODE_REGLEMENT = "21";
    /** Libelles des lecteurs de caisse (Ticket Z, balance, recapitulatif). */
    public static final String LIBELLE_CONSERVE = "Monnaie conservée (ticket)";
    public static final String LIBELLE_REMBOURSE = "Ticket monnaie remboursé";

    /** Types de mouvement d'un ticket. */
    public enum TypeMouvement {
        CREATION(1), UTILISATION(-1), REMBOURSEMENT(-1), CORRECTION(0), ANNULATION(0);

        /** +1 : credite le ticket ; -1 : le debite ; 0 : sens donne par le mouvement. */
        public final int sensParDefaut;

        TypeMouvement(int sens) {
            this.sensParDefaut = sens;
        }
    }

    /** Resultat du calcul a la cloture d'une vente. */
    public static final class Calcul {

        public final int monnaieDue;
        public final int monnaieRemise;
        public final int ticket;
        /** Vrai si le ticket depasse un plafond : la vente attend l'approbation d'un responsable. */
        public final boolean approbationRequise;
        /** Motif du refus, ou null si le calcul est accepte. */
        public final String refus;

        Calcul(int monnaieDue, int monnaieRemise, int ticket, boolean approbationRequise, String refus) {
            this.monnaieDue = monnaieDue;
            this.monnaieRemise = monnaieRemise;
            this.ticket = ticket;
            this.approbationRequise = approbationRequise;
            this.refus = refus;
        }

        public boolean accepte() {
            return refus == null;
        }
    }

    public static final String REFUS_RECU_INSUFFISANT = "Le montant reçu ne couvre pas la part du client.";
    public static final String REFUS_REMISE_NEGATIVE = "La monnaie remise ne peut pas être négative.";
    public static final String REFUS_REMISE_SUPERIEURE = "La monnaie remise dépasse la monnaie due.";
    public static final String REFUS_SANS_TICKET = "Toute la monnaie est remise : aucun ticket à créer.";
    public static final String REFUS_PLAFOND_ABSENT = "Le plafond du ticket monnaie n'est pas paramétré : aucun ticket possible.";
    public static final String REFUS_SOLDE_INSUFFISANT = "Le solde du ticket est insuffisant.";
    public static final String REFUS_MONTANT = "Le montant doit être un entier strictement positif.";

    /**
     * Monnaie due au-dela de laquelle le montant recu est tenu pour une erreur de frappe (code-barres scanne dans le
     * champ, zeros en trop) : aucune coupure n'exige de rendre 10 000 F ou plus. Analyse du 02/12, §2.4 bis.
     */
    public static final int MONNAIE_DUE_MAX = 10_000;
    public static final String REFUS_RECU_ABERRANT = "Montant reçu manifestement erroné (monnaie due de 10 000 F ou"
            + " plus) : corrigez le montant reçu.";

    private TicketMonnaieRegles() {
    }

    /** Vrai si la monnaie due trahit une erreur de saisie du montant recu. */
    public static boolean recuAberrant(long monnaieDue) {
        return monnaieDue >= MONNAIE_DUE_MAX;
    }

    /**
     * Calcul du ticket a la cloture.
     *
     * @param partClient
     *            part du client payee en especes (net de la vente au comptant)
     * @param recu
     *            especes recues
     * @param monnaieRemise
     *            monnaie rendue par la caissiere
     * @param plafondTicket
     *            plafond par ticket ; 0 ou moins : aucun ticket possible (jamais « sans limite »)
     * @param plafondSession
     *            plafond cumule de la session ; 0 ou moins : aucun ticket possible
     * @param cumulSession
     *            tickets deja crees dans la session (non annules)
     */
    public static Calcul calculer(int partClient, int recu, int monnaieRemise, int plafondTicket, int plafondSession,
            int cumulSession) {
        int due = recu - partClient;
        if (partClient < 0 || due < 0) {
            return new Calcul(Math.max(due, 0), monnaieRemise, 0, false, REFUS_RECU_INSUFFISANT);
        }
        if (monnaieRemise < 0) {
            return new Calcul(due, monnaieRemise, 0, false, REFUS_REMISE_NEGATIVE);
        }
        if (monnaieRemise > due) {
            return new Calcul(due, monnaieRemise, 0, false, REFUS_REMISE_SUPERIEURE);
        }
        int ticket = due - monnaieRemise;
        if (ticket == 0) {
            return new Calcul(due, monnaieRemise, 0, false, REFUS_SANS_TICKET);
        }
        if (plafondTicket <= 0 || plafondSession <= 0) {
            return new Calcul(due, monnaieRemise, ticket, false, REFUS_PLAFOND_ABSENT);
        }
        boolean approbation = ticket > plafondTicket || (long) Math.max(cumulSession, 0) + ticket > plafondSession;
        return new Calcul(due, monnaieRemise, ticket, approbation, null);
    }

    /**
     * Solde apres un mouvement. Le debit ne peut jamais rendre le solde negatif ; un credit ne peut pas depasser le
     * montant initial du ticket (une annulation ou une correction ne cree pas d'argent).
     *
     * @param sens
     *            +1 credit, -1 debit
     *
     * @return le nouveau solde
     *
     * @throws IllegalArgumentException
     *             si le mouvement est refuse
     */
    public static int appliquer(int soldeAvant, int initial, int montant, int sens) {
        if (montant <= 0) {
            throw new IllegalArgumentException(REFUS_MONTANT);
        }
        if (sens != 1 && sens != -1) {
            throw new IllegalArgumentException("Sens inconnu : " + sens);
        }
        long apres = (long) soldeAvant + (long) sens * montant;
        if (apres < 0) {
            throw new IllegalArgumentException(REFUS_SOLDE_INSUFFISANT);
        }
        if (apres > initial) {
            throw new IllegalArgumentException("Le solde ne peut pas depasser le montant initial du ticket.");
        }
        return (int) apres;
    }

    /** Montant d'un ticket utilisable pour regler une vente : jamais plus que le solde ni que le reste a payer. */
    public static int utilisable(int solde, int resteAPayer) {
        if (solde <= 0 || resteAPayer <= 0) {
            return 0;
        }
        return Math.min(solde, resteAPayer);
    }

    public static final String REFUS_SOLDES_INSUFFISANTS = "Le montant demandé dépasse le solde des tickets.";

    /**
     * Lot 6 : repartit le montant reglé par tickets sur les tickets presentes, dans leur ordre (le premier est vide
     * avant d'entamer le suivant). Rend le debit de chaque ticket, au plus son solde.
     *
     * @throws IllegalArgumentException
     *             montant nul ou negatif, solde negatif, ou montant superieur a la somme des soldes
     */
    public static int[] repartir(int[] soldes, int montant) {
        if (montant <= 0) {
            throw new IllegalArgumentException(REFUS_MONTANT);
        }
        if (soldes == null || soldes.length == 0) {
            throw new IllegalArgumentException(REFUS_SOLDES_INSUFFISANTS);
        }
        long total = 0;
        for (int s : soldes) {
            if (s < 0) {
                throw new IllegalArgumentException(REFUS_SOLDE_INSUFFISANT);
            }
            total += s;
        }
        if (montant > total) {
            throw new IllegalArgumentException(REFUS_SOLDES_INSUFFISANTS);
        }
        int[] debits = new int[soldes.length];
        int reste = montant;
        for (int i = 0; i < soldes.length && reste > 0; i++) {
            debits[i] = Math.min(soldes[i], reste);
            reste -= debits[i];
        }
        return debits;
    }

    /**
     * Lot 7 : solde d'un ticket apres le recredit d'une utilisation (vente annulee). Le ticket ne depasse jamais son
     * montant initial.
     *
     * @throws IllegalArgumentException
     *             montant nul ou negatif, solde negatif, ou solde apres recredit superieur au montant initial
     */
    public static int soldeApresRecredit(int solde, int montant, int initial) {
        if (montant <= 0 || solde < 0 || solde + montant > initial) {
            throw new IllegalArgumentException(
                    "recredit impossible : solde " + solde + ", montant " + montant + ", initial " + initial);
        }
        return solde + montant;
    }

    public static final String REFUS_MOTIF = "Le motif est obligatoire.";
    public static final String REFUS_CORRECTION_ANNULE = "Un ticket annulé ne se corrige pas.";
    public static final String REFUS_CORRECTION_SENS = "Sens de correction inconnu (crédit +1 ou débit -1).";
    public static final String REFUS_CORRECTION_DEBIT = "Le débit dépasse le solde du ticket";
    public static final String REFUS_CORRECTION_CREDIT = "Le solde ne peut pas dépasser le montant initial du ticket";
    public static final String REFUS_BLOCAGE_ANNULE = "Un ticket annulé ne se bloque pas.";
    public static final String REFUS_DEJA_BLOQUE = "Ce ticket est déjà bloqué.";
    public static final String REFUS_PAS_BLOQUE = "Ce ticket n'est pas bloqué.";

    /** Correction (lot 7) ou blocage acceptes : solde et statut apres ; refus sinon (rien ne change). */
    public static final class Changement {

        public final int soldeApres;
        public final String statutApres;
        /** Motif du refus, ou null si accepte. */
        public final String refus;

        Changement(int soldeApres, String statutApres, String refus) {
            this.soldeApres = soldeApres;
            this.statutApres = statutApres;
            this.refus = refus;
        }

        public boolean accepte() {
            return refus == null;
        }
    }

    /** Statut d'un ticket non annule selon son solde : bloque reste bloque, 0 = solde, sinon en cours. */
    public static String statutSelonSolde(String statut, int solde) {
        if ("BLOQUE".equals(statut)) {
            return "BLOQUE";
        }
        return solde == 0 ? "SOLDE" : "EN_COURS";
    }

    /**
     * Lot 7 : correction par un responsable, contre-mouvement jamais retroactif. Credit (+1) ou debit (-1) d'un montant
     * entier strictement positif, motif obligatoire ; le solde reste entre 0 et le montant initial. Un ticket annule ne
     * se corrige pas ; un ticket bloque reste bloque.
     */
    public static Changement corriger(String statut, int solde, int initial, int sens, Long montant, String motif) {
        if ("ANNULE".equals(statut)) {
            return new Changement(solde, statut, REFUS_CORRECTION_ANNULE);
        }
        if (sens != 1 && sens != -1) {
            return new Changement(solde, statut, REFUS_CORRECTION_SENS);
        }
        if (montant == null || montant <= 0 || montant > Integer.MAX_VALUE) {
            return new Changement(solde, statut, REFUS_MONTANT);
        }
        if (motif == null || motif.trim().isEmpty()) {
            return new Changement(solde, statut, REFUS_MOTIF);
        }
        if (sens < 0 && montant > solde) {
            return new Changement(solde, statut, REFUS_CORRECTION_DEBIT + " (" + solde + " F).");
        }
        if (sens > 0 && solde + montant > initial) {
            return new Changement(solde, statut, REFUS_CORRECTION_CREDIT + " (" + initial + " F).");
        }
        int apres = solde + sens * montant.intValue();
        return new Changement(apres, statutSelonSolde(statut, apres), null);
    }

    /**
     * Lot 7 : blocage d'un ticket conteste (ni utilisation ni remboursement tant qu'il est bloque) et deblocage, motif
     * obligatoire. Le solde ne change pas ; debloque, le ticket reprend le statut que donne son solde.
     */
    public static Changement bloquer(String statut, int solde, boolean bloquer, String motif) {
        if ("ANNULE".equals(statut)) {
            return new Changement(solde, statut, REFUS_BLOCAGE_ANNULE);
        }
        if (motif == null || motif.trim().isEmpty()) {
            return new Changement(solde, statut, REFUS_MOTIF);
        }
        if (bloquer) {
            return "BLOQUE".equals(statut) ? new Changement(solde, statut, REFUS_DEJA_BLOQUE)
                    : new Changement(solde, "BLOQUE", null);
        }
        return "BLOQUE".equals(statut) ? new Changement(solde, solde == 0 ? "SOLDE" : "EN_COURS", null)
                : new Changement(solde, statut, REFUS_PAS_BLOQUE);
    }

    public static final String REFUS_STATUT = "Ce ticket ne peut plus être remboursé";
    public static final String REFUS_SOLDE_DEPASSE = "Le montant dépasse le solde du ticket";

    /** Remboursement accepte (lot 4) : solde apres, et approbation d'un responsable exigee ou non. */
    public static final class Remboursement {

        public final int soldeApres;
        public final boolean approbationRequise;
        /** Motif du refus, ou null si le remboursement est accepte. */
        public final String refus;

        Remboursement(int soldeApres, boolean approbationRequise, String refus) {
            this.soldeApres = soldeApres;
            this.approbationRequise = approbationRequise;
            this.refus = refus;
        }

        public boolean accepte() {
            return refus == null;
        }
    }

    /**
     * Remboursement hors vente, en especes (lot 4, D3). Seul un ticket EN_COURS se rembourse, d'un montant entier
     * strictement positif et au plus egal au solde. Au-dela du plafond de remboursement, un responsable approuve ; un
     * plafond absent ou a 0 exige l'approbation pour tout remboursement (jamais « sans limite »).
     *
     * @param statut
     *            statut du ticket (EN_COURS, SOLDE, ANNULE, BLOQUE)
     * @param montant
     *            montant demande ; null ou non entier : refuse
     */
    public static Remboursement rembourser(String statut, int solde, Long montant, int plafondRemboursement) {
        if (!"EN_COURS".equals(statut)) {
            String etat = "SOLDE".equals(statut) ? "il est soldé" : "ANNULE".equals(statut) ? "il est annulé"
                    : "BLOQUE".equals(statut) ? "il est bloqué" : "son état est inconnu";
            return new Remboursement(solde, false, REFUS_STATUT + " : " + etat + ".");
        }
        if (montant == null || montant <= 0) {
            return new Remboursement(solde, false, REFUS_MONTANT);
        }
        if (montant > solde) {
            return new Remboursement(solde, false, REFUS_SOLDE_DEPASSE + " (" + solde + " F).");
        }
        int m = montant.intValue();
        return new Remboursement(solde - m, plafondRemboursement <= 0 || m > plafondRemboursement, null);
    }

    /** Lecture stricte d'un plafond parametre : absent, vide, invalide ou negatif donne 0 (aucun ticket). */
    public static int plafond(String valeur) {
        if (valeur == null) {
            return 0;
        }
        try {
            int v = Integer.parseInt(valeur.trim());
            return Math.max(v, 0);
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    /**
     * Part ticket de la balance parapharmacie pour une vente : la part hors chiffre d'affaires de la ligne « Ticket
     * monnaie » (la repartition de la balance des ventes), bornee au montant para de la vente et de meme signe que lui
     * (une annulation est negative) ; le reste du montant para va au mode de la vente.
     *
     * @param montantPara
     *            montant para de la vente (negatif pour une annulation)
     * @param ticketHorsCa
     *            somme des parts hors chiffre d'affaires des lignes « Ticket monnaie » de la vente
     */
    public static int partTicketPara(int montantPara, long ticketHorsCa) {
        long bas = Math.min(0, montantPara);
        long haut = Math.max(0, montantPara);
        return (int) Math.max(bas, Math.min(haut, ticketHorsCa));
    }

    /** Lecture stricte d'un interrupteur : seul « 1 » active (absent ou erreur : desactive). */
    public static boolean actif(String valeur) {
        return valeur != null && "1".equals(valeur.trim());
    }
}
