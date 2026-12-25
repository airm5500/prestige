package rest.report.pdf;

/**
 * Regle de choix de la disposition des etiquettes imprimees par la route /Etiquete (bon de livraison, panier, ligne de
 * la gestion des etiquettes), a partir des dispositions enregistrees dans la personnalisation
 * (t_etiquette_disposition). Classe a part du servlet pour etre verifiee par les tests unitaires.
 */
public final class RegleDisposition {

    private RegleDisposition() {
    }

    /**
     * Dispositions utilisees par la route /Etiquete : les memes que l'impression d'Etiquettage Pro, pour tous les types
     * de code. Plan du 20/12, point 5 : le code-barres classique en etait exclu, si bien qu'un grossiste decoche dans
     * la personnalisation restait imprime apres une entree en stock. Sans disposition enregistree : dessin d'origine.
     */
    public static LabelSheetPdf.SourceDisposition route(LabelSheetPdf.SourceDisposition enregistrees) {
        /*
         * contre-verification du 21/12 : une seule lecture par type et dimension pour toute l'impression, absence
         * comprise (une requete SQL par exemplaire sinon, et une meme planche ne melange jamais deux dispositions)
         */
        java.util.Map<String, java.util.Optional<etiquetagepro.disposition.Disposition>> lues = new java.util.HashMap<>();
        return (t, l, h) -> lues.computeIfAbsent(etiquetagepro.disposition.Disposition.cle(t, l, h),
                k -> java.util.Optional.ofNullable(enregistrees.pour(t, l, h))).orElse(null);
    }
}
