package rest.service.fne;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * Calcul des lignes du RNE (recu normalise electronique, modele B2C de la FNE) d'une vente de caisse.
 *
 * Regle : le RNE porte le montant PAYE par le client (net a payer arrondi d'une vente comptant, part client d'une vente
 * assurance). Ce montant est reparti sur les lignes au prorata de leur net (plus forts restes : la somme tombe juste au
 * franc). Chaque ligne garde sa quantite, son taux de TVA et sa remise reelle ; le prix unitaire HT envoye est celui
 * qui redonne, apres remise et TVA, la part de la ligne.
 *
 * Classe sans etat ni base : testee par RneCalculCoherenceTest.
 */
public final class RneCalcul {

    private RneCalcul() {
    }

    /** Ligne de la vente telle qu'en base : prix TTC de la ligne (pu x qte), remise TTC de la ligne, taux TVA. */
    public static final class Ligne {
        public final String reference;
        public final String libelle;
        public final int quantite;
        public final int prixTtc;
        public final int remiseTtc;
        public final int tva;

        public Ligne(String reference, String libelle, int quantite, int prixTtc, int remiseTtc, int tva) {
            this.reference = reference;
            this.libelle = libelle;
            this.quantite = Math.max(1, quantite);
            this.prixTtc = Math.max(0, prixTtc);
            this.remiseTtc = Math.min(Math.max(0, remiseTtc), this.prixTtc);
            this.tva = tva;
        }

        int net() {
            return prixTtc - remiseTtc;
        }
    }

    /** Ligne du RNE : ce qui part a la FNE, et la part TTC de la ligne dans le montant paye. */
    public static final class LigneRne {
        public final String reference;
        public final String description;
        public final int quantity;
        public final double amount;
        public final double discount;
        public final String taxe;
        public final int netTtc;
        public final double tva;

        LigneRne(Ligne l, int netTtc) {
            this.reference = l.reference;
            this.description = l.libelle;
            this.quantity = l.quantite;
            this.taxe = TaxeEnum.getByValue(l.tva).name();
            this.netTtc = netTtc;
            double coef = 1 + l.tva / 100.0;
            double remise = l.prixTtc == 0 ? 0 : 100.0 * l.remiseTtc / l.prixTtc;
            if (netTtc == 0) {
                this.discount = 100;
                this.amount = l.prixTtc / (double) l.quantite / coef;
            } else {
                this.discount = remise;
                this.amount = netTtc / ((1 - remise / 100.0) * l.quantite * coef);
            }
            this.tva = netTtc - netTtc / coef;
        }

        public FneInvoiceItem toItem() {
            FneInvoiceItem item = new FneInvoiceItem();
            item.setReference(reference);
            item.setDescription(description);
            item.setQuantity(quantity);
            item.setAmount(amount);
            item.setDiscount(discount);
            item.setTaxes(new String[] { taxe });
            return item;
        }
    }

    /** Repartition du montant paye sur les lignes (plus forts restes). */
    public static List<LigneRne> repartir(List<Ligne> lignes, int paye) {
        List<LigneRne> res = new ArrayList<>();
        long poids = 0;
        for (Ligne l : lignes) {
            poids += l.net();
        }
        int n = lignes.size();
        int[] parts = new int[n];
        double[] restes = new double[n];
        int reparti = 0;
        if (poids > 0 && paye > 0) {
            for (int i = 0; i < n; i++) {
                double exact = (double) paye * lignes.get(i).net() / poids;
                parts[i] = (int) Math.floor(exact);
                restes[i] = exact - parts[i];
                reparti += parts[i];
            }
            int manque = paye - reparti;
            while (manque > 0) {
                int best = -1;
                for (int i = 0; i < n; i++) {
                    if (lignes.get(i).net() > 0 && (best < 0 || restes[i] > restes[best])) {
                        best = i;
                    }
                }
                parts[best]++;
                restes[best] = -1;
                manque--;
            }
        }
        for (int i = 0; i < n; i++) {
            res.add(new LigneRne(lignes.get(i), parts[i]));
        }
        return res;
    }

    public static int totalTtc(List<LigneRne> lignes) {
        return lignes.stream().mapToInt(l -> l.netTtc).sum();
    }

    /**
     * Moyen de paiement FNE d'apres le type de reglement Prestige : 1 especes, 2 cheque, 3 carte, 6 virement, mobile
     * money (Orange, MTN, Moov, Wave, Djamo...) pour les autres, differe quand le client ne paie pas tout de suite.
     */
    public static String moyenPaiement(String typeReglementId, boolean differe) {
        if (differe) {
            return "deferred";
        }
        if (Objects.isNull(typeReglementId)) {
            return "cash";
        }
        switch (typeReglementId) {
        case "1":
            return "cash";
        case "2":
            return "check";
        case "3":
            return "card";
        case "6":
            return "transfer";
        default:
            return "mobile-money";
        }
    }
}
