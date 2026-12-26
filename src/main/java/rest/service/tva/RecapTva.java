package rest.service.tva;

import commonTasks.dto.TvaDTO;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Recap TVA d'une annee (plan du 24/12, point 8) : calcul seul, sans base. Les deux presentations (« Etat annuel » et «
 * Par taux ») viennent des memes montants mensuels par taux, ceux de l'onglet TVA ; les totaux de l'annee sont la somme
 * des mois, pour que chaque tableau s'additionne.
 */
public final class RecapTva implements java.io.Serializable {

    private static final long serialVersionUID = 1L;

    private static final String[] MOIS = { "JANVIER", "FEVRIER", "MARS", "AVRIL", "MAI", "JUIN", "JUILLET", "AOUT",
            "SEPTEMBRE", "OCTOBRE", "NOVEMBRE", "DECEMBRE" };

    private final int annee;
    private final List<LigneRecapTva> lignes = new ArrayList<>();
    private final LigneRecapTva total;
    private final List<LigneTaux> parTaux = new ArrayList<>();

    /**
     * @param annee
     *            annee du recap
     * @param ventes
     *            pour chaque mois (12), les montants par taux de l'onglet TVA ; liste vide pour un mois a venir
     * @param deductibles
     *            pour chaque mois (12), la TVA des bons de livraison
     */
    public RecapTva(int annee, List<List<TvaDTO>> ventes, long[] deductibles) {
        if (ventes.size() != 12 || deductibles.length != 12) {
            throw new IllegalArgumentException("12 mois attendus");
        }
        this.annee = annee;
        long exonere = 0;
        long taxable = 0;
        long exigible = 0;
        long deductible = 0;
        Map<Integer, long[]> annuel = new TreeMap<>();
        for (int m = 0; m < 12; m++) {
            Map<Integer, long[]> taux = parTaux(ventes.get(m));
            LigneRecapTva ligne = ligne(m + 1, taux, deductibles[m]);
            lignes.add(ligne);
            exonere += ligne.getExonere();
            taxable += ligne.getTaxable();
            exigible += ligne.getExigible();
            deductible += ligne.getDeductible();
            ajouterMois(m + 1, taux);
            taux.forEach((t, v) -> cumuler(annuel, t, v[0], v[1], v[2]));
        }
        this.total = new LigneRecapTva(0, "TOTAL", exonere, taxable, exigible, deductible);
        annuel.forEach((t, v) -> parTaux
                .add(new LigneTaux(LigneTaux.TOTAL_TAUX, 0, "TOTAL " + annee + " à " + t + " %", t, v[0], v[1], v[2])));
        parTaux.add(somme(LigneTaux.TOTAL, 0, "TOTAL GENERAL " + annee, annuel));
    }

    private void ajouterMois(int mois, Map<Integer, long[]> taux) {
        if (taux.isEmpty()) {
            return;
        }
        parTaux.add(new LigneTaux(LigneTaux.MOIS, mois, MOIS[mois - 1] + " " + annee, null, null, null, null));
        taux.forEach(
                (t, v) -> parTaux.add(new LigneTaux(LigneTaux.TAUX, mois, String.valueOf(t), t, v[0], v[1], v[2])));
        parTaux.add(somme(LigneTaux.SOUS_TOTAL, mois, "Total " + MOIS[mois - 1], taux));
    }

    private static LigneTaux somme(String type, int mois, String libelle, Map<Integer, long[]> taux) {
        long[] s = new long[3];
        taux.values().forEach(v -> {
            s[0] += v[0];
            s[1] += v[1];
            s[2] += v[2];
        });
        return new LigneTaux(type, mois, libelle, null, s[0], s[1], s[2]);
    }

    /** Hors taxes, TVA et TTC de chaque taux, du plus petit taux au plus grand. */
    private static Map<Integer, long[]> parTaux(List<TvaDTO> ventes) {
        Map<Integer, long[]> taux = new TreeMap<>();
        for (TvaDTO v : ventes) {
            cumuler(taux, v.getTaux() == null ? 0 : v.getTaux(), v.getMontantHt(), v.getMontantTva(),
                    v.getMontantTtc());
        }
        return taux;
    }

    private static void cumuler(Map<Integer, long[]> taux, int t, long ht, long tva, long ttc) {
        long[] c = taux.computeIfAbsent(t, k -> new long[3]);
        c[0] += ht;
        c[1] += tva;
        c[2] += ttc;
    }

    private static LigneRecapTva ligne(int mois, Map<Integer, long[]> taux, long deductible) {
        long exonere = 0;
        long taxable = 0;
        long exigible = 0;
        for (Map.Entry<Integer, long[]> e : taux.entrySet()) {
            if (e.getKey() == 0) {
                exonere += e.getValue()[0];
            } else {
                taxable += e.getValue()[0];
            }
            exigible += e.getValue()[1];
        }
        return new LigneRecapTva(mois, MOIS[mois - 1], exonere, taxable, exigible, deductible);
    }

    public int getAnnee() {
        return annee;
    }

    /** Les 12 mois, sans le total. */
    public List<LigneRecapTva> getLignes() {
        return lignes;
    }

    public LigneRecapTva getTotal() {
        return total;
    }

    public List<LigneTaux> getParTaux() {
        return parTaux;
    }

    /** Aucune vente ni bon de livraison sur l'annee. */
    public boolean isVide() {
        return parTaux.size() == 1 && lignes.stream().allMatch(l -> l.getDeductible() == 0);
    }
}
