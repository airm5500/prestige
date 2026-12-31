package rest.service.impl.achats;

/**
 * Produits livres mais non factures par le grossiste (regles du 25/12) :
 * <ul>
 * <li>ils entrent en stock et se vendent ; le montant du BL ne les compte pas ;</li>
 * <li>a l'arrivee de la facture, un prix different corrige la ligne et la valeur du stock restant, jamais les ventes
 * deja faites ;</li>
 * <li>a la reprise par le grossiste, seules les boites encore en stock repartent ; le reste demeure a facturer.</li>
 * </ul>
 */
public final class LivreNonFacture {

    private LivreNonFacture() {
    }

    /** Motif de refus de la quantite declaree non facturee sur une ligne, ou null. */
    public static String refusQuantite(int nonFacturee, int commandee) {
        if (nonFacturee < 0) {
            return "La quantité non facturée ne peut pas être négative.";
        }
        if (nonFacturee > commandee) {
            return "La quantité non facturée (" + nonFacturee + ") dépasse la quantité de la ligne (" + commandee
                    + ").";
        }
        return null;
    }

    /** Montant HT de la ligne compte dans le BL : seules les boites facturees. */
    public static long montantFacture(int commandee, int nonFacturee, int prixAchat) {
        return (long) (commandee - nonFacturee) * prixAchat;
    }

    /**
     * HT a retirer du BL. Le montant saisi a la creation peut etre celui des lignes livrees (on retire) ou deja celui
     * de la facture du grossiste (rien a retirer) : on retient le plus proche des deux.
     *
     * @param ht
     *            HT du BL avant la declaration
     * @param attendu
     *            somme des lignes et des frais, avant la declaration
     * @param nonFacture
     *            valeur des boites declarees non facturees
     */
    public static int htARetirer(long ht, long attendu, long nonFacture) {
        boolean dejaExclu = Math.abs(ht - (attendu - nonFacture)) < Math.abs(ht - attendu);
        return dejaExclu ? 0 : (int) Math.max(0, Math.min(ht, nonFacture));
    }

    /** TVA a retirer avec le HT, au taux du produit ; jamais plus que la TVA du BL. */
    public static int tvaARetirer(int tva, int htRetire, int taux) {
        return (int) Math.max(0, Math.min(tva, Math.round((double) htRetire * taux / 100)));
    }

    /** Boites encore a regulariser. */
    public static int reste(int nonFacturee, int dejaFacturee, int dejaReprise) {
        return Math.max(0, nonFacturee - dejaFacturee - dejaReprise);
    }

    /** Boites que le grossiste peut reprendre : jamais plus que le stock, jamais plus que le reste a regulariser. */
    public static int reprenable(int reste, int stock) {
        return Math.max(0, Math.min(reste, stock));
    }

    /** Message de la reprise partielle, ou null si tout le reste peut repartir. */
    public static String messageReprise(int reste, int stock) {
        int reprise = reprenable(reste, stock);
        if (reprise == reste) {
            return null;
        }
        return reprise + " boîte(s) en stock peuvent repartir sur " + reste + " ; " + (reste - reprise)
                + " déjà sortie(s) du stock restent à facturer.";
    }

    /**
     * Boites declarees non facturees vraiment entrees : ce qui est recu au-dela des boites facturees. Dix commandees,
     * quatre non facturees : six recues = rien a regulariser, huit recues = deux.
     */
    public static int entrees(int recues, int commandee, int nonFacturee) {
        return Math.max(0, Math.min(nonFacturee, recues - (commandee - nonFacturee)));
    }

    /**
     * Boites dont la valeur est a corriger : encore en stock, et pas deja corrigees par une facture precedente de la
     * meme ligne (sinon la meme boite serait revalorisee a chaque facture partielle).
     */
    public static int aValoriser(int stock, int facturee, int dejaValorisees) {
        return Math.max(0, Math.min(facturee, stock - dejaValorisees));
    }

    /**
     * Prix moyen apres une facture a un prix different du prix prevu. L'ecart ne porte que sur les boites encore en
     * stock : celles deja vendues gardent leur cout.
     *
     * @return le nouveau prix moyen, arrondi a l'unite, jamais negatif ; inchange sans stock ou sans ecart
     */
    public static double prixMoyenApres(int stock, double prixMoyen, int facturee, int prixPrevu, int prixFacture) {
        if (stock <= 0 || facturee <= 0 || prixPrevu == prixFacture) {
            return prixMoyen;
        }
        double ecart = (double) Math.min(stock, facturee) * ((long) prixFacture - prixPrevu);
        return Math.max(0, Math.round((stock * prixMoyen + ecart) / stock));
    }

