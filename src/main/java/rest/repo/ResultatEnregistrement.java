package rest.repo;

/**
 * Issue de l'enregistrement d'un laboratoire ou d'une gamme : la ligne enregistree, ou le refus et sa raison (libelle
 * ou code vide, deja pris par une autre ligne). Defaut du 09/12 : l'ancien enregistrement repondait « succes » sans
 * rien ecrire, ou laissait la base refuser un doublon (erreur 500 a l'ecran).
 */
public final class ResultatEnregistrement {

    private final boolean succes;
    private final String message;
    private final Object entite;

    private ResultatEnregistrement(boolean succes, String message, Object entite) {
        this.succes = succes;
        this.message = message;
        this.entite = entite;
    }

    public static ResultatEnregistrement succes(Object entite) {
        return new ResultatEnregistrement(true, null, entite);
    }

    public static ResultatEnregistrement refus(String message) {
        return new ResultatEnregistrement(false, message, null);
    }

    public boolean isSucces() {
        return succes;
    }

    public String getMessage() {
        return message;
    }

    public Object getEntite() {
        return entite;
    }
}
