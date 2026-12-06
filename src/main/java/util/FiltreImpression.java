package util;

/**
 * Valeur des filtres (emplacement, famille, grossiste) passes aux modeles Jasper des anciennes editions, qui filtrent
 * par LIKE.
 *
 * Retour du 06/12 : la valeur etait passee entouree de % ("%" + id + "%"), donc cherchee comme un morceau de texte.
 * L'emplacement « Default » a l'identifiant 1, que contiennent tous les identifiants d'emplacement : sa liste des
 * ecarts sortait toute la pharmacie. Desormais : l'identifiant exact quand un element est choisi (avec % et _ echappes,
 * pour qu'ils ne servent pas de jokers), « % » (tout) quand rien n'est choisi.
 */
public final class FiltreImpression {

    private FiltreImpression() {
    }

    public static String motif(String valeur) {
        String v = valeur == null ? "" : valeur.trim();
        if (v.isEmpty() || "%".equals(v) || "%%".equals(v)) {
            return "%";
        }
        return v.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