    /** Une entree en stock ou une facture d'un produit, dans l'historique rejoue a l'annulation d'une facture. */
    static final class Etape {
        String id;
        long instant;
        long ligneEntree;
        /** Mouvements de stock du produit, par date : instant, stock avant, stock apres. */
        java.util.List<long[]> mouvements = java.util.List.of();
        int valorisees;
        double avant;
        double apres;
        /** UG rattrapees : leurs prix moyens d'avant et d'apres sont a reprendre dans leur historique. */
        String rattrapageId;
        private boolean entree;
        private int stock;
        private int presentes;
        private int quantite;
        private int ug;
        private int payees;
        private int prixPrevu;
        private int prix;

        static Etape entree(int stockAvant, int quantite, int ug, int prixAchat) {
            Etape e = new Etape();
            e.entree = true;
            e.stock = stockAvant;
            e.quantite = quantite;
            e.ug = ug;
            e.prix = prixAchat;
            return e;
        }

        /**
         * @param payees
         *            boites payees de la ligne du BL
         * @param ugLigne
         *            ses UG une fois ce rattrapage fait
         */
        static Etape rattrapage(String id, int stockHorsUg, int quantite, int payees, int ugLigne, int prixAchat) {
            Etape e = entree(stockHorsUg, quantite, ugLigne, prixAchat);
            e.rattrapageId = id;
            e.payees = payees;
            return e;
        }

        /**
         * @param stock
         *            stock du produit a la facture
         * @param presentes
         *            boites de la ligne qui peuvent encore y etre
         */
        static Etape facture(int stock, int presentes, int quantite, int prixPrevu, int prix) {
            Etape e = new Etape();
            e.stock = stock;
            e.presentes = presentes;
            e.quantite = quantite;
            e.prixPrevu = prixPrevu;
            e.prix = prix;
            return e;
        }

        /** Factures passees avant celle-ci : une seule boite ne sert pas a deux factures. */
        double appliquer(double prixMoyen, java.util.List<Etape> precedentes) {
            avant = prixMoyen;
            if (rattrapageId != null) {
                apres = RattrapageUg.pmp(stock, prixMoyen, quantite, payees, ug, prix);
            } else if (entree) {
                Double p = rest.service.impl.PmpReception.calculer(stock, prixMoyen, quantite, ug, prix);
                apres = p == null ? prixMoyen : p;
            } else {
                valorisees = Math.max(0, Math.min(quantite, disponibles(precedentes)));
                apres = prixMoyenApres(stock, prixMoyen, valorisees, prixPrevu, prix);
            }
            return apres;
        }

        /**
         * Boites de la ligne encore a corriger. Pour chaque date d'entree depuis celle de la ligne : les boites entrees
         * jusque-la ne peuvent pas depasser le plus bas stock atteint depuis, et celles deja corrigees y prennent leur
         * place. Un BL suivant n'apporte donc jamais de boite a une ligne plus ancienne.
         */
        private int disponibles(java.util.List<Etape> precedentes) {
            java.util.List<Etape> depuis = new java.util.ArrayList<>();
            java.util.Set<Long> dates = new java.util.TreeSet<>();
            dates.add(ligneEntree);
            int corrigees = 0;
            for (Etape p : precedentes) {
                if (!p.entree && p.instant >= ligneEntree) {
                    depuis.add(p);
                    corrigees += p.valorisees;
                    if (p.ligneEntree > ligneEntree) {
                        dates.add(p.ligneEntree);
                    }
                }
            }
            int place = stock - corrigees;
            for (long date : dates) {
                int prises = depuis.stream().filter(p -> p.ligneEntree <= date).mapToInt(p -> p.valorisees).sum();
                int niveau = date == ligneEntree ? Math.min(presentes, plusBas(date)) : plusBas(date);
                place = Math.min(place, niveau - prises);
            }
            return place;
        }

        /** Plus bas stock entre cette date et la facture ; a sa seconde, un mouvement parti de son stock la suit. */
        int plusBas(long date) {
            long bas = stock;
            for (long[] m : mouvements) {
                if (m[0] >= date && (m[0] < instant || m[0] == instant && m[1] != stock)) {
                    bas = Math.min(bas, m[2]);
                }
            }
            return (int) bas;
        }
    }

    /** Prix moyen apres toutes les etapes ; chaque facture recoit ses boites corrigees et ses prix d'avant et apres. */
    static double rejouer(double depart, java.util.List<Etape> etapes) {
        double prixMoyen = depart;
        for (int i = 0; i < etapes.size(); i++) {
            prixMoyen = etapes.get(i).appliquer(prixMoyen, etapes.subList(0, i));
        }
        return prixMoyen;
    }
}
