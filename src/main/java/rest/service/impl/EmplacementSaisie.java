package rest.service.impl;

import org.apache.commons.lang3.StringUtils;
import org.json.JSONObject;

/**
 * Plan du 31/12, point 1 : fiche d'un depot saisie a l'ecran « Emplacements / Dépôts ». Memes champs obligatoires que
 * l'ancien formulaire ; longueurs des colonnes de t_emplacement controlees avant d'ecrire.
 */
public final class EmplacementSaisie {

    public final String libelle;
    public final String designation;
    public final String typeDepotId;
    public final String localite;
    public final String nom;
    public final String prenom;
    public final String telephone;
    public final boolean memeLieu;

    private EmplacementSaisie(JSONObject o) {
        libelle = champ(o, "libelle");
        designation = champ(o, "designation");
        typeDepotId = champ(o, "typeDepotId");
        localite = champ(o, "localite");
        nom = champ(o, "nom");
        prenom = champ(o, "prenom");
        telephone = champ(o, "telephone");
        memeLieu = o.optBoolean("memeLieu", false);
    }

    public static EmplacementSaisie lire(JSONObject o) {
        return new EmplacementSaisie(o);
    }

    private static String champ(JSONObject o, String nom) {
        return o.isNull(nom) ? "" : StringUtils.normalizeSpace(o.optString(nom, ""));
    }

    /** Motif du refus, en clair, ou null si la fiche peut etre enregistree. */
    public String refus() {
        String[][] champs = { { "le libellé", libelle, "50" }, { "la désignation", designation, "255" },
                { "le type de dépôt", typeDepotId, "40" }, { "la situation géographique", localite, "255" },
                { "le nom du responsable", nom, "50" }, { "le prénom du responsable", prenom, "50" },
                { "le téléphone", telephone, "20" } };
        for (String[] c : champs) {
            if (c[1].isEmpty()) {
                return "Renseignez " + c[0] + ".";
            }
            if (c[1].length() > Integer.parseInt(c[2])) {
                return StringUtils.capitalize(c[0]) + " dépasse " + c[2] + " caractères.";
            }
        }
        /* le type « 0 » est celui de l'officine : un depot est agree ou d'extension */
        return "0".equals(typeDepotId) ? "Choisissez un type de dépôt." : null;
    }
}
