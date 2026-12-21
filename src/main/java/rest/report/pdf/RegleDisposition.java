package rest.report.pdf;

/**
 * Regle de choix de la disposition des etiquettes imprimees par la route /Etiquete (bon de livraison, panier, ligne de
 * la gestion des etiquettes), a partir des dispositions enregistrees dans la personnalisation
 * (t_etiquette_disposition). Classe a part du servlet pour etre verifiee par les tests unitaires.
 */
public final class RegleDisposition {

    private RegleDisposition() {
    }

    /** Dispositions utilisees par la route /Etiquete. */
    public static LabelSheetPdf.SourceDisposition route(LabelSheetPdf.SourceDisposition enregistrees) {
        return (t, l, h) -> LabelSheetPdf.CODE_BARRES.equals(t) ? null : enregistrees.pour(t, l, h);
    }
}
